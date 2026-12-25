"""Render, master and encode the collection. Run from any directory."""

import json
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from cinema import REVEALS, reveal
from cues import CUES, cue
from dsp import SR, filter_audio, generator, ramp, samples, taper
from foley import EFFECTS, INTERFACE, foley
from landscape import THUNDER
from score import MUSIC

DEST = Path(__file__).resolve().parents[2] / "apps/web/public/sounds"


def decode(path):
    # Decode with the gapless metadata and meter before downmixing.
    run = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
         "ebur128=peak=true:framelog=verbose", "-f", "f32le", "-"],
        capture_output=True, check=True)
    log = run.stderr.decode()
    channels = 1 if "44100 Hz, mono" in log else 2
    assert channels == 1 or "44100 Hz, stereo" in log, log
    audio = np.frombuffer(run.stdout, "<f4").reshape(-1, channels)
    peak = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", log)[-1])
    loudness = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", log)[-1])
    return audio, peak, loudness


def encode(path, x, rate):
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac",
         str(1 if x.ndim == 1 else 2), "-i", "-", "-c:a", "libmp3lame", "-b:a",
         f"{rate}k", "-compression_level", "0", "-write_xing", "1", str(path)],
        input=x.astype("<f4").tobytes(), check=True)


def meter(audio, *, laptop=False):
    # One full K-weighted block with zero padding for clips below 400 ms.
    if len(audio) < samples(.4):
        audio = np.pad(audio, ((0, samples(.4) - len(audio)), (0, 0)))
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


def master(name, group, duration, target, synth):
    x = synth(generator(name), name, duration)
    assert np.isfinite(x).all() and len(x) == samples(duration)
    x = filter_audio(x, lo=29 if x.ndim == 2 else 65)
    # Cut the lift and its room return just before impact.
    lift = name.startswith(("turn-lift", "river-lift"))
    end = len(x) - (samples(.029) if lift else 0)
    x[end:] = 0
    x[:end] = taper(x[:end], .001, .015 if end < len(x) else .043)
    slam = name.startswith("card-slam")
    strike = slam or name.startswith("turn-land-")
    if slam:
        drive = 5.62
    elif name == "river-quake":
        drive = 4.46
    elif name in REVEALS:
        drive = 2.7
    else:
        drive = 1.55
    x = (.59 if name in REVEALS else .68) * np.tanh(drive * x / np.max(abs(x)))
    # Leave space for the outward gust below the dry paper and palm.
    if slam or name in ("river-boom", "river-quake"):
        cross = ramp(np.arange(len(x))/SR - .087, .198)[:, None]
        if slam:
            x *= 1 - .91*cross
        elif name == "river-quake":
            x *= .36 + .64*cross
        else:
            x *= .173 + .827*cross
    # Saturation can introduce a little dc on asymmetrical attacks.
    if lift:
        # Correct the offset only over the active part, preserving the silent tail.
        window = taper(np.ones(end), .004, .025)[:, None]
        x[:end] -= window * (x.sum(axis=0) / window.sum())
    else:
        x -= x.mean(axis=0)
    x = taper(x, .00055, .018)
    path = DEST / (name + ".mp3")
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory) / path.name
        # Find a quiet codec boundary to avoid a click from pre-echo.
        rate = 224 if strike else (160 if x.ndim == 2 else 128)
        offsets = (range(samples(.004), samples(.0024), -3) if strike else
                   (samples(t) for t in (.005, .0062, .0041, .0072, .0085, .0093)))
        for offset in offsets:
            shifted = np.roll(x, offset, axis=0)
            shifted[:offset] = 0
            encode(tmp, shifted, rate)
            audio, peak, _ = decode(tmp)
            if strike and abs(audio[:samples(.005)]).max() < .1 * abs(audio).max():
                continue
            if lift and abs(audio[-samples(.012):]).max() >= .002:
                continue
            if abs(audio[0]).max() < .003 and peak <= -1.1:
                break
        else:
            raise ValueError(f"Could not find a quiet start for {name}")
        assert len(audio) == len(x)
        moment = meter(audio)[1] + (3.01 if x.ndim == 1 else 0)
        gain = min(1, 10**((target - moment)/20)/.8**1.5)
        # Leave room for the layered impact and the ducked score at full volume.
        if name in REVEALS:
            # The third take reinforces the initial pressure wave in the quake.
            ceiling = {"card-slam-1": .65, "card-slam-2": .65,
                       "card-slam-3": .603, "river-quake": .69}.get(name, .49)
            gain = min(gain, ceiling / 10**(peak/20))
        print(f"{name:20} {peak:.1f} dBTP, {moment:.1f} LUFS, gain {gain:.4f}", flush=True)
        path.write_bytes(tmp.read_bytes())
    return dict(name=name, file=path.name, group=group, duration=duration,
                gain=round(gain, 4), loop=False)


def render():
    manifest = DEST / "manifest.json"
    # Rebuild the index from the original specs without re-encoding the five beds.
    fixed = []
    for group, settings in [("ambience", THUNDER), ("music", MUSIC)]:
        for name, (duration, gain, _) in settings.items():
            path = DEST / (name + ".mp3")
            if not path.is_file():
                raise FileNotFoundError(path)
            fixed.append(dict(name=name, file=path.name, group=group, duration=duration,
                              gain=gain, loop=group == "music"))
    rows = []
    for group, settings, synth in [
            ("effect", EFFECTS, foley), ("effect", REVEALS, reveal),
            ("interface", INTERFACE, foley), ("cue", CUES, cue)]:
        for name, spec in settings.items():
            rows.append(master(name, group, *spec, synth))
    manifest.write_text(json.dumps(rows + fixed, indent=2) + "\n")
    size = sum(p.stat().st_size for p in DEST.iterdir() if p.is_file())
    print(f"{len(rows + fixed)} tracks, {size:,} bytes including manifest")
    assert size < 7_000_000


if __name__ == "__main__":
    render()
