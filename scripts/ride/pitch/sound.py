# scripts/ride/pitch/sound.py
# The film's sound, made from scratch: wind, tyres, a freewheel, small interface ticks and a bicycle bell.
import sys, wave, numpy as np
from scipy.signal import butter, sosfilt
SR, T, O = 48000, 78.0, 6.0; n = int(SR * T); t = np.arange(n) / SR; R = np.random.default_rng(7)
def ramp(pts): x, y = zip(*pts); return np.interp(t - O, x, y)  # O: seconds of storm before the cues begin
def band(x, a, b, o=2): return sosfilt(butter(o, [a, b], "bandpass", fs=SR, output="sos"), x)
def pink():
    f = np.fft.rfft(R.standard_normal(n)); k = np.arange(len(f)); f[1:] /= np.sqrt(k[1:]); f[0] = 0; y = np.fft.irfft(f, n); return y / np.std(y)
def slow(hz, lo, hi):
    m = int(T * hz) + 4; y = np.interp(t * hz, np.arange(m), R.random(m)); w = int(SR / hz / 2); c = np.cumsum(np.pad(y, (w, w), "edge")); y = (c[2 * w:] - c[:-2 * w])[:n] / (2 * w); y = (y - y.min()) / (np.ptp(y) + 1e-9); return lo + (hi - lo) * y
out = np.zeros((n, 2))
for ch in (0, 1):
    a, b = pink(), pink(); g = slow(0.45, 0.35, 1.0)
    air = band(a, 90, 420) * 0.55 * g + band(b, 380, 1100) * 0.24 * g ** 2 + band(a, 1500, 3800) * 0.05 * g ** 3
    f0 = 430 + 150 * slow(0.35, 0, 1); ph = np.cumsum(2 * np.pi * f0 / SR); low = np.sin(ph) * band(pink(), 2, 26) + np.cos(ph) * band(pink(), 2, 26); air += low * 0.10 * g ** 4  # it whistles round the corners
    out[:, ch] += air * ramp([(-6, 0), (-5.4, .30), (-.1, .32), (.1, .15), (4.5, .11), (8.5, .16), (12.4, .08), (19.7, .07), (21.6, .28), (23.4, .15), (30.9, .13), (31.05, .30), (35, .26), (38.95, .26), (39.05, .27), (45.95, .26), (46.05, .30), (50, .33), (55.4, .28), (55.55, .24), (63, .17), (67, .20), (70, .12), (72, 0)])
    road = band(pink(), 140, 700) * (0.8 + 0.2 * slow(3, 0, 1)); out[:, ch] += road * ramp([(-6, 0), (-5.5, .05), (-.1, .05), (0, 0), (33.0, 0), (35.5, .05), (38.97, .055), (39.03, .06), (45.95, .06), (46.05, 0), (55.45, 0), (55.55, .055), (60.5, .045), (63, 0)])
def hit(at, y, pan=0.0, g=1.0):
    i = int((at + O) * SR); m = min(len(y), n - i); 
    if m > 0: out[i:i + m, 0] += y[:m] * g * (1 - max(0, pan)); out[i:i + m, 1] += y[:m] * g * (1 + min(0, pan))
def tick(f, d, g): k = np.arange(int(SR * .05)) / SR; return g * np.exp(-k * d) * (np.sin(2 * np.pi * f * k) * .6 + R.standard_normal(len(k)) * .25 * np.exp(-k * 900))
for a, b, m in ((5.7, 6.4, 5), (8.6, 9.2, 4)):
    for k in range(m): hit(a + (k + .5) * (b - a) / m + R.uniform(-.012, .012), tick(R.uniform(1500, 2100), 260, .045), -.25)
for c in (5.35, 7.4, 8.25, 10.65, 19.75, 30.3): hit(c, tick(820, 120, .13), -.25); hit(c + .055, tick(1250, 190, .05), -.25)
for c in (11.5, 11.9, 23.7): k = np.arange(int(SR * .5)) / SR; hit(c, .06 * np.exp(-k * 13) * np.sin(2 * np.pi * (330 * k + 60 * (1 - np.exp(-k * 20)) / 20)), .15) # pins land
# Freewheel: coasting in to the end of the ride
for a, b, r0, r1 in ((60.6, 63.1, 22, 4),):
    x = a
    while x < b: u = (x - a) / (b - a); hit(x, tick(R.uniform(3000, 3400), 420, .022 * (1 - .4 * u)), .1); x += 1 / (r0 + (r1 - r0) * u)
def bell():
    k = np.arange(int(SR * 2.4)) / SR; y = sum(a * np.exp(-k * d) * np.sin(2 * np.pi * f * k + p) for f, a, d, p in ((2093, 1, 2.6, 0), (2101, .7, 2.9, 1), (3520, .45, 4.5, .4), (5274, .3, 7, .2), (7040, .12, 12, 0))); return y * np.minimum(1, k / .0015) * .042
hit(63.25, bell(), -.15); hit(63.49, bell(), -.15, .8)
# A short room so nothing sits dry in the ear.
wet = np.zeros_like(out); 
for d, g in ((.031, .16), (.047, .12), (.071, .08), (.113, .05)): k = int(d * SR); wet[k:, 0] += out[:-k, 1] * g; wet[k:, 1] += out[:-k, 0] * g
out += wet; out *= ramp([(-6, 1), (70.4, 1), (72, 0)])[:, None]; pk = np.abs(out).max(); out *= .62 / pk; print("peak", pk, "rms", 20 * np.log10(np.sqrt((out ** 2).mean())))
w = wave.open(sys.argv[1], "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(out, -1, 1) * 32767).astype("<i2").tobytes()); w.close()
