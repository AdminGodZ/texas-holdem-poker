"""Hands, cards and stacks of chips on felt over wood."""

import numpy as np

from dsp import TAU, add, clock, drift, grain, mode, ramp, samples, taper
from studio import clip, play, room


def takes(name, count, seconds, level):
    return {f"{name}-{i+1}": (seconds, level) for i in range(count)}


# Seconds and loudest 400 ms at the default slider setting.
EFFECTS = {
    **takes("card-deal", 8, .675, -31.5),
    **takes("card-flip", 4, .626, -26.5),
    **takes("card-place", 3, .86, -23),
    **takes("card-fold", 3, .82, -28),
    **takes("card-gather", 3, 1.22, -28),
    "shuffle": (2.47, -28),
    "river-lift": (1.1, -24),
    "river-lift-long": (2.0, -24),
    "card-slam-1": (1.3, -15), "card-slam-2": (1.3, -16.1), "card-slam-3": (1.3, -16.5),
    "river-boom": (2.72, -22),
    **takes("chips-bet", 4, .9, -27),
    **takes("chips-raise", 3, .96, -25.5),
    "chips-all-in": (2.14, -23.5),
    "chips-collect": (1.2, -27),
    "chips-win": (2.14, -29),
    **takes("check", 4, .43, -27),
    "check-5": (.31, -30.5),
}
INTERFACE = {"ui-tap": (.16, -33), "ui-open": (.36, -32), "ui-error": (.42, -31)}


def tabletop(rng, pitch=1):
    t = clock(.33)
    wood = sum(level * mode(t, hz * pitch, life, .07, rng.uniform(-.8, .8))
               for hz, level, life in [(105, .75, .056), (171, .65, .038),
                                       (282, .58, .026), (417, .42, .018), (691, .18, .01)])
    wood += grain(rng, t, 115, 570) * np.exp(-t / .019)
    return taper(wood / abs(wood).max(), .001, .04)


def brush(rng, length, colour=1):
    t = clock(length)
    pressure = np.sin(np.pi*t/length)**1.4 * (1 + .15*drift(rng, t, 36))
    fibres = grain(rng, t, 370*colour, 2920*colour) + .35*grain(rng, t, 2800, 8600)
    return pressure * fibres


def square(x, rng, at, take, weight, pan=0):
    play(x, at, f"bookPlace{take}", .58*weight, 1.19, pan, hi=6100, strike=True)
    play(x, at, f"card-slide-{take}", .66*weight, .89, pan, strike=True)
    add(x, at, tabletop(rng, 1.12), .34*weight, pan)


def riffle(rng, x):
    play(x, 0, "bookFlip2", .34, 1.07)
    # The two halves interleave, then the bent cards spring back more rapidly.
    for at, span, take in [(.32, .66, 1), (1.18, .52, 2)]:
        play(x, at, f"card-fan-{take}", .51, 1.01 if take == 1 else 1.62,
             length=span, lo=390)
        for i in range(37):
            u = (i + rng.uniform(0, .9))/37
            when = at + span * (1 - (1-u)**1.38)
            pitch = (.71 + .51*u) * rng.uniform(.85, 1.11)
            play(x, when, f"card-slide-{rng.integers(1,4)}", rng.uniform(.1, .32),
                 pitch, length=.035, lo=470)
    play(x, 1.76, "card-shove-4", .39, .96)
    square(x, rng, 2.07, 1, .98)
    square(x, rng, 2.24, 2, .67)


def glide(rng, x, at, n, strength, pan=0):
    # Only the rub after the initial flick. Fade into the continuing contact.
    y = clip(f"card-shove-{1+n%4}", rng.uniform(.55, .74), lo=270, hi=8300)
    rub = taper(y[samples(.094):], .048, .095)
    add(x, at, rub, strength, pan)


