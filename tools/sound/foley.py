"""Near-field sounds of paper, clay composite and felt over wood."""

import numpy as np

from dsp import add, clock, drift, envelope, filter_audio, grain, mode, samples, taper

# Duration, playback gain and target decoded true peak.
EFFECTS = {
    "card-deal-1": (.274, .32, -8.4), "card-deal-2": (.317, .32, -8.4),
    "card-deal-3": (.248, .32, -8.4), "card-deal-4": (.299, .32, -8.4),
    "card-flip-1": (.362, .31, -8), "card-flip-2": (.406, .31, -8),
    "card-flip-3": (.329, .31, -8),
    "card-fold-1": (.51, .23, -9), "card-fold-2": (.46, .23, -9),
    "shuffle": (2.054, .21, -8.5),
    "chips-bet-1": (.39, .36, -7), "chips-bet-2": (.436, .36, -7),
    "chips-bet-3": (.372, .36, -7),
    "chips-raise-1": (.708, .28, -7), "chips-raise-2": (.819, .28, -7),
    "chips-all-in": (1.723, .21, -7.5), "chips-collect": (.896, .23, -8),
    "chips-win": (1.656, .25, -7),
    "check-1": (.338, .32, -7.5), "check-2": (.37, .32, -7.5),
}
INTERFACE = {"ui-tap": (.103, .26, -10), "ui-open": (.477, .25, -9.5),
             "ui-error": (.39, .26, -9)}


def wood(rng, size=1, hard=.5):
    # One consistent panel under the felt. Contact location alters which
    # modes speak. The broad attack comes from skin before the wood flexes.
    t = clock(.145)
    f = rng.uniform(.974, 1.025)
    y = sum(a * rng.uniform(.75, 1.2) * mode(t, hz * f, life, .033, -.18)
            for hz, a, life in [(111, .58, .029), (172, .73, .021),
                                (292, .62, .014), (481, .41, .009),
                                (737, .23, .006), (1203, .14, .004)])
    y += .45 * grain(rng, t, 150, 720) * np.exp(-t / .009)
    y += hard * grain(rng, t, 450, 3200) * np.exp(-t / .003)
    return taper(y * size, .0012 - .0008 * hard, .027)


def rub(rng, duration, speed=1, base=1):
    """Slip against a rough nap, with correlated pressure and fibre noise."""
    t = clock(duration)
    u = t / duration
    pressure = envelope(u, (0, .32), (.09, .71), (.38, 1), (.73, .51), (1, 0))
    speed_t = envelope(u, (0, .23), (.22, 1), (.49, .88), (1, 0))
    depth = np.clip(1 + .21 * drift(rng, t, 24) + .14 * drift(rng, t, 107), .25, 2)
    flecks = np.clip(drift(rng, t, 390 * speed), -.75, 2)
    dull = grain(rng, t, 115, 670 * speed)
    mids = grain(rng, t, 720 * speed, 2180 * speed)
    hiss = grain(rng, t, 3250 * speed, 8550 * speed)
    y = base * .75 * dull + speed_t * (.74 * mids + (.24 + .12 * flecks) * hiss)
    return taper(y * depth * pressure, .002, .012)


def paper(rng, pitch, curl=1, body=.5):
    # Thin stock springs back very quickly. Its modes lose energy as the
    # contact patch grows, leaving only the little rasp along the edge.
    t = clock(.086)
    k = pitch * rng.uniform(.94, 1.06)
    y = sum(amp * mode(t, k * f, d / k, .32 * curl, rng.uniform(-1, 1))
            for f, amp, d in [(286, .82, .010), (519, .67, .0068),
                              (893, .43, .005), (1297, .35, .0031)])
    y += .75 * grain(rng, t, 520, 1980 * k) * np.exp(-t / .0065)
    y += .38 * grain(rng, t, 2200, 6700 * k) * np.exp(-t / .004)
    y += .12 * grain(rng, t, 4900, 10900) * np.exp(-t / .0025)
    y += .16 * grain(rng, t, 1750, 7000) * np.exp(-t / .014)
    y = taper(y, .0011, .015)
    if body:
        add(y, .0008, wood(rng, hard=.14), body)
    return y


