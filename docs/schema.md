# Contrat de données v2 — mockup Meningitis Forecasting Platform
## Pilote : Nigeria / Kano (44 LGAs) · run_date 2026-08-17

**Source frontières & clés** : `AFRO_admin2_update_41526_Nigeria.parquet`
(WHO AFRO GDB, 774 LGAs, 37 États incl. FCT, WGS84/EPSG:4326).
**Valeurs épidémiologiques SYNTHÉTIQUES** (seed fixe 20260817) — les clés,
noms et géométries sont réels et autoritaires ; les risques, SHAP et
paramètres SEIR ne le sont pas.

## Clés (résolu depuis la source — plus de placeholder)
| clé | source | rôle |
|---|---|---|
| `lga_uid` | `ADM2_CODE` (ex. `NG001020001000000000`) | **clé primaire** de tous les artefacts |
| `idsr_code` | `IDSR_Code` (UID DHIS2, ex. `sobxmYgelR2`) | jointure future avec la surveillance IDSR/DHIS2 |
| `guid` | `GUID` ESRI | traçabilité GDB (CSV uniquement) |

`ADM2_PCODE` est **vide** dans ce fichier — ne pas l'utiliser.
`match_status = exact` partout : clés lues directement de la source, pas de fuzzy.

## Divergences orthographiques constatées (source > usage courant)
| usage courant | AFRO GDB (`ADM2_NAME`) |
|---|---|
| Garun Mallam | **GARUM MALLAM** |
| Nasarawa | **NASSARAWA** |
| Ungogo | **UNGONGO** |
La source fait foi ; `ADM2_VIZ_N` fournit la casse d'affichage.

## Artefacts (préfixés par État : `*_kano.*`)
1. **`lga_forecast_kano.geojson`** (~130 kB) — FeatureCollection, géométrie
   décodée du WKB, propriétés : clés + `state`, `lga_name`, `lga_name_norm`,
   `center_lon/lat`, `population`, `risk_t1…t4` (0–1), `risk_class_t4`
   (low/moderate/high/very_high, seuils 0.2/0.4/0.6), `run_date`.
   C'est l'artefact que MapLibre consomme directement.
2. **`lga_forecast_attributes_kano.csv`** — même table à plat (jointures
   ArcGIS Pro / QA tabulaire).
3. **`feature_importance_kano.json`** — SHAP normalisé (somme=1) par `lga_uid`,
   5 catégories : climate, conflict, vaccination_coverage, epi_history,
   population_density.
4. **`seir_params_kano.json`** — par `lga_uid` : `beta0` (/j), `sigma`
   (1/incubation 3–5 j), `gamma` (1/durée infectieuse 5–8 j), `amp` +
   `peak_doy` (forçage harmattan), `E0`, `I0`, `vaccination_coverage`.
   `beta(t) = beta0 * (1 + amp*cos(2π(doy−peak_doy)/365))`.

## Générateur
`make_fixtures_v2.py --state KATSINA` (ou JIGAWA, SOKOTO, ZAMFARA, YOBE,
BORNO…) — noms d'États en MAJUSCULES tels que dans `ADM1_NAME`.
Dépend de `pqlite.py` (lecteur Parquet pur Python : thrift compact + snappy,
aucune dépendance externe — utile dans les environnements sans pyarrow).

## QA intégrée au run (reproduire avant tout usage)
- 44 features, `lga_uid` et `idsr_code` uniques, alignement des clés entre
  les 3 artefacts, sommes SHAP = 1, bbox ∈ [7.69–9.37 ; 10.55–12.60].
- Contrôle visuel : géométries rendues en choroplèthe (voir `kano_qa_map.png`).

## Reste à faire avant l'étape 2 (carte MapLibre)
- Décision seuils de classes (0.2/0.4/0.6 arbitraires — convention NCDC/WHO ?).
- Simplification TopoJSON si extension multi-États (>300 LGAs).
- Disclaimer frontalier WHO obligatoire sur tout rendu carte.
