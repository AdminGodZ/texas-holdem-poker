"""Plucked, struck and bowed strings with a shared stereo acoustic."""

import numpy as np
from scipy import signal

from dsp import (SR, TAU, add, clock, drift, filter_audio, grain, mode, ramp,
                 rms, samples, taper, unit)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def body(x, piano=False):
    # Radiation from the air cavity, soundboard and bridge.
    modes = [(94, 6, .91), (184, 8, 1.07), (273, 6, .45), (422, 5, .36),
             (829, 4, .26), (1716, 3, .25)]
    y = x.copy()
    for freq, q, amount in modes:
        b, a = signal.iirpeak(freq * (1.25 if piano else 1), q, fs=SR)
        y += amount * signal.lfilter(b, a, x)
    return y


def pick(rng, note, duration, style, velocity, bend):
    """Dispersive string with two slightly split transverse polarisations."""
    piano = style == "felt"
    mute = style == "palm"
    bell = style == "harmonic"
    t = clock(duration)
    f = hz(note)
    point = rng.uniform(.116, .154) if piano else rng.uniform(.148, .236)
    stiffness = (.00019 if piano else .000037) * rng.uniform(.75, 1.3)
    split = rng.uniform(.00085, .0029) * (1.63 if piano else 1)
    tension = (.8 if piano else rng.uniform(3.5, 8.5)) * velocity
    cents = (rng.uniform(-2, 2) + tension * np.exp(-t / .051) +
             bend * np.exp(-t / .061) + drift(rng, t, 4) * (.24 if piano else .72))
    cycles = TAU * f * np.cumsum(np.exp2(cents / 1200)) / SR
    y = np.zeros_like(t)
    sustain = {"felt": 2.19, "palm": .175, "steel": 1.69, "harmonic": 2.01}[style]
    sustain *= rng.uniform(.88, 1.12) * (185 / f) ** .28
    brightness = (.59 + .41 * velocity) * rng.uniform(.89, 1.12)
    for k in range(1, min(46, int(9300 / f)) + 1):
        # Pick position suppresses different partials on each stroke.
        power = 1.06 if not bell else 1.77
        strength = (np.sin(np.pi * k * point) / k ** power *
                    np.exp(-k * f / (brightness * (1570 if piano else 4950))))
        if abs(strength) < .0015:
            continue
        phi = cycles * (k * np.sqrt(1 + (k*k - 1) * stiffness))
        phase = rng.uniform(-.67, .67)
        life = sustain / (1 + (.091 if piano else .138) * (k - 1) ** 1.28)
        # The bridge-normal motion decays quickly. Energy parallel to the
        # soundboard continues radiating through the tail.
        a = np.sin(phi + phase) * np.exp(-t * (1.42 / life))
        b = np.sin(phi * (1 + split) + phase + .81) * np.exp(-t * (.63 / life))
        y += strength * (a + .39 * b)
    y /= rms(y[:samples(.082)])
    tc = clock(.109)
    if piano:
        contact = (grain(rng, tc, 125, 490) * np.exp(-tc / .017) +
                   .47 * grain(rng, tc, 710, 2700) * np.exp(-tc / .006))
        y = taper(y, .0055, min(.38, duration * .25))
        add(y, 0, taper(contact, .0022, .02), .42)
    else:
        scrape = (grain(rng, tc, 1800, 5100) + .43 * grain(rng, tc, 4800, 9800))
        contact = scrape * np.exp(-tc / .0054)
        contact += .93 * mode(tc, rng.uniform(480, 920), .007, .4)
        contact += .82 * grain(rng, tc, 220, 810) * np.exp(-tc / .012)
        y = taper(y, .0019, min(.21, duration * .19))
        add(y, 0, taper(contact, .00078, .016), (.23 if bell else .51) * brightness)
    y = body(y, piano)
    if mute:
        y = filter_audio(y, 64, 1700)
    return .93 * np.tanh(y / 3.9) * 3.9


def swell(rng, note, duration, steel, bend):
    """A volume-pedal slide or a moving bow, including broad bow friction."""
    t = clock(duration)
    u = t / duration
    f = hz(note)
    speed = rng.uniform(3.6, 5)
    vib = np.sin(TAU * speed * t + .33 * drift(rng, t, 1.91))
    cents = (rng.uniform(-3, 3) + 2.4 * drift(rng, t, 2.1)
             + (8.5 if steel else 4.9) * vib * ramp(u, .51)
             + bend * (1 - ramp(u, .46)))
    cycles = TAU * f * np.cumsum(np.exp2(cents / 1200)) / SR
    y = np.zeros_like(t)
    pressure = np.clip(.82 + .14 * drift(rng, t, 1.77) +
                       .055 * drift(rng, t, 8.35), .32, 1.21)
    for k in range(1, min(22, int(4100 / f)) + 1):
        mix = rng.uniform(.71, 1.15) / k ** (1.62 if steel else 1.02)
        if steel:
            mix *= np.cos(.37 * k)
        else:
            # The low bowed instrument projects most through its bridge.
            mix *= .56 + 1.18 * np.exp(-((k * f - 397) / 274) ** 2)
        partial = np.sin(cycles * k + rng.uniform(-np.pi, np.pi))
        y += mix * pressure ** (.1 * k) * partial
    y = unit(y)
    air = grain(rng, t, 485, 2810) + .29 * grain(rng, t, 1810, 5360)
    y += (.016 if steel else .055) * air * (1 + .19 * drift(rng, t, 31))
    y *= pressure
    return taper(y, duration * (.48 if steel else .37), duration * .44)


def distance(rng, x, wet, decay):
    """Sparse split echoes and a decorrelated, darkening diffusion tail."""
    mono = np.mean(x, axis=1)
    t = clock(decay)
    onset = ramp(t - .028, .053)
    y = x.copy()
    for ch in range(2):
        far = grain(rng, t, 130, 3800) * np.exp(-6.4 * t / decay)
        air = grain(rng, t, 2100, 8200) * np.exp(-12.3 * t / decay)
        ir = onset * (far + .48 * air)
        ir /= np.linalg.norm(ir)
        for delay, level in [(.026, .27), (.061, -.22), (.124, .39), (.246, .21)]:
            k = samples(delay * rng.uniform(.84, 1.28))
            if k < len(ir):
                ir[k] += level
        tail = signal.oaconvolve(mono, ir)[:len(mono)]
        y[:, ch] += wet * tail
    return y


class Stage:
    def __init__(self, rng, duration):
        self.rng = rng
        self.x = np.zeros((samples(duration), 2))

    def pluck(self, at, note, level=1, length=3, pan=0, style="steel", bend=0):
        sound = pick(self.rng, note, length, style, level, bend)
        add(self.x, at, sound, level, pan)

    def bow(self, at, note, level, length, pan=0, slide=None):
        sound = swell(self.rng, note, length, slide is not None, slide or 0)
        add(self.x, at, sound, level, pan)

    def shift(self, at, length, level, pan):
        # Finger skimming the winding before the hand changes position.
        t = clock(length)
        ridge = 1050 + 1260 * t / length + 89 * drift(self.rng, t, 40)
        scrape = grain(self.rng, t, 1320, 6140) + .53 * np.sin(TAU * np.cumsum(ridge) / SR)
        add(self.x, at, taper(scrape, length * .5, length * .5), level, pan)

    def room(self, wet=.36, decay=2.18):
        return distance(self.rng, self.x, wet, decay)