def gather(rng, x, n):
    # The far cards come in from the sides, then the dealer lifts the packet.
    side = .53 if n == 2 else -.53
    play(x, 0, f"card-shove-{n}", .37, .71, side)
    add(x, 0, brush(rng, .59, .48), .046)
    for i in range(5):
        at = .036 + i * .09 + rng.uniform(-.022, .022)
        pan = (-1)**i * side * (1 - at)
        glide(rng, x, at, n+i, .41, pan)
        play(x, at, f"card-slide-{1+(n+i)%8}", rng.uniform(.11, .23),
             rng.uniform(.75, .99), pan, hi=9000)
    play(x, .51, "bookFlip2", .42, .98 + n*.06)
    play(x, .56, "handleSmallLeather2", .3, .95)
    square(x, rng, [.83, .927, .786][n-1], n, .75)
    if n != 2:
        square(x, rng, 1.004, 2, .49)


def cards(rng, x, family, n):
    if family == "card-deal":
        # Leave the deck quietly. The landing is the only accented beat.
        speed = rng.uniform(.84, 1.04)
        play(x, 0, f"card-slide-{n}", rng.uniform(.115, .22), speed,
             length=.092, lo=690, hi=8000, strike=True)
        add(x, 0, brush(rng, rng.uniform(.24, .37), .46), .013)
        glide(rng, x, .068, n, .135)
        at = .412 + rng.uniform(-.008, .008)
        play(x, at, f"card-shove-{1+n%4}", .43, speed*1.23, length=.139,
             lo=250, hi=7200, strike=True)
        add(x, at, tabletop(rng, 1.32), .058)
        add(x, at-.074, brush(rng, .19, .56), .023)
    elif family == "card-fold":
        play(x, 0, f"card-shove-{n}", .63, [.82, .74, .76][n-1])
        play(x, [.076, .132, .182][n-1], f"card-shove-{n+1}", .51, [.67, .59, .64][n-1])
        add(x, .072, brush(rng, .558, .56), .038)
        glide(rng, x, .253, n, .41)
        glide(rng, x, .369, n+2, .28)
        play(x, .417, "handleSmallLeather2", .22, .78)
    elif family == "card-gather":
        gather(rng, x, n)
    elif family == "shuffle":
        riffle(rng, x)
    else:
        # Align the peak to the touch, allowing for the short codec lead-in.
        heavy = family == "card-place"
        at = .409 if heavy else .29
        play(x, 0, f"card-place-{n}", .25, .84, hi=9800, strike=True)
        glide(rng, x, .016, n, .19)
        add(x, 0, brush(rng, at, .68), .018)
        play(x, at, f"card-slide-{n}", .82, .76 if heavy else 1, lo=370, strike=True)
        play(x, at+.004, f"card-place-{n}", .64, .72 if heavy else 1.02, lo=280, strike=True)
        add(x, at, tabletop(rng, .94 if heavy else 1.2), .66 if heavy else .17)
        if heavy:
            play(x, at+.003, f"bookPlace{n}", .72, .74, hi=6000, strike=True)
            play(x, at, f"card-shove-{n}", .42, .86, hi=9600, length=.09, strike=True)
    return room(x, .23 if family == "card-place" else .14)


def sweep(rng, x, family):
    # A broad push across the felt, then a scattering of individual stacks.
    fronts = {
        "chips-collect": [(.058, .59), (.33, .87), (.56, 1), (.874, .57)],
        "chips-win": [(.027, .43), (.346, .73), (.63, .89), (.837, .66),
                      (1.148, 1), (1.46, .62), (1.798, .41)],
        "chips-all-in": [(.043, .76), (.296, .53), (.558, .97), (.772, .8),
                         (.936, 1), (1.114, .86), (1.426, .58), (1.77, .28)]
    }[family]
    end = fronts[-1][0]
    direction = -1 if family == "chips-win" else 1
    add(x, 0, brush(rng, end*.84, .46), .049)
    if family == "chips-win":
        play(x, 0, "chips-handle-2", .26, .93, .24, hi=8200)
    elif family == "chips-collect":
        play(x, 0, "chips-handle-4", .45, .81, -.36, hi=10900)
    else:
        play(x, 0, "chips-handle-5", .39, .73, -.31, hi=11100)
    play(x, end*.19, "dropLeather", .29 if family == "chips-all-in" else .18,
         .62, -.16*direction, hi=1600)
    # The weight comes from the stack hitting the felt. Only its rim rings.
    top = 7900 if family == "chips-win" else 10600
    for at, weight in fronts:
        pan = (at/end-.5)*direction
        play(x, at, f"chips-handle-{rng.choice([2, 4, 4, 6])}",
             .24*weight, rng.uniform(.68, .91), pan, hi=top, length=.18)
        play(x, at+.016, "chip-lay-3", .38*weight, .93 + weight*.25, pan, length=.07)
        add(x, at, tabletop(rng), .24*weight, pan)
        for j in range(rng.integers(3, 6)):
            play(x, at+rng.uniform(0, .108), f"chips-stack-{rng.integers(1,7)}",
                 weight*rng.uniform(.23, .59), rng.uniform(.56, .85),
                 pan + rng.uniform(-.3, .3), hi=top)
    play(x, end+.061, "chip-lay-3", .43, .9)
    if family == "chips-win":
        play(x, end+.103, "chips-stack-4", .26, .87, .32, hi=top)


