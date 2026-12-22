"""Dusk insect populations, wind through grass and distant storm cells."""

import numpy as np

from dsp import (SR, TAU, add, clock, drift, envelope, filter_audio, grain,
                 ramp, taper)

AMBIENCE = {
    "night-ambience": (56, .66, -30.4),
    "wind-storm": (26, .73, -29.8),
    "thunder-1": (6.436, .72, -28.4),
    "thunder-2": (5.412, .72, -28.5),
    "thunder-3": (7.356, .72, -28.5),
}


def wind(rng, y, t, storm):
    # A common pressure field below the table and independent bands
    # through the grass on each side. Higher bands follow gusts later.
    gust = np.clip(.74 + .29 * drift(rng, t, .39 if storm else .27) +
                   .067 * drift(rng, t, 1.43), .24, 1.42)
    if storm:
        gust *= envelope(t, (0, .89), (4, 1.04), (10, 1.26), (17, .86),
                         (21, 1.06), (26, .91))
    bottom = grain(rng, t, 35 if storm else 74, 115 if storm else 231, 3)
    add(y, 0, bottom * (.27 + gust), .75 if storm else .35)
    for pan in (-.91, .91):
        lateral = .68 * gust + .32 * np.clip(.87 + .29 * drift(rng, t, .52), .16, 1.6)
        texture = np.clip(1 + .11 * drift(rng, t, 4.2) + .079 * drift(rng, t, 23), .4, 1.56)
        lo = grain(rng, t, 112 if storm else 222, 426 if storm else 730)
        mid = grain(rng, t, 420 if storm else 610, 1600 if storm else 2260)
        hi = grain(rng, t, 2120, 7130)
        add(y, 0, lo * lateral, .41, pan)
        add(y, 0, mid * lateral * texture, .205, pan)
        add(y, 0, hi * np.roll(lateral, 8900) ** 1.53 * texture,
            .076 if storm else .115, pan)
        if storm:
            # Wind catches in the support wires, never settling to a tone.
            speed = 202 + 31 * lateral + 4.5 * drift(rng, t, 1.13)
            phi = TAU * np.cumsum(speed) / SR
            edge = np.sin(phi) * grain(rng, t, 1.5, 14) + .39 * np.sin(2.01 * phi)
            add(y, 0, edge * lateral ** 2, .101, pan)
    # Tufts lean and recover at different rates and distances.
    for _ in range(116 if storm else 210):
        at = rng.uniform(0, t[-1] - .59)
        tc = clock(rng.uniform(.109, .94))
        k = rng.uniform(.58, 1.28)
        tufts = grain(rng, tc, 1240 * k, 4790 * k) + .31 * grain(rng, tc, 4700, 8700)
        tufts *= np.clip(.59 + .23 * drift(rng, tc, 53), .03, 1.4)
        level = rng.uniform(.021, .127) * gust[int(at * SR)]
        add(y, at, taper(tufts, .177, .416), level, rng.uniform(-.93, .93))


def field(rng, y, t):
    # Separate chirp clocks, pulse lengths and carrier resonances per male.
    for j, freq in enumerate((3770, 4890, 4410, 5100, 4630, 3210, 5510, 4190,
                              3630, 5290, 3940, 4460, 4760, 5950, 5020)):
        near = j < 4
        level = (.41 if near else .137) * rng.uniform(.74, 1.07)
        pan = (-.76, .58, -.29, .91)[j] if near else rng.uniform(-.86, .86)
        cadence = rng.uniform(.27, .62)
        gap = rng.uniform(.019, .033)
        at = rng.uniform(0, .71)
        while at < t[-1] - .23:
            calls = rng.integers(4, 14)
            if rng.random() < .36:
                at += rng.uniform(.7, 3.44)
            for call in range(calls):
                if at >= t[-1] - .23:
                    break
                volume = level * rng.uniform(.69, 1.04) * (
                    .42 + .58 * np.sin(np.pi * (call + .52) / calls))
                count = int(rng.integers(3, 6))
                for i in range(count):
                    tc = clock(gap * rng.uniform(.59, .86))
                    u = tc / tc[-1]
                    cycle = freq * rng.uniform(.992, 1.008) * (
                        1 - .027 * u + .009 * np.sin(3.22 * u))
                    phase = TAU * np.cumsum(cycle + 23 * drift(rng, tc, 320)) / SR
                    tick = np.sin(phase) + .11 * np.sin(2 * phase + .3)
                    tick += .14 * grain(rng, tc, freq - 370, freq + 410)
                    tick *= np.sin(np.pi * u ** .81) ** 1.35
                    tick *= .86 + .14 * np.cos(phase / 9.4)
                    add(y, at + i * gap * rng.uniform(.96, 1.04), tick,
                        volume * rng.uniform(.71, 1.11), pan)
                at += cadence * rng.uniform(.88, 1.13)
            at += rng.uniform(.4, 2.39)
    for pan in (-.84, .73):
        chorus = grain(rng, t, 3520, 5350, 5) + .5 * grain(rng, t, 5270, 6800, 4)
        swell = np.clip(.85 + .23 * drift(rng, t, .51) + .19 * drift(rng, t, 41), .1, 2)
        add(y, 0, chorus * swell, .031, pan)


