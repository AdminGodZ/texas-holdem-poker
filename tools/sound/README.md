# Table sounds

The collection has 58 tracks. The renderer builds 53 effects and cues from [recordings in the repository](source/README.md), with a separate random seed for each take. The two music loops and three thunder recordings remain in the public folder. Rebuilding the index preserves their original settings and never encodes those files.

## Recording and playback

The opening shuffle takes 2.47 seconds. At the end of a hand, one of three 1.22-second `card-gather` takes sweeps the cards in from the sides and squares the deck. Allow about 1.3 seconds from the start of the gather to the first deal.

The game deals cards 140 to 220 ms apart, depending on the number of players, and the recordings are tested down to 130 ms. Each release is followed by a glide and a gentle landing around 420 ms. Start a flip as the edge rises. The snap lands 300 ms into the sound, or 420 ms for the fourth board card. A fold slides away over about 0.8 seconds.

A lift lasts exactly 1.10 seconds, or 2.00 seconds during an all-in. Start the slam at that boundary. The end of each lift includes a short silence. Dry paper strikes first, with the palm and the table following 15 to 18 ms later. The chips and glass settle over the next half second. During an all-in, start the boom at the same time as the slam. Its low end builds behind the hit.

Bets and raises slide into place with their main contact between 450 and 600 ms. Collecting the bets takes 1.2 seconds. The all-in and payout sweeps last 2.14 seconds each. Four double knocks with different spacing and emphasis alternate with a softer single tap for checks.

Short table effects use one channel for seat panning. The deck gather, larger chip movements, river sequence and cues use stereo. The recordings include the room sound. The same early reflections recur throughout, with a longer decay for the river and the piano. The new music cues use individual upright piano, bass, cello, harp and glockenspiel notes in D minor.

The Effects slider starts at 80% and controls the table, interface and cues, including `all-in` and `river-tension`. The Music slider starts at 15% and controls the two loops and thunder. Each playback gain is the manifest gain times the slider fraction raised to the power of 1.5.

The looping waltz pairs felt piano and upright bass with an independent pedal steel part. Each player blends the first four seconds of its recording into the last four with equal power, plays the introduction once and loops from the four-second mark. The two parts repeat every 223 and 79 seconds. There is no continuous outdoor ambience.

## Rebuild

Run from the repository root with Python 3.14 and Homebrew FFmpeg with libmp3lame on the path. Keep the environment and plots outside the checkout.

```sh
sound_tmp="$(mktemp -d)"
python3.14 -m venv "$sound_tmp/env"
. "$sound_tmp/env/bin/activate"
python -m pip install numpy==2.5.5 scipy==1.18.1 matplotlib==3.11.2
python -B tools/sound/render.py
python -B tools/sound/verify.py --plots "$sound_tmp/plots"
```

The renderer reads the local source recordings through FFmpeg, mixes at 44.1 kHz and writes the new recordings and manifest to `apps/web/public/sounds`. It measures each encoded effect or cue to set the gain for its loudest 400 ms at the default slider level. The slam also has a peak ceiling to leave room for the boom and both music parts. The original music and thunder synthesis remains in `score.py`, `strings.py` and `landscape.py`. When shipping changes, bump the shared revision in `soundUrl` in `apps/web/src/lib/audio.ts` so that the browser loads the sounds and manifest together.

## Verification

The verifier decodes every track and checks the index, duration, channels, mono compatibility, level, peaks, edges, treble, variation between takes, loop joins and the 6 MB size limit. It checks contact times in decoded cards and chips, including both speed extremes for flips and fourth-card placements. It also checks the two lift durations to the sample, their final silence, a maximum slam onset of 5 ms and the paper attack ahead of the wood. Clips shorter than 400 ms get zero padding only for measurement.

At full volume the verifier plays 64 sequences of 16 cards at 130 ms intervals with both player flips, varying seats, takes, speeds and music start times. It also combines each slam and boom and adds an upper bound for the two music peaks, without relying on music ducking. At the default sliders it checks the score against the effects and the reminder against the loudest matching music window. Two 300 Hz high-pass filters approximate small speakers. Omit `--plots` to run without Matplotlib.
