# Table sounds

All 37 tracks are original procedural audio. No samples, instruments or impulse responses are loaded from disk. Each filename seeds its own random generator.

The score is in D major. A3 to D4 to E4 is the call. The turn cue leaves that ninth open, while both wins bring in the major third. The background track leaves an open fifth around its repeat.

## Rebuild

Run from the repository root with Python 3.14 and FFmpeg with libmp3lame on the path. The virtual environment and optional plots live in a temporary directory.

```sh
sound_tmp="$(mktemp -d)"
python3.14 -m venv "$sound_tmp/env"
. "$sound_tmp/env/bin/activate"
python -m pip install numpy==2.5.5 scipy==1.18.1 matplotlib==3.11.2
python -B tools/sound/render.py
python -B tools/sound/verify.py --plots "$sound_tmp/plots"
```

The renderer replaces the MP3s and manifest in `apps/web/public/sounds`. The verifier decodes them and checks levels, attacks, variation, overlap and the size limit. It pads clips shorter than 400 ms only for the loudness measurement. Onset uses 10% of peak for effects and interface sounds and 1% for the other tracks. Omit `--plots` to run without Matplotlib.

## Playback

The manifest is an array. Apply each gain as a linear multiplier. Use a four-second equal-power overlap for the three looping tracks. Alternate the numbered takes and avoid consecutive repeats. The river swell cuts out about 130 ms before its file ends.
