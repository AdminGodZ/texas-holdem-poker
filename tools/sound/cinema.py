"""Frame cues for the last two cards. All times are seconds from the animation cut."""

import numpy as np
from scipy import signal

from dsp import SR, add, samples, taper
from studio import clip, play, room

# Duration and loudest 400 ms at default effects volume, before layering.
REVEALS = {
    "turn-lift": (1.90, -24),
    **{f"turn-land-{n}": (1.86, -21) for n in range(1, 4)},
    "river-lift": (2.40, -20.5),
    "river-lift-long": (3.40, -19.5),
    **{f"card-slam-{n}": (1.42, -12.3) for n in range(1, 4)},
    "river-boom": (2.85, -16.2),
    "river-quake": (3.92, -11.55),
}

DRUM = "Timpani1_Hit_v3_rr1_Sum"
TREE = "867699"
SPLIT = "624150"
BREATH = "471854"
BOTTLES = "164343"
SPIN = "485744"


def fragment(name, start, length, speed=1, lo=75, hi=13500, reverse=False):
    """Cut a gesture from a longer take, then vary pitch without moving the cut."""
    y = clip(name, lo=lo, hi=hi)[samples(start):samples(start+length)]
    if reverse:
        y = y[::-1]
    y = signal.resample_poly(y, 1000, round(1000*speed))
    y = taper(y, .003, .024)
    return y / abs(y).max()


def halo(x, at, level, length, pan, speed=1):
    # Catch the sound of already vibrating strings, without the fingers.
    for note, weight, side in [(1, 1, pan), (1.5, .56, -pan)]:
        y = clip("KSHarp_D4_mf", speed*note, lo=210, hi=7200)
        add(x, at, taper(y[:samples(length)], .24, length*.61), level*weight, side)


def turn_lift(x):
    play(x, 0, "card-slide-6", .43, .92, -.16)
    play(x, .026, "cloth-heavy", .105, .87, -.18)
    play(x, .11, "swing", .23, .45, .18)
    halo(x, .12, .096, 1.42, .46)
    halo(x, .37, .04, 1.02, -.42, 2)
    add(x, .28, fragment(BREATH, 2.41, 1.3, 1.4, 410, 6600, True), .019, -.51)
    # Soft reflections of the same overtone, alternating across the table.
    for at, pan, pitch, level in [(.75, -.63, 1.125, .029), (.93, .58, 1.5, .033),
                                  (1.12, -.34, 1.125, .025)]:
        play(x, at-.081, "swing3", .038, .98, pan, lo=450, hi=7100)
        bell = clip("glock_medium_G4", pitch, lo=1200)
        add(x, at-.03, taper(bell[:samples(.456)], .025, .39), level, pan)
        play(x, at-.009, "card-shove-3", .041, 1.46, pan, length=.086, strike=True)
        play(x, at-.006, "beltHandle2", .025, 1.41, -pan, length=.093, lo=3400)
    # Let the last reflection disappear before the short drop.
    play(x, 1.739, "swing", .29, .93, .07, lo=195)
    play(x, 1.764, "card-shove-2", .28, .92, -.08, length=.101)
    return room(x, .49, .83)


def snap(x, n, level):
    # Dry, very close paper. The room answers the hand and the table only.
    play(x, 0, f"card-shove-{n}", level, .79, lo=340, hi=11600, strike=True, length=.046)
    play(x, .001, f"card-slide-{n}", level*.94, [.96, .89, .93][n-1],
         lo=380, strike=True, length=.031)
    play(x, .007, f"card-place-{n}", level*.98, .86, lo=280, strike=True, length=.033)
    play(x, 0, "card-slide-4", level*.5, 1.06, lo=420, hi=10300, length=.048, strike=True)


