"""Inspect the final encoded files, timing, spectral balance and overlaps."""

import argparse
import itertools
import json
import re
import subprocess
from pathlib import Path

import numpy as np
from scipy import signal

from dsp import SR, add, filter_audio, rms, samples
from foley import EFFECTS, INTERFACE
from landscape import THUNDER
from render import DEST, decode
from score import CUES, MUSIC, TENSION

# Match the slider defaults and playback curve in the browser.
EFFECT_GAIN = .8 ** 1.5
MUSIC_GAIN = .15 ** 1.5
OVERLAP = 4 * SR


def db(level):
    return 20 * np.log10(max(1e-9, level))


def meter(audio, *, laptop=False):
    # One full K-weighted block with zero padding for clips below 400 ms.
    if len(audio) < samples(.4):
        audio = np.pad(audio, ((0, samples(.4) - len(audio)), (0, 0)))
    # Two cascaded 300 Hz high passes approximate a small laptop speaker.
    filters = "highpass=f=300,highpass=f=300," if laptop else ""
    result = subprocess.run(
        ["ffmpeg", "-nostats", "-hide_banner", "-f", "f32le", "-ar", str(SR),
         "-ac", str(audio.shape[1]), "-i", "-", "-af", filters + "ebur128=peak=true",
         "-f", "null", "-"],
        input=audio.astype("<f4").tobytes(), capture_output=True, check=True)
    log = result.stderr.decode()

    def values(key):
        return [float(x) for x in re.findall(key + r":\s*(-?[\d.]+)", log)]

    return values("I")[-1], max(values("M")), max(values("S")), values("Peak")[-1]


def bands(y):
    f, power = signal.welch(np.pad(y, 2048), SR, nperseg=4096)
    above = 100 * sum(power[f >= 200]) / sum(power)
    centroid = sum(f * power) / sum(power)
    treble = 100 * sum(power[f >= 3000]) / sum(power)
    return centroid, above, treble


def compare(sounds):
    for family in ("card-deal", "card-flip", "card-fold", "chips-bet",
                   "chips-raise", "check", "thunder"):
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


def rapid(sounds, gains):
    y = np.zeros(samples(1.5))
    for i, take in enumerate((1, 3, 2, 4, 3, 1, 4, 2, 1, 2, 4, 3, 2, 1, 4, 2)):
        name = f"card-deal-{take}"
        add(y, i * .075, sounds[name], gains[name])
    peak = db(np.max(np.abs(signal.resample_poly(y, 4, 1))))
    print(f"Sixteen deals at 75 ms spacing at full volume {peak:.1f} dBTP")
    assert peak <= -1


def playback(loops, levels, turn, swells):
    # Include a full wrap of each part and a few seconds after both joins.
    length = max(map(len, loops)) + OVERLAP
    music = np.zeros((length, 2), dtype=np.float32)
    for loop in loops:
        music[:len(loop)] += loop
        music[len(loop):] += np.resize(loop[OVERLAP:], music[len(loop):].shape)
    loud, moment, short, peak = meter(music)
    laptop = meter(music, laptop=True)[0]
    table = np.median([levels[name] for name in EFFECTS])
    print(f"Default mix: music {loud:.1f} LUFS, loudest 400 ms {moment:.1f}, "
          f"3 s {short:.1f}, peak {peak:.1f} dBTP, median table effect {table:.1f} LUFS")
    print(f"Music after two 300 Hz high passes {laptop:.1f} LUFS, loss {loud - laptop:.1f} dB")
    assert -49 <= loud <= -47 and 9 <= table - loud <= 14
    assert moment - loud < 5 and short - loud <= 4 and peak < -33
    assert loud - laptop <= 5

    for name, audio in swells.items():
        full = meter(audio)[2] - loud
        small = meter(audio, laptop=True)[2] - laptop
        print(f"{name} loudest 3 s above music {full:.1f} dB, filtered {small:.1f} dB")
        assert 5 <= full <= 8 and 4 <= small <= 9

    # A speaker with little bass should still carry the turn reminder.
    cue = filter_audio(turn, 300, 6100, order=4)
    bed = filter_audio(music.mean(axis=1), 300, 6100, order=4)
    floor = max(rms(bed[i:i + len(cue)])
                for i in range(0, len(bed) - len(cue), samples(.2)))
    margin = db(rms(cue) / floor)
    print(f"Turn cue over loudest music window at 300 to 6100 Hz {margin:.1f} dB")
    assert -36 <= levels["your-turn"] <= -32 and margin > 12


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


