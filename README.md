# Meningitis Forecasting & Decision Support Platform — mockup

Pilote **Nigeria / Kano State (44 LGAs)** · architecture statique sans backend
(voir `docs/architecture.svg`). **Toutes les valeurs épidémiologiques sont
synthétiques** ; clés, noms et frontières proviennent du WHO AFRO GDB
(update 41526).

## Démos en ligne (GitHub Pages)
| build | URL |
|---|---|
| MapLibre GL | https://abenesit.github.io/meningitis-forecast-mockup/ |
| Mapbox GL JS | https://abenesit.github.io/meningitis-forecast-mockup/mapbox/ |
| ArcGIS Maps SDK | https://abenesit.github.io/meningitis-forecast-mockup/arcgis/ |

## Lancer en local
```bash
python3 -m http.server 8000
```
puis http://localhost:8000 (MapLibre) · http://localhost:8000/mapbox/ ·
http://localhost:8000/arcgis/
(un serveur est nécessaire : `fetch()` ne lit pas les fichiers en `file://`)

## Trois builds de la même app
| build | moteur | fonds de carte | URL |
|---|---|---|---|
| `index.html` | **MapLibre GL** (open-source) | Carto light/streets + Mapbox raster | `/` |
| `mapbox/index.html` | **Mapbox GL JS v3** | mapbox:// natifs (light/streets/satellite) | `/mapbox/` |
| `arcgis/index.html` + `app.js` | **ArcGIS Maps SDK for JS 4.30** | Esri gray/streets/imagery + OSM (sans clé API) | `/arcgis/` |

Tous partagent `data/`, `js/seir.js` et `js/i18n.js` (une seule source de
vérité pour les fixtures, le solveur et les traductions). Fonctionnalités
identiques : 3 onglets, couches limites admin cochables (adm0 pays / adm1
États, dissoutes du GDB par `pipeline/make_admin_boundaries.py`), interface
**EN/FR** commutable (persistée en localStorage).
Spécificités ArcGIS : FeatureLayer client-side + renderers (class-breaks /
unique-value / visual variables), hover/clic via hitTest, mise à jour scénario
par applyEdits ; les couches persistent au changement de fond (pas de
rechargement de style comme en GL).

## Structure
```
index.html                 # app MapLibre (onglets Forecast | Scenario Lab | Model Insights)
mapbox/index.html          # même app portée sur Mapbox GL JS v3 (styles mapbox:// natifs)
arcgis/index.html          # même app portée sur ArcGIS Maps SDK for JS 4.30
arcgis/app.js              #   (FeatureLayer client-side, renderers, hitTest)
js/seir.js                 # solveur SEIR RK4 (dt=0.25 j) — module partagé navigateur/Node
js/i18n.js                 # dictionnaire EN/FR partagé + application statique/dynamique
data/
  lga_forecast_kano.geojson        # choroplèthe risques t+1..t+4 (contrat docs/schema.md)
  feature_importance_kano.json     # SHAP normalisé, 5 domaines par LGA
  seir_params_kano.json            # paramètres SEIR par LGA (β0, σ, γ, amp, peak_doy…)
  adm0_nigeria.geojson             # limite pays (dissoute de ADM0_NAME)
  adm1_nigeria_states.geojson      # limites des 37 États (dissoutes de ADM1_NAME)
pipeline/make_fixtures_v2.py       # générateur fixtures (--state KATSINA, SOKOTO, ...)
pipeline/make_admin_boundaries.py  # génère adm0/adm1 depuis le parquet AFRO GDB (shapely)
pipeline/pqlite.py                 # lecteur Parquet pur Python (aucune dépendance)
pipeline/validate_seir.py          # validation js/seir.js vs scipy solve_ivp (traçabilité)
docs/schema.md             # contrat de données v2
docs/architecture.svg      # architecture 3 couches
docs/design_overview.svg   # wireframe du dashboard
```

## Régénérer les limites administratives
```bash
python pipeline/make_admin_boundaries.py "chemin/vers/AFRO_admin2_update_41526_Nigeria.parquet"
```
Dissout les 774 admin2 sur `ADM0_NAME` (pays) et `ADM1_NAME` (37 États),
simplification ~100 m, sorties dans `data/`. Nécessite `shapely`.

