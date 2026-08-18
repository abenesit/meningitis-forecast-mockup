"use strict";
/* Meningitis forecast mockup — ArcGIS Maps SDK for JavaScript build.
 * Same three-tab app as the MapLibre/Mapbox builds; shares ../data and ../js/seir.js.
 * Engine differences: client-side FeatureLayer + renderers (class-breaks /
 * unique-value / visual variables) instead of GL style layers; hitTest for
 * hover/click; layers persist across basemap switches (no style.load dance). */

// ---- classes & palettes (identical to the other builds) ----
const BREAKS = [0.2, 0.4, 0.6, 0.8];
const BLUES  = ["#EAF3FA","#B9D9EE","#7FB3DB","#3D7FB0","#045B81"];
const NO_DATA = "#E6E7E8";
const DOMAINS = ["climate","conflict","vaccination_coverage","epi_history","population_density"];
const DOM_LABEL = { climate:"Climate", conflict:"Conflict",
                    vaccination_coverage:"Vaccination coverage",
                    epi_history:"Epi history", population_density:"Population density" };
const DOM_COLOR = { climate:"#4477AA", conflict:"#EE7733", vaccination_coverage:"#44AA99",
                    epi_history:"#AA4499", population_density:"#997700" };
const domLabel = d => t("dom_" + d);

// ---- state ----
let GJ = null, FI = {}, SP = null, START_DOY = 0, FI_AVG = null;
let SEL_UID = "", FULL_EXT = null;
const BASE = {}, SCENR = {}, RATIO = {};
const BYNAME = {}, BYUID = {}, OID = {}, EXT = {};
const SCEN = { active:false, dust:0, temperature:0, humidity:0, urbanization:0,
               vaccBoost:0, conflict:"none", borderClosed:false, focus:"__total__" };
const INS = { active:false, focus:"__total__", domain:"" };

function doyOf(iso){
  const [y,m,d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y, m-1, d) - Date.UTC(y, 0, 0)) / 864e5);
}
function riskColor(v){
  if (v == null || isNaN(v)) return NO_DATA;
  for (let i = BREAKS.length - 1; i >= 0; i--) if (v >= BREAKS[i]) return BLUES[i+1];
  return BLUES[0];
}
function rgba(hex, a){
  return [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16),
          parseInt(hex.slice(5,7),16), a == null ? 1 : a];
}
function showError(msg){
  const el = document.getElementById("errBanner");
  el.textContent = msg; el.style.display = "block";
}

// ---- legend (DOM, shared design with the other builds) ----
const legendRows = document.getElementById("legendRows");
const legLabels = BLUES.map((_,i)=>{
  if (i === 0) return `&lt; ${BREAKS[0].toFixed(2)}`;
  if (i === BLUES.length-1) return `≥ ${BREAKS[i-1].toFixed(2)}`;
  return `${BREAKS[i-1].toFixed(2)} – ${(BREAKS[i]-0.01).toFixed(2)}`;
});
legendRows.insertAdjacentHTML("beforeend",
  `<div class="lg-dir"><span id="lgLow">lower risk</span><span class="lg-arrow">→</span><span id="lgHigh">higher risk</span></div>
   <div class="lg-ramp" style="background:linear-gradient(to right,${BLUES.join(",")})"></div>`);
legLabels.forEach((l,i)=>{
  legendRows.insertAdjacentHTML("beforeend",
    `<div class="lg-row"><span class="lg-sw" style="background:${BLUES[i]}"></span><span>${l}</span></div>`);
});

