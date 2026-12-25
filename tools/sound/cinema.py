"""Frame cues for the last two cards. All times are seconds from the animation cut."""

import numpy as np
from scipy import signal

from dsp import SR, add, clock, ramp, samples, taper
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
GUST = "655669"
WIND = "509560"
PAPER = "320913"
BREATH = "471854"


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
        add(x, at-.03, taper(bell[:samples(.456)], .032, .39), level, pan)
        play(x, at-.009, "card-shove-3", .034, 1.39, pan, length=.084, hi=9500, strike=True)
    # Let the last reflection disappear before the short drop.
    play(x, 1.739, "swing", .26, .93, .07, lo=195)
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


def air(length, start, speed, lo, hi):
    """Let the recorded gust slow and darken as it travels away from the card."""
    y = clip(GUST, lo=lo, hi=hi)
    t = clock(length)
    step = speed * (.72 + .38*np.exp(-t/.21))
    return np.interp(start*SR + np.cumsum(step), np.arange(len(y)), y)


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
    # Small groups of chips tremble before the air draws in.
    windup = duration - .5
    for i in range(17):
        u = (i+rng.random())/17
        at = .81 + (windup-.81)*(1-(1-u)**1.47)
        play(x, at, f"chips-stack-{1+i%6}", .017+.078*u*u, rng.uniform(.58, .96),
             rng.uniform(-.75, .75), hi=7600)

    # The breath converges from the sides, accelerates and then cuts off.
    for side, start in [(-1, .85), (1, 1.81)]:
        y = air(.655, start, 1.01, 146, 4260)[::-1]
        pan = side*.83*(1-ramp(clock(.655), .62))
        add(x, duration-.755, taper(y, .49, .075), .38, pan)
    add(x, windup-.71, fragment(DRUM, 0, 1.04, 1.03, 42, 660, True), .73)
    add(x, windup, fragment("cloth-heavy", 0, .21, .75, reverse=True), .49, .28)
    breath = fragment(BREATH, 2.41, .94, 1.5, 340, 4100)
    add(x, duration-.743, taper(breath, .46, .066), .179, -.18)
    play(x, duration-.16, "swing", .43, .84, .05)
    play(x, duration-.164, "cloth3", .49, 1.33, -.27, hi=5500, length=.12)
    play(x, duration-.126, "card-shove-4", .68, .88, -.17, length=.096)
    return room(x, .35, .79)


def slam(x, n):
    # Keep the paper close and dry. The palm, the table and the drum skin
    # give the sound its weight in the first few frames of the flash.
    at = [.015, .012, .017][n-1]
    play(x, at, f"bookPlace{n}", .89, [.8, .95, .83][n-1], hi=7600, strike=True)
    play(x, at+.002, "impact_punch_heavy_001", .76, .78, lo=43)
    play(x, at, f"impact_plank_medium_00{2*n-2}", 1.03, [.78, .97, .72][n-1], lo=54)
    play(x, .018, "doorClose_4", .71, .59, hi=950, length=.159)
    play(x, .011, DRUM, .93, [.91, .8, .99][n-1], lo=40, hi=550, length=.62, strike=True)
    play(x, .032, "impact_wood_heavy_000", .83, 1.07, lo=40, strike=True)
    play(x, .048, "cloth-heavy", .61, [.69, .63, .72][n-1], -.21, hi=1900)
    play(x, .023, f"card-slide-{n+4}", .49, .78, .23, hi=8900, strike=True, length=.039)
    play(x, .059, "impact_punch_heavy_001", .65, .62, .13, lo=40, hi=1320)
    play(x, .068, DRUM, .59, .73 + .11*n, lo=43, hi=750, length=.39)
    if n == 2:
        play(x, .07, "doorClose_4", .84, .73, -.29, hi=1850, length=.208)
    x = room(x, .53, 1.19)
    snap(x, n, 1.36)
    return x