def chips(rng, x, family, n):
    if family in ("chips-bet", "chips-raise"):
        play(x, 0, f"chips-handle-{[1, 2, 4, 6][n-1]}", .21, .95, length=.156, hi=9200)
        add(x, 0, brush(rng, .49, .4), .019)
        play(x, [.158, .133, .193, .121][n-1], "handleSmallLeather2",
             [.105, .15, .082, .117][n-1], [.63, .57, .75, .54][n-1], hi=3200)
        if family == "chips-bet":
            times = [[.465, .541], [.501, .544, .627], [.481, .57], [.525, .593, .629]][n-1]
        else:
            times = [[.456, .509, .584, .642, .683], [.472, .497, .547, .606, .677],
                     [.492, .561, .591, .683]][n-1]
        for j, at in enumerate(times):
            weight = rng.uniform(.42, .73) if j else 1
            play(x, at, f"chips-stack-{1+(n+j)%6}", weight, rng.uniform(.68, .91), strike=True)
            play(x, at+rng.uniform(.009, .028), f"chips-collide-{1+(n+j)%4}",
                 .47*weight, rng.uniform(.75, .94))
            add(x, at, tabletop(rng, 1.35), .31*weight)
    else:
        sweep(rng, x, family)
    return room(x, .19)


def knock(rng, x, family, n):
    if family == "check":
        # Time, die recording, weight and playback speed of each knuckle contact.
        gestures = [
            [(0, 1, 1, .84), (.124, 2, .74, .91)],
            [(0, 2, .47, .79), (.198, 3, 1, .72)],
            [(0, 3, 1, .97), (.094, 1, .53, 1.02)],
            [(0, 1, .8, .68), (.157, 3, .94, .73)],
            [(0, 2, 1, .85)],
        ]
        for at, die, force, speed in gestures[n-1]:
            play(x, at, f"die-throw-{die}", .8*force, speed, hi=5500, length=.067)
            add(x, at, tabletop(rng, speed*1.32), .62*force)
    elif family == "ui-tap":
        play(x, 0, "chip-lay-2", .72, .7, hi=6400)
        add(x, 0, tabletop(rng, 1.85), .46)
    elif family == "ui-open":
        play(x, 0, "handleSmallLeather2", .72, 1.3)
        play(x, .076, "metalClick", .51, 1.06, hi=6900)
    else:
        play(x, 0, "bookClose", .69, .97, hi=3700)
        play(x, .116, "bookClose", .52, .71, hi=2900)
    return room(x, .11)


def lift(rng, x, duration):
    # Snatch, suspension, downswing. Keep the hand movements the same length
    # while the longer hold lets the low air grow and recede between them.
    play(x, 0, "card-slide-7", .56, .86, -.08)
    play(x, .016, "cloth2", .23, 1.27, -.24)
    add(x, 0, brush(rng, .29, .71), .063, .29)
    t = clock(duration)
    reach = ramp(t, .37) * (1 - ramp(t-.32, .34))
    fall = ramp(t-duration+.53, .5)
    hold = np.sin(np.pi*t/duration)**2
    for side in (-.78, .78):
        air = grain(rng, t, 86, 385)
        add(x, 0, air * (.026*reach + .019*hold + .093*fall), 1, side)
        rush = grain(rng, t, 300, 1440) + .45*grain(rng, t, 1440, 7540)*fall
        add(x, 0, rush * fall**2, .087, side)
    play(x, duration-.39, "cloth3", .4, .89, .24, reverse=True, length=.36)
    play(x, duration-.23, "card-shove-3", .26, .93, reverse=True, length=.19)
    return room(x, .24)


