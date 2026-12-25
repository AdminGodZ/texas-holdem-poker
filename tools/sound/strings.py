"""Felt piano, upright bass and slow volume-pedal swells in the same room."""

import numpy as np
from scipy import signal

from dsp import SR, TAU, add, clock, drift, grain, ramp, rms, samples, taper


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def struck(rng, note, length, bass, attack):
    t = clock(length)
    f = hz(note)
    # A little initial tension relaxes as the string starts to move.
    pull = .003 if bass else .0007
    phase = TAU * f * (t + pull * .073 * (1 - np.exp(-t / .073)))
    life = rng.uniform(.93, 1.09) * (1.74 if bass else 2.95 * (220 / f) ** .25)
    point = rng.uniform(.14, .19)
    split = rng.uniform(.00073, .00153)
    y = np.zeros_like(t)
    for k in range(1, 11):
        # Stiff strings stretch the upper partials. Felt damps them first.
        stiffness = .000047 if bass else .00019
        cycles = phase * k * np.sqrt(1 + (k*k - 1) * stiffness)
        tone = np.sin(cycles + rng.uniform(-.5, .5))
        if not bass:
            tone += .43 * np.sin(cycles * (1 + split) + .71)
        strength = np.sin(np.pi * k * point) / k ** 1.32
        strength *= np.exp(-k * f / (640 if bass else 980))
        y += strength * tone * np.exp(-t * (1 + .25 * (k - 1)) / life)

    y /= rms(y[:samples(.32)])
    touch = clock(.12)
    felt = grain(rng, touch, 160, 860) * np.exp(-touch / .024)
    add(y, 0, felt, .23)
    return taper(y, attack, min(.86, length * .36))


def swell(rng, note, length):
    """The slide settles into tune before the volume pedal opens."""
    t = clock(length)
    bend = rng.uniform(-18, -4) * np.exp(-t / .71)
    cents = bend + 1.8 * drift(rng, t, 1.32) + 1.9 * np.sin(TAU * 4.1 * t)
    phase = TAU * hz(note) * np.cumsum(np.exp2(cents / 1200)) / SR
    y = np.sin(phase) + .19 * np.sin(2 * phase) + .08 * np.sin(3 * phase)
    y += .024 * grain(rng, t, 260, 1480)
    y *= np.clip(1 + .09 * drift(rng, t, .77), .68, 1.24)
    return taper(y, length * .36, length * .49)


class Stage:
    def __init__(self, rng, duration):
        self.rng = rng
        self.x = np.zeros((samples(duration), 2))

    def piano(self, at, note, level, length, pan=0, *, attack=.032):
        add(self.x, at, struck(self.rng, note, length, False, attack), level, pan)

    def bass(self, at, note, level, length):
        add(self.x, at, struck(self.rng, note, length, True, .061), level, -.09)

    def pedal(self, at, note, level, length, pan=0):
        add(self.x, at, swell(self.rng, note, length), level, pan)

    def room(self, wet=.31, decay=2.48):
        # Early reflections, then a diffuse tail that loses treble with distance.
        mono = self.x.mean(axis=1)
        t = clock(decay)
        for ch in range(2):
            ir = grain(self.rng, t, 115, 1900) * np.exp(-6.4 * t / decay)
            ir += .28 * grain(self.rng, t, 1800, 4700) * np.exp(-13 * t / decay)
            ir *= ramp(t - .026, .062)
            ir /= np.linalg.norm(ir)
            for delay, level in [(.032, .31), (.071, -.22), (.143, .29)]:
                ir[samples(delay * self.rng.uniform(.84, 1.14))] += level
            self.x[:, ch] += wet * signal.oaconvolve(mono, ir)[:len(mono)]
        return self.x
