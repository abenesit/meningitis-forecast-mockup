/* SEIR solver with seasonal forcing — shared browser/Node module.
 * beta(t) = beta0 * (1 + amp * cos(2π((startDoy + t) − peak_doy)/365)) * betaFactor
 * States: [S, E, I, R, C]  (C = cumulative incidence, inflow σE).
 * Integration: RK4, dt = 0.25 d, horizon 28 d (per seir_params_kano.json hint).
 * Validated against scipy.integrate.solve_ivp — see pipeline/validate_seir.py. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SEIR = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Scenario coefficients — ILLUSTRATIVE, not calibrated (disclaimer shown in UI).
  // Slot in ST-GNN/SHAP-derived values here when available.
  const COEF = { dust: 0.30, temperature: 0.10, humidity: -0.15, urbanization: 0.08 };
  const CONFLICT = { none: 0, low: 0.05, moderate: 0.12, severe: 0.25 };
  const BORDER_CLOSURE = -0.05;

  // s = {dust, temperature, humidity, urbanization ∈ [−1,1], conflict, borderClosed}
  function betaFactor(s) {
    const f = 1 + COEF.dust * (s.dust || 0) + COEF.temperature * (s.temperature || 0)
                + COEF.humidity * (s.humidity || 0) + COEF.urbanization * (s.urbanization || 0)
                + (CONFLICT[s.conflict] || 0) + (s.borderClosed ? BORDER_CLOSURE : 0);
    return Math.max(0.05, f);
  }

  function betaAt(p, t, startDoy, factor) {
    return p.beta0 * (1 + p.amp * Math.cos(2 * Math.PI * ((startDoy + t) - p.peak_doy) / 365)) * factor;
  }

  function deriv(p, N, t, y, startDoy, factor, out) {
    const inf = betaAt(p, t, startDoy, factor) * y[0] * y[2] / N;
    const inc = p.sigma * y[1];
    out[0] = -inf; out[1] = inf - inc; out[2] = inc - p.gamma * y[2];
    out[3] = p.gamma * y[2]; out[4] = inc;
  }

  /* simulate(p, {betaFactor=1, vaccBoost=0 (pts), dt=0.25, days=28, startDoy=0})
     p: {population, beta0, sigma, gamma, amp, peak_doy, E0, I0, vaccination_coverage}
     → {t[], I[], C[], beta[], final:{S,E,I,R}} sampled at every RK4 step. */
  function simulate(p, o) {
    o = o || {};
    const dt = o.dt || 0.25, days = o.days || 28, startDoy = o.startDoy || 0;
    const f = (o.betaFactor == null) ? 1 : o.betaFactor;
    const N = p.population;
    const cov = Math.min(1, p.vaccination_coverage + (o.vaccBoost || 0) / 100);
    const core = N - p.E0 - p.I0;
    const y = [core * (1 - cov), p.E0, p.I0, core * cov, 0];
    const n = Math.round(days / dt);
    const t = [0], I = [p.I0], C = [0], beta = [betaAt(p, 0, startDoy, f)];
    const k1 = [0,0,0,0,0], k2 = [0,0,0,0,0], k3 = [0,0,0,0,0], k4 = [0,0,0,0,0], w = [0,0,0,0,0];
    for (let i = 0; i < n; i++) {
      const ti = i * dt;
      deriv(p, N, ti,        y, startDoy, f, k1);
      for (let j = 0; j < 5; j++) w[j] = y[j] + dt / 2 * k1[j];
      deriv(p, N, ti + dt/2, w, startDoy, f, k2);
      for (let j = 0; j < 5; j++) w[j] = y[j] + dt / 2 * k2[j];
      deriv(p, N, ti + dt/2, w, startDoy, f, k3);
      for (let j = 0; j < 5; j++) w[j] = y[j] + dt * k3[j];
      deriv(p, N, ti + dt,   w, startDoy, f, k4);
      for (let j = 0; j < 5; j++) y[j] += dt / 6 * (k1[j] + 2*k2[j] + 2*k3[j] + k4[j]);
      t.push(ti + dt); I.push(y[2]); C.push(y[4]); beta.push(betaAt(p, ti + dt, startDoy, f));
    }
    return { t, I, C, beta, final: { S: y[0], E: y[1], I: y[2], R: y[3] } };
  }

  return { simulate, betaFactor, betaAt, COEF, CONFLICT, BORDER_CLOSURE };
});
