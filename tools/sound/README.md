# Table sounds

The collection has 60 tracks. The renderer builds 55 effects and cues from [recordings in the repository](source/README.md), with a separate random seed for each take. The two music loops and three thunder recordings remain in the public folder. Rebuilding the index preserves their original settings and never encodes those files.

## Recording and playback

The opening shuffle takes 2.47 seconds. At the end of a hand, one of three 1.22-second `card-gather` takes sweeps the cards in from the sides and squares the deck. Allow about 1.3 seconds from the start of the gather to the first deal.

The game deals cards 140 to 220 ms apart, depending on the number of players, and the recordings are tested down to 130 ms. Each release is followed by a glide and a gentle landing around 420 ms. Start a flip as the edge rises. The snap lands 300 ms into the flip. A fold slides away over about 0.8 seconds.

Bets and raises slide into place with their main contact between 450 and 600 ms. Collecting the bets takes 1.2 seconds. The all-in and payout sweeps last 2.14 seconds each. Four double knocks with different spacing and emphasis alternate with a softer single tap for checks.

Short table effects use one channel for seat panning. The deck gather, larger chip movements, turn and river sequences and cues use stereo. The recordings include the room sound. The same early reflections recur throughout, with a longer decay for the river and the piano. The new music cues use individual upright piano, bass, cello, harp and glockenspiel notes in D minor.

The Effects slider starts at 80% and controls the table, interface and cues, including `all-in` and `river-tension`. The Music slider starts at 15% and controls the two loops and thunder. Each playback gain is the manifest gain times the slider fraction raised to the power of 1.5.

The looping waltz pairs felt piano and upright bass with an independent pedal steel part. Each player blends the first four seconds of its recording into the last four with equal power, plays the introduction once and loops from the four-second mark. The two parts repeat every 223 and 79 seconds. There is no continuous outdoor ambience.

## The last two cards

Each lift ends with a short silence. Schedule the impact at the exact end of that file on the audio clock. Keep these stereo recordings centred and at their original speed.

| Moment | Lift and duration | Play together at impact |
| --- | --- | --- |
| Turn | `turn-lift`, 1.900 s | One `turn-land` take, 1.86 s |
| River | `river-lift`, 2.400 s | One `card-slam` take and `river-boom`, 2.85 s |
| All-in river | `river-lift-long`, 3.400 s | One `card-slam` take and `river-quake`, 3.92 s |

The turn glints at 0.75, 0.93 and 1.12 seconds as the card crosses the light. The snap lands on a warm wooden thump and leaves a halo of harp and bell harmonics under the glowing suit.

The ordinary river has heartbeats at 1.00 and 1.55 seconds. The 6.15-second `river-tension` cue is cut so that the long lift starts three seconds into it. During an all-in the last card leaves the deck 0.8 seconds after the turn has landed, so the game starts the cue at that landing, leaves out its first 2.2 seconds and fades in the rest. The strings give way to the heartbeats at 1.10, 1.80 and 2.45 seconds into the lift. The tension ends a quarter second before impact.

In the last 750 ms of the river lift, two gusts converge on the card. The strike begins with dry paper, the palm and the low response of the table. Play one of the two wind recordings alongside the slam. The gust opens from the centre at 60 ms and spreads to the sides by 350 ms. A little paper flutters above the low swell.

On a normal river the chips settle between 350 and 600 ms. Six cards return to the felt from right to left at 740, 760, 780, 800, 820 and 860 ms, each with a small bounce. On an all-in the chips settle between 450 and 750 ms and the cards land between 820 and 880 ms. The longer gust leaves a second, quieter breath in the room.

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

The renderer reads the local source recordings through FFmpeg, mixes at 44.1 kHz and writes the new recordings and manifest to `apps/web/public/sounds`. It measures each encoded effect or cue to set the gain for its loudest 400 ms at the default slider level. The renderer balances the overlapping impact layers and caps their peaks. The playback mix relies on the game turning the music down during the river. The original music and thunder synthesis remains in `score.py`, `strings.py` and `landscape.py`. When shipping changes, bump the shared revision in `soundUrl` in `apps/web/src/lib/audio.ts` so that the browser loads the sounds and manifest together.

## Verification

The verifier decodes every track and checks the index, duration, channels, mono compatibility, level, peaks, edges, treble, variation between takes, loop joins and the 7 MB size limit. It checks contact times in decoded cards and chips, including both speed extremes for flips. The three lift durations are checked to the sample. The verifier checks for the glints, heartbeats, silence before the strike, a maximum impact onset of 5 ms and the paper attack ahead of the table response. It checks the inward breath, the widening of the gust, the decay of the wind and the timing and stereo direction of the six returning cards in both mixes. Clips shorter than 400 ms get zero padding only for measurement.

At full volume the verifier plays 64 sequences of 16 cards at 130 ms intervals with both player flips, varying seats, takes, speeds and music start times. It checks all six slam and aftermath pairs against both music peaks with the browser’s ducking envelope. The score falls towards 4% over the lift and starts returning 1.6 seconds after the hit. Each all-in must exceed the matching normal river in peak level, first 300 ms power and loudest 400 ms. Two 300 Hz high-pass filters approximate small speakers. Omit `--plots` to run without Matplotlib.
