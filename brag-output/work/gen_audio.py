"""Score for the Kinara brag video: 22.5 s at 80 BPM (one beat = 0.75 s), written to match the app's own generative music —
a tanpura-like drone on D, slow pads, plucked notes from raga Bhoopali (D E F# A B), a soft sea bed, and a chime on every cut.
Everything sits on one beat grid counted from frame 0. Output: 48 kHz stereo WAV."""
import sys, wave
import numpy as np

SR, BPM, DUR = 48000, 80, 22.5
BEAT = 60 / BPM
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(7)
L = np.zeros(N); R = np.zeros(N)
ROOT = 146.83  # D3
SCALE = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3]  # Bhoopali, as in the app
CUTS = [0, 4, 8, 14, 17, 20, 23, 26]  # scene starts, in beats


def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR); j = min(N, i + len(sig))
    if i >= N: return
    s = sig[: j - i] * gain
    L[i:j] += s * np.sqrt(0.5 * (1 - pan)); R[i:j] += s * np.sqrt(0.5 * (1 + pan))


def env(n, a, d):  # attack then exponential decay
    x = np.arange(n) / SR
    return np.minimum(1, x / a) * np.exp(-x / d)


def pluck(f, dur=3.0):
    n = int(dur * SR); x = np.arange(n) / SR
    s = np.sin(2 * np.pi * f * x) + 0.28 * np.sin(2 * np.pi * 2 * f * x) * np.exp(-x * 3) + 0.08 * np.sin(2 * np.pi * 3.01 * f * x) * np.exp(-x * 6)
    return s * env(n, 0.008, 0.9)


# drone: root, fifth, octave, low root, gently beating
for r, g, det in [(1, 0.5, 0.0), (1.5, 0.35, 0.4), (2, 0.25, -0.3), (0.5, 0.6, 0.15)]:
    f = ROOT * r + det
    s = (2 / np.pi) * np.arcsin(np.sin(2 * np.pi * f * t))  # triangle
    add(s * g * 0.045 * (1 + 0.15 * np.sin(2 * np.pi * 0.07 * t)), 0, pan=0)

# pads: a new soft chord at every scene cut
CHORDS = [[0, 2, 3], [0, 3, 4], [1, 3, 4], [0, 2, 4], [0, 2, 3], [1, 3, 4], [0, 2, 3], [0, 3, 4]]
for k, c in enumerate(CUTS):
    end = CUTS[k + 1] if k + 1 < len(CUTS) else 30
    start, length = c * BEAT, (end - c) * BEAT + 1.2
    n = int(length * SR); x = np.arange(n) / SR
    e = np.minimum(1, x / 0.9) * np.minimum(1, np.maximum(0, (length - x) / 1.1))
    s = sum(np.sin(2 * np.pi * ROOT * 2 * SCALE[d] * x + rng.random() * 6) for d in CHORDS[k])
    add(s * e * 0.03, start, pan=0)

# melody: stepwise pentatonic plucks, mostly on beats, a few eighths; quieter under the hook
step = 4; m = []
for b in range(0, 29):
    if b in (2, 6, 13, 19, 25): continue  # little breaths
    step = int(np.clip(step + rng.integers(-2, 3), 0, 9))
    f = ROOT * (4 if step >= 5 else 2) * SCALE[step % 5]
    add(pluck(f), b * BEAT, pan=float(rng.uniform(-0.35, 0.35)), gain=0.10 if b >= 4 else 0.07)
    if rng.random() < 0.22:
        s2 = int(np.clip(step + rng.choice([-1, 1]), 0, 9)); f2 = ROOT * (4 if s2 >= 5 else 2) * SCALE[s2 % 5]
        add(pluck(f2, 2.0), (b + 0.5) * BEAT, pan=float(rng.uniform(-0.4, 0.4)), gain=0.06)

# soft kick + shaker from beat 8 (the town wakes up), very low in the mix
for b in range(8, 30):
    n = int(0.35 * SR); x = np.arange(n) / SR
    add(np.sin(2 * np.pi * (55 + 60 * np.exp(-x * 30)) * x) * np.exp(-x * 9) * 0.10, b * BEAT)
    for h in (0.5,):
        hn = int(0.06 * SR); add(rng.standard_normal(hn) * np.exp(-np.arange(hn) / SR * 70) * 0.012, (b + h) * BEAT, pan=0.3)

# sea: slow-breathing filtered noise
noise = rng.standard_normal(N); sea = np.convolve(noise, np.ones(160) / 160, mode='same')
add(sea * (0.12 + 0.08 * np.sin(2 * np.pi * 0.11 * t)) * 0.5, 0)

# a bell-like chime on every cut, in key (high D + A)
for c in CUTS[1:]:
    n = int(2.2 * SR); x = np.arange(n) / SR
    s = (np.sin(2 * np.pi * ROOT * 8 * x) + 0.6 * np.sin(2 * np.pi * ROOT * 12 * x) + 0.3 * np.sin(2 * np.pi * ROOT * 16.2 * x)) * env(n, 0.004, 0.45)
    add(s * 0.035, c * BEAT, pan=0.1)

# master: fade in/out, soft limit, normalise to -1 dBFS
fade = np.minimum(1, t / 0.6) * np.minimum(1, (DUR - t) / 1.6)
mix = np.stack([L, R], 1) * fade[:, None]
mix = np.tanh(mix * 1.6) / 1.6
mix *= 10 ** (-1 / 20) / np.max(np.abs(mix))
out = sys.argv[1] if len(sys.argv) > 1 else 'score.wav'
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print('wrote', out, f'{DUR}s')
