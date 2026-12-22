"""D major. A fourth up to the tonic, then a step into the open ninth."""

import numpy as np

from dsp import add, clock, drift, envelope, grain, mode, taper
from strings import Stage

# Duration, playback gain and target integrated loudness.
CUES = {
    "your-turn": (1.057, .55, -18.5),
    "time-low": (.748, .49, -18.5),
    "all-in": (4.462, .67, -18.4),
    "river-tension": (6.157, .59, -18.9),
    "win-small": (1.858, .61, -18.4),
    "win-big": (5.764, .71, -17.6),
    "lose": (2.732, .53, -18.8),
    "title": (7.533, .78, -18.1),
}
MUSIC = {"music-dusk": (96, .56, -22.1)}


def motif(s, at, spacing, length, gain=1, octave=0):
    for offset, note, level, pan in [(0, 57, .68, -.21), (.62, 62, 1, -.11),
                                     (1.67, 64, .82, .086)]:
        s.pluck(at + offset * spacing, note + octave, level * gain,
                length, pan, bend=-11 if note == 64 else 0)


def dusk(s):
    # The effective period is 92 seconds. An open fifth carries the overlap.
    # Keep the melody slightly behind the bass, with unequal breaths.
    p, b = s.pluck, s.bow
    for start, low, high, length, amp in [
            (0, 45, 69, 7.2, .72), (6.9, 38, 66, 8.4, 1),
            (14.2, 43, 62, 8.6, .88), (22.9, 45, 64, 6.8, .79),
            (29.7, 38, 57, 10.6, .9), (40.4, 35, 66, 8.4, .77),
            (47.1, 43, 69, 9.3, 1), (55.7, 38, 66, 8.6, 1.15),
            (62.2, 45, 71, 8.1, .82), (70.4, 43, 69, 9.7, .83),
            (78.6, 38, 64, 9.8, .84), (87, 45, 62, 9, .63)]:
        b(start, low, .15 * amp, length, -.16)
        b(start + .86, high, .113 * amp, length - .9, .51, -47 if high > 65 else -16)

    # Wind in the amp, with a slow change in colour between phrases.
    t = clock(96)
    for pan in (-.64, .64):
        floor = grain(s.rng, t, 110, 970) + .31 * grain(s.rng, t, 1200, 5100)
        add(s.x, 0, floor * np.clip(1 + .19 * drift(s.rng, t, .34), .42, 1.5), .0037, pan)

    # Thumb bass, open upper strings, and a distant piano answering the slide.
    for at, note, level in [
            (2.55, 38, .87), (7.49, 45, .42), (10.64, 38, .61),
            (15.34, 43, .8), (19.41, 50, .58), (23.27, 45, .69),
            (27.98, 40, .42), (31.28, 38, .92), (36.92, 45, .57),
            (41.76, 35, .71), (45.04, 42, .53), (48.41, 43, .8),
            (52.72, 50, .54), (56.06, 38, .84), (60.13, 45, .45),
            (63.84, 45, .73), (67.33, 40, .53), (71.33, 43, .76),
            (75.87, 50, .41), (79.65, 38, .8), (83.36, 45, .44),
            (89.38, 38, .52)]:
        p(at, note, level, 5.14, -.19, "steel", -6)

    motif(s, 3.99, .81, 3.49, .94)
    motif(s, 24.62, .64, 3.07, .71, -12)
    motif(s, 49.84, .92, 3.88, 1.03)
    motif(s, 76.9, 1.14, 4.19, .78)
    # Broken, hand-voiced chords. Staggered dampers let the melody breathe.
    for at, chord, gain in [
            (7.52, (50, 54, 69), .39), (15.4, (50, 59), .47),
            (19.88, (57, 62), .41), (27.26, (57, 64), .38),
            (31.37, (50, 54, 64), .57), (37.04, (54, 59), .31),
            (41.89, (50, 57), .47), (46.63, (54, 62), .4),
            (52.87, (55, 59), .47), (56.13, (50, 57, 66), .57),
            (63.96, (52, 57, 62), .46), (71.41, (50, 55, 59), .53),
            (79.81, (50, 54, 69), .44), (86.22, (54, 64), .3)]:
        for i, note in enumerate(chord):
            p(at + i * s.rng.uniform(.023, .083), note, gain * (.89 ** i),
              5.34, .19 + .08 * i, "felt")

    for at, note, level, length, bend in [
            (8.92, 66, .60, 2.1, -68), (10.23, 64, .38, 1.6, 0),
            (11.52, 62, .59, 3.07, 5), (16.91, 59, .59, 2.3, -17),
            (17.8, 57, .39, 2.8, 0), (20.68, 54, .5, 3.2, -23),
            (26.9, 57, .51, 2.83, 0), (32.46, 66, .7, 3.9, -76),
            (34.3, 69, .45, 3.78, -8), (38.6, 64, .32, 2.84, 3),
            (42.47, 62, .54, 1.8, 0), (43.74, 59, .47, 2.39, -14),
            (44.18, 57, .41, 2.76, -4), (48.52, 55, .36, 2.1, -35),
            (54.08, 66, .57, 1.89, -43), (55.15, 64, .46, 1.36, 0),
            (56.58, 62, .82, 4.15, 0), (58.33, 57, .41, 3.82, -9),
            (61.16, 54, .54, 3.2, -44), (65.48, 57, .53, 1.95, 0),
            (66.09, 59, .43, 2.53, -34), (68.62, 64, .44, 2.99, -7),
            (72.63, 62, .56, 3.52, -22), (74.21, 59, .43, 2.62, 0),
            (81.84, 66, .41, 3.19, -42), (84.01, 62, .4, 3.3, 0),
            (89.49, 57, .32, 4.41, 0)]:
        p(at, note, level, length, -.26, "steel", bend)
    for at, note in [(12.99, 76), (29.41, 69), (39.41, 74), (60.62, 76),
                     (70.1, 69), (85.49, 74)]:
        p(at, note, .21, 3.91, .56, "harmonic")
    for at in [3.82, 15.16, 24.42, 31.09, 41.51, 49.61, 63.63, 76.71, 83.15]:
        s.shift(at, .153, .026, -.35)
    return s.room(.45, 3.84)


