"""Render, master and encode the collection. Run from any directory."""

import json
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np

from dsp import SR, filter_audio, generator, rms, taper
from foley import EFFECTS, INTERFACE, foley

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


def encode_close(path, x, rate, target):
    # The codec smears a little energy ahead of sharp transients. Choose a
    # quiet frame boundary within the first 4.4 ms, after decoding.
    best = None
    scale = 10 ** (target / 20)
    for i in range(40):
        offset = 194 - (i * 11 % 49)
        shifted = np.pad(x[:-offset], (offset, 0))
        encode(path, shifted * scale, rate)
        audio, peak, loudness = decode(path)
        if abs(peak - target) > .42:
            scale *= 10 ** ((target - peak) / 20)
            continue
        edge = abs(float(audio[0, 0]))
        cost = edge + .13 * rms(audio[:44])
        if best is None or cost < best[0]:
            best = (cost, path.read_bytes(), audio, peak, loudness)
        if edge < .00065:
            break
    if best is None:
        raise ValueError(path.name)
    path.write_bytes(best[1])
    return best[2:]


def master(name, group, duration, gain, target, synth, rate):
    print(f"Rendering {name}", flush=True)
    x = synth(generator(name), name, duration)
    assert np.isfinite(x).all() and len(x) == round(duration * SR)
    close = group in ("effect", "interface")
    x = filter_audio(x, lo=52 if close else 30)
    if name in ("music-dusk", "wind-storm", "night-ambience"):
        fades = (.038, .055)
    elif close:
        fades = (.00045, .018)
    else:
        fades = (.002, .04 if name == "river-tension" else .094)
    x = taper(x, *fades)
    x /= max(abs(x.min()), abs(x.max()))
    # Apply additional compression only to exceptionally peaky musical
    # attacks, preserving headroom for the lossy codec.
    path = DEST / (name + ".mp3")
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory) / path.name
        if close:
            audio, peak, loudness = encode_close(tmp, x, rate, target)
            error = peak - target
        else:
            scale = 10 ** (-3 / 20)
            for _ in range(7):
                encode(tmp, x * scale, rate)
                audio, peak, loudness = decode(tmp)
                error = target - loudness
                if abs(error) <= .25 and peak <= -1.25:
                    break
                if error + peak > -1.5:
                    drive = 10 ** ((peak + error + 2.2) / 20)
                    x = np.tanh(drive * x)
                    scale = .75
                else:
                    scale *= 10 ** (error / 20)
        if peak > -1.15 or abs(error) > .75 or len(audio) != len(x):
            raise ValueError((name, peak, loudness, len(audio)))
        meter = f", {loudness} LUFS" if duration >= .4 else ""
        print(f"  {peak} dBTP{meter}, {tmp.stat().st_size} bytes", flush=True)
        path.write_bytes(tmp.read_bytes())
    return dict(name=name, file=path.name, group=group, duration=duration,
                gain=gain, loop=name in ("music-dusk", "night-ambience", "wind-storm"))


def render():
    from landscape import AMBIENCE, landscape
    from score import CUES, MUSIC, score
    DEST.mkdir(parents=True, exist_ok=True)
    rows = []
    for group, settings, synth, rate in [
            ("effect", EFFECTS, foley, 128), ("interface", INTERFACE, foley, 128),
            ("cue", CUES, score, 160), ("ambience", AMBIENCE, landscape, 160),
            ("music", MUSIC, score, 160)]:
        for name, spec in settings.items():
            rows.append(master(name, group, *spec, synth, rate))
    (DEST / "manifest.json").write_text(json.dumps(rows, indent=2) + "\n")
    size = sum(p.stat().st_size for p in DEST.iterdir() if p.is_file())
    print(f"{len(rows)} tracks, {size:,} bytes including manifest")
    assert size < 5_000_000


if __name__ == "__main__":
    render()
