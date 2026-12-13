"""Builds the OpenStreetMap input for scripts/build-cities.ts from a downloaded .pbf file, offline,
instead of asking the Overpass API (scripts/fetch-osm.ts) for hundreds of areas.
Data © OpenStreetMap contributors, ODbL.

It writes what build-cities.ts reads, for one city:
  tmp/osm/<city>.cells.json        listing tmp/osm/cells/<city>_geo_N.json
  tmp/osm/<city>-parts.cells.json  listing tmp/osm/cells/<city>-parts_geo_N.json (building:part)
  tmp/osm/<city>-boundary.json     admin areas (level 4 to 9) around the city centre
Each chunk is {"elements": [...]} in the shape of Overpass "out tags geom", at most 40,000
elements, so no file comes near Node's string limit. The tags kept match fetch-osm.ts.

Needs: brew install osmium-tool; pip install osmium (in a venv).
Region files: Geofabrik (asia/gcc-states, asia/india/northern-zone) or openstreetmap.fr
(asia/india/karnataka), in tmp/pbf/. Cut each city's box first, keeping whole ways and boundaries:

  osmium extract -O -b W,S,E,N -s smart -S types=multipolygon,boundary \
    -o tmp/pbf/<city>.osm.pbf tmp/pbf/<region>.osm.pbf
  python scripts/pbf2cells.py tmp/pbf/<city>.osm.pbf tmp/osm <city> S W N E CENTRE_LAT CENTRE_LON

Boxes and centres (as in fetch-osm.ts):
  dubai      24.96 54.98 25.31 55.44   25.2048 55.2708   (gcc-states)
  bengaluru  12.82 77.45 13.15 77.8    12.9716 77.5946   (karnataka)
  delhi      28.4  76.83 28.89 77.35   28.6139 77.209    (northern-zone)
Then: node --max-old-space-size=8192 --import tsx scripts/build-cities.ts tmp/osm
"""
import json, os, re, sys
import osmium

pbf, outdir, city = sys.argv[1], sys.argv[2], sys.argv[3]
S, W, N, E, CLAT, CLON = map(float, sys.argv[4:10])
bounds = [S, W, N, E]

HW = re.compile(r"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|residential|unclassified)$")
RW = re.compile(r"^(rail|subway|light_rail|monorail)$")
NAT_W = re.compile(r"^(water|coastline|beach|sand|wood|scrub|grassland)$")
LEI_W = re.compile(r"^(park|garden|golf_course|pitch|nature_reserve|stadium)$")
LEI_R = re.compile(r"^(park|garden|golf_course|nature_reserve)$")
LU_W = re.compile(r"^(forest|grass|meadow|recreation_ground|park|greenfield|cemetery)$")
LU_R = re.compile(r"^(forest|grass|meadow|recreation_ground|park)$")
ADM = re.compile(r"^[4-9]$")


def m(t, k, rx):
    v = t.get(k)
    return v is not None and rx.match(v) is not None


def way_main(t):
    return ("building" in t or m(t, "highway", HW) or m(t, "railway", RW) or m(t, "natural", NAT_W)
            or t.get("waterway") == "riverbank" or m(t, "leisure", LEI_W) or m(t, "landuse", LU_W))


def rel_main(t):
    return ("building" in t or t.get("natural") == "water" or t.get("waterway") == "riverbank"
            or m(t, "leisure", LEI_R) or m(t, "landuse", LU_R))


def rel_bound(t):
    return t.get("boundary") == "administrative" and m(t, "admin_level", ADM)


def in_box(lat, lon):
    return S <= lat <= N and W <= lon <= E