def score(rng, name, duration):
    s = Stage(rng, duration)
    p, b = s.pluck, s.bow
    if name == "music-dusk":
        return dusk(s)
    if name == "your-turn":
        motif(s, .005, .156, .629, .81)
        p(.105, 50, .51, .66, -.07, "palm")
        return s.room(.19, .74)
    if name == "time-low":
        p(.006, 38, .83, .548, 0, "palm")
        p(.032, 50, .39, .42, .07, "palm")
        p(.024, 57, .29, .36, -.063, "palm")
        t = clock(.43)
        throb = mode(t, 73.416, .076, .175) + .69 * mode(t, 220, .056, .074)
        throb += .26 * mode(t, 293.66, .061, .038)
        add(s.x, .004, taper(throb, .008, .04), 1.02)
        return s.room(.125, .618)
    if name == "all-in":
        p(.012, 38, .73, 3.1, -.15, "felt")
        p(.083, 45, .31, 2.7, .29)
        b(0, 38, .64, 4.24, -.19)
        b(.29, 33, .36, 3.9, .2)
        b(.669, 64, .31, 3.58, .68, -124)
        b(1.22, 57, .28, 2.67, -.71, -17)
        p(1.893, 76, .185, 1.94, -.46, "harmonic")
        return s.room(.51, 2.71)
    if name == "river-tension":
        t = clock(duration)
        b(0, 38, .5, duration * 1.45, -.21)
        b(.51, 45, .27, duration * 1.32, .17)
        b(1.17, 52, .21, duration * 1.23, -.48)
        b(1.97, 64, .238, 6.1, .53, -71)
        b(3.13, 69, .156, 4.57, -.64, -32)
        for pan in (-.71, .71):
            air = grain(rng, t, 370, 2020) + (t / duration) ** 3 * grain(rng, t, 2150, 7200)
            add(s.x, 0, air * (t / duration) ** 2, .078, pan)
        crescendo = envelope(t, (0, .11), (2.6, .36), (4.7, .65),
                             (5.91, 1), (5.975, 1), (6.026, 0))
        return s.room(.48, 2.6) * crescendo[:, None]
    if name == "win-small":
        motif(s, .013, .241, 1.06, .73)
        p(.583, 38, .64, 1.22, -.21, "felt")
        p(.649, 66, .54, 1.1, .21, "steel", -31)
        p(.68, 57, .29, .93, .29, "felt")
        return s.room(.29, 1.11)
    if name == "win-big":
        p(.007, 43, .64, 2.28, -.26)
        b(0, 50, .29, 3.35, -.5)
        motif(s, .123, .467, 2.61, .87)
        p(1.31, 35, .58, 1.42, -.22, "felt")
        b(.719, 66, .24, 3.2, .69, -152)
        b(1.655, 69, .196, 3.65, -.64, -41)
        p(1.87, 66, .55, 1.79, .12, "steel", -44)
        p(2.324, 64, .45, 1.39, .16)
        s.shift(2.54, .151, .026, -.28)
        p(2.72, 38, .87, 2.99, -.18)
        b(2.53, 38, .27, 2.99, .02)
        for i, note in enumerate((50, 57, 62, 66)):
            p(2.771 + .061 * i, note, .47 - .05 * i, 2.66, .31, "felt")
        p(3.27, 74, .34, 2.02, -.44, "harmonic")
        return s.room(.5, 3.13)
    if name == "lose":
        p(.007, 35, .59, 2.51, -.13, "felt")
        p(.086, 62, .77, 1.19, .23, "steel", -23)
        p(.64, 57, .57, 1.24, .17)
        p(.979, 54, .59, 1.44, .03, "steel", 14)
        b(.12, 50, .12, 2.47, -.51, -26)
        return s.room(.36, 1.99)
    if name == "title":
        p(.019, 38, .91, 4.03, -.21, "steel", -17)
        p(.119, 45, .39, 3.87, .17, "felt")
        b(0, 38, .24, 6.91, -.14)
        s.shift(.71, .162, .039, -.31)
        motif(s, .928, .86, 3.62)
        b(.861, 69, .19, 5.89, .65, -139)
        b(2.31, 66, .19, 4.27, -.54, -59)
        p(3.706, 50, .67, 3.61, .16, "felt")
        p(3.814, 54, .42, 3.39, .29, "felt")
        p(4.56, 57, .39, 2.64, -.26)
        p(4.614, 74, .27, 2.62, -.42, "harmonic")
        return s.room(.48, 3.86)
    raise ValueError(name)
