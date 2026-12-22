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
from landscape import AMBIENCE
from render import DEST, decode
from score import CUES, MUSIC


def db(level):
    return 20 * np.log10(max(1e-9, level))


def short_loudness(audio):
    # One full K-weighted block with zero padding for clips below 400 ms.
    x = np.pad(audio[:, 0], (0, samples(.4) - len(audio)))
    meter = subprocess.run(
        ["ffmpeg", "-nostats", "-hide_banner", "-f", "f32le", "-ar", str(SR),
         "-ac", "1", "-i", "-", "-af", "ebur128=framelog=verbose", "-f", "null", "-"],
        input=x.astype("<f4").tobytes(), capture_output=True, check=True)
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", meter.stderr.decode())[-1])


def bands(y):
    f, power = signal.welch(np.pad(y, 2048), SR, nperseg=4096)
    above = 100 * sum(power[f >= 200]) / sum(power)
    centroid = sum(f * power) / sum(power)
    return centroid, above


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
    n = 4 * SR
    angle = np.linspace(0, np.pi / 2, n)[:, None]
    blend = x[-n:] * np.cos(angle) + x[:n] * np.sin(angle)
    main = x[n:-n]
    blocks = np.array_split(main, len(main) // n)
    typical = np.array([db(rms(part)) for part in blocks])
    peak = db(np.max(np.abs(signal.resample_poly(blend, 4, 1, axis=0))))
    print(f"  {name} overlap {db(rms(blend)):.1f} dBFS rms, {peak:.1f} dBTP, "
          f"interior blocks {min(typical):.1f} to {max(typical):.1f} dBFS rms")
    assert peak < -1


def rapid(sounds, gains):
    y = np.zeros(samples(1.38))
    for i, take in enumerate((1, 3, 2, 4, 3, 1, 4, 2, 1, 2, 4, 3)):
        name = f"card-deal-{take}"
        add(y, i * .09, sounds[name], gains[name])
    peak = db(np.max(np.abs(signal.resample_poly(y, 4, 1))))
    print(f"Twelve deals at 90 ms spacing with suggested gains {peak:.1f} dBTP")
    assert peak <= -1


def small_speaker(sounds, gains):
    def band(name):
        return filter_audio(sounds[name] * gains[name], 300, 6100, order=4)

    turn = band("your-turn")
    noise = band("night-ambience")
    floor = max(rms(noise[i:i + len(turn)])
                for i in range(0, len(noise) - len(turn), samples(.2)))
    margin = db(rms(turn) / floor)
    print(f"Turn cue over loudest night window at 300 to 6100 Hz {margin:.1f} dB")
    assert margin > 6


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
    specs = EFFECTS | INTERFACE | CUES | AMBIENCE | MUSIC
    assert len(rows) == len(specs) == 37
    assert {item["name"] for item in rows} == set(specs)
    assert {f.name for f in DEST.glob("*.mp3")} == {r["file"] for r in rows}
    sounds = {}
    gains = {}
    print("Name                 Seconds   Bytes   dBTP  LUFS  Onset ms   DC dB   Edge dB  Hz   >=200 Hz")
    for item in rows:
        name = item["name"]
        path = DEST / item["file"]
        x, peak, loud = decode(path)
        duration, gain, target = specs[name]
        close = name in EFFECTS or name in INTERFACE
        groups = {"effect": EFFECTS, "interface": INTERFACE,
                  "cue": CUES, "music": MUSIC, "ambience": AMBIENCE}
        assert name in groups[item["group"]]
        assert x.shape == (samples(duration), 1 if close else 2)
        assert item["file"] == name + ".mp3" and item["duration"] == duration
        assert gain == item["gain"] and 0 <= gain <= 1
        assert item["loop"] == (name in ("night-ambience", "wind-storm", "music-dusk"))
        if len(x) < samples(.4):
            loud = short_loudness(x)
        mono = np.mean(x, axis=1)
        sounds[name] = mono
        gains[name] = gain
        centroid, above = bands(mono)
        dc = db(abs(x.mean(axis=0, dtype=np.float64)).max())
        edge = db(abs(x[[0, -1]]).max())
        threshold = (.1 if close else .01) * np.max(abs(x))
        onset = np.where(np.max(abs(x), axis=1) > threshold)[0][0] * 1000 / SR
        print(f"{name:20} {duration:6.3f} {path.stat().st_size:7} {peak:6.1f} {loud:5.1f} "
              f"{onset:8.2f} {dc:8.1f} {edge:8.1f} {centroid:5.0f} {above:7.1f}%")
        assert peak <= -1 and dc < -65 and edge < -52
        if close:
            assert abs(peak - target) < .8 and onset < 5
        else:
            assert abs(loud - target) <= .8
        if name.startswith("thunder") or name == "time-low":
            assert above > 10
        if item["loop"]:
            overlap(x, name)
    compare(sounds)
    rapid(sounds, gains)
    small_speaker(sounds, gains)
    size = sum(f.stat().st_size for f in DEST.iterdir() if f.is_file())
    print(f"Total including manifest {size:,} bytes")
    assert size < 5_000_000
    if directory:
        plot_spectra(sounds, directory)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--plots", type=Path, help="Write spectrograms to this directory")
    main(parser.parse_args().plots)
