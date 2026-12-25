"""Inspect the final encoded files, timing, spectral balance and overlaps."""

import argparse
import itertools
import json
from pathlib import Path

import numpy as np
from scipy import signal

from cinema import REVEALS
from cues import CUES
from dsp import SR, add, filter_audio, rms, samples
from foley import EFFECTS, INTERFACE
from landscape import THUNDER
from render import DEST, decode, meter
from score import MUSIC

# Match the slider defaults and playback curve in the browser.
EFFECT_GAIN = .8 ** 1.5
MUSIC_GAIN = .15 ** 1.5
OVERLAP = 4 * SR


def db(level):
    return 20 * np.log10(max(1e-9, level))


def bands(y):
    f, power = signal.welch(np.pad(y, 2048), SR, nperseg=4096)
    knock = 100 * sum(power[(f >= 150) & (f <= 500)]) / sum(power)
    treble = 100 * sum(power[f >= 3000]) / sum(power)
    return knock, treble


def compare(sounds):
    for family in ("card-deal", "card-flip", "turn-land", "card-slam", "card-fold",
                   "card-gather", "chips-bet", "chips-raise", "check", "thunder"):
        xs = [x for n, x in sounds.items() if n.startswith(family + "-")]
        values = []
        for a, b in itertools.combinations(xs, 2):
            cross = signal.correlate(a, b)
            values.append(abs(cross).max() / (np.linalg.norm(a) * np.linalg.norm(b)))
        print(f"{family} maximum absolute correlation over all lags {max(values):.3f}")
        assert max(values) < .8


