"""Original calls and responses in D minor, played on single sampled notes."""

import numpy as np

from dsp import add, clock, filter_audio, grain, mode, samples, taper
from cinema import pulse
from studio import clip, play, room

CUES = {"your-turn": (1.17, -28), "time-low": (.93, -27), "win-small": (1.91, -26),
        "win-big": (3.63, -21.5), "lose": (1.57, -31), "all-in": (4.42, -21),
        "river-tension": (6.15, -26)}

KEYS = {37: "1_rr1_008", 57: "1_rr1_018", 69: "1_rr1_024",
        65: "2_rr1_022", 73: "2_rr1_026", 81: "2_rr1_030"}


def piano(x, at, note, level, length, attack=.001):
    root = min(KEYS, key=lambda key: abs(note - key))
    key = clip("Player_dyn" + KEYS[root], 2**((note-root)/12), lo=32, hi=10900)
    y = taper(key[:samples(length)], attack, length*.39)
    # Let the hammers speak through the felt.
    y = y + .74*filter_audio(y, lo=1480)
    add(x, at, y, level, np.clip((note - 59)/64, -.22, .23))


def chime(x, at, note, level, length):
    bell = clip("glock_medium_G4", 2**((note-79)/12))
    add(x, at, taper(bell[:samples(length)], .004, length*.68), level, .28)


def win(x, big):
    # Two pickup notes in the same shape as the turn reminder.
    piano(x, .008, 57, .43, 1.38)
    piano(x, .134, 62, .57, 1.59)
    piano(x, .262, 65, .47, 1.51)
    play(x, .242, "BKCtbss_Pizz_D1_v1_rr1", .68, 1, lo=36, length=1.49)
    if not big:
        piano(x, .292, 74, .51, 1.4)
        chime(x, .303, 74, .086, 1.3)
        return
    piano(x, .42, 69, .66, 1.52)
    chime(x, .437, 81, .074, 1.05)
    piano(x, .65, 72, .51, 1.54)
    piano(x, .78, 74, .59, 1.68)
    play(x, 1.044, "BKCtbss_Pizz_D1_v1_rr1", .71, 1.5, lo=36)
    piano(x, 1.054, 50, .44, 2.46)
    piano(x, 1.093, 65, .42, 2.31)
    piano(x, 1.148, 81, .61, 2.16)
    piano(x, 1.218, 74, .49, 2.28)
    chime(x, 1.158, 81, .145, 1.98)
    play(x, 1.152, "KSHarp_D4_mf", .27, 1.5, -.23, length=1.9)


def stakes(rng, x, name, duration):
    # The bow comes up behind the piano, leaving the initial attack clear.
    bowed = clip("BKCtbss_SusNV_D1_v1_rr1", lo=43, hi=2800)
    tremolo = clip("trem_D2_v1_1", lo=110, hi=3800)
    if name == "all-in":
        play(x, 0, "doorClose_4", .63, .39, hi=640, length=.32)
        add(x, .01, mode(clock(2.5), 55, .54, .87), .91)
        piano(x, 0, 38, 1, 4.4)
        piano(x, .21, 57, .36, 3.75)
        piano(x, .063, 50, .65, 2.11)
        add(x, 0, taper(bowed[:samples(4.33)], 1.6, 1.88), .58, -.14)
        add(x, .4, taper(tremolo[:samples(3.9)], 2.33, 1.53), .26, .27)
    else:
        # Three seconds alone, then yield the low end to the long lift.
        add(x, 0, taper(bowed[:samples(3.74)], 1.5, 1.48), .22, -.24)
        add(x, .21, taper(tremolo, 2.68, 1.94), .33, .31)
        piano(x, .34, 57, .13, 4.9, 2.1)
        piano(x, .81, 72, .085, 4.97, 2.63)
        for at, weight in [(.16, .28), (1.42, .34), (2.53, .39)]:
            pulse(x, at, weight)
        return taper(x, .003, .81)
    t = clock(duration)
    for side in (-.82, .82):
        add(x, 0, taper(grain(rng, t, 96, 414), duration*.71, duration*.36), .018, side)


def cue(rng, name, duration):
    x = np.zeros((samples(duration), 2))
    if name == "your-turn":
        piano(x, 0, 62, .61, .65)
        piano(x, .158, 69, .57, .86)
        chime(x, .16, 81, .071, .79)
    elif name == "time-low":
        piano(x, 0, 69, .71, .37)
        piano(x, .27, 69, .57, .49)
        for at in (0, .27):
            play(x, at, "chip-lay-1", .38, .61)
            chime(x, at, 81, .074, .42)
    elif name == "lose":
        piano(x, 0, 57, .59, 1.25)
        piano(x, .284, 50, .54, 1.19)
    elif name.startswith("win"):
        win(x, name == "win-big")
    else:
        stakes(rng, x, name, duration)
    return room(x, .28, 1.54)
