"""Bakes each city's ground height from the Copernicus GLO-30 elevation model.

GLO-30 is a surface model: it includes buildings and trees. Buildings are already
in the game, so they are taken back out with a wide morphological opening (a
minimum then a maximum filter) before smoothing, leaving the land itself.

Usage: python3 scripts/build-ground.py <dem-dir> dubai delhi bengaluru
Writes public/assets/sky/<id>/ground.bin (int16 decimetres above the city's base,
row-major, north row first) and ground.json, which says where the grid sits.
Tiles: https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N25_00_E055_00_DEM/...tif
"""
import json, math, sys, os
import numpy as np
import tifffile
from scipy import ndimage

dem_dir, cities = sys.argv[1], sys.argv[2:]
CELL = 120.0       # metres per stored sample
FINE = 30.0        # working grid, about the model's own spacing
OPEN = 510.0       # removes anything narrower than this: buildings, malls, terminals
SMOOTH = 150.0     # gaussian sigma after the opening
MARGIN = 2500.0    # past the map's edge, so tiles at the rim have ground to sample

cache = {}
def tile(lat, lon):
    key = (lat, lon)
    if key not in cache:
        ns = f"N{lat:02d}" if lat >= 0 else f"S{-lat:02d}"
        ew = f"E{lon:03d}" if lon >= 0 else f"W{-lon:03d}"
        path = os.path.join(dem_dir, f"Copernicus_DSM_COG_10_{ns}_00_{ew}_00_DEM.tif")
        cache[key] = tifffile.imread(path).astype(np.float32) if os.path.exists(path) else None
    return cache[key]

def sample(lat, lon):
    """Bilinear height at arrays of lat/lon (degrees); sea and missing tiles are 0."""
    out = np.zeros(lat.shape, np.float32)
    ilat, ilon = np.floor(lat).astype(int), np.floor(lon).astype(int)
    for la, lo in set(zip(ilat.ravel().tolist(), ilon.ravel().tolist())):
        a = tile(la, lo)
        m = (ilat == la) & (ilon == lo)
        if a is None:
            continue
        rows, cols = a.shape
        # Pixel centres: row 0 is the tile's north edge.
        fy = (la + 1 - lat[m]) * rows - 0.5
        fx = (lon[m] - lo) * cols - 0.5
        y0 = np.clip(np.floor(fy).astype(int), 0, rows - 2)
        x0 = np.clip(np.floor(fx).astype(int), 0, cols - 2)
        ty = np.clip(fy - y0, 0, 1)
        tx = np.clip(fx - x0, 0, 1)
        v = (a[y0, x0] * (1 - tx) * (1 - ty) + a[y0, x0 + 1] * tx * (1 - ty)
             + a[y0 + 1, x0] * (1 - tx) * ty + a[y0 + 1, x0 + 1] * tx * ty)
        out[m] = v
    return np.maximum(out, 0)

for cid in cities:
    ipath = f"public/assets/sky/{cid}/index.json"
    index = json.load(open(ipath))
    lat0, lon0 = index["origin"]
    hx, hz = index["half"]
    ex, ez = hx + MARGIN, hz + MARGIN
    k = math.cos(math.radians(lat0)) * 111320.0
    # Fine grid in the game's own frame: x east, z south.
    nx, nz = int(2 * ex / FINE) + 1, int(2 * ez / FINE) + 1
    xs = -ex + np.arange(nx) * FINE
    zs = -ez + np.arange(nz) * FINE
    X, Z = np.meshgrid(xs, zs)
    h = sample(lat0 - Z / 110540.0, lon0 + X / k)
    w = int(round(OPEN / FINE)) | 1
    land = ndimage.grey_opening(h, size=(w, w))
    land = ndimage.gaussian_filter(land, SMOOTH / FINE)
    # Store on the coarse grid.
    step = int(round(CELL / FINE))
    coarse = land[::step, ::step]
    base = 0.0 if cid == "dubai" else float(np.percentile(coarse, 1))
    rel = np.clip(coarse - base, 0, None)
    dm = np.round(rel * 10).astype("<i2")
    os.makedirs(os.path.dirname(ipath), exist_ok=True)
    dm.tofile(f"public/assets/sky/{cid}/ground.bin")
    meta = {
        "cell": CELL, "cols": int(dm.shape[1]), "rows": int(dm.shape[0]),
        "x0": float(-ex), "z0": float(-ez), "base": round(base, 1), "max": round(float(rel.max()), 1),
        "source": "Copernicus GLO-30 DEM (ESA), buildings filtered out",
    }
    json.dump(meta, open(f"public/assets/sky/{cid}/ground.json", "w"), indent=1)
    print(cid, dm.shape, f"base {base:.0f} m, relief {rel.max():.0f} m, p50 {np.median(rel):.0f} m, {dm.nbytes // 1024} KB")