def wave(x, quake):
    # The first rush is narrow. Two different parts of the same gust travel
    # outwards together, reaching the sides of the table at 350 ms.
    length = 1.64 if quake else 1.23
    t = clock(length)
    spread = 1 - (1 - np.minimum(1, t/.33))**2.4
    for side, start in [(-1, .57), (1, 1.86)]:
        rush = air(length, start, .79, 115, 2580)
        trail = air(length, start+.48, .82, 107, 1570)
        y = rush*np.exp(-t/.36) + .47*trail*ramp(t, .165)
        add(x, .055, taper(y, .048, length*.93), .763, side*.91*spread)
    add(x, .056, taper(air(.61, 1.08, .87, 135, 2080), .062, .48), .55)
    # The resonance stays low and centred while the paper travels above it.
    pressure = fragment(WIND, 0, 1.61, .96 if quake else 1.17, 43, 670)
    add(x, .055, taper(pressure, .19, len(pressure)/SR*.91), .345)
    play(x, .025, DRUM, 1.06, .69 if quake else .83, lo=35, strike=True)
    play(x, .085, "impact_wood_heavy_000", .6, .81, .15, lo=33, hi=370, length=.28)
    play(x, .168, DRUM, .73, .73 if quake else .81, lo=36, hi=550, strike=True, length=.845)
    if quake:
        play(x, .006, "impact_plank_medium_000", 1.18, .82, lo=48, strike=True)
        play(x, .016, "impact_wood_heavy_000", 1.2, .91, lo=37, strike=True)
        play(x, .034, "impact_punch_heavy_001", .91, .68, lo=64)
        play(x, .114, "cloth-heavy", .71, .45, .37, hi=2850)
        play(x, .435, DRUM, .67, .64, lo=36, hi=470, length=.96)
        for side, start in [(-.73, .67), (.73, 1.8)]:
            echo = air(2.21, start, .59, 92, 2100)
            add(x, 1.102, taper(echo, .436, 1.65), .144, side)
        add(x, 1.17, taper(fragment(WIND, 1.32, 2.8, 1.27, 70, 680), .47, 1.77), .062)


def settling(rng, x, quake):
    # The fronts of the nearest cards lift first, then the far edges flutter.
    for when, start, pan in [(.108, .52, .19), (.219, 1.51, -.39), (.315, 2.1, -.6),
                             (.414, 1.06, .43), (.527, 2.61, -.31)]:
        y = fragment(PAPER, start, .18, rng.uniform(.86, 1.07), 390, 9400)
        add(x, when + (.048 if quake else 0), taper(y, .015, .051), .105, pan)

    # The chips come back first, in little groups along the path of the wind.
    first, last = (.45, .75) if quake else (.35, .6)
    for j, at in enumerate(np.linspace(first, last-.035, 4)):
        pan = rng.uniform(-.72, .72)
        play(x, at, "chip-lay-3", .12, rng.uniform(.83, 1.07), pan, length=.08)
        for k in range(3):
            play(x, at+k*.013, f"chips-stack-{1+(j+k)%6}", .102/(1+k*.64),
                 rng.uniform(.64, .92), pan, hi=9100)

    # Six cards settle right to left. Allow for the codec lead and the few
    # milliseconds of paper flex before each sample's strongest contact.
    times = (.82, .832, .844, .856, .868, .88) if quake else (.74, .76, .78, .80, .82, .86)
    for i, at in enumerate(times):
        pan = .76 - .304*i
        level = [.38, .217, .284, .213, .25, .32][i]
        play(x, at-.008, f"card-slide-{i+1}", level, [.79, .93, .88, .92, .73, .85][i],
             pan, lo=205, hi=11000, strike=True, length=.027)
        play(x, at-.006, f"card-place-{i%4+1}", level*.87, .84, pan, lo=134, hi=7540,
             strike=True, length=.031)
        play(x, at+.123-i*.004, f"card-slide-{i+1}", level*.27, 1.08, pan,
             strike=True, length=.036, hi=5900)


def aftermath(rng, x, quake):
    wave(x, quake)
    x = room(x, .28, 2.11 if quake else 1.54)
    # The air leaves the table as the cards touch down.
    t = np.arange(len(x)) / SR
    down = .82 if quake else .74
    x *= (1-.42*ramp(t-down+.21, .22)*(1-ramp(t-down-.12, .33)))[:, None]
    settling(rng, x, quake)
    return room(x, .1, .55)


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