require([
  "esri/Map", "esri/views/MapView", "esri/layers/FeatureLayer",
  "esri/layers/GraphicsLayer", "esri/Graphic", "esri/layers/GeoJSONLayer"
], (EsriMap, MapView, FeatureLayer, GraphicsLayer, Graphic, GeoJSONLayer) => {

const map = new EsriMap({ basemap: "gray-vector" });
const view = new MapView({
  container: "map", map, center: [8.55, 11.6], zoom: 7,
  constraints: { snapToZoom: false },
  highlightOptions: { color: "#00205C", haloOpacity: 1, fillOpacity: 0 },
  popup: { dockEnabled: false, collapseEnabled: false,
           visibleElements: { collapseButton: false } },
});
view.ui.move("zoom", "top-right");

let layer = null, lv = null, maskLayer = null;
let adm0Layer = null, adm1Layer = null;
let hovHandle = null, selHandle = null;

// hover tooltip (the SDK has no built-in one)
const tip = document.createElement("div");
tip.style.cssText = "position:absolute;display:none;z-index:6;pointer-events:none;" +
  "background:#fff;border:1px solid #828282;border-radius:6px;padding:6px 10px;" +
  "font-size:12.5px;max-width:260px;box-shadow:0 1px 4px rgba(0,32,92,.2);line-height:1.4";
document.body.appendChild(tip);

// ---- renderers ----
const OUTLINE = { color: "#9CA6AD", width: 0.4 };
const sym = (c, a) => ({ type:"simple-fill", color: rgba(c, a == null ? 0.8 : a), outline: OUTLINE });
function riskRenderer(field){
  return { type:"class-breaks", field, defaultSymbol: sym(NO_DATA),
    classBreakInfos: BLUES.map((c,i)=>({
      minValue: i === 0 ? 0 : BREAKS[i-1],
      maxValue: i === BLUES.length-1 ? 1.000001 : BREAKS[i] - 1e-9,
      symbol: sym(c) })) };
}
function domRenderer(){
  return { type:"unique-value", field:"dom", defaultSymbol: sym(NO_DATA),
    uniqueValueInfos: DOMAINS.map((d,i)=>({ value:i, symbol: sym(DOM_COLOR[d]) })) };
}
function maxShare(dom){ return Math.max(...Object.values(FI).map(v => v[dom] || 0)); }
function shareRenderer(dom){
  const hi = Math.max(0.05, maxShare(dom));
  return { type:"simple", symbol: sym("#FFFFFF"),
    visualVariables: [{ type:"color", field:"fi_" + dom,
      stops: [{ value:0, color: rgba("#DDEFF9",0.85) },
              { value:hi, color: rgba("#045B81",0.85) }] }] };
}
function refreshSymbology(){
  if (!layer) return;
  if (INS.active) layer.renderer = INS.domain ? shareRenderer(INS.domain) : domRenderer();
  else layer.renderer = riskRenderer((SCEN.active ? "sr" : "risk_t") + cur());
}

// ---- data load ----
function featureBbox(f){
  let x0=9e9,y0=9e9,x1=-9e9,y1=-9e9;
  const walk = c => {
    if (typeof c[0] === "number"){ x0=Math.min(x0,c[0]); y0=Math.min(y0,c[1]);
                                   x1=Math.max(x1,c[0]); y1=Math.max(y1,c[1]); }
    else c.forEach(walk);
  };
  walk(f.geometry.coordinates);
  return [x0,y0,x1,y1];
}
// GeoJSON rings are CCW-outer; ArcGIS expects CW-outer, so reverse for fills
function ringsOf(g){
  const rev = r => r.slice().reverse();
  if (g.type === "Polygon") return g.coordinates.map(rev);
  return g.coordinates.flatMap(poly => poly.map(rev));
}

async function loadData(){
  try {
    const [gj, fi, sp] = await Promise.all([
      fetch("../data/lga_forecast_kano.geojson").then(r => { if(!r.ok) throw new Error(r.status); return r.json(); }),
      fetch("../data/feature_importance_kano.json").then(r => { if(!r.ok) throw new Error(r.status); return r.json(); }),
      fetch("../data/seir_params_kano.json").then(r => { if(!r.ok) throw new Error(r.status); return r.json(); }),
    ]);
    GJ = gj; FI = fi.lgas || {}; SP = sp;
    START_DOY = doyOf(sp.run_date || gj.run_date);
    document.getElementById("runDate").textContent = gj.run_date || "n/a";
    for (const uid in SP.lgas) BASE[uid] = SEIR.simulate(SP.lgas[uid], {startDoy: START_DOY});
    FI_AVG = {};
    DOMAINS.forEach(d => {
      const vals = Object.values(FI).map(v => v[d] || 0);
      FI_AVG[d] = vals.reduce((a,b) => a+b, 0) / (vals.length || 1);
    });
    const lgaOpts = Object.entries(SP.lgas)
      .sort((a,b) => a[1].lga_name.localeCompare(b[1].lga_name))
      .map(([uid,p]) => `<option value="${uid}">${p.lga_name}</option>`).join("");
    document.getElementById("focusSel").insertAdjacentHTML("beforeend", lgaOpts);
    document.getElementById("insFocusSel").insertAdjacentHTML("beforeend", lgaOpts);

    const dl = document.getElementById("lgaList");
    const fields = [
      { name:"OBJECTID", type:"oid" },
      { name:"lga_uid", type:"string" }, { name:"idsr_code", type:"string" },
      { name:"lga_name", type:"string" }, { name:"risk_class_t4", type:"string" },
      { name:"population", type:"double" },
      { name:"center_lon", type:"double" }, { name:"center_lat", type:"double" },
      ...[1,2,3,4].flatMap(w => [{ name:"risk_t"+w, type:"double" },
                                 { name:"sr"+w, type:"double" }]),
      { name:"dom", type:"integer" },
      ...DOMAINS.map(d => ({ name:"fi_"+d, type:"double" })),
    ];
    const holes = [];   // LGA exterior rings (GeoJSON CCW) become mask holes as-is
    const graphics = gj.features.map((f, i) => {
      const p = f.properties, fiL = FI[p.lga_uid] || {};
      const bb = featureBbox(f);
      EXT[p.lga_uid] = { xmin:bb[0], ymin:bb[1], xmax:bb[2], ymax:bb[3],
                         spatialReference:{ wkid:4326 } };
      BYNAME[p.lga_name.toLowerCase()] = p;
      BYUID[p.lga_uid] = p;
      OID[p.lga_uid] = i + 1;
      dl.insertAdjacentHTML("beforeend", `<option value="${p.lga_name}">`);
      const g = f.geometry;
      if (g.type === "Polygon") holes.push(g.coordinates[0]);
      else g.coordinates.forEach(poly => holes.push(poly[0]));
      const attrs = { OBJECTID: i+1, lga_uid:p.lga_uid, idsr_code:p.idsr_code,
        lga_name:p.lga_name, risk_class_t4:p.risk_class_t4, population:+p.population,
        center_lon:+p.center_lon, center_lat:+p.center_lat,
        dom: DOMAINS.reduce((m,d,k) => (fiL[d]||0) > (fiL[DOMAINS[m]]||0) ? k : m, 0) };
      [1,2,3,4].forEach(w => { attrs["risk_t"+w] = +p["risk_t"+w];
                               attrs["sr"+w] = +p["risk_t"+w]; });
      DOMAINS.forEach(d => attrs["fi_"+d] = fiL[d] || 0);
      return new Graphic({ geometry:{ type:"polygon", rings: ringsOf(g),
                                      spatialReference:{ wkid:4326 } },
                           attributes: attrs });
    });

    maskLayer = new GraphicsLayer({ graphics: [ new Graphic({
      geometry: { type:"polygon", spatialReference:{ wkid:4326 }, rings:
        [[[-179.9,-85],[-179.9,85],[179.9,85],[179.9,-85],[-179.9,-85]], ...holes] },
      symbol: { type:"simple-fill", color:[255,255,255,0.65], outline:null } }) ] });
    map.add(maskLayer);

    layer = new FeatureLayer({
      source: graphics, fields, objectIdField:"OBJECTID",
      geometryType:"polygon", spatialReference:{ wkid:4326 },
      renderer: riskRenderer("risk_t1"), popupEnabled: false,
      outFields: ["*"],   // hitTest returns only OBJECTID without this
    });
    map.add(layer);
    adm1Layer = new GeoJSONLayer({ url: "../data/adm1_nigeria_states.geojson",
      visible: document.getElementById("chkAdm1").checked, popupEnabled: false,
      outFields: ["*"],
      renderer: { type:"simple", symbol: { type:"simple-fill", color:[0,0,0,0],
        outline:{ color:"#5C6B78", width:1.1 } } } });
    adm0Layer = new GeoJSONLayer({ url: "../data/adm0_nigeria.geojson",
      visible: document.getElementById("chkAdm0").checked, popupEnabled: false,
      renderer: { type:"simple", symbol: { type:"simple-fill", color:[0,0,0,0],
        outline:{ color:"#2E3A45", width:2 } } } });
    map.addMany([adm1Layer, adm0Layer]);
    view.whenLayerView(layer).then(v => { lv = v; });

    const xs = Object.values(EXT);
    FULL_EXT = { xmin: Math.min(...xs.map(e=>e.xmin)), ymin: Math.min(...xs.map(e=>e.ymin)),
                 xmax: Math.max(...xs.map(e=>e.xmax)), ymax: Math.max(...xs.map(e=>e.ymax)),
                 spatialReference:{ wkid:4326 } };
    view.goTo(FULL_EXT, { animate:false }).catch(()=>{});
    renderRanking();
  } catch (err) {
    showError("Data failed to load (" + err.message + "). Serve over HTTP — e.g. " +
              "`python3 -m http.server` — opening index.html as file:// will not work.");
    console.error(err);
  }
}

// ---- highlight / selection / navigation ----
function highlight(uid){
  if (hovHandle){ hovHandle.remove(); hovHandle = null; }
  if (uid && lv) hovHandle = lv.highlight(OID[uid]);
}
function selectLga(uid){
  SEL_UID = uid || "";
  if (selHandle){ selHandle.remove(); selHandle = null; }
  if (SEL_UID && lv) selHandle = lv.highlight(OID[SEL_UID]);
  document.querySelectorAll("#rankList .rk-row").forEach(r => {
    const on = r.dataset.uid === SEL_UID;
    r.classList.toggle("sel", on);
    if (on) r.scrollIntoView({block:"nearest"});
  });
}
function zoomTo(uid){
  const e = EXT[uid];
  if (e) view.goTo({ target: e }, { duration: 700 })
    .then(() => { if (view.zoom > 8.5) return view.goTo({ zoom: 8.5 }, { duration: 250 }); })
    .catch(()=>{});
  selectLga(uid);
}
function resetView(){
  if (FULL_EXT) view.goTo(FULL_EXT, { duration: 600 }).catch(()=>{});
  highlight(""); selectLga("");
  document.getElementById("searchBox").value = "";
}

// ---- LGA details popup (shared by map clicks and ranking clicks) ----
function showLgaPopup(p, location){
  const bars = [1,2,3,4].map(t=>{
    const v = +p["risk_t"+t];
    const d = t > 1 ? v - (+p["risk_t"+(t-1)]) : null;
    const dTxt = d === null ? "" :
      `<span style="color:${d > 0.01 ? "#8C171E" : d < -0.01 ? "#1B7339" : "#828282"};
       font-size:11px"> ${d >= 0 ? "+" : ""}${d.toFixed(2)}</span>`;
    return `<div class="fi-row"><span>t+${t}</span><span>${v.toFixed(2)}${dTxt}</span></div>
            <div class="risk-bar"><div style="width:${Math.round(v*100)}%"></div></div>`;
  }).join("");
  const fiL = FI[p.lga_uid];
  let drivers = "<i>n/a</i>", domLine = "";
  if (fiL){
    const rows = DOMAINS.map(d => [d, fiL[d] || 0]).sort((a,b) => b[1]-a[1]);
    domLine = `<div style="margin:2px 0 4px">${t("domDriver")}
      <b style="color:${DOM_COLOR[rows[0][0]]}">${domLabel(rows[0][0])}</b></div>`;
    drivers = rows.map(([k,v]) =>
      `<div class="fi-row"><span>${domLabel(k)}</span><span><b>${(v*100).toFixed(0)}%</b></span></div>
       <div class="fi-bar"><div style="width:${Math.round(v*100)}%;background:${DOM_COLOR[k]}"></div></div>`
    ).join("");
  }
  view.openPopup({
    title: p.lga_name,
    location: location || { type:"point", longitude:+p.center_lon, latitude:+p.center_lat },
    content: `<div style="font-size:12.5px;min-width:220px">
      <div style="color:#4e4e4e">${t("pop")} ${(+p.population).toLocaleString()} ·
           IDSR ${p.idsr_code}</div>
      <div style="margin-top:6px"><b>${t("popRisk")}</b> ${t("popRiskD")}</div>${bars}
      <div style="margin-top:4px"><b>${t("popDrivers")}</b></div>${domLine}${drivers}</div>`,
  });
}

// ---- hover + click via hitTest ----
// Keep the LATEST pointer event while a hitTest is in flight (dropping it
// leaves the tooltip stuck on a stale position during continuous movement).
let hoverBusy = false, hoverPending = null;
function onHover(e){
  if (!layer) return;
  if (hoverBusy){ hoverPending = e; return; }
  hoverBusy = true;
  view.hitTest(e, { include: [layer, adm1Layer].filter(Boolean) }).then(h => {
    hoverBusy = false;
    if (hoverPending){ const nxt = hoverPending; hoverPending = null; onHover(nxt); }
    const g = h.results.find(r => r.graphic && r.graphic.layer === layer);
    if (!g){
      const gSt = h.results.find(r => r.graphic && r.graphic.layer === adm1Layer);
      if (gSt){   // state name outside Kano; LGA tooltip takes priority inside
        tip.innerHTML = `<b>${gSt.graphic.attributes.adm1_name}</b>`;
        tip.style.left = (e.x + 14) + "px";
        tip.style.top  = (e.y + 14) + "px";
        tip.style.display = "block";
        highlight(""); view.container.style.cursor = "";
        return;
      }
      tip.style.display = "none"; highlight(""); view.container.style.cursor = ""; return;
    }
    const p = g.graphic.attributes;
    view.container.style.cursor = "pointer";
    highlight(p.lga_uid);
    if (INS.active && FI[p.lga_uid]){
      const fiL = FI[p.lga_uid];
      const rows = DOMAINS.map(d => [d, fiL[d] || 0]).sort((a,b) => b[1]-a[1]);
      const dom = rows[0][0];
      tip.innerHTML = `<b>${p.lga_name}</b><br>
        ${t("domDriver")} <b style="color:${DOM_COLOR[dom]}">${domLabel(dom)}</b>` +
        rows.map(([d,v]) =>
          `<br><span style="color:${DOM_COLOR[d]}">■</span> ${domLabel(d)}
           <b>${(v*100).toFixed(0)}%</b>`).join("");
    } else {
      const w = cur(), base = +p["risk_t"+w];
      const body = SCEN.active && RATIO[p.lga_uid]
        ? `${t("tipScen")} <b>${adjRisk(p, w).toFixed(2)}</b> · ${t("tipBase")} ${base.toFixed(2)}`
        : `<b>${base.toFixed(2)}</b> (${p.risk_class_t4} at t+4)`;
      tip.innerHTML = `<b>${p.lga_name}</b><br>${t("weekCap")} t+${w}: ${body}`;
    }
    tip.style.left = (e.x + 14) + "px";
    tip.style.top  = (e.y + 14) + "px";
    tip.style.display = "block";
  }).catch(() => { hoverBusy = false; });
}
view.on("pointer-move", onHover);
view.on("pointer-leave", () => { tip.style.display = "none"; highlight(""); });
view.on("click", e => {
  if (!layer) return;
  view.hitTest(e, { include: layer }).then(h => {
    const g = h.results.find(r => r.graphic && r.graphic.layer === layer);
    if (!g) return;
    const p = g.graphic.attributes;
    selectLga(p.lga_uid);
    if (SCEN.active && SP && SP.lgas[p.lga_uid]){
      SCEN.focus = p.lga_uid;
      document.getElementById("focusSel").value = p.lga_uid;
      drawCharts(); updateDelta();
    }
    if (INS.active && SP && SP.lgas[p.lga_uid]){
      INS.focus = p.lga_uid;
      document.getElementById("insFocusSel").value = p.lga_uid;
      drawFIChart(); drawBetaChart();
    }
    showLgaPopup(p, e.mapPoint);
  });
});

// ---- ranking panel ----
function deltaArrow(p, w){
  if (w < 2) return `<span class="d n0">·</span>`;
  const d = (+p["risk_t"+w]) - (+p["risk_t"+(w-1)]);
  if (d > 0.01)  return `<span class="d up" title="+${d.toFixed(2)} vs t+${w-1}">▲</span>`;
  if (d < -0.01) return `<span class="d dn" title="${d.toFixed(2)} vs t+${w-1}">▼</span>`;
  return `<span class="d n0" title="±0.01 vs t+${w-1}">·</span>`;
}
function renderRanking(){
  if (!GJ) return;
  const w = cur();
  document.getElementById("rankTitle").textContent = `${t("topLgas")} — ${t("week")} t+${w}`;
  const rows = GJ.features.map(f => f.properties)
    .sort((a,b) => (+b["risk_t"+w]) - (+a["risk_t"+w]));
  document.getElementById("rankList").innerHTML = rows.map((p,i)=>{
    const v = +p["risk_t"+w];
    return `<div class="rk-row" data-uid="${p.lga_uid}" title="${p.lga_name} — click to zoom">
       <span class="n"><span class="rk-sw" style="background:${riskColor(v)}"></span>${i+1}. ${p.lga_name}</span>
       ${deltaArrow(p, w)}<span class="v">${v.toFixed(2)}</span></div>`;
  }).join("");
  selectLga(SEL_UID);
}
const rankList = document.getElementById("rankList");
rankList.addEventListener("click", e=>{
  const row = e.target.closest(".rk-row");
  if (!row) return;
  zoomTo(row.dataset.uid);
  const p = BYUID[row.dataset.uid];
  if (p) showLgaPopup(p);
});
rankList.addEventListener("mouseover", e=>{
  const row = e.target.closest(".rk-row");
  if (row) highlight(row.dataset.uid);
});
rankList.addEventListener("mouseout", ()=> highlight(""));

// ---- search + reset ----
const searchBox = document.getElementById("searchBox");
searchBox.addEventListener("change", e=>{
  const p = BYNAME[e.target.value.trim().toLowerCase()];
  if (p) zoomTo(p.lga_uid);
});
searchBox.addEventListener("focus", e=> e.target.select());
document.getElementById("resetView").addEventListener("click", resetView);

// ---- admin boundary toggles ----
document.getElementById("chkAdm1").addEventListener("change", e => { if (adm1Layer) adm1Layer.visible = e.target.checked; });
document.getElementById("chkAdm0").addEventListener("change", e => { if (adm0Layer) adm0Layer.visible = e.target.checked; });

// ---- exports ----
function buildCsv(){
  const cols = ["lga_uid","idsr_code","state","lga_name","population",
                "risk_t1","risk_t2","risk_t3","risk_t4","risk_class_t4","run_date"];
  const esc = v => { v = String(v ?? ""); return /[",\n]/.test(v) ? '"'+v.replaceAll('"','""')+'"' : v; };
  const lines = [cols.join(",")];
  GJ.features.forEach(f => lines.push(cols.map(c => esc(f.properties[c])).join(",")));
  return lines.join("\n");
}
function download(name, blob){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 2000);
}
document.getElementById("expCsv").addEventListener("click", ()=>{
  if (GJ) download(`lga_forecast_kano_${GJ.run_date}.csv`,
                   new Blob([buildCsv()], {type:"text/csv"}));
});
document.getElementById("expGeo").addEventListener("click", ()=>{
  if (GJ) download(`lga_forecast_kano_${GJ.run_date}.geojson`,
                   new Blob([JSON.stringify(GJ)], {type:"application/geo+json"}));
});
document.getElementById("expPng").addEventListener("click", ()=>{
  view.takeScreenshot({ format:"png" }).then(s => {
    const a = document.createElement("a");
    a.href = s.dataUrl; a.download = `forecast_map_week_t${cur()}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  });
});

// ---- basemap switcher (layers persist in ArcGIS — no re-adding needed) ----
document.getElementById("baseSel").addEventListener("change", e => {
  const v = e.target.value;
  map.basemap = v === "blank" ? null : v;
  setTimeout(quietBasemap, 1500);
});
function quietBasemap(){   // fade reference (label) layers so Kano stays the focus
  const b = map.basemap;
  if (!b || !b.referenceLayers) return;
  b.referenceLayers.forEach(l => { l.opacity = 0.35; });
}
setTimeout(quietBasemap, 2500);

// ---- Scenario Lab (engine-neutral SEIR code, identical to other builds) ----
function weeklyRatios(b, s){
  const perWeek = Math.round(7 / 0.25);
  const out = [];
  for (let w = 0; w < 4; w++){
    let sb = 0, ss = 0;
    for (let i = w*perWeek; i < (w+1)*perWeek; i++){ sb += b.I[i]; ss += s.I[i]; }
    out.push(sb > 1e-9 ? ss/sb : 1);
  }
  return out;
}
function adjRisk(p, w){
  const r = RATIO[p.lga_uid];
  return Math.min(1, Math.max(0, (+p["risk_t"+w]) * (r ? r[w-1] : 1)));
}
function applyScenarioToMap(){
  if (!layer || !GJ) return;
  const updates = GJ.features.map(f => {
    const p = f.properties;
    if (!RATIO[p.lga_uid]) return null;
    return { attributes: { OBJECTID: OID[p.lga_uid],
      sr1: adjRisk(p,1), sr2: adjRisk(p,2), sr3: adjRisk(p,3), sr4: adjRisk(p,4) } };
  }).filter(Boolean);
  layer.applyEdits({ updateFeatures: updates }).catch(()=>{});
}
function recompute(){
  if (!SP) return;
  const f = SEIR.betaFactor(SCEN);
  document.getElementById("betaOut").textContent = "× " + f.toFixed(2);
  const t0 = performance.now();
  for (const uid in SP.lgas){
    SCENR[uid] = SEIR.simulate(SP.lgas[uid],
      {betaFactor: f, vaccBoost: SCEN.vaccBoost, startDoy: START_DOY});
    RATIO[uid] = weeklyRatios(BASE[uid], SCENR[uid]);
  }
  document.getElementById("perfOut").textContent =
    (performance.now()-t0).toFixed(1) + " ms / 44 LGAs";
  applyScenarioToMap();
  refreshSymbology();
  drawCharts(); updateDelta();
}
function focusSeries(){
  const uids = SCEN.focus === "__total__" ? Object.keys(SP.lgas) : [SCEN.focus];
  const t = BASE[uids[0]].t, n = t.length;
  const Ib = new Array(n).fill(0), Is = new Array(n).fill(0),
        Bb = new Array(n).fill(0), Bs = new Array(n).fill(0);
  let pop = 0;
  uids.forEach(u => {
    const b = BASE[u], s = SCENR[u] || b, w = SP.lgas[u].population;
    pop += w;
    for (let i = 0; i < n; i++){
      Ib[i] += b.I[i]; Is[i] += s.I[i];
      Bb[i] += b.beta[i]*w; Bs[i] += s.beta[i]*w;
    }
  });
  for (let i = 0; i < n; i++){ Bb[i] /= pop; Bs[i] /= pop; }
  return {t, Ib, Is, Bb, Bs};
}
function updateDelta(){
  const uids = SCEN.focus === "__total__" ? Object.keys(SP.lgas) : [SCEN.focus];
  let cb = 0, cs = 0;
  uids.forEach(u => { cb += BASE[u].C.at(-1); cs += (SCENR[u]||BASE[u]).C.at(-1); });
  const d = cb > 0 ? (cs-cb)/cb : 0;
  const el = document.getElementById("deltaOut");
  el.textContent = (d >= 0 ? "+" : "") + (d*100).toFixed(1) + "%";
  el.style.color = Math.abs(d) < 0.005 ? "#00205C" : (d > 0 ? "#8C171E" : "#1B7339");
}
const fmtTick = v => v >= 1000 ? (v/1000).toFixed(1)+"k"
                   : v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
function svgChart(el, t, series, opts){
  const W = +el.getAttribute("width"), H = +el.getAttribute("height");
  const mL = 34, mR = 6, mT = 6, mB = opts.xAxis ? 16 : 6;
  let lo = opts.zero ? 0 : Infinity, hi = -Infinity;
  series.forEach(s => s.y.forEach(v => { if (v < lo) lo = v; if (v > hi) hi = v; }));
  if (hi - lo < 1e-9) hi = lo + 1;
  const pad = (hi - lo) * 0.06; hi += pad; if (!opts.zero) lo -= pad;
  const X = x => mL + (x - t[0]) / (t[t.length-1] - t[0]) * (W - mL - mR);
  const Y = v => H - mB - (v - lo) / (hi - lo) * (H - mT - mB);
  let g = "";
  if (!opts.noBand){
    const w = cur();
    g += `<rect x="${X(7*(w-1)).toFixed(1)}" y="${mT}" width="${(X(7*w)-X(7*(w-1))).toFixed(1)}"
          height="${H-mT-mB}" fill="#009ADE" opacity="0.08"/>`;
  }
  [lo, (lo+hi)/2, hi].forEach(v => {
    g += `<line x1="${mL}" x2="${W-mR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"
          stroke="#E6E7E8"/><text x="${mL-3}" y="${(Y(v)+3).toFixed(1)}" text-anchor="end"
          font-size="9" fill="#828282">${fmtTick(v)}</text>`;
  });
  if (opts.xAxis) [0,7,14,21,28].forEach(d =>
    g += `<text x="${X(d).toFixed(1)}" y="${H-4}" text-anchor="middle" font-size="9"
          fill="#828282">${d === 0 ? "day 0" : d}</text>`);
  series.forEach(s => {
    const p = s.y.map((v,i) => (i ? "L" : "M") + X(t[i]).toFixed(1) + "," + Y(v).toFixed(1)).join("");
    g += `<path d="${p}" fill="none" stroke="${s.color}" stroke-width="${s.width}"
          ${s.dash ? `stroke-dasharray="${s.dash}"` : ""}/>`;
  });
  el.innerHTML = g;
}
function drawCharts(){
  if (!SP || !Object.keys(BASE).length) return;
  const s = focusSeries();
  svgChart(document.getElementById("chartI"), s.t, [
    {y:s.Ib, color:"#828282", dash:"4 3", width:1.4},
    {y:s.Is, color:"#009ADE", width:2}], {zero:true, xAxis:true});
  svgChart(document.getElementById("chartB"), s.t, [
    {y:s.Bb, color:"#828282", dash:"4 3", width:1.2},
    {y:s.Bs, color:"#009ADE", width:1.6}], {zero:false, xAxis:false});
}
function setScenInputs(){
  const set = (id, v, txt) => { document.getElementById(id).value = v;
                                document.getElementById(id+"V").textContent = txt; };
  set("scDust", SCEN.dust, SCEN.dust.toFixed(2));
  set("scTemp", SCEN.temperature, SCEN.temperature.toFixed(2));
  set("scHum",  SCEN.humidity, SCEN.humidity.toFixed(2));
  set("scUrb",  SCEN.urbanization, SCEN.urbanization.toFixed(2));
  set("scVacc", SCEN.vaccBoost, "+" + SCEN.vaccBoost + " pts");
  document.getElementById("scConflict").value = SCEN.conflict;
  document.getElementById("scBorder").checked = SCEN.borderClosed;
}
function clearScenario(){
  Object.assign(SCEN, {dust:0, temperature:0, humidity:0, urbanization:0,
                       vaccBoost:0, conflict:"none", borderClosed:false});
}
function applyPreset(p){
  clearScenario();
  if (p === "dust")     Object.assign(SCEN, {dust:1, humidity:-0.5});
  if (p === "vacc")     SCEN.vaccBoost = 40;
  if (p === "conflict") Object.assign(SCEN, {conflict:"severe", borderClosed:true});
  setScenInputs(); recompute();
}
function setTab(name){
  SCEN.active = name === "scenario";
  INS.active  = name === "insights";
  document.querySelectorAll("#tabs .tab").forEach(b =>
    b.classList.toggle("on", b.dataset.tab === name));
  document.getElementById("ranking").style.display  = name === "forecast" ? "" : "none";
  document.getElementById("scenario").style.display = SCEN.active ? "" : "none";
  document.getElementById("insights").style.display = INS.active ? "" : "none";
  document.getElementById("legScen").style.display  = SCEN.active ? "" : "none";
  document.getElementById("legRisk").style.display  = INS.active ? "none" : "";
  document.getElementById("legIns").style.display   = INS.active ? "" : "none";
  document.getElementById("controls").style.display = INS.active ? "none" : "flex";
  if (SCEN.active) recompute();
  if (INS.active) renderInsights();
  setWeek(cur());
}
function wireScenario(){
  const bind = (id, key, fmt) => {
    const el = document.getElementById(id), out = document.getElementById(id+"V");
    el.addEventListener("input", () => {
      SCEN[key] = +el.value; out.textContent = fmt(+el.value); recompute();
    });
  };
  bind("scDust", "dust",         v => v.toFixed(2));
  bind("scTemp", "temperature",  v => v.toFixed(2));
  bind("scHum",  "humidity",     v => v.toFixed(2));
  bind("scUrb",  "urbanization", v => v.toFixed(2));
  bind("scVacc", "vaccBoost",    v => "+" + v + " pts");
  document.getElementById("scConflict").addEventListener("change",
    e => { SCEN.conflict = e.target.value; recompute(); });
  document.getElementById("scBorder").addEventListener("change",
    e => { SCEN.borderClosed = e.target.checked; recompute(); });
  document.getElementById("focusSel").addEventListener("change",
    e => { SCEN.focus = e.target.value; drawCharts(); updateDelta(); });
  document.getElementById("scReset").addEventListener("click",
    () => { clearScenario(); setScenInputs(); recompute(); });
  document.querySelectorAll(".sc-presets button[data-preset]").forEach(b =>
    b.addEventListener("click", () => applyPreset(b.dataset.preset)));
  document.querySelectorAll("#tabs .tab").forEach(b =>
    b.addEventListener("click", () => setTab(b.dataset.tab)));
}

// ---- Model Insights ----
function domShares(uid){
  return uid === "__total__" ? FI_AVG : (FI[uid] || null);
}
function renderInsLegend(){
  const rows = document.getElementById("legInsRows");
  const title = document.getElementById("legInsTitle");
  if (!INS.domain){
    title.textContent = t("domLegend");
    rows.innerHTML = DOMAINS.map(d =>
      `<div class="lg-row"><span class="lg-sw" style="background:${DOM_COLOR[d]}"></span>
       <span>${domLabel(d)}</span></div>`).join("");
  } else {
    const hi = Math.max(0.05, maxShare(INS.domain));
    title.textContent = `${t("shareLegend")} — ${domLabel(INS.domain)}`;
    rows.innerHTML =
      `<div class="lg-grad" style="background:linear-gradient(to right,#DDEFF9,#045B81)"></div>
       <div class="lg-gradlab"><span>0%</span><span>${(hi*100).toFixed(0)}%</span></div>`;
  }
}
function drawFIChart(){
  const el = document.getElementById("chartFI");
  const sh = domShares(INS.focus);
  if (!sh) return;
  const W = 302, rowH = 29, mL = 108, mR = 34, barH = 13;
  const isLga = INS.focus !== "__total__";
  const order = [...DOMAINS].sort((a,b) => (sh[b]||0) - (sh[a]||0));
  const hi = Math.max(...order.map(d => Math.max(sh[d]||0, FI_AVG[d]||0))) * 1.08;
  const X = v => mL + v / hi * (W - mL - mR);
  let g = "";
  order.forEach((d,i) => {
    const y = 6 + i*rowH, v = sh[d] || 0;
    g += `<text x="${mL-6}" y="${y+barH-3}" text-anchor="end" font-size="10"
          fill="#333">${domLabel(d)}</text>
          <rect x="${mL}" y="${y}" width="${(X(v)-mL).toFixed(1)}" height="${barH}"
          fill="${DOM_COLOR[d]}" opacity="0.85" rx="2"/>
          <text x="${(X(v)+4).toFixed(1)}" y="${y+barH-3}" font-size="10" font-weight="700"
          fill="#00205C">${(v*100).toFixed(0)}%</text>`;
    if (isLga){
      const xa = X(FI_AVG[d] || 0);
      g += `<path d="M${xa.toFixed(1)},${y-2} l4,${barH/2+2} l-4,${barH/2+2} l-4,-${barH/2+2} z"
            fill="none" stroke="#00205C" stroke-width="1.2"/>`;
    }
  });
  el.innerHTML = g;
  const name = isLga ? SP.lgas[INS.focus].lga_name : t("kanoState");
  document.getElementById("fiCap").innerHTML = isLga
    ? `<b>${name}</b> ${t("fiCapShares")}`
    : `<b>${name}</b> — ${t("fiCapAvg")}`;
}
function drawBetaChart(){
  const el = document.getElementById("chartBeta");
  const uids = INS.focus === "__total__" ? Object.keys(SP.lgas) : [INS.focus];
  const ts = BASE[uids[0]].t, n = ts.length;
  const B = new Array(n).fill(0);
  let pop = 0;
  uids.forEach(u => { const w = SP.lgas[u].population; pop += w;
    for (let i = 0; i < n; i++) B[i] += BASE[u].beta[i] * w; });
  for (let i = 0; i < n; i++) B[i] /= pop;
  const series = [{y:B, color:"#009ADE", width:2}];
  if (INS.focus !== "__total__"){
    const SB = new Array(n).fill(0); let sp2 = 0;
    Object.keys(SP.lgas).forEach(u => { const w = SP.lgas[u].population; sp2 += w;
      for (let i = 0; i < n; i++) SB[i] += BASE[u].beta[i] * w; });
    for (let i = 0; i < n; i++) SB[i] /= sp2;
    series.unshift({y:SB, color:"#828282", dash:"4 3", width:1.4});
  }
  svgChart(el, ts, series, {zero:false, xAxis:true, noBand:true});
  if (INS.focus === "__total__"){
    document.getElementById("betaCap").innerHTML =
      `<b>β(t)</b> ${t("betaCapTotal")}`;
  } else {
    const p = SP.lgas[INS.focus];
    document.getElementById("betaCap").innerHTML =
      `<b>β(t)</b> ${p.lga_name} ${t("betaCapLga")} · β₀ ${p.beta0.toFixed(2)},
       amp ${p.amp.toFixed(2)}, peak doy ${p.peak_doy} · R₀ ≈ β₀/γ = ${(p.beta0/p.gamma).toFixed(1)}`;
  }
}
function renderInsights(){
  if (!SP || !FI_AVG) return;
  document.querySelectorAll("#domChips button").forEach(b =>
    b.classList.toggle("on", b.dataset.dom === INS.domain));
  renderInsLegend();
  drawFIChart();
  drawBetaChart();
  refreshSymbology();
}
function wireInsights(){
  const chips = document.getElementById("domChips");
  DOMAINS.forEach(d => chips.insertAdjacentHTML("beforeend",
    `<button class="sm" data-dom="${d}"
     style="border-color:${DOM_COLOR[d]}">${t("domShort_" + d)}</button>`));
  chips.addEventListener("click", e => {
    const b = e.target.closest("button[data-dom]");
    if (!b) return;
    INS.domain = b.dataset.dom;
    renderInsights();
  });
  document.getElementById("insFocusSel").addEventListener("change", e => {
    INS.focus = e.target.value; drawFIChart(); drawBetaChart();
  });
}

// ---- time slider + animation ----
const slider = document.getElementById("weekSlider");
const label  = document.getElementById("weekLabel");
const playBtn = document.getElementById("playBtn");
const cur = () => +slider.value;
let timer = null;

function setWeek(w){
  slider.value = w;
  label.textContent = `${t("forecast")} t+${w}`;
  document.getElementById("legWeek").textContent = `${t("week")} t+${w}`;
  document.querySelectorAll("#ticks span").forEach(s =>
    s.classList.toggle("on", +s.dataset.w === +w));
  refreshSymbology();
  renderRanking();
  if (SCEN.active) drawCharts();
}
function wireControls(){
  slider.addEventListener("input", () => setWeek(cur()));
  document.getElementById("ticks").addEventListener("click", e => {
    if (e.target.dataset.w) setWeek(+e.target.dataset.w);
  });
  playBtn.addEventListener("click", () => {
    if (timer){ clearInterval(timer); timer=null; playBtn.textContent=t("play"); return; }
    playBtn.textContent = t("stop");
    timer = setInterval(() => setWeek(cur() % 4 + 1), 1200);
  });
  setWeek(1);
}
window.onLangChange = () => {
  playBtn.textContent = timer ? t("stop") : t("play");
  setWeek(cur());
  if (SCEN.active) drawCharts();
  if (INS.active) renderInsights();
};

view.when(() => {
  loadData();
  wireControls();
  wireScenario();
  wireInsights();
  initI18n();
});

});