def cards(rng, name, y, take):
    if "deal" in name:
        land, pitch, edge = [(.074, 1.13, .007), (.109, .94, .012),
                             (.057, 1.22, .005), (.089, 1, .009)][take]
        add(y, 0, paper(rng, pitch * 1.1, 1.3, .11), .81)
        add(y, edge, paper(rng, pitch, -.57, 0), .29)
        add(y, .002, rub(rng, land + .085, pitch, .42), .29)
        add(y, land, paper(rng, pitch * .83, .55, .63), .63)
        add(y, land + edge * 1.7, paper(rng, pitch, .7, .26), .17)
        add(y, land + .016, rub(rng, .135, .83), .077)
    elif "flip" in name:
        land, pitch, edge = [(.139, 1, .013), (.184, .86, .009),
                             (.115, 1.13, .019)][take]
        add(y, 0, paper(rng, pitch, -.58, .38), .53)
        add(y, .002, rub(rng, .088, .9), .19)
        add(y, land * .45, paper(rng, pitch * 1.34, 1.5, .04), .29)
        add(y, .029, rub(rng, land, 1.17, .29), .155)
        add(y, land - edge, paper(rng, pitch * 1.17, 1, 0), .45)
        add(y, land, paper(rng, pitch * .87, .81, .82))
        add(y, land + .019, paper(rng, pitch, .6, .16), .21)
        add(y, land + .026, rub(rng, .125, .81), .09)
    else:
        d, offset, speed = [(.36, .045, .82), (.322, .026, .97)][take]
        for at, level in ((0, .85), (offset, .69)):
            add(y, at, paper(rng, .93, .37, .55), .26 * level)
            add(y, at, rub(rng, d, speed, 1.26), .28 * level)
            add(y, at + d * .72, paper(rng, .69, .39, .24), .16 * level)
            add(y, at + d * .74, rub(rng, .142, .66), .085)


def shuffle(rng, y):
    add(y, 0, rub(rng, .19), .21)
    add(y, 0, paper(rng, .84), .36)
    add(y, .065, paper(rng, 1.22, -.94, .06), .22)
    for at, span, bridge in ((.125, .584, False), (.943, .648, True)):
        # Two thumbs release unequal packets. The bent deck then collapses
        # from the middle, speeding up as the arch flattens.
        steps = rng.uniform(.26, 1.64, 51)
        steps[[11, 27, 39]] *= [2.3, 2, 1.6] if not bridge else [1.1, 1.4, .83]
        u = np.cumsum(steps) / steps.sum()
        for i, x in enumerate(u):
            pos = (x * (1.5 - .5 * x)) if bridge else x + .046 * np.sin(6.28 * x)
            p = (.73 + .58 * x) if bridge else (1.37 - .34 * x)
            p *= [1.07, .95][i % 2]
            level = rng.uniform(.23, .49) * (.61 + .39 * np.sin(np.pi * x))
            add(y, at + pos * span, paper(rng, p, -.52 if bridge else .66, .07), level)
        add(y, at, rub(rng, span + .036, .88), .081)
        add(y, at + span, wood(rng), .37)
    add(y, .739, rub(rng, .196, .9, 1.65), .185)
    add(y, 1.596, rub(rng, .176, .8), .206)
    for at, strength in ((1.757, .51), (1.867, .89)):
        add(y, at, wood(rng), strength)
        for offset in (0, .003, .008, .017):
            add(y, at + offset, paper(rng, rng.uniform(.72, 1.08)), .51 * strength)


def chip(rng, pitch, edge):
    # Damped bending modes of a pressed disc. An edge hit excites the
    # higher modes. A face hit opens with a wider contact and trapped air.
    t = clock(.06)
    k = pitch * rng.uniform(.948, 1.054)
    y = 0
    for f, amp, life in ((864, .47, .0039), (1532, .94, .0056),
                         (2468, .84, .0038), (3810, .39, .0032),
                         (5470, .22, .0021), (7880, .13, .0016)):
        radial = (.42 + edge) if f > 2000 else (1.5 - edge)
        y += amp * radial * rng.uniform(.67, 1.18) * mode(
            t, f * k * rng.uniform(.978, 1.023), life * rng.uniform(.7, 1.18),
            .012, rng.uniform(-.85, .85))
    y += .37 * grain(rng, t, 840, 3990) * np.exp(-t / .0021)
    y += .36 * grain(rng, t, 390, 1300) * np.exp(-t / .0053)
    y += .11 * edge * grain(rng, t, 4000, 8500) * np.exp(-t / .0024)
    return taper(y, .00093, .014)