class Rels(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.rels = {"main": [], "parts": [], "bound": []}
        self.need = set()

    def relation(self, r):
        t = dict(r.tags)
        kinds = [k for k, ok in (("main", rel_main(t)), ("parts", "building:part" in t), ("bound", rel_bound(t))) if ok]
        if not kinds:
            return
        mem = [(x.type, x.ref, x.role) for x in r.members]
        for k in kinds:
            self.rels[k].append({"id": r.id, "tags": t, "members": mem})
        self.need.update(ref for typ, ref, _ in mem if typ == "w")


class Ways(osmium.SimpleHandler):
    def __init__(self, need):
        super().__init__()
        self.need = need
        self.geom = {}
        self.main, self.parts = [], []

    def way(self, w):
        t = dict(w.tags)
        isMain, isPart, isMem = way_main(t), "building:part" in t, w.id in self.need
        if not (isMain or isPart or isMem):
            return
        try:
            g = [{"lat": round(n.lat, 7), "lon": round(n.lon, 7)} for n in w.nodes]
        except osmium.InvalidLocationError:
            g = [{"lat": round(n.lat, 7), "lon": round(n.lon, 7)} for n in w.nodes if n.location.valid()]
        if len(g) < 2:
            return
        if isMem:
            self.geom[w.id] = g
        # Overpass's bbox query returns ways that touch the box.
        if (isMain or isPart) and any(in_box(p["lat"], p["lon"]) for p in g):
            el = {"type": "way", "id": w.id, "tags": t, "geometry": g}
            (self.main if isMain else self.parts).append(el)
            if isMain and isPart:
                self.parts.append(el)


rh = Rels()
rh.apply_file(pbf)
wh = Ways(rh.need)
wh.apply_file(pbf, locations=True, idx="flex_mem")


def rel_el(r, need_box=True):
    mem = []
    touches = False
    for typ, ref, role in r["members"]:
        if typ != "w":
            continue
        g = wh.geom.get(ref)
        mem.append({"type": "way", "ref": ref, "role": role, **({"geometry": g} if g else {})})
        if g and not touches and any(in_box(p["lat"], p["lon"]) for p in g):
            touches = True
    if need_box and not touches:
        return None
    return {"type": "relation", "id": r["id"], "tags": r["tags"], "members": mem}


def write(kind, ways, rels):
    import glob
    els = ways + [e for e in (rel_el(r) for r in rels) if e]
    suffix = "-parts" if kind == "parts" else ""
    celldir = os.path.join(outdir, "cells")
    os.makedirs(celldir, exist_ok=True)
    for old in glob.glob(os.path.join(celldir, f"{city}{suffix}_geo_*.json")):
        os.remove(old)
    single = os.path.join(outdir, f"{city}{suffix}.json")
    if os.path.exists(single):
        os.remove(single)  # the cell list is what the build reads; no stale single file
    cells, biggest, chunk = [], 0, 40000
    for i in range(0, max(len(els), 1), chunk):
        rel = f"cells/{city}{suffix}_geo_{i // chunk}.json"
        path = os.path.join(outdir, rel)
        with open(path, "w") as f:
            json.dump({"elements": els[i:i + chunk]}, f, separators=(",", ":"))
        biggest = max(biggest, os.path.getsize(path))
        cells.append(rel)
    if biggest > 150e6:
        raise SystemExit(f"{city}{suffix}: a chunk is {biggest / 1e6:.0f} MB, over 150 MB")
    with open(os.path.join(outdir, f"{city}{suffix}.cells.json"), "w") as f:
        json.dump({"bounds": bounds, "cells": cells}, f)
    print(f"{city}{suffix}: {len(els)} elements in {len(cells)} chunks (largest {biggest / 1e6:.0f} MB)")


write("main", wh.main, rh.rels["main"])
write("parts", wh.parts, rh.rels["parts"])

bpath = os.path.join(outdir, f"{city}-boundary.json")
if True:
    out = []
    for r in rh.rels["bound"]:
        el = rel_el(r, need_box=False)
        pts = [p for mm in el["members"] if mm["role"] == "outer" for p in mm.get("geometry", [])]
        if pts and min(p["lat"] for p in pts) <= CLAT <= max(p["lat"] for p in pts) \
                and min(p["lon"] for p in pts) <= CLON <= max(p["lon"] for p in pts):
            out.append(el)
    with open(bpath, "w") as f:
        json.dump({"elements": out}, f, separators=(",", ":"))
    print(f"{city}: {len(out)} boundaries around the centre ({', '.join(e['tags'].get('name', '?') for e in out)})")