def glass(rng):
    # The glass bounces twice on its base. Its rim keeps ringing between taps.
    t = clock(.42)
    ring = sum(a*mode(t, hz, life, phase=rng.uniform(-1, 1))
               for hz, a, life in [(1492, .44, .076), (1501, .37, .083),
                                   (2890, .22, .035), (4521, .17, .024)])
    return taper(ring * np.exp(-t/.19), .001, .047)


def slam(rng, x, n):
    # The palm and the wood follow the dry paper by 15 to 18 ms.
    at = [.018, .015, .017][n-1]
    play(x, at, f"bookPlace{n}", .94, [.8, .95, .83][n-1], hi=7200, strike=True)
    play(x, at+.002, "doorClose_4", .59, .6, hi=875, length=.117)
    add(x, at+.001, tabletop(rng, [.89, .99, 1.05][n-1]), 1.02)
    t = clock(.56)
    add(x, at+.002, mode(t, [84, 78, 88][n-1], .129, 1.27) + .54*mode(t, 161, .091, .47), .53)
    add(x, at+.004, grain(rng, t, 144, 435) * np.exp(-t/.098), .22)
    # Separate groups of chips drop from different heights, then settle.
    side = -.68 if n == 2 else .69
    for j, when in enumerate((.095, .113, .162, .234, .258, .374, .493)):
        play(x, when + rng.uniform(-.01, .01), f"chips-stack-{1+(j+n)%6}",
             .18*(1-when*1.43), rng.uniform(.58, .84), rng.uniform(-.84, .84), hi=9700)
    play(x, .14+n*.026, "chip-lay-3", .17, .89, -side)
    if n == 3:
        play(x, .32, "chips-handle-1", .051, .63, -.48)
    add(x, .138+n*.013, glass(rng), .043, side)
    add(x, .286+n*.017, glass(rng), .013, side)
    x = room(x, .58, 1.32)

    # Keep the fast edge and the flex of the card out of the room return.
    play(x, 0, f"card-shove-{n}", 1.32, .77, lo=330, hi=11500, strike=True, length=.052)
    play(x, .002, f"card-slide-{n}", 1.15, [.96, .89, .93][n-1], lo=390, strike=True, length=.031)
    play(x, .008, f"card-place-{n}", 1.33, .83, lo=370, strike=True, length=.033)
    play(x, 0, "card-slide-4", .77, 1.06, lo=420, hi=10300, length=.048, strike=True)
    play(x, .01, "card-shove-4", .81, .91, lo=520, hi=10800, length=.091)
    return x


def boom(rng, x, duration):
    t = clock(duration)
    phase = TAU * (36.7*t + 10*(1-np.exp(-t/.23)))
    body = np.sin(phase) + .32*np.sin(2*phase) + .23*np.sin(4*phase)
    add(x, 0, body * np.exp(-t/.61)*ramp(t-.115, .194))
    for side in (-.8, .8):
        cloud = grain(rng, t, 69, 285) * np.exp(-t/.55)
        add(x, 0, cloud*ramp(t-.09, .179), .37, side)
    return room(x, .3, 1.75)


def foley(rng, name, duration):
    family = name.rsplit("-", 1)[0] if name[-1].isdigit() else name
    n = int(name[-1]) if name[-1].isdigit() else 1
    stereo = family in ("card-gather", "card-slam", "river-boom", "river-lift", "river-lift-long",
                        "chips-all-in", "chips-collect", "chips-win")
    x = np.zeros((samples(duration), 2) if stereo else samples(duration))
    if family == "card-slam":
        return slam(rng, x, n)
    if family.startswith("river-lift"):
        return lift(rng, x, duration)
    if family == "river-boom":
        return boom(rng, x, duration)
    if family.startswith("chips-"):
        return chips(rng, x, family, n)
    if family.startswith("card-") or family == "shuffle":
        return cards(rng, x, family, n)
    return knock(rng, x, family, n)
