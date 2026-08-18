#!/usr/bin/env python3
"""Build admin-boundary overlays from the WHO AFRO GDB admin2 parquet.

- adm0_nigeria.geojson         : country outline  (dissolve on ADM0_NAME)
- adm1_nigeria_states.geojson  : state boundaries (dissolve on ADM1_NAME)

Geometries are unioned with shapely, lightly simplified (~100 m) and
coordinate-rounded for web display as line overlays.

Usage: python pipeline/make_admin_boundaries.py [path/to/parquet]
Requires: shapely (pip install --user shapely); pqlite.py does the parquet I/O.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from pqlite import read_table

from shapely import wkb as shapely_wkb
from shapely.ops import unary_union
from shapely.geometry import mapping

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PARQUET = (ROOT.parents[1] / "AFRO_admin2_update_41526_Nigeria"
                   / "AFRO_admin2_update_41526_Nigeria.parquet")
SIMPLIFY_TOL = 0.001   # ° ≈ 100 m — invisible at national zoom, keeps files small
PRECISION = 5          # coordinate decimals


def rounded(geom):
    def rec(c):
        if isinstance(c, (list, tuple)):
            if c and isinstance(c[0], float):
                return [round(v, PRECISION) for v in c]
            return [rec(x) for x in c]
        return c
    gj = mapping(geom)
    return {"type": gj["type"], "coordinates": rec(gj["coordinates"])}


def main():
    parquet = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PARQUET
    print(f"reading {parquet}")
    cols, total, _ = read_table(str(parquet), ["ADM0_NAME", "ADM1_NAME", "geometry"])
    print(f"{total} admin2 features")

    def dec(v):       # parquet strings arrive as bytes — decode them
        return v.decode("utf-8") if isinstance(v, (bytes, bytearray)) else str(v)
    by_state = {}
    for i in range(total):
        g = shapely_wkb.loads(bytes(cols["geometry"][i]))
        by_state.setdefault(dec(cols["ADM1_NAME"][i]), []).append(g)
    adm0_name = dec(cols["ADM0_NAME"][0])

    states = []
    for name in sorted(by_state):
        u = unary_union(by_state[name]).simplify(SIMPLIFY_TOL, preserve_topology=True)
        states.append({"type": "Feature", "properties": {"adm1_name": name},
                       "geometry": rounded(u)})
        print(f"  {name}: {len(by_state[name])} LGAs")

    country = unary_union([g for gs in by_state.values() for g in gs]) \
        .simplify(SIMPLIFY_TOL, preserve_topology=True)

    out1 = ROOT / "data" / "adm1_nigeria_states.geojson"
    out0 = ROOT / "data" / "adm0_nigeria.geojson"
    out1.write_text(json.dumps({
        "type": "FeatureCollection",
        "source": "WHO AFRO GDB (update 41526), dissolved on ADM1_NAME",
        "features": states}, separators=(",", ":")), encoding="utf-8")
    out0.write_text(json.dumps({
        "type": "FeatureCollection",
        "source": "WHO AFRO GDB (update 41526), dissolved on ADM0_NAME",
        "features": [{"type": "Feature", "properties": {"adm0_name": adm0_name},
                      "geometry": rounded(country)}]}, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {out1.name} ({out1.stat().st_size//1024} kB, {len(states)} states)")
    print(f"wrote {out0.name} ({out0.stat().st_size//1024} kB, {adm0_name})")


if __name__ == "__main__":
    main()