def turn_land(x, n):
    play(x, .009, f"bookPlace{n}", .77, [.89, .75, .81][n-1], hi=4700, strike=True)
    play(x, .013, f"impact_plank_medium_00{2*n-2}", .66, .83, lo=59)
    play(x, .019, "impact_wood_heavy_000", .41, .91, lo=44)
    play(x, .037, "card-shove-4", .39, .68)
    # A soft puff, then the gold from the spin ringing through the table.
    play(x, .082, "cloth2", .21, .81, -.56, hi=4400)
    play(x, .096, "impact_mining_001", .055, .85, .39, lo=1250)
    halo(x, 0, .235, 1.54, -.59, [1, .75, 1][n-1])
    halo(x, .146, .116, 1.42, .54, [1.5, 1.5, .75][n-1])
    add(x, .032, fragment(BREATH, 2.54, 1.29, 1.18, 480, 6400, True), .025, -.39)
    for i, pitch in enumerate([.75, 1.125, 1.5]):
        bell = clip("glock_medium_G4", pitch, lo=710, hi=7300)
        add(x, .023 + .143*i, taper(bell[:samples(1.1)], .153, .81),
            [.045, .026, .013][i], [.4, -.71, .53][i])
    x = room(x, .52, 1.68)
    snap(x, n, 1.09)
    return x


def pulse(x, at, weight):
    # The first contact is felt in the chest, the second is closer to the ear.
    play(x, at-.006, "impact_wood_heavy_000", .93*weight, .91, lo=38, hi=345, strike=True)
    play(x, at-.004, "impact_plank_medium_002", .57*weight, .72, lo=55, hi=460, strike=True)
    play(x, at+.129, "impact_punch_heavy_001", .48*weight, .77, lo=45, hi=410, strike=True)


def river_lift(rng, x, duration):
    play(x, 0, "card-slide-7", .52, .89, -.17)
    play(x, .014, "card-place-3", .39, .73, .16, strike=True)
    play(x, .041, "cloth2", .33, .92, -.18)
    play(x, .16, "swing3", .31, .4, .29)
    play(x, .25, "cloth-heavy", .28, .52, -.32, lo=92)
    play(x, .27, DRUM, .2, .8, lo=38, hi=410, length=1.2)
    beats = [1, 1.55] if duration < 3 else [1.1, 1.8, 2.45]
    for i, at in enumerate(beats):
        strength = .74 + .31*i
        pulse(x, at, strength)
        play(x, at-.003, DRUM, .38*strength, 1.17, lo=46, hi=510, length=.33, strike=True)
    # As the wood bends, chips lift by fractions and fall back in little groups.
    windup = duration - .5
    for i in range(17):
        u = (i+rng.random())/17
        at = .81 + (windup-.81)*(1-(1-u)**1.47)
        play(x, at, f"chips-stack-{1+i%6}", .022+.109*u*u, rng.uniform(.58, .96),
             rng.uniform(-.75, .75), hi=8100)
    add(x, windup-.79, fragment(TREE, 0, .58, .75, hi=4500), .135, -.44)
    # Pull the breath and a reversed drum skin towards the wind-up.
    for pan, pitch in [(-.74, 1.1), (.74, 1.16)]:
        air = fragment(BREATH, 2.01, 2, pitch, 165, 7100)
        span = min(samples(windup-.37), len(air))
        air = taper(air[-span:], .42, .09)
        add(x, windup+.31-span/SR, air, .18, pan)
    add(x, windup-.71, fragment(DRUM, 0, 1.04, 1.03, 42, 660, True), .73)
    add(x, windup, fragment("cloth-heavy", 0, .21, .75, reverse=True), .68, .28)
    add(x, windup, fragment(TREE, 2.52, .45, 1.46, 90, 3500, True), .45, -.42)
    play(x, duration-.16, "swing", .84, .84, .05)
    play(x, duration-.164, "cloth3", .49, 1.33, -.27, hi=5500, length=.12)
    play(x, duration-.126, "card-shove-4", .68, .88, -.17, length=.096)
    return room(x, .38, .79)