## Validation scientifique du solveur
```bash
python pipeline/validate_seir.py
```
Confronte `js/seir.js` (RK4, dt=0.25 j) à `scipy.integrate.solve_ivp` (RK45,
rtol 1e-9) sur 3 LGAs × 3 scénarios, 28 j — erreur relative max **1.4×10⁻⁷**
(critère <1 % largement tenu). Élément citable dans la section méthodes.
Nécessite `node` sur le PATH et `scipy`.

## Étapes suivantes (feuille de route)
- [x] v0.3 : recherche LGA, risk ranking panel (tri par semaine, clic → zoom),
      export CSV / GeoJSON / PNG
- [x] v0.4 : Scenario Lab — solveur SEIR RK4 en JS (`js/seir.js`), 7 entrées de
      risque (4 sliders climat/urbanisation −1..+1, vaccination +0..40 pts,
      conflit, fermeture frontières), carte scénario risk_t × ratio(I_scén/I_base)
      borné [0,1], chart I(t) baseline vs scénario + courbe β(t), focus État ↔ LGA,
      presets démo, validé contre `scipy.integrate.solve_ivp` (1.4×10⁻⁷ ≪ 1 %).
      ⚠ Coefficients des sliders illustratifs, non calibrés (disclaimer dans l'UI).
- [x] v0.5 : onglet Model Insights — bar chart SHAP 5 domaines (focus LGA avec
      marqueurs ◆ moyenne État, ou agrégat État), carte driver dominant /
      part SHAP par domaine (chips), courbe β(t) LGA vs moyenne État pondérée
      population (β₀, amp, peak doy, R₀≈β₀/γ), tooltip top-3 drivers,
      clic carte → focus. SHAP synthétique (somme=1, fixtures).
- [x] v0.5.1 : revue carto — 5 classes séquentielles (seuils 0.2/0.4/0.6/0.8,
      distribution vérifiée 32/39/18/7/5 %), légende avec indication explicite
      lower→higher + rampe, fond de carte apaisé (Carto light par défaut,
      labels atténués, masque hors-Kano), frontières LGA fines, panneau
      « Top LGAs » intégré à la carte (hover→highlight, clic→zoom+sélection
      persistante+popup, flèches ▲▼ vs semaine précédente), libellé
      « Forecast: week t+N » proéminent.
- [x] v0.5.2 : revue symbologie qualitative — palette drivers color-vision-safe
      (type Tol : bleu/orange/teal/violet/olive, clarté égalisée, saturation
      modérée, plus de paire rouge+vert ; la teinte code l'identité, pas la
      magnitude), légende « Dominant model driver (SHAP) », fond encore apaisé
      (labels 35 %, masque 65 %), clic/hover LGA → décomposition SHAP complète
      (driver dominant nommé + les 5 parts triées, mini-barres colorées) —
      la carte répond « qu'est-ce qui domine ? », le popup « la compétition
      était-elle serrée ? ».
- [x] v0.6 : build Mapbox GL JS v3 (`mapbox/`) — styles mapbox:// natifs
      (light/streets/satellite), mêmes data/solveur partagés.
- [x] v0.7 : build ArcGIS Maps SDK for JS 4.30 (`arcgis/`) — FeatureLayer
      client-side + renderers, hover/clic via hitTest, scénario par applyEdits,
      fonds Esri sans clé API.
- [x] v0.8 : couches limites administratives adm0 (pays) / adm1 (37 États),
      dissoutes du parquet AFRO GDB (`pipeline/make_admin_boundaries.py`,
      shapely, simplification ~100 m), cochables dans les 3 builds, nom de
      l'État au survol (priorité au tooltip LGA dans Kano) ;
      internationalisation EN/FR complète (`js/i18n.js` partagé — panneaux,
      légendes, popups, tooltips, disclaimers OMS).
- [ ] Extension multi-États (TopoJSON + simplification au-delà de ~300 LGAs)
- [ ] Valider les seuils 0.2/0.4/0.6/0.8 avec la convention NCDC/WHO définitive
