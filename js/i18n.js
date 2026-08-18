"use strict";
/* EN/FR UI dictionary shared by the three builds (MapLibre / Mapbox / ArcGIS).
 * Static strings are applied by id/selector (panel markup is identical across
 * builds); dynamic strings are fetched by the apps through t(). */

const I18N = {
  en: {
    title: "Meningitis outbreak forecast — Kano State pilot",
    subLead: "4-week LGA-level predicted risk", subSynth: "synthetic mockup data", subRun: "run",
    lblBase: "Base map:", search: "Search LGA…", reset: "Reset view",
    lblAdm1: "States", lblAdm0: "Country",
    tab_forecast: "Operational Forecast", tab_scenario: "Scenario Lab", tab_insights: "Model Insights",
    topLgas: "Top LGAs", week: "week", weekCap: "Week", forecast: "Forecast: week",
    legRisk: "Predicted risk", legScen: " · scenario",
    lgLow: "lower risk", lgHigh: "higher risk", noData: "No data",
    scTitle: "Scenario Lab — β drivers",
    pre_dust: "Harmattan dust", pre_vacc: "Vaccination +40", pre_conflict: "Conflict", resetSc: "Reset",
    lblDust: "Dust", lblTemp: "Temperature", lblHum: "Humidity", lblUrb: "Urbanization",
    lblVacc: "Vaccination", lblConf: "Conflict", lblBorder: "border closure",
    kpiBeta: "β multiplier (live)", kpiDelta: "Δ cumulative cases, 28 d", lblFocus: "Focus",
    focusTotal: "Kano State — total", focusAvg: "Kano State — average",
    scCap: '<span style="color:#828282">– –</span> baseline · <span style="color:#009ADE;font-weight:700">—</span> scenario · top: I(t) 28 d · bottom: β(t) <span id="perfOut" style="float:right;color:#828282"></span>',
    scNote: '<b>Illustrative coefficients</b> (+0.30 dust, +0.10 temperature, −0.15 humidity, +0.08 urbanization, conflict ≤ +0.25, border −0.05) — <b>not calibrated</b>. Mechanics ready for ST-GNN/SHAP-derived values. SEIR RK4 (dt 0.25 d) validated vs scipy solve_ivp, max rel. error 1.4×10⁻⁷ (pipeline/validate_seir.py).',
    insTitle: "Model Insights — risk drivers (SHAP)",
    chipDom: "Dominant driver",
    domLegend: "Dominant model driver (SHAP)", shareLegend: "SHAP share",
    insNote: '<b>Synthetic SHAP fixtures</b> — normalised (sum = 1) per LGA, 5 domains. Map: pick a domain chip to see its share per LGA, or “Dominant driver” for the leading domain per LGA. Diamonds ◆ on the bars mark the Kano State average. β(t) = β₀(1 + amp·cos(2π(doy − peak)/365)) from seir_params_kano.json.',
    play: "▶ Play", stop: "⏸ Stop",
    pop: "pop.", popRisk: "Predicted risk", popRiskD: "(Δ vs previous week)",
    popDrivers: "Model drivers (SHAP)", domDriver: "Dominant driver:",
    tipScen: "scenario:", tipBase: "baseline",
    fiCapShares: "SHAP shares · ◆ = state average",
    fiCapAvg: "average SHAP share across the 44 LGAs",
    kanoState: "Kano State",
    betaCapTotal: "next 28 d — population-weighted state mean (harmattan forcing)",
    betaCapLga: "(blue) vs state mean (dashed)",
    dom_climate: "Climate", dom_conflict: "Conflict",
    dom_vaccination_coverage: "Vaccination coverage",
    dom_epi_history: "Epi history", dom_population_density: "Population density",
    domShort_climate: "Climate", domShort_conflict: "Conflict",
    domShort_vaccination_coverage: "Vaccination",
    domShort_epi_history: "Epi history", domShort_population_density: "Pop. density",
    discWho: "The boundaries and names shown and the designations used on this map do not imply the expression of any opinion whatsoever on the part of the World Health Organization concerning the legal status of any country, territory, city or area or of its authorities, or concerning the delimitation of its frontiers or boundaries.",
    stateLbl: "State",
  },
  fr: {
    title: "Prévision des épidémies de méningite — pilote État de Kano",
    subLead: "risque prédit à 4 semaines par LGA", subSynth: "données fictives synthétiques", subRun: "exécuté le",
    lblBase: "Fond de carte :", search: "Rechercher une LGA…", reset: "Vue d'ensemble",
    lblAdm1: "États", lblAdm0: "Pays",
    tab_forecast: "Prévision opérationnelle", tab_scenario: "Labo de scénarios", tab_insights: "Analyse du modèle",
    topLgas: "Top LGAs", week: "semaine", weekCap: "Semaine", forecast: "Prévision : semaine",
    legRisk: "Risque prédit", legScen: " · scénario",
    lgLow: "risque faible", lgHigh: "risque élevé", noData: "Sans données",
    scTitle: "Labo de scénarios — facteurs β",
    pre_dust: "Poussière harmattan", pre_vacc: "Vaccination +40", pre_conflict: "Conflit", resetSc: "Réinitialiser",
    lblDust: "Poussière", lblTemp: "Température", lblHum: "Humidité", lblUrb: "Urbanisation",
    lblVacc: "Vaccination", lblConf: "Conflit", lblBorder: "fermeture des frontières",
    kpiBeta: "multiplicateur β (direct)", kpiDelta: "Δ cas cumulés, 28 j", lblFocus: "Focus",
    focusTotal: "État de Kano — total", focusAvg: "État de Kano — moyenne",
    scCap: '<span style="color:#828282">– –</span> référence · <span style="color:#009ADE;font-weight:700">—</span> scénario · haut : I(t) 28 j · bas : β(t) <span id="perfOut" style="float:right;color:#828282"></span>',
    scNote: '<b>Coefficients illustratifs</b> (+0,30 poussière, +0,10 température, −0,15 humidité, +0,08 urbanisation, conflit ≤ +0,25, frontières −0,05) — <b>non calibrés</b>. Mécanique prête pour des valeurs issues de ST-GNN/SHAP. SEIR RK4 (dt 0,25 j) validé vs scipy solve_ivp, erreur rel. max 1,4×10⁻⁷ (pipeline/validate_seir.py).',
    insTitle: "Analyse du modèle — facteurs de risque (SHAP)",
    chipDom: "Facteur dominant",
    domLegend: "Facteur dominant du modèle (SHAP)", shareLegend: "Part SHAP",
    insNote: '<b>SHAP synthétique</b> — normalisé (somme = 1) par LGA, 5 domaines. Carte : choisissez un domaine pour voir sa part par LGA, ou « Facteur dominant » pour le domaine en tête par LGA. Les losanges ◆ sur les barres marquent la moyenne de l\'État de Kano. β(t) = β₀(1 + amp·cos(2π(jour − pic)/365)) depuis seir_params_kano.json.',
    play: "▶ Lecture", stop: "⏸ Stop",
    pop: "pop.", popRisk: "Risque prédit", popRiskD: "(Δ vs semaine précédente)",
    popDrivers: "Facteurs du modèle (SHAP)", domDriver: "Facteur dominant :",
    tipScen: "scénario :", tipBase: "référence",
    fiCapShares: "parts SHAP · ◆ = moyenne de l'État",
    fiCapAvg: "part SHAP moyenne des 44 LGAs",
    kanoState: "État de Kano",
    betaCapTotal: "28 j à venir — moyenne de l'État pondérée par la population (forçage harmattan)",
    betaCapLga: "(bleu) vs moyenne État (pointillés)",
    dom_climate: "Climat", dom_conflict: "Conflit",
    dom_vaccination_coverage: "Couverture vaccinale",
    dom_epi_history: "Historique épidémique", dom_population_density: "Densité de population",
    domShort_climate: "Climat", domShort_conflict: "Conflit",
    domShort_vaccination_coverage: "Vaccination",
    domShort_epi_history: "Hist. épidémique", domShort_population_density: "Densité pop.",
    discWho: "Les frontières et les noms indiqués et les désignations employées sur cette carte n'impliquent de la part de l'Organisation mondiale de la Santé aucune prise de position quant au statut juridique des pays, territoires, villes ou zones, ou de leurs autorités, ni quant au tracé de leurs frontières ou limites.",
    stateLbl: "État",
  },
};