def main(directory):
    rows = json.loads((DEST / "manifest.json").read_text())
    specs = EFFECTS | INTERFACE | CUES | TENSION | THUNDER | MUSIC
    assert len(rows) == len(specs) == 35
    assert {item["name"] for item in rows} == set(specs)
    assert {f.name for f in DEST.glob("*.mp3")} == {r["file"] for r in rows}
    sounds = {}
    gains = {}
    levels = {}
    loops = []
    swells = {}
    print("Name                 Seconds   Bytes   dBTP  LUFS  Onset ms   DC dB   Edge dB  Hz   >=200 Hz  >=3 kHz  Default LUFS")
    for item in rows:
        name = item["name"]
        path = DEST / item["file"]
        x, peak, loud = decode(path)
        duration, gain, target = specs[name]
        close = name in EFFECTS or name in INTERFACE
        groups = {"effect": EFFECTS, "interface": INTERFACE,
                  "cue": CUES, "music": MUSIC, "ambience": TENSION | THUNDER}
        assert name in groups[item["group"]]
        assert x.shape == (samples(duration), 1 if close else 2)
        assert item["file"] == name + ".mp3" and item["duration"] == duration
        assert gain == item["gain"] and 0 <= gain <= 1
        assert item["loop"] == (name in MUSIC)
        if len(x) < samples(.4):
            loud = meter(x)[0]
        mono = np.mean(x, axis=1)
        sounds[name] = mono
        gains[name] = gain
        # Web Audio copies mono sources into both output channels.
        slider = MUSIC_GAIN if item["group"] in ("ambience", "music") else EFFECT_GAIN
        levels[name] = loud + db(gain * slider) + (10 * np.log10(2) if close else 0)
        centroid, above, treble = bands(mono)
        dc = db(abs(x.mean(axis=0, dtype=np.float64)).max())
        edge = db(abs(x[[0, -1]]).max())
        threshold = (.1 if close else .01) * np.max(abs(x))
        onset = np.where(np.max(abs(x), axis=1) > threshold)[0][0] * 1000 / SR
        print(f"{name:20} {duration:6.3f} {path.stat().st_size:7} {peak:6.1f} {loud:5.1f} "
              f"{onset:8.2f} {dc:8.1f} {edge:8.1f} {centroid:5.0f} {above:7.1f}% "
              f"{treble:7.2f}% {levels[name]:9.1f}")
        assert peak <= -1 and dc < -65 and edge < -52
        if close:
            assert abs(peak - target) < .8 and onset < 6 and treble < 5
        else:
            assert abs(loud - target) <= .8
        if name.startswith("thunder") or name == "time-low":
            assert above > 10
        if item["loop"]:
            loops.append(overlap(x, name) * gain * slider)
        elif item["group"] == "ambience":
            assert peak + db(gain) < -5  # Leave headroom when thunder lands on a swell.
            swells[name] = x * gain * slider
    compare(sounds)
    rapid(sounds, gains)
    playback(loops, levels, sounds["your-turn"] * gains["your-turn"] * EFFECT_GAIN, swells)
    size = sum(f.stat().st_size for f in DEST.iterdir() if f.is_file())
    print(f"Total including manifest {size:,} bytes")
    assert size < 5_000_000
    if directory:
        plot_spectra(sounds, directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--plots", type=Path, help="Write spectrograms to this directory")
    main(parser.parse_args().plots)
