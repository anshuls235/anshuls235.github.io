"""Bakes the city game's clouds: eight fair-weather cumulus, grown as real volumes and
lit from six sides, so one flat picture can take the sun from any direction.

    python3 scripts/build-clouds.py          (needs numpy, scipy and Pillow)

public/assets/sky/clouds-a.webp   r, g, b: sun from the right, the left, above; alpha: how thick
public/assets/sky/clouds-b.webp   r, g, b: sun from the viewer, from behind, light of the open sky
"""
import sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from scipy.spatial import cKDTree

W, H, D = 384, 288, 256  # one cloud's grid: across, up, deep
PX = 2.0 / W             # the cloud is two units wide
N = 96                   # the noise tile

def worley(cells, seed):
    """Round bumps: 1 at scattered points, falling away between them. Tiles."""
    r = np.random.default_rng(seed)
    g = np.stack(np.meshgrid(*[np.arange(cells)] * 3, indexing="ij"), -1).reshape(-1, 3)
    pts = (g + r.random(g.shape)) / cells
    q = np.stack(np.meshgrid(*[(np.arange(N) + 0.5) / N] * 3, indexing="ij"), -1).reshape(-1, 3)
    d, _ = cKDTree(pts, boxsize=1.0).query(q, workers=1)
    return (1 - np.clip(d * cells * 1.05, 0, 1)).reshape(N, N, N).astype(np.float32)

def grow(v):
    w1, w2, w3, w4 = worley(4, 1), worley(9, 2), worley(18, 3), worley(34, 4)
    rng0 = np.random.default_rng(9)
    soft = gaussian_filter(rng0.standard_normal((N, N, N)).astype(np.float32), 7, mode="wrap")
    soft /= soft.std()
    ys, xs = np.arange(H)[::-1] * PX - 0.16, (np.arange(W) + 0.5) * PX - 1
    zs = (np.arange(D) + 0.5) * PX - D * PX / 2
    Y, X, Z = np.meshgrid(ys, xs, zs, indexing="ij")
    Y, X, Z = [a.astype(np.float32) for a in (Y, X, Z)]
    r = np.random.default_rng(100 + v * 7)
    tall = [0.78, 0.92, 0.6, 1.0, 0.5, 0.84, 0.66, 0.42][v]
    wide = [0.7, 0.64, 0.76, 0.6, 0.78, 0.7, 0.66, 0.74][v]
    # Heaps of air: a broad foot, towers rising where the lift is.
    sdf = np.full(X.shape, 9.0, np.float32)
    def add(cx, cy, cz, rad, squash=1.0):
        nonlocal sdf
        d = np.sqrt((X - cx) ** 2 + ((Y - cy) / squash) ** 2 + (Z - cz) ** 2) - rad
        k = 0.07
        h = np.clip(0.5 + 0.5 * (sdf - d) / k, 0, 1)
        sdf = sdf * (1 - h) + d * h - k * h * (1 - h)
    lean = r.uniform(-0.3, 0.3)
    for i in range(15):
        # Evenly spread along the foot, so the heap holds together, and thickest in the middle.
        u = (i + r.uniform(0.1, 0.9)) / 15 * 2 - 1
        body = np.exp(-((u - lean) / 0.6) ** 2)
        top = tall * body * r.uniform(0.55, 1.0)
        rad = 0.09 + 0.11 * body + r.uniform(0, 0.04)
        z = r.uniform(-0.2, 0.2) * body
        add(u * wide, 0.05 + rad * 0.45, z, rad, 0.85)
        y, x = 0.05 + rad, u * wide
        while y < top:
            rad *= r.uniform(0.8, 0.96)
            x += r.uniform(-0.07, 0.07)
            add(x, y, z + r.uniform(-0.1, 0.1), rad)
            y += rad * r.uniform(0.55, 0.85)
    off = r.random(3) * N
    def tile(t, scale):
        c = [((Y * scale) * N + off[0]), ((X * scale) * N + off[1]), ((Z * scale) * N + off[2])]
        return map_coordinates(t, c, order=1, mode="grid-wrap")
    warp = tile(soft, 0.35)
    sdf -= 0.15 * tile(w1, 0.75) + 0.085 * tile(w2, 0.8) + 0.05 * tile(w3, 0.83) + 0.026 * tile(w4, 0.9) + 0.02 * warp - 0.14
    # The foot is flat where the air starts to condense, and frays a little.
    foot = (Y - 0.02 - 0.03 * warp - 0.07 * tile(w2, 0.9))
    edge = 0.02 + 0.03 * np.clip(0.5 - 0.5 * warp, 0, 1)
    den = np.clip(-sdf / edge, 0, 1) * np.clip(foot / 0.13, 0, 1)
    den *= 0.55 + 0.45 * np.clip(-sdf / 0.12, 0, 1)
    den = den.astype(np.float32)
    S = 46.0 * PX  # how thick the cloud is to light, per cell
    tau = lambda ax, rev: (np.flip(np.cumsum(np.flip(den, ax), ax), ax) if rev else np.cumsum(den, ax)) * S - den * S * 0.5
    # Light scatters many times on its way in: a sharp first term, two softer ones behind it.
    lit = lambda t: 0.58 * np.exp(-t * 0.55) + 0.27 * np.exp(-t * 0.13) + 0.15 * np.exp(-t * 0.03)
    up = tau(0, False)          # y runs top down
    left, right = tau(1, False), tau(1, True)
    front, back = tau(2, True), tau(2, False)
    # The open sky: from above and from the sides, seldom from below.
    near = gaussian_filter(den, 9) * 1.0
    sky = (0.6 * np.exp(-up * 0.18) + 0.1 * (np.exp(-left * 0.2) + np.exp(-right * 0.2) + np.exp(-front * 0.2) + np.exp(-back * 0.2))) * (1 - 0.45 * np.clip(near, 0, 1))
    see = np.exp(-front) * (1 - np.exp(-den * S * 1.0))
    a = see.sum(2)
    look = lambda f: (f * see).sum(2) / np.maximum(a, 1e-4)
    # Crevices between billows stay darker than the billows' faces.
    crease = 1 - 0.5 * np.clip(gaussian_filter(den, 3) - 0.35, 0, 1)
    sides = [look(lit(t) * crease) for t in (right, left, up, front, back)] + [look(sky)]
    # Colour carries on past the edge, so scaling the picture down leaves no dark rim.
    solid = a > 0.04
    idx = distance_transform_edt(~solid, return_distances=False, return_indices=True)
    sides = [s[tuple(idx)] for s in sides]
    m = np.clip(a, 0, 1)
    print(v, "edge alpha", m[0].max(), m[-1].max(), m[:, 0].max(), m[:, -1].max(), [round(float(s[solid].mean()), 2) for s in sides], flush=True)
    return np.stack(sides[:3] + [m], -1), np.stack(sides[3:], -1)

def main(out):
    with Pool(4) as pool:
        done = pool.map(grow, range(8), chunksize=1)
    sheet = lambda k: np.concatenate([np.concatenate([d[k] for d in done[i:i + 4]], 1) for i in (0, 4)])
    im = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(im(sheet(0)), "RGBA").save(f"{out}/clouds-a.webp", quality=84, alpha_quality=70, method=6)
    Image.fromarray(im(sheet(1)), "RGB").save(f"{out}/clouds-b.webp", quality=84, method=6)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "public/assets/sky")
