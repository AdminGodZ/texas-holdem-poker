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
    "all-in": (4.32, 1, -17.3),
    "river-tension": (5.79, 1, -18),
}
MUSIC = {
    "music-felt": (227, .8, -23),
    "music-steel": (83, .57, -23),
}

# Two loose bars per chord. The last four seconds overlap the opening.
BARS = [
    (0,   38, 65, 69), (9,   41, 69, 72), (18,  43, 62, 72), (28,  38, 65, 72),
    (37,  36, 67, 72), (46,  41, 65, 69), (56,  45, 64, 72), (65,  38, 62, 69),
    (74,  43, 65, 69), (84,  41, 69, 74), (93,  36, 64, 67), (102, 38, 65, 69),
    (112, 41, 69, 72), (121, 36, 67, 74), (130, 43, 65, 69), (140, 45, 64, 67),
    (149, 38, 69, 74), (158, 43, 62, 72), (168, 41, 65, 72), (177, 36, 64, 67),
    (186, 45, 67, 72), (196, 38, 62, 65), (205, 41, 65, 69), (214, 45, 62, 67),
]


def answers(s):
    # Two pickup notes, a held downbeat and a falling reply. Leave whole
    # stretches of the waltz to the accompaniment between returns.
    for start, pace, line in [
            (3.63, 1, (69, 72, 74, 77, 74, 69)),
            (49.57, 1.08, (69, 72, 74, 77, 76, 72)),
            (105.6, .97, (69, 72, 74, 81, 77, 74)),
            (152.48, 1.02, (65, 69, 72, 74, 72, 67)),
            (199.62, 1.12, (69, 72, 74, 77, 74, 65))]:
        for offset, note, level in zip((0, .59, 1.11, 3.39, 4.18, 5.67), line,
                                       (.22, .2, .27, .24, .21, .19)):
            s.piano(start + offset * pace, note, level, 3.54, .23, attack=.115)


def felt(s):
    rng = s.rng
    for i, (at, low, left, right) in enumerate(BARS):
        s.bass(at + .13, low, rng.uniform(.36, .45), 6.8)
        # Let one hand linger behind the other, sometimes a whole beat.
        chord = at + rng.choice([.83, 1.55, 1.55, 2.33]) + rng.uniform(-.11, .12)
        lag = rng.choice([.15, .29, .78, 1.54]) + rng.uniform(-.05, .05)
        s.piano(chord, left, .44, 7.8, -.17, attack=.084)
        s.piano(chord + lag, right, .37, 7.1, .18, attack=.094)
        if i % 4 != 2:
            t = clock(1.14)
            sweep = grain(rng, t, 210, 1240) + .21 * grain(rng, t, 1350, 2970)
            add(s.x, at + 2.71, taper(sweep, .38, .76), .019, -.32)
    answers(s)
    s.piano(222.35, 62, .28, 4.6, attack=.1)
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
        s.pedal(0, 50, .29, duration, -.14)
        s.pedal(.2, 57, .25, duration - .3, .28)
        s.pedal(.43, 62, .32, duration - .46, .12)
        s.pedal(.71, 69 if name == "all-in" else 72, .49, duration - .78, -.34)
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