let LANG = (typeof localStorage !== "undefined" && localStorage.getItem("lang")) || "en";
function t(k){ return (I18N[LANG] && I18N[LANG][k]) || I18N.en[k] || k; }

function applyStaticI18n(){
  const set = (sel, key, html) => {
    const el = document.querySelector(sel);
    if (el){ if (html) el.innerHTML = t(key); else el.textContent = t(key); }
  };
  document.documentElement.lang = LANG;
  set("#appTitle", "title");
  set("#subLead", "subLead"); set("#subSynth", "subSynth"); set("#subRun", "subRun");
  set("#lblBase", "lblBase"); set("#resetView", "reset");
  set("#lblAdm1", "lblAdm1"); set("#lblAdm0", "lblAdm0");
  const sb = document.getElementById("searchBox");
  if (sb) sb.placeholder = t("search");
  ["forecast","scenario","insights"].forEach(k =>
    set(`#tabs .tab[data-tab="${k}"]`, "tab_" + k));
  set("#legRiskT", "legRisk"); set("#legScen", "legScen");
  set("#lgLow", "lgLow"); set("#lgHigh", "lgHigh"); set("#lblNoData", "noData");
  set("#scTitle", "scTitle");
  set('#scenario .sc-presets button[data-preset="dust"]', "pre_dust");
  set('#scenario .sc-presets button[data-preset="vacc"]', "pre_vacc");
  set('#scenario .sc-presets button[data-preset="conflict"]', "pre_conflict");
  set("#scReset", "resetSc");
  set("#lblDust", "lblDust"); set("#lblTemp", "lblTemp"); set("#lblHum", "lblHum");
  set("#lblUrb", "lblUrb"); set("#lblVacc", "lblVacc"); set("#lblConf", "lblConf");
  set("#lblBorder", "lblBorder");
  set("#kpiBeta", "kpiBeta"); set("#kpiDelta", "kpiDelta");
  set("#lblFocusSc", "lblFocus"); set("#lblFocusIns", "lblFocus");
  set('#focusSel option[value="__total__"]', "focusTotal");
  set('#insFocusSel option[value="__total__"]', "focusAvg");
  set("#scCap", "scCap", true); set("#scNote", "scNote", true);
  set("#insTitle", "insTitle"); set("#insNote", "insNote", true);
  set('#domChips button[data-dom=""]', "chipDom");
  document.querySelectorAll("#domChips button[data-dom]").forEach(b => {
    if (b.dataset.dom) b.textContent = t("domShort_" + b.dataset.dom);
  });
  set("#discWho", "discWho");
  document.querySelectorAll("#langSel .lang").forEach(b =>
    b.classList.toggle("on", b.dataset.lang === LANG));
}

function setLang(l){
  LANG = l;
  try { localStorage.setItem("lang", l); } catch(e){}
  applyStaticI18n();
  if (typeof window !== "undefined" && window.onLangChange) window.onLangChange();
}

function initI18n(){
  document.querySelectorAll("#langSel .lang").forEach(b =>
    b.addEventListener("click", () => setLang(b.dataset.lang)));
  applyStaticI18n();
  if (LANG !== "en" && window.onLangChange) window.onLangChange();
}