def slam(x, n):
    # The flash coincides with the paper and palm. Fracture starts on unfreeze.
    at = [.015, .012, .017][n-1]
    play(x, at, f"bookPlace{n}", .89, [.8, .95, .83][n-1], hi=7600, strike=True)
    play(x, at+.002, "impact_punch_heavy_001", .76, .78, lo=43)
    play(x, at, f"impact_plank_medium_00{2*n-2}", 1.03, [.78, .97, .72][n-1], lo=54)
    play(x, .018, "doorClose_4", .71, .59, hi=950, length=.159)
    play(x, .061, "impact_plate_medium_001", .56, .68, lo=50)
    play(x, .058, "chainmail2", .59, .62, -.24, hi=5900)
    add(x, .061, fragment(SPLIT, [.024, .35, .72][n-1], .32, [.74, .59, .65][n-1],
                         lo=93, hi=9100), .81, [.24, -.33, .31][n-1])
    add(x, .086, fragment(TREE, [.06, .48, .18][n-1], .56, .72, hi=6300), .43, -.59)
    play(x, .011, DRUM, .93, [.91, .8, .99][n-1], lo=40, hi=550, length=.62, strike=True)
    play(x, .032, "impact_wood_heavy_000", .83, 1.07, lo=40, strike=True)
    add(x, .038, fragment(TREE, 2.9, .48, .76, 48, 1260), .64, .11)
    if n == 2:
        play(x, .07, "doorClose_4", .84, .73, -.29, hi=1850, length=.208)
    x = room(x, .56, 1.19)
    snap(x, n, 1.36)
    return x


def aftermath(rng, x, quake):
    # An actual tree hitting the ground, a broad membrane and a second return.
    play(x, .025, DRUM, 1.06, .69 if quake else .83, lo=35, strike=True)
    play(x, .085, "doorClose_4", .77, .53, .15, hi=870, length=.353)
    play(x, .28, DRUM, .94, .84 if quake else .71, lo=36)
    add(x, .083, fragment(BREATH, 2.3, 1.91, .86, 180, 3800, True), .16, -.48)
    add(x, .134, fragment(TREE, 2.43, 2.21, .79 if quake else .98, 34, 4200), .91, -.24)
    add(x, .22, fragment(TREE, .23, 1.08, .79, hi=7300), .35, .65)
    play(x, .48, "impact_wood_heavy_000", .66, .74, lo=34)
    play(x, .51, "wood-small", .31, .74, -.51)
    # Glass on the far side, chips and falling splinters closer to the listener.
    for i, at in enumerate([.37, .49, .68, .77, .96, 1.21]):
        pan = -.74 if i%2 else .67
        play(x, at, "impact_glass_medium_003" if i%2 else "impact_glass_light_001",
             .079/(1+at), rng.uniform(.63, 1.03), pan, hi=8700)
        play(x, at+.019, "chip-lay-3", .25/(1+at), .89, pan)
    for i in range(24 if quake else 17):
        at = .32 + rng.random()**1.56 * (1.9 if quake else 1.24)
        play(x, at, f"chips-stack-{1+i%6}", .18/(1+at), rng.uniform(.58, 1),
             rng.uniform(-.85, .85), hi=9400)
    play(x, .668, BOTTLES, .153 if quake else .126, .73, .72, hi=6600)
    if quake:
        play(x, .006, "impact_plank_medium_000", 1.18, .82, lo=48, strike=True)
        play(x, .016, "impact_wood_heavy_000", 1.2, .91, lo=37, strike=True)
        play(x, .034, "impact_plate_medium_001", .91, .68, lo=64)
        play(x, .114, "chainmail2", .73, .42, .37, hi=3260)
        play(x, .63, "doorClose_4", .67, .38, .29, hi=940)
        add(x, .72, fragment(TREE, 2.48, 1.76, .65, 45, 1850), .63, .28)
        play(x, 1.11, "chainmail2", .18, .57, -.69)
        play(x, 1.42, "beltHandle2", .17, .56, -.6)
        play(x, 1.62, "metal-small3", .096, .56, -.61, hi=7000)
        play(x, 1.74, "impact_glass_medium_003", .079, .69, .48)
        spin = clip(SPIN, 1.93, lo=170, hi=6400)
        add(x, 2.14, taper(spin, .22, .18), .047, .36)
        play(x, 3.214, "chip-lay-3", .093, .79, .35)
    return room(x, .68, 2.56 if quake else 2.01)


def reveal(rng, name, duration):
    x = np.zeros((samples(duration), 2))
    if name == "turn-lift":
        return turn_lift(x)
    if name.startswith("turn-land-"):
        return turn_land(x, int(name[-1]))
    if name.startswith("river-lift"):
        return river_lift(rng, x, duration)
    if name.startswith("card-slam-"):
        return slam(x, int(name[-1]))
    return aftermath(rng, x, name == "river-quake")
