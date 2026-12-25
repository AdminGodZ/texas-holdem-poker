"""A slow saloon waltz in D minor. The pedal steel keeps its own time."""

import numpy as np

from dsp import add, clock, grain, samples, taper
from strings import Stage

# Duration, playback gain and target integrated loudness.
CUES = {
    "your-turn": (1.14, .37, -22),
    "time-low": (.79, .31, -22),
    "win-small": (1.94, .26, -22),
    "win-big": (3.47, .28, -22),
    "lose": (2.26, .18, -23),
}
TENSION = {
    "all-in": (4.32, .39, -22),
    "river-tension": (5.79, .36, -22),
}
MUSIC = {
    "music-felt": (227, .39, -23),
    "music-steel": (83, .25, -23),
}

# Two loose bars per chord. The last four seconds overlap the opening.
# A bass note, the right hand, then a single answer after the bar line.
BARS = [
    (0,   38, (53, 57), 62), (9,   41, (57, 60), 55),
    (18,  43, (50, 60), None), (28,  38, (53, 60), 57),
    (37,  36, (55, 60), 62), (46,  41, (53, 57), None),
    (56,  45, (52, 60), 55), (65,  38, (50, 57), 53),
    (74,  43, (53, 57), 62), (84,  41, (57, 62), None),
    (93,  36, (52, 55), 60), (102, 38, (53, 57), 50),
    (112, 41, (57, 60), 65), (121, 36, (55, 62), None),
    (130, 43, (53, 57), 50), (140, 45, (52, 55), 60),
    (149, 38, (57, 62), None), (158, 43, (50, 60), 53),
    (168, 41, (53, 60), 57), (177, 36, (52, 55), None),
    (186, 45, (55, 60), 64), (196, 38, (50, 53), 57),
    (205, 41, (53, 57), None), (214, 45, (50, 55), 57),
]


def felt(s):
    rng = s.rng
    for i, (at, low, chord, answer) in enumerate(BARS):
        s.bass(at + .13, low, rng.uniform(.62, .74), 6.8)
        # Let one hand linger behind the other, sometimes a whole beat.
        right = at + rng.choice([.83, 1.55, 1.55, 2.33]) + rng.uniform(-.11, .12)
        lag = rng.choice([.15, .29, .78, 1.54]) + rng.uniform(-.05, .05)
        s.piano(right, chord[0], .48, 7.8, -.17)
        s.piano(right + lag, chord[1], .41, 7.1, .18)
        if answer:
            late = rng.choice([4.62, 5.37, 6.17]) + rng.uniform(-.13, .17)
            s.piano(at + late, answer, .37, 6.38, .24)
        if i % 4 != 2:
            t = clock(1.14)
            sweep = grain(rng, t, 210, 1240) + .21 * grain(rng, t, 1350, 2970)
            add(s.x, at + 2.71, taper(sweep, .38, .76), .019, -.32)
    s.piano(222.35, 50, .28, 4.6)
    return soften(s.room(.28, 3.15))


def soften(x):
    # Look half a second ahead so a close pair of notes lands as gently as one.
    step = samples(.1)
    power = np.mean(x.reshape(-1, step * 2) ** 2, axis=1)
    local = np.convolve(power, np.hanning(11) / 5, mode="same")
    level = (1 + local / power.mean()) ** -.52
    frames = (np.arange(len(level)) + .5) * step
    return x * np.interp(np.arange(len(x)), frames, level)[:, None]


def steel(s):
    # Open fifths can float over any of the piano voicings.
    for at, low, high, length in [
            (0, 50, 57, 13), (8, 45, 62, 16), (17, 50, 55, 14),
            (26, 43, 50, 15), (35, 50, 57, 17), (46, 45, 62, 15),
            (55, 50, 55, 14), (64, 43, 50, 13), (72, 45, 57, 13)]:
        s.pedal(at, low, .61, length, -.35)
        s.pedal(at + 1.6, high, .39, length - 1, .42)
    return s.room(.41, 3.7)


def score(rng, name, duration):
    s = Stage(rng, duration)
    if name == "music-felt":
        return felt(s)
    if name == "music-steel":
        return steel(s)
    if name == "your-turn":
        s.piano(.003, 62, .76, .74, -.08)
        s.piano(.215, 69, .61, .85, .08)
    elif name == "time-low":
        s.piano(.002, 57, .71, .52)
        s.bass(.024, 50, .34, .62)
    elif name in TENSION:
        s.pedal(0, 38, .64, duration, -.14)
        s.pedal(.2, 45, .44, duration - .3, .28)
        s.pedal(.51, 55 if name == "all-in" else 60, .23, duration - .58, -.34)
    elif name.startswith("win-"):
        s.piano(.04, 57, .63, 1.53, -.17)
        s.piano(.24, 62, .54, 1.61, .19)
        s.bass(.26, 41, .52, 1.59)
        if name == "win-big":
            s.piano(.84, 65, .43, 2.37, .24)
            s.piano(.91, 60, .38, 2.21, -.09)
            s.pedal(.43, 50, .38, 2.86)
    elif name == "lose":
        s.piano(.07, 57, .51, 1.68, .12)
        s.piano(.51, 50, .48, 1.64, -.13)
    else:
        raise ValueError(name)
    return s.room(.23, 1.66)
