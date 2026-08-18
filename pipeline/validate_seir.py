#!/usr/bin/env python3
"""Scientific validation of js/seir.js against scipy.integrate.solve_ivp.

Runs the JS RK4 solver (dt=0.25 d) via Node on 3 LGAs x 3 scenarios over 28 days
and compares I(t) at every RK4 sample point against a high-accuracy reference
(solve_ivp RK45, rtol=1e-9, atol=1e-9) integrating the identical ODE system.

Acceptance criterion: max relative error < 1% (relative to the reference peak).
Keep this script — it is a citable traceability artefact for the methods section.

Usage:  python pipeline/validate_seir.py        (exit 0 = PASS, 1 = FAIL)
Requires: node >= 14 on PATH, scipy, numpy.
"""
import json
import math
import os
import subprocess
import sys
from datetime import date
from pathlib import Path

import numpy as np
from scipy.integrate import solve_ivp

ROOT = Path(__file__).resolve().parents[1]
PARAMS = json.loads((ROOT / "data" / "seir_params_kano.json").read_text(encoding="utf-8"))
LGAS_ALL = list(PARAMS["lgas"])
# 3 LGAs spread across the fixture (first / middle / last)
LGAS = [LGAS_ALL[0], LGAS_ALL[len(LGAS_ALL) // 2], LGAS_ALL[-1]]

y, m, d = map(int, PARAMS["run_date"].split("-"))
START_DOY = date(y, m, d).timetuple().tm_yday          # day-of-year of run_date

SCENARIOS = {
    "baseline":  {"betaFactor": 1.00, "vaccBoost": 0},
    "dust_max":  {"betaFactor": 1.30, "vaccBoost": 0},   # dust slider at +1
    "vacc_+40":  {"betaFactor": 1.00, "vaccBoost": 40},  # vaccination boost +40 pts
}
DAYS, DT = 28, 0.25
CRITERION = 0.01  # < 1 %


def run_js():
    """Run all LGA x scenario simulations through js/seir.js in one Node call."""
    script = f"""
const SEIR = require({json.dumps(str(ROOT / 'js' / 'seir.js'))});
const P = require({json.dumps(str(ROOT / 'data' / 'seir_params_kano.json'))});
const out = {{}};
for (const uid of {json.dumps(LGAS)}) {{
  out[uid] = {{}};
  for (const [name, s] of Object.entries({json.dumps(SCENARIOS)}))
    out[uid][name] = SEIR.simulate(P.lgas[uid],
      {{betaFactor: s.betaFactor, vaccBoost: s.vaccBoost, dt: {DT}, days: {DAYS}, startDoy: {START_DOY}}});
}}
console.log(JSON.stringify(out));
"""
    env = {k: v for k, v in os.environ.items() if k != "OPENSSL_CONF"}
    r = subprocess.run(["node", "-e", script], capture_output=True, text=True, env=env)
    if r.returncode != 0:
        sys.exit(f"Node failed:\n{r.stderr}")
    return json.loads(r.stdout)


def reference(p, beta_factor, vacc_boost, t_eval):
    """High-accuracy scipy reference for the identical ODE system."""
    N = p["population"]

    def rhs(t, yv):
        S, E, I, R = yv
        beta = p["beta0"] * (1 + p["amp"] * math.cos(
            2 * math.pi * ((START_DOY + t) - p["peak_doy"]) / 365)) * beta_factor
        inf = beta * S * I / N
        return [-inf, inf - p["sigma"] * E, p["sigma"] * E - p["gamma"] * I, p["gamma"] * I]

    cov = min(1.0, p["vaccination_coverage"] + vacc_boost / 100)
    core = N - p["E0"] - p["I0"]
    y0 = [core * (1 - cov), p["E0"], p["I0"], core * cov]
    sol = solve_ivp(rhs, (0, DAYS), y0, method="RK45",
                    rtol=1e-9, atol=1e-9, t_eval=t_eval, dense_output=False)
    assert sol.success, sol.message
    return sol.y[2]  # I(t)


def main():
    js = run_js()
    worst = 0.0
    print(f"Validating js/seir.js (RK4 dt={DT}) vs solve_ivp (RK45 rtol=1e-9) — "
          f"{len(LGAS)} LGAs x {len(SCENARIOS)} scenarios, {DAYS} d, startDoy={START_DOY}\n")
    print(f"{'LGA':22s} {'scenario':10s} {'peak I ref':>12s} {'max rel err':>12s}")
    for uid in LGAS:
        name = PARAMS["lgas"][uid]["lga_name"]
        for scn, s in SCENARIOS.items():
            r = js[uid][scn]
            t_eval = np.asarray(r["t"])
            i_js = np.asarray(r["I"])
            i_ref = reference(PARAMS["lgas"][uid], s["betaFactor"], s["vaccBoost"], t_eval)
            rel = np.max(np.abs(i_js - i_ref)) / np.max(np.abs(i_ref))
            worst = max(worst, rel)
            print(f"{name:22s} {scn:10s} {np.max(i_ref):12.3f} {rel:12.3e}")
    print(f"\nmax relative error: {worst:.3e}  (criterion < {CRITERION:.0%})")
    ok = worst < CRITERION
    print("PASS" if ok else "FAIL — RK4 implementation diverges from reference, fix before use")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
