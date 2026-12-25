# Table sounds

All 35 tracks are original procedural audio. Each name seeds its own random generator. The scripts use no recorded samples, instruments or room responses.

## The score

A loose waltz in D minor runs from the first interaction through the game. Felt piano and upright bass leave space for a faint brush across the beat. A pedal steel part swells in open intervals over the chords. Its phrases drift past the piano as the two parts repeat every 79 and 223 seconds respectively. The same pairing returns after about 4 hours and 54 minutes.

The turn reminder rises a fifth. Wins add a little harmony to the same piano. A chord swells under the piano on the all-in and river. Distant thunder follows the lightning. There is no separate title cue or constant outdoor noise.

## Playback

The Music slider starts at 15% and includes the swells and thunder. The Effects slider starts at 80% and covers actions, reminders, results and controls. The mixer multiplies each track gain by the slider fraction raised to the power of 1.5. The quieter levels are set in the recordings and their gains, so returning players keep their saved choices.

After decoding, blend the first four seconds of each looping recording into the last four with equal power. Play the introduction once, then loop from the four-second mark on the audio clock. Start each part as it becomes available. They can enter in either order.

## Rebuild

Run from the repository root with Python 3.14 and FFmpeg with libmp3lame on the path. Keep the environment and plots outside the checkout.

```sh
sound_tmp="$(mktemp -d)"
python3.14 -m venv "$sound_tmp/env"
. "$sound_tmp/env/bin/activate"
python -m pip install numpy==2.5.5 scipy==1.18.1 matplotlib==3.11.2
python -B tools/sound/render.py
python -B tools/sound/verify.py --plots "$sound_tmp/plots"
```

The renderer writes the recordings and manifest to `apps/web/public/sounds`. When shipping changes, bump the shared revision in `soundUrl` in `apps/web/src/lib/audio.ts` to avoid mixing revisions from the browser cache.

The verifier checks the decoded tracks, treble, onset, variation between takes, loop joins and total size. It checks headroom with a full table deal at maximum volume. At the default settings it compares the score with the table effects and checks the loudest 400 ms and three seconds. Two 300 Hz high-pass filters test how much of the music, swells and thunder carries through small speakers. A separate check compares the turn reminder with the loudest matching window of music. Clips shorter than 400 ms are padded only for loudness measurement. Omit `--plots` to run without Matplotlib.