def fixtures(rng, y, t):
    phi = TAU * 60 * t + drift(rng, t, .44) * .045
    hum = .38 * np.sin(phi) + np.sin(2 * phi) + .41 * np.sin(4 * phi + .17)
    add(y, 0, hum * (.91 + .056 * drift(rng, t, .35)), .023, .16)
    for start in (6.9, 23.3, 42.7):
        for i in range(int(rng.integers(2, 4))):
            at = start + i * rng.uniform(1.91, 2.46)
            tc = clock(rng.uniform(.59, 1.14))
            u = tc / tc[-1]
            stress = np.sin(np.pi * u)
            freq = 180 + 46 * stress + rng.uniform(-14, 12) + 2.33 * drift(rng, tc, 11)
            phi = TAU * np.cumsum(freq) / SR
            stick = (.85 + .21 * drift(rng, tc, 23)) * (.71 + .27 * np.sin(phi / 9.16))
            axle = (.45 * np.sin(phi) + np.sin(2.013 * phi) + .53 * np.sin(3.05 * phi)
                    + .49 * grain(rng, tc, 348, 973))
            add(y, at, axle * stress ** 1.34 * stick, rng.uniform(.031, .082), -.43)


def thunder(rng, take, y, t):
    # A succession of wave fronts from differently angled sections of
    # the channel. The farther sections arrive darker and more spread out.
    profiles = [
        [(.029, .72, 1.68), (.46, 1, 1.9), (1.56, .51, 2.4), (2.61, .29, 3.45)],
        [(.024, .36, 1.21), (.79, 1, 1.53), (1.09, .83, 1.57), (2.37, .42, 2.82)],
        [(.034, .57, 2.15), (1.05, .72, 2.41), (2.3, .41, 2.13), (3.11, .72, 3.87)]]
    pan = [-.51, .34, -.24][take]
    pitch = [1, 1.32, .81][take]
    for j, (at, level, duration) in enumerate(profiles[take]):
        tc = clock(duration)
        for side in (0, -1, 1):
            length = .133 + .039 * j + abs(side) * .142
            u = tc / duration
            shock = grain(rng, tc, 37 * pitch, 102 * pitch, 3)
            core = grain(rng, tc, 99 * pitch, 201 * pitch, 3)
            air = grain(rng, tc, 232 * pitch, 626 * pitch, 3)
            body = shock + .63 * core * (1-u) + .74 * air * (1-u) ** 2
            ground = .5 * np.tanh(2.2 * shock)
            # A rougher, shorter return from the ground gives the low
            # wave fronts some definition on a small loudspeaker.
            ground += .35 * filter_audio(np.tanh(3.3 * core), 205, 711) * (1-u)
            pulse = np.clip(1 + .31 * drift(rng, tc, 5.3) + .14 * drift(rng, tc, 14), .21, 2)
            rumble = (body + ground) * pulse * ramp(tc, length) * (1-u) ** 1.68
            pos = pan * (1 - j * .47) if not side else side * .87
            delay = 0 if not side else rng.uniform(.041, .185)
            add(y, at + delay, rumble, level * (.47 if side else 1), pos)
    # Low rolling reflection with continuously changing lateral arrivals.
    for side in (-.93, .93):
        tail = grain(rng, t, 58, 163) + .45 * grain(rng, t, 183, 460)
        tail *= np.clip(.81 + .24 * drift(rng, t, 2), .11, 1.3)
        add(y, 0, taper(tail, 1.51, t[-1] * .69), .234, side)
    return filter_audio(y, 30, 873, 3)


def landscape(rng, name, duration):
    t = clock(duration)
    y = np.zeros((len(t), 2))
    if name.startswith("thunder"):
        return thunder(rng, int(name[-1]) - 1, y, t)
    storm = name == "wind-storm"
    wind(rng, y, t, storm)
    if not storm:
        field(rng, y, t)
        fixtures(rng, y, t)
    return y
