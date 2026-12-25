"""Storms beyond the saloon windows."""

import numpy as np

from dsp import add, clock, drift, filter_audio, grain, ramp, rms, taper

THUNDER = {
    "thunder-1": (6.436, 1, -18.2),
    "thunder-2": (5.412, 1, -18.2),
    "thunder-3": (7.356, 1, -18.2),
}


def thunder(rng, name, duration):
    take = int(name[-1]) - 1
    t = clock(duration)
    y = np.zeros((len(t), 2))
    # A succession of wave fronts from differently angled sections of
    # the channel. The farther sections arrive darker and more spread out.
    profiles = [
        [(.029, .72, 1.68), (.46, 1, 1.9), (1.56, .51, 2.4), (2.61, .29, 3.45)],
        [(.024, .36, 1.21), (.79, 1, 1.53), (1.09, .83, 1.57), (2.37, .42, 2.82)],
        [(.034, .57, 2.15), (1.05, .72, 2.41), (2.3, .41, 2.13), (3.11, .72, 3.87)]]
    pan = [-.51, .34, -.24][take]
    pitch = [1, 1.32, .81][take]
    for j, (at, level, span) in enumerate(profiles[take]):
        tc = clock(span)
        for side in (0, -1, 1):
            length = .321 + .058 * j + abs(side) * .142
            u = tc / span
            shock = grain(rng, tc, 48 * pitch, 102 * pitch, 3)
            core = grain(rng, tc, 99 * pitch, 201 * pitch, 3)
            air = grain(rng, tc, 325 * pitch, 785 * pitch, 3)
            body = .72 * shock + .55 * core * (1-u) + 1.24 * air * (1-u)
            ground = .33 * np.tanh(2.2 * shock)
            # A rougher, shorter return from the ground gives the low
            # wave fronts some definition on a small loudspeaker.
            ground += .44 * filter_audio(np.tanh(3.3 * core), 205, 711) * (1-u)
            pulse = np.clip(1 + .21 * drift(rng, tc, 3.5), .21, 2)
            rumble = (body + ground) * pulse * ramp(tc, length) * (1-u) ** 1.68
            pos = pan * (1 - j * .47) if not side else side * .87
            delay = 0 if not side else rng.uniform(.041, .185)
            add(y, at + delay, rumble, level * (.47 if side else 1), pos)
    # Low rolling reflection with continuously changing lateral arrivals.
    for side in (-.93, .93):
        tail = grain(rng, t, 58, 163) + 1.17 * grain(rng, t, 278, 663)
        tail *= np.clip(.81 + .24 * drift(rng, t, 2), .11, 1.3)
        add(y, 0, taper(tail, 1.51, t[-1] * .69), .37, side)
    # Round off coincident wave fronts to leave room for the score at full volume.
    return filter_audio(np.tanh(y / (2.25 * rms(y))), 55, 762, 3)
