#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Fixtures pilotes v2 — Meningitis Forecasting & Decision Support Platform
Source frontières/attributs : AFRO_admin2_update_41526_Nigeria.parquet (WHO AFRO GDB, 774 LGAs)
Clés réelles : lga_uid = ADM2_CODE (WHO) · idsr_code = IDSR_Code (DHIS2)
Valeurs épidémiologiques SYNTHÉTIQUES (seed fixe) — seuls schémas + clés + géométrie font foi.

Usage:  python3 make_fixtures_v2.py --state KANO [--parquet PATH] [--outdir DIR]
        (extensible : --state KATSINA, JIGAWA, SOKOTO, ...)
"""
import sys, os, json, csv, struct, random, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pqlite import read_table

RUN_DATE = "2026-08-17"

def parse_wkb(b):
    p = 0
    bo = b[p]; p += 1
    e = '<' if bo == 1 else '>'
    (gt,) = struct.unpack_from(e+'I', b, p); p += 4
    dim = 3 if (gt & 0x80000000) else 2
    def ring():
        nonlocal p
        (n,) = struct.unpack_from(e+'I', b, p); p += 4
        pts = struct.unpack_from(e + 'd'*(n*dim), b, p); p += 8*n*dim
        return [[round(pts[i*dim], 6), round(pts[i*dim+1], 6)] for i in range(n)]
    def polygon():
        nonlocal p
        (nr,) = struct.unpack_from(e+'I', b, p); p += 4
        return [ring() for _ in range(nr)]
    base = gt & 0xFF
    if base == 3: return {"type": "Polygon", "coordinates": polygon()}
    if base == 6:
        (np_,) = struct.unpack_from(e+'I', b, p); p += 4
        polys = []
        for _ in range(np_):
            p += 5  # inner byte order + type
            polys.append(polygon())
        return {"type": "MultiPolygon", "coordinates": polys}
    raise ValueError(f"geom type {gt}")

def norm(n): return " ".join(n.upper().replace("-", " ").split())

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", default="KANO")
    ap.add_argument("--parquet", default="/mnt/user-data/uploads/AFRO_admin2_update_41526_Nigeria.parquet")
    ap.add_argument("--outdir", default=".")
    a = ap.parse_args()
    random.seed(20260817)

    W = ['ADM1_NAME','ADM2_NAME','ADM2_VIZ_N','ADM2_CODE','IDSR_Code','GUID',
         'CENTER_LON','CENTER_LAT','Shape_Area','geometry']
    cols, total, _ = read_table(a.parquet, W)
    dec = lambda v: v.decode() if isinstance(v, (bytes, bytearray)) else v
    idx = [i for i in range(total) if dec(cols['ADM1_NAME'][i]) == a.state.upper()]
    if not idx:
        states = sorted({dec(x) for x in cols['ADM1_NAME'] if x})
        sys.exit(f"State '{a.state}' introuvable. Disponibles: {states}")
    print(f"{a.state}: {len(idx)} LGAs")

    # Kano metropolitan LGAs (urban risk weighting) — harmless no-op for other states
    URBAN = {"DALA","FAGGE","GWALE","KANO MUNICIPAL","KUMBOTSO","NASSARAWA","TARAUNI","UNGONGO"}

    features, rows = [], []
    fi = {"run_date": RUN_DATE, "model": "synthetic-fixture", "unit": "mean_abs_shap_normalised",
          "categories": ["climate","conflict","vaccination_coverage","epi_history","population_density"],
          "lgas": {}}
    sp = {"run_date": RUN_DATE, "model": "SEIR", "integration_hint": "RK4, dt=0.25d, horizon=28d",
          "seasonal_forcing": "beta(t) = beta0 * (1 + amp * cos(2*pi*(doy - peak_doy)/365))",
          "disclaimer": "Synthetic calibration for mockup only — not epidemiologically validated.",
          "lgas": {}}

    for i in sorted(idx, key=lambda j: dec(cols['ADM2_NAME'][j])):
        name_u  = dec(cols['ADM2_NAME'][i])
        name_v  = dec(cols['ADM2_VIZ_N'][i]) or name_u.title()
        uid     = dec(cols['ADM2_CODE'][i]).strip()
        idsr    = dec(cols['IDSR_Code'][i]).strip()
        urban   = name_u in URBAN
        pop     = int(random.uniform(380_000, 850_000)) if urban else int(random.uniform(120_000, 320_000))
        base    = random.betavariate(2, 6) * (1.5 if urban else 1.0)
        trend   = random.uniform(0.9, 1.25)
        risks   = [round(min(1.0, base * trend**t * random.uniform(0.95, 1.05)), 4) for t in range(1, 5)]
        rclass  = ("very_high" if risks[3] >= .6 else "high" if risks[3] >= .4
                   else "moderate" if risks[3] >= .2 else "low")
        rec = {"lga_uid": uid, "idsr_code": idsr, "state": a.state.upper(),
               "lga_name": name_v, "lga_name_norm": norm(name_u),
               "match_status": "exact",   # clés lues directement de la source autoritaire
               "guid": dec(cols['GUID'][i]),
               "center_lon": round(cols['CENTER_LON'][i], 5),
               "center_lat": round(cols['CENTER_LAT'][i], 5),
               "population": pop,
               "risk_t1": risks[0], "risk_t2": risks[1], "risk_t3": risks[2], "risk_t4": risks[3],
               "risk_class_t4": rclass, "run_date": RUN_DATE}
        rows.append(rec)
        features.append({"type": "Feature",
                         "properties": {k: v for k, v in rec.items() if k != "guid"},
                         "geometry": parse_wkb(bytes(cols['geometry'][i]))})
        raw = [random.uniform(.05, 1.0) for _ in fi["categories"]]
        if urban: raw[4] *= 2.0
        s = sum(raw)
        fi["lgas"][uid] = {c: round(v/s, 4) for c, v in zip(fi["categories"], raw)}
        sp["lgas"][uid] = {"lga_name": name_v, "population": pop,
                           "beta0": round(random.uniform(.28, .55), 3),
                           "sigma": round(1/random.uniform(3, 5), 3),
                           "gamma": round(1/random.uniform(5, 8), 3),
                           "amp": round(random.uniform(.3, .7), 2),
                           "peak_doy": random.randint(60, 105),
                           "E0": random.randint(2, 25), "I0": random.randint(1, 12),
                           "vaccination_coverage": round(random.uniform(.25, .85), 2)}

    st = a.state.lower()
    gj = {"type": "FeatureCollection", "name": f"lga_forecast_{st}",
          "crs_note": "EPSG:4326 (WGS84), WHO AFRO GDB update 41526",
          "run_date": RUN_DATE, "features": features}
    json.dump(gj, open(os.path.join(a.outdir, f"lga_forecast_{st}.geojson"), "w"), separators=(',', ':'))
    with open(os.path.join(a.outdir, f"lga_forecast_attributes_{st}.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    json.dump(fi, open(os.path.join(a.outdir, f"feature_importance_{st}.json"), "w"), indent=1)
    json.dump(sp, open(os.path.join(a.outdir, f"seir_params_{st}.json"), "w"), indent=1)
    print("écrit:", *[f"{p}_{st}.{e}" for p, e in
          [("lga_forecast", "geojson"), ("lga_forecast_attributes", "csv"),
           ("feature_importance", "json"), ("seir_params", "json")]])

if __name__ == "__main__":
    main()
