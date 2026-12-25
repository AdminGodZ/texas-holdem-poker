"""Recorded one-shots and the room shared by the table and piano."""

from functools import cache
from pathlib import Path
import subprocess

import numpy as np
from scipy import signal

from dsp import SR, add, clock, filter_audio, generator, grain, ramp, rms, samples, taper

SOURCE = Path(__file__).with_name("source")


@cache
def recording(name):
    ext = ".ogg" if (SOURCE / (name + ".ogg")).is_file() else ".flac"
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(SOURCE / (name + ext)),
        "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"])
    x = np.frombuffer(raw, "<f4").astype(float)
    # Trim the room before and after each take, retaining the leading edge.
    active = np.flatnonzero(abs(x) > .042 * np.max(abs(x)))
    return x[max(0, active[0] - samples(.001)):active[-1] + samples(.085)]


@cache
def clip(name, speed=1, lo=75, hi=16500, length=None, reverse=False, strike=False):
    x = recording(name)
    if speed != 1:
        x = signal.resample_poly(x, 1000, round(1000 * speed))
    x = filter_audio(x, lo, hi)
    if reverse:
        x = x[::-1]
    if strike:
        x = x[max(0, np.argmax(abs(x)) - samples(.003)):]
    if length:
        x = x[:samples(length)]
    x = taper(x, .0005, min(.018, len(x) / SR / 4))
    return x / abs(x).max()


def play(bus, at, name, level, speed=1, pan=0, **options):
    add(bus, at, clip(name, speed, **options), level, pan)


@cache
def response(channel, decay):
    rng = generator(f"room-{channel}")
    t = clock(decay)
    x = grain(rng, t, 145, 3300) * np.exp(-7 * t / decay)
    x += .53 * grain(rng, t, 3200, 8800) * np.exp(-13 * t / decay)
    x *= ramp(t - .013, .045)
    x /= np.linalg.norm(x)
    for delay, strength in ((.009, .51), (.017, -.35), (.026, .26), (.043, .23), (.068, -.16)):
        x[samples(delay * rng.uniform(.82, 1.15))] += strength
    return x


def room(x, wet=.15, decay=.46):
    mono = x.mean(axis=1) if x.ndim == 2 else x
    result = x.copy()
    for ch, output in enumerate(result.T if x.ndim == 2 else [result]):
        tail = signal.oaconvolve(mono, response(ch, decay))[:len(x)]
        output += tail * (wet * rms(mono) / rms(tail))
    return result