def chips(rng, name, y, take):
    def rattle(at, level, count, spread, pitch=1):
        offsets = np.r_[0, np.sort(rng.random(count - 1) ** 1.55)]
        for i, u in enumerate(offsets):
            mag = level * (1 if i == 0 else rng.uniform(.31, .82) * (1 - .56 * u))
            add(y, at + spread * u, chip(rng, pitch, rng.uniform(.12, .89)), mag)

    def pile(at, level, count, pitch=1):
        add(y, at, wood(rng, hard=.32), 1.04 * level)
        rattle(at + .0016, level, count, .057, pitch)
        rattle(at + rng.uniform(.039, .068), level * .45, 3, .047, pitch * 1.07)

    def bounce(at, level, pitch):
        dt = rng.uniform(.047, .079)
        for i in range(4):
            add(y, at, wood(rng, hard=.29), .55 * level)
            rattle(at, level, 2, .006, pitch)
            at += dt
            dt *= rng.uniform(.53, .78)
            level *= rng.uniform(.48, .67)

    if "bet" in name:
        pitch = [1, .92, 1.08][take]
        pile(0, 1, [5, 7, 4][take], pitch)
        add(y, .034, rub(rng, .17, .75), .106)
        bounce([.105, .143, .08][take], [.34, .41, .49][take], pitch)
    elif "raise" in name:
        pile(0, 1.2, 8, [1.02, .89][take])
        add(y, .027, rub(rng, .341, .74, 1.5), .178)
        for at in ([.087, .142, .185, .213, .249, .311] if take == 0 else
                   [.119, .192, .249, .281, .303, .327, .352, .424]):
            pile(at, rng.uniform(.32, .77), 4, rng.uniform(.83, 1.11))
        bounce([.407, .528][take], .57, 1.04)
    else:
        # Pressure, density and apparent proximity change independently
        # along the sweep. Leave distinct gaps between the falling stacks.
        if name == "chips-all-in":
            gesture = [(0, .4), (.31, .53), (.69, .86), (.82, 1), (1.25, .41)]
            drops = [0, .164, .409, .601, .733, .767, .827, .851, .92, 1.071]
            end = 1.48
        elif name == "chips-collect":
            gesture = [(0, .46), (.23, .74), (.46, .98), (.62, .37)]
            drops = [0, .118, .298, .447, .482, .564]
            end = .664
        else:
            gesture = [(0, .29), (.29, .46), (.52, .16), (.85, .63),
                       (1.094, 1), (1.36, .44)]
            drops = [0, .186, .231, .402, .694, .765, .883, 1.037, 1.107, 1.142, 1.275]
            end = 1.42
        for at in drops:
            level = envelope(at, *gesture)
            pile(at, level, int(rng.integers(4, 9)), .91)
            add(y, at, rub(rng, rng.uniform(.12, .293), .71, 2), .19 * level)
        scrape = rub(rng, end * .79, .81, 2.3)
        # The pot approaches in two pulls. The all-in starts with weight
        # against the felt and breaks apart towards the far end.
        if name == "chips-win":
            scrape *= envelope(np.arange(len(scrape)) / len(scrape),
                               (0, .44), (.3, .93), (.48, .14), (.88, 1.13))
        add(y, 0, scrape, .25 if name == "chips-all-in" else .181)
        at = .026
        while at < end - .11:
            level = envelope(at, *gesture)
            rattle(at, level * rng.uniform(.37, .89), 4, .031)
            at += rng.uniform(.009, .041) / (.54 + level)
        bounce(end - .264, .45, 1.12)
        bounce(end - .067, .32, .93)


def foley(rng, name, duration):
    y = np.zeros(samples(duration))
    take = int(name[-1]) - 1 if name[-1].isdigit() else 0
    if name.startswith("card"):
        cards(rng, name, y, take)
    elif name == "shuffle":
        shuffle(rng, y)
    elif name.startswith("chips"):
        chips(rng, name, y, take)
    elif name.startswith("check"):
        add(y, 0, wood(rng, hard=[.49, .31][take]), [.76, 1][take])
        add(y, .028, rub(rng, .098, .76, 1.42), .043)
        add(y, [.132, .176][take], wood(rng, hard=[.36, .58][take]), [1, .83][take])
    else:
        add(y, 0, wood(rng, hard=.54))
        t = clock(duration)
        if name == "ui-tap":
            add(y, 0, paper(rng, 1.21, .27, .03), .19)
        else:
            opening = name == "ui-open"
            add(y, .006, rub(rng, .161, .91), .072)
            for at, freq in ([(0, 440), (.056, 587.33)] if opening else
                             [(0, 293.66), (.098, 220)]):
                add(y, at, wood(rng, hard=.25), .42)
                note = mode(t, freq, .081, .006) + .3 * mode(t, 2.002 * freq, .041)
                add(y, at, taper(note, .008, .023), .4)
    # Soft saturation rounds the very shortest spikes from coincident hits.
    rounded = np.tanh(y / (2.55 if name.startswith("chip") else 1.78))
    return filter_audio(rounded, hi=3600, order=3)

