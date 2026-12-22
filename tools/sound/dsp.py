"""Sample clocks, envelopes and acoustic building blocks."""

import hashlib

import numpy as np
from scipy import signal
from scipy.interpolate import CubicSpline

SR = 44100
TAU = 2 * np.pi


def generator(name):
    seed = int.from_bytes(hashlib.sha256(name.encode()).digest()[:8], "little")
    return np.random.default_rng(seed)


def samples(seconds):
    return int(round(seconds * SR))


def clock(seconds):
    return np.arange(samples(seconds)) / SR


def rms(x):
    return np.sqrt(np.mean(x * x) + 1e-20)


def unit(x):
    return x / rms(x)


def ramp(t, seconds):
    s = np.clip(t / seconds, 0, 1)
    return s * s * (3 - 2 * s)


def taper(x, attack, release):
    x = x.copy()
    for y, seconds in ((x, attack), (x[::-1], release)):
        k = min(len(y), samples(seconds))
        if k:
            y[:k] *= np.sin(np.linspace(0, np.pi / 2, k)).reshape(
                (-1,) + (1,) * (x.ndim - 1)) ** 2
    return x


def envelope(t, *points):
    return np.interp(t, *zip(*points))


def drift(rng, t, rate):
    """Smooth, non-periodic control signal with approximately unit deviation."""
    size = max(5, int(t[-1] * rate) + 4)
    return CubicSpline(np.arange(size) - 1, rng.normal(size=size))(t * rate)


def filter_audio(x, lo=0, hi=0, order=2):
    if lo and hi:
        f, mode = (lo, hi), "bandpass"
    elif hi:
        f, mode = hi, "lowpass"
    else:
        f, mode = lo, "highpass"
    sos = signal.butter(order, f, fs=SR, btype=mode, output="sos")
    return signal.sosfilt(sos, x, axis=0)


def grain(rng, t, lo, hi, order=2):
    # Warm up the filter so low bands have no artificial start delay.
    pad = int(min(0.12, 6 / hi) * SR)
    x = filter_audio(rng.normal(size=len(t) + pad), lo, hi, order)
    return unit(x[pad:])


def mode(t, freq, decay, sweep=0, phase=0):
    """Damped normal mode. Sweep is a fractional change relaxing over 7 ms."""
    return np.sin(TAU * freq * (t + sweep * .007 * (-np.expm1(-t / .007))) + phase
                  ) * np.exp(-t / decay)


def add(bus, start, sound, gain=1, pan=0):
    offset = samples(start)
    n = min(len(bus) - offset, len(sound))
    if n <= 0:
        return
    if bus.ndim == 2 and sound.ndim == 1:
        # Equal power at centre and in both extremes.
        pan = np.asarray(pan)
        if pan.ndim:
            pan = pan[:n]
        lr = np.sqrt(np.stack((1 - pan, 1 + pan), axis=-1) / 2)
        bus[offset:offset+n] += sound[:n, None] * lr * gain
    else:
        bus[offset:offset+n] += sound[:n] * gain