def overlap(x, name):
    n = OVERLAP
    angle = np.linspace(0, np.pi / 2, n)[:, None]
    blend = x[-n:] * np.cos(angle) + x[:n] * np.sin(angle)
    main = x[n:-n]
    typical = [db(rms(part)) for part in np.array_split(main, len(main) // n)]
    # Check both joins against the sample-to-sample changes nearby.
    around = np.vstack([main[-n:], blend, main[:n]])
    delta = np.abs(np.diff(around, axis=0))
    step = delta[[n - 1, 2*n - 1]].max()
    level = db(rms(blend))
    print(f"  {name} overlap {level:.1f} dBFS rms, largest join step {db(step):.1f} dBFS, "
          f"interior blocks {min(typical):.1f} to {max(typical):.1f} dBFS rms")
    assert min(typical) - 1 < level < max(typical) + 1
    assert step < np.percentile(delta, 99.9)
    loop = x.copy()
    loop[-n:] = blend
    return loop


def rapid(sounds, loops):
    # Stress the speed range, take order and extremes of the compensated mono panner.
    rng = np.random.default_rng(130)
    clips = {name: [signal.resample_poly(x, 100, rate) for rate in (96, 98, 100, 102, 104)]
             for name, x in sounds.items() if name.startswith(("card-deal-", "card-flip-"))}
    worst = with_music = 0
    for trial in range(64):
        mix = np.zeros((samples(3.6), 2))
        seat = trial % 8
        for i, take in enumerate(rng.permutation(8).tolist() + rng.permutation(8).tolist()):
            at = i * .13
            pan = .35 * np.sin((i-seat) * np.pi/4)
            angle = (1 + pan) * np.pi/4
            card = clips[f"card-deal-{take+1}"][rng.integers(5)]
            add(mix, at, card[:, None] * np.sqrt(2) * np.array([np.cos(angle), np.sin(angle)]))
            if i % 8 == seat:
                flip = clips[f"card-flip-{rng.integers(1, 5)}"][rng.integers(5)]
                add(mix, at+.68, flip[:, None])
        worst = max(worst, abs(signal.resample_poly(mix, 4, 1, axis=0)).max())
        for loop in loops:
            start = rng.integers(len(loop) - len(mix))
            mix += loop[start:start + len(mix)]
        with_music = max(with_music, abs(signal.resample_poly(mix, 4, 1, axis=0)).max())
    print(f"Sixteen deals at 130 ms plus both flips, worst of 64 at full volume {db(worst):.2f} dBTP")
    print(f"With both music parts at full volume {db(with_music):.2f} dBTP")
    assert db(max(worst, with_music)) < -1


def impact(tracks, loops):
    # Bound both music parts at any phase. The game starts ducking at lift-off,
    # reaches 4% plus a small exponential remainder at impact, then releases.
    music_peak = sum(10**((meter(loop)[3] + .05)/20) for loop in loops)
    for name, x in tracks.items():
        if not name.startswith("card-slam-"):
            continue
        results = []
        for layer in ("river-boom", "river-quake"):
            y = tracks[layer].copy()
            y[:len(x)] += x
            peak = meter(y)[3]
            up = signal.resample_poly(y, 4, 1, axis=0)
            t = np.arange(len(up))/(4*SR)
            duck = .04 + .96*np.exp(-5)
            level = 1 - (1-duck)*np.exp(-np.maximum(0, t-1.6)/.8)
            bound = db((abs(up).max(axis=1) + music_peak*level).max())
            start = db(rms(y[:samples(.3)]) * EFFECT_GAIN)
            moment = meter(y * EFFECT_GAIN)[1]
            print(f"{name} plus {layer} at full sliders {peak:.1f} dBTP, "
                  f"with ducked music at most {bound:.2f} dBTP, "
                  f"default first 300 ms {start:.1f} dBFS rms, loudest 400 ms {moment:.1f} LUFS")
            assert peak <= -2 and bound < -1.5
            assert start > -15 and -14 < moment < -9
            results.append((peak, start, moment))
        # The quake must speak louder from the start, before its long tail.
        assert all(b > a for a, b in zip(*results)), results


def playback(loops, levels, turn):
    # Include a full wrap of each part and a few seconds after both joins.
    length = max(map(len, loops)) + OVERLAP
    music = np.zeros((length, 2), dtype=np.float32)
    for loop in loops:
        music[:len(loop)] += loop
        music[len(loop):] += np.resize(loop[OVERLAP:], music[len(loop):].shape)
    music *= MUSIC_GAIN
    loud, moment, short, peak = meter(music)
    laptop = meter(music, laptop=True)[0]
    table = np.median([levels[name] for name in EFFECTS])
    print(f"Default music {loud:.1f} LUFS, loudest 400 ms {moment:.1f}, "
          f"3 s {short:.1f}, peak {peak:.1f} dBTP, median table effect {table:.1f} LUFS")
    print(f"Music after two 300 Hz high passes {laptop:.1f} LUFS, loss {loud - laptop:.1f} dB")
    assert -49 <= loud <= -47 and 18 <= table - loud <= 23
    assert moment - loud < 5 and short - loud <= 4 and peak < -33
    assert loud - laptop <= 5

    # A speaker with little bass should still carry the turn reminder.
    cue = filter_audio(turn, 300, 6100, order=4)
    bed = filter_audio(music.mean(axis=1), 300, 6100, order=4)
    floor = max(rms(bed[i:i + len(cue)])
                for i in range(0, len(bed) - len(cue), samples(.2)))
    margin = db(rms(cue) / floor)
    print(f"Turn cue over loudest music window at 300 to 6100 Hz {margin:.1f} dB")
    assert -30 <= levels["your-turn"] <= -26 and margin > 12


def plot_spectra(sounds, directory):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    directory.mkdir(parents=True, exist_ok=True)
    names = list(sounds)
    for page, start in enumerate(range(0, len(names), 8), 1):
        fig, axes = plt.subplots(4, 2, figsize=(14, 10), layout="constrained")
        for ax, name in itertools.zip_longest(axes.flat, names[start:start + 8]):
            if name is None:
                ax.set_visible(False)
                continue
            y = sounds[name]
            size = 256 if len(y) < SR else (1024 if len(y) < 10 * SR else 2048)
            hop = max(size // 8, len(y) // 1300)
            f, t, spectrum = signal.stft(y, SR, nperseg=size,
                                         noverlap=size - min(size, hop))
            z = 20 * np.log10(np.abs(spectrum) + 1e-10)
            ax.pcolormesh(t, f, z - z.max(), cmap="inferno", vmin=-64, vmax=0,
                          shading="auto", rasterized=True)
            ax.set_yscale("symlog", linthresh=175)
            ax.set_ylim(0, 14500 if not name.startswith("thunder") else 1800)
            ax.set_title(name)
        fig.savefig(directory / f"spectra-{page}.png", dpi=110)
        plt.close(fig)


def wave(name, x):
    """Measure the decoded air separately from the low thump and paper edges."""
    quake = name == "river-quake"
    air = filter_audio(x, 380, 1750, order=4)

    def width(start, end):
        left, right = air[samples(start):samples(end)].T
        return db(rms(left-right) / rms(left+right))

    # A narrow front after the flash opens into a wide gust across the table.
    opening = width(.06, .15)
    spread = width(.30, .46)
    assert spread > opening + 3 and spread > -9, (name, opening, spread)
    crest = rms(air[samples(.21):samples(.51)])
    breath = rms(air[samples(1.55):samples(2.17)])
    assert crest > .06
    if quake:
        assert .12*crest < breath < .56*crest
    else:
        assert breath < .04*crest

    # Each pat is a short, bright contact over the softer bed of air.
    times = (.82, .832, .844, .856, .868, .88) if quake else (.74, .76, .78, .80, .82, .86)
    edges = filter_audio(x, 2400, 9800, order=4)
    quiet = rms(edges[samples(times[0]-.056):samples(times[0]-.012)])
    pans = []
    contacts = []
    for at in times:
        start = samples(at-.004)
        pat = edges[start:samples(at+.006)]
        peak = start + np.argmax(abs(pat).max(axis=1))
        assert abs(peak/SR-at) < .004 and rms(pat) > max(.013, 1.5*quiet), (name, at)
        contacts.append(f"{1000*peak/SR:.1f}")
        pans.append(db(rms(pat[:, 1]) / rms(pat[:, 0])))
    assert pans[0] > 4 and pans[-1] < -4 and np.all(np.diff(pans) < 0), pans
    print(f"  {name} side to mid {opening:.1f} to {spread:.1f} dB, "
          f"right to left contacts {', '.join(contacts)} ms")


def timing(name, x, mono, onset):
    if name.startswith(("turn-land-", "card-slam-")):
        assert onset <= 5, (name, onset)
    if name in ("river-boom", "river-quake"):
        wave(name, x)
    elif name.startswith("turn-land-"):
        assert rms(mono[samples(.35):samples(1.26)]) > .008
    elif name.startswith("card-slam-"):
        assert rms(mono[samples(.15):samples(.46)]) > .008
        # Check that the paper slap precedes the palm and low table response.
        paper = filter_audio(mono, lo=2300)
        body = filter_audio(mono, hi=250)
        assert rms(paper[:samples(.014)]) > .025
        assert rms(body[:samples(.014)]) < rms(body[samples(.022):samples(.075)])
    elif name in ("turn-lift", "river-lift", "river-lift-long"):
        impact = {"turn-lift": 1.9, "river-lift": 2.4, "river-lift-long": 3.4}[name]
        assert len(mono) == samples(impact)
        # A rush right up to the cut, followed by a small pocket of silence.
        assert rms(mono[-samples(.1):-samples(.04)]) > .03
        assert abs(x[-samples(.012):]).max() < .002
        if name == "turn-lift":
            for glint in (.75, .93, 1.12):
                assert rms(mono[samples(glint-.015):samples(glint+.045)]) > .006
        else:
            air = filter_audio(mono, 380, 1750, order=4)
            inhale = rms(air[-samples(.35):-samples(.15)])
            assert inhale > 2*rms(air[-samples(.75):-samples(.56)]), name
            low = filter_audio(mono, hi=330)
            for beat in ((1, 1.55) if name == "river-lift" else (1.1, 1.8, 2.45)):
                assert rms(low[samples(beat):samples(beat+.084)]) > .025
    elif name == "river-tension":
        assert len(mono) == samples(6.4 - .25)
        assert rms(mono[-samples(.1):]) < .005
    elif name.startswith(("card-deal-", "card-flip-", "chips-bet-", "chips-raise-")):
        # The initial brush must be audible but the strongest contact comes later.
        contact = np.argmax(abs(mono)) / SR
        assert onset < 35 and rms(mono[:samples(.12)]) > .005, (name, onset)
        if name.startswith("chips-"):
            assert .45 <= contact <= .60, (name, contact)
        elif name.startswith("card-deal-"):
            assert abs(contact - .42) <= .02, (name, contact)
        else:
            for rate in (.96, 1.04):
                assert abs(contact/rate - .3) <= .02, (name, rate, contact)
        print(f"  {name} contact {contact*1000:.1f} ms")
    elif name.startswith("card-gather-"):
        assert onset < 40 and len(mono) <= samples(1.3)
        assert rms(mono[samples(.78):samples(1.07)]) > .01
    else:
        assert onset < 60, (name, onset)


def main(directory):
    rows = json.loads((DEST / "manifest.json").read_text())
    groups = {"effect": EFFECTS | REVEALS, "interface": INTERFACE, "cue": CUES,
              "music": MUSIC, "ambience": THUNDER}
    specs = EFFECTS | REVEALS | INTERFACE | CUES | THUNDER | MUSIC
    assert len(rows) == len(specs) == 60
    assert {item["name"] for item in rows} == set(specs)
    assert {f.name for f in DEST.glob("*.mp3")} == {r["file"] for r in rows}
    sounds, levels, tracks = {}, {}, {}
    loops = []
    print("Name                 Seconds   Bytes   dBTP  Onset ms   Bias dB  Edge dB  Treble %  Default LUFS")
    for item in rows:
        name = item["name"]
        assert set(item) == {"name", "group", "file", "loop", "duration", "gain"}
        assert name in groups[item["group"]] and item["file"] == name + ".mp3"
        assert item["loop"] == (name in MUSIC)
        gain = item["gain"]
        assert 0 < gain <= 1
        path = DEST / item["file"]
        x, peak, loud = decode(path)
        duration = specs[name][0]
        fixed = name in MUSIC or name in THUNDER
        stereo = fixed or name in CUES or name in REVEALS or name.startswith("card-gather-") or name in (
            "chips-collect", "chips-all-in", "chips-win")
        assert x.shape == (samples(duration), 2 if stereo else 1)
        assert item["duration"] == duration and np.isfinite(x).all()
        mono = x.mean(axis=1)
        if stereo:
            assert rms(mono) >= .62 * rms(x), name
        sounds[name] = mono * gain
        dc = db(abs(x.mean(axis=0, dtype=np.float64)).max())
        edge = db(abs(x[[0, -1]]).max())
        onset = np.flatnonzero(abs(mono) > .1 * np.max(abs(mono)))[0] * 1000 / SR
        knock, treble = bands(mono)
        if fixed:
            _, fixed_gain, target = specs[name]
            assert fixed_gain == gain and abs(loud - target) <= .8
            levels[name] = loud + db(gain * MUSIC_GAIN)
            if name in MUSIC:
                loops.append(overlap(x, name) * gain)
            else:
                assert peak < -5 and knock > 10
        else:
            # With no pan the browser copies mono sources into both channels.
            moment = meter(x)[1] + (0 if stereo else 3.01)
            levels[name] = moment + db(gain * EFFECT_GAIN)
            timing(name, x, mono, onset)
            if name.startswith("card-slam-") or name in ("river-boom", "river-quake"):
                tracks[name] = x * gain
                assert knock > 12
                assert meter(x, laptop=True)[1] > moment - 16
            if name.startswith(("card-deal", "card-flip", "card-fold", "card-gather", "chips-")) or name == "shuffle":
                assert 10 < treble < 88, (name, treble)
            if name.startswith(("card-slam-", "turn-land-")):
                assert 1 < treble < 25
            if name.startswith("card-slam-"):
                assert -14.5 <= levels[name] <= -11.5
            else:
                assert abs(levels[name] - specs[name][1]) < 1, name
        print(f"{name:20} {duration:6.3f} {path.stat().st_size:7} {peak:6.1f} {onset:8.2f} "
              f"{dc:9.1f} {edge:8.1f} {treble:9.2f} {levels[name]:9.1f}")
        assert peak <= -1 and dc < -65 and edge < -47, name

    compare(sounds)
    rapid(sounds, loops)
    impact(tracks, loops)
    playback(loops, levels, sounds["your-turn"] * EFFECT_GAIN)
    size = sum(f.stat().st_size for f in DEST.iterdir() if f.is_file())
    print(f"{len(rows)} tracks, {size:,} bytes including manifest")
    assert size < 7_000_000
    if directory:
        plot_spectra(sounds, directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--plots", type=Path, help="Write spectrograms to this directory")
    main(parser.parse_args().plots)
