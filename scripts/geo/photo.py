#!/usr/bin/env python3
"""The aerial photo as the colour of the ground and the roofs, without the light of the day it was taken.

    python scripts/geo/photo.py <geo dir> public/data/app [only i j]

The photo was flown on one clear spring morning. Its shadows would fight with the app's own sun, clouds and
lamps, so they are taken out: the scanned heights say where the shadow of that hour fell and how each roof
leaned to the sun, and what is left is the colour of the surface itself. Writes a/<i>_<j>.webp and b/<i>_<j>.avif
(320 m tiles at 50 and 25 cm with a rim of 4 m) and, in the geo dir, base.png and region.png, from which scripts/ride/model.py makes
the pictures of the whole city and the region.
Photo: GeoDanmark, heights: Klimadatastyrelsen, both free with credit.
"""
import math, os, sys
import cv2
import numpy as np

GEO, OUT = sys.argv[1], sys.argv[2]; os.makedirs(f"{OUT}/a", exist_ok=True)
X0, Z0, W, H, T, I0, I1, J0, J1 = -3200, -3840, 6400, 7360, 320, -10, 9, -12, 10
AZ, ALT = math.radians(161), math.radians(37)  # where the sun stood, found by laying computed shadows over the photo
D = np.load(f"{GEO}/ndsm.npy").astype(np.float32) / 5
HOUSE = np.load(f"{GEO}/house.npy") > 0  # bare trees in spring let the sun through: only buildings cast the shadows taken out here
SUN = np.array([math.sin(AZ) * math.cos(ALT), math.sin(ALT), -math.cos(AZ) * math.cos(ALT)])
# The picture was printed with contrast: asphalt in shade is 7 to 17 times darker than in sun, which no sky allows.
SOFT = 1 / 1.5
# How much brighter sun and sky together are than sky alone (blue, green, red), measured on 570,000 m2 of sunlit and 200,000 m2 of shaded street.
GAIN = np.float32([3.73, 4.7, 5.3])
lin = np.where(np.arange(256) <= 10.31, np.arange(256) / 255 / 12.92, ((np.arange(256) / 255 + .055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda v: (np.where(v <= .0031308, v * 12.92, 1.055 * np.power(np.maximum(v, 1e-6), 1 / 2.4) - .055) * 255).clip(0, 255)


def shade(d):
    """0..1: how much of the sun is hidden at each square metre."""
    t = math.tan(ALT); ux, uz = math.sin(AZ), -math.cos(AZ); h, w = d.shape; best = np.zeros_like(d); s = 1.0
    while s < 150:
        best = np.maximum(best, cv2.warpAffine(d, np.float32([[1, 0, ux * s], [0, 1, uz * s]]), (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP) - s * t); s += 1.0 if s < 24 else 2.0
    return np.clip((best - d - .3) / .9, 0, 1)


def guided(g, p, r, eps):
    """He's guided filter: p follows the edges of g."""
    b = lambda v: cv2.blur(v, (2 * r + 1, 2 * r + 1)); mg, mp = b(g), b(p); a = (b(g * p) - mg * mp) / (b(g * g) - mg * mg + eps); return b(a) * g + b(mp - a * mg)


def flat(bgr, d, sh, q=2):
    """The surface's own colour, linear. bgr at 25 cm (q 2) or 50 cm (q 1), heights and shade at 1 m over the same ground."""
    h, w = bgr.shape[:2]; c = lin[bgr] ** SOFT * .40; up = lambda v: cv2.resize(v, (w, h), interpolation=cv2.INTER_CUBIC); own = np.float32([.15, .6, .25]); l = np.log(c @ own + .004)
    m = up(sh); m = np.clip(guided(l, m, 4 * q, .01) * 1.2 - .08, 0, 1)
    # A dark thing in full sun is dark, not shaded; a bright thing the scan puts in shade is not.
    n = 60 * q + 1; here = np.exp(cv2.blur(l, (n, n))); y = np.exp(cv2.GaussianBlur(l, (0, 0), .8 * q)); m *= np.clip((here * 1.9 - y) / (here * .8), 0, 1)
    # How a roof leans to the sun, told from its own inside: at the eaves the scan sees the drop, not the roof.
    e = cv2.medianBlur(d, 3); k3 = np.ones((3, 3)); edge = ((cv2.dilate(e, k3) - cv2.erode(e, k3)) > 3.2).astype(np.float32); b = cv2.GaussianBlur(e, (0, 0), 1.0)
    gx, gz = cv2.Sobel(b, cv2.CV_32F, 1, 0, scale=.125), cv2.Sobel(b, cv2.CV_32F, 0, 1, scale=.125); roof = np.clip((b - 2.5) / 2, 0, 1); ok = (1 - cv2.dilate(edge, k3)) * roof
    lean = np.clip((-gx * SUN[0] + SUN[1] - gz * SUN[2]) / np.sqrt(1 + gx * gx + gz * gz) / SUN[1], .35, 1.5) - 1
    lean = cv2.GaussianBlur(lean * ok, (0, 0), 1.6) / (cv2.GaussianBlur(ok, (0, 0), 1.6) + .12); lean = up(lean * cv2.GaussianBlur(roof, (0, 0), .7)) + 1
    full = 1 + (1 / GAIN - 1)[None, None]  # sky alone, as a share of sky and sun
    m = cv2.GaussianBlur(m, (0, 0), .6 * q); lit = full + (1 - full) * (lean * (1 - m))[:, :, None]; o = c / np.maximum(lit, .12); y = np.maximum(o @ own, 1e-4)
    k = 1 / np.power(1 + (y / (.21 * m + 4 * (1 - m))) ** 4, .25)  # bushes and walls that were bright in the shade already: eased, not cut
    g = 1 + (o / y[:, :, None] - 1) * (1 - .45 * cv2.GaussianBlur(m, (0, 0), 1.2 * q)[:, :, None])  # colour in deep shade is mostly the print's
    return g * (y * k)[:, :, None]


def finish(c, sat=1.2):
    """Spring haze taken off, and grey asphalt made grey: the print leans to cyan."""
    c = np.maximum(c - np.float32([.010, .006, .003]), 0) * np.float32([.945, .968, 1.075]); l = (c @ np.float32([.15, .6, .25]))[:, :, None]; c = l + (c - l) * sat; c = c * np.power(np.maximum(l, .01) / .17, .34)  # a little of the print's contrast back, now that the shade is out
    return c / (1 + np.maximum(l - .30, 0) * .9)  # white roofs and gravel keep their drawing


def tile(i, j, rim=60):
    """A tile at 25 cm with a wide rim, for filters that look around; heights and shade under it."""
    n = 4 * (T + 2 * rim); a = np.zeros((n, n, 3), np.uint8); a[:] = 60
    for q in range(j - 1, j + 2):
        for p in range(i - 1, i + 2):
            im = cv2.imread(f"{GEO}/photo/{p}_{q}.jpg")
            if im is None: continue
            x, y = ((p - i) * T + rim) * 4, ((q - j) * T + rim) * 4; x0, y0, x1, y1 = max(0, x), max(0, y), min(n, x + 1280), min(n, y + 1280); a[y0:y1, x0:x1] = im[y0 - y:y1 - y, x0 - x:x1 - x]
    c, r = i * T - X0 - rim, j * T - Z0 - rim; m = T + 2 * rim; d, s = np.zeros((m, m), np.float32), np.zeros((m, m), np.float32)
    x0, y0, x1, y1 = max(0, c), max(0, r), min(W, c + m), min(H, r + m); d[y0 - r:y1 - r, x0 - c:x1 - c] = D[y0:y1, x0:x1]; s[y0 - r:y1 - r, x0 - c:x1 - c] = SH[y0:y1, x0:x1]
    return a, d, s


def make(ij):
    """Writes b/ (25 cm) and a/ (50 cm) and gives back the tile at 1 m."""
    i, j = ij; a, d, s = tile(i, j); c = finish(flat(a, d, s)); k = 4 * 60; own = c[k - 16:k + 1296, k - 16:k + 1296]
    cv2.imwrite(f"{OUT}/b/{i}_{j}.avif", srgb(own).round().astype(np.uint8), [cv2.IMWRITE_AVIF_QUALITY, 47, cv2.IMWRITE_AVIF_SPEED, 6])
    cv2.imwrite(f"{OUT}/a/{i}_{j}.webp", srgb(cv2.resize(own, (656, 656), interpolation=cv2.INTER_AREA)).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 70])
    return i, j, srgb(cv2.resize(c[k:k + 1280, k:k + 1280], (T, T), interpolation=cv2.INTER_AREA)).round().astype(np.uint8), os.path.getsize(f"{OUT}/a/{i}_{j}.webp"), os.path.getsize(f"{OUT}/b/{i}_{j}.avif")


if __name__ == "__main__":
    from multiprocessing import Pool
    only = [tuple(map(int, q.split(","))) for q in sys.argv[3:]]; todo = only or [(i, j) for j in range(J0, J1 + 1) for i in range(I0, I1 + 1)]; os.makedirs(f"{OUT}/b", exist_ok=True); cv2.setNumThreads(1)
    SH = shade(np.where(HOUSE, D, 0)); print("shade", round(float((SH > .5).mean()), 3)); base = np.zeros((H, W, 3), np.uint8); na = nb = 0
    with Pool(os.cpu_count()) as pool:
        for i, j, one, sa, sb in pool.imap_unordered(make, todo): y, x = (j - J0) * T, (i - I0) * T; base[y:y + T, x:x + T] = one; na += sa; nb += sb
    print(len(todo), "tiles", round(na / 1e6, 1), "MB at 50 cm,", round(nb / 1e6, 1), "MB at 25 cm")
    if not only:
        cv2.imwrite(f"{GEO}/base.png", base)
        # The region is too coarse for shadows; its light is matched to the city's where the two overlap. White is where nobody flew: open sea.
        a = np.vstack([np.hstack([cv2.imread(f"{GEO}/wide_{p}_{q}.jpg") for p in (0, 1)]) for q in (0, 1)]); X, Z, P = -14749.87, -15696.12, 8.0; none = cv2.dilate((a.min(2) > 251).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        c = lin[a] ** SOFT * .40; u, v = int((X0 - X) / P), int((Z0 - Z) / P); w, h = int(W / P), int(H / P); ref = lin[cv2.resize(base, (w, h), interpolation=cv2.INTER_AREA)]; own = c[v:v + h, u:u + w]
        dry = cv2.resize(HOUSE.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA); near = cv2.blur(dry, (15, 15)) > .12
        g = np.median(ref[near], 0) / np.median(own[near], 0); print("region light", g.round(2)); c = c * g; l = (c @ np.float32([.15, .6, .25]))[:, :, None]; c = l + (c - l) * 1.05; c[none] = lin[70]
        cv2.imwrite(f"{GEO}/region.png", srgb(c).round().astype(np.uint8))
