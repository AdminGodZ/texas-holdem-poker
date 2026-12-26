import { getSettings, onSettings } from './settings.ts';

interface Entry {
  name: string;
  file: string;
  group: 'effect' | 'interface' | 'cue' | 'ambience' | 'music';
  gain: number;
  loop: boolean;
}

/** Sounds with several takes are asked for by family, and a different take plays each time. */
export type SoundName =
  | 'card-deal' | 'card-flip' | 'card-fold' | 'card-gather' | 'turn-lift' | 'turn-land' | 'card-slam' | 'river-lift' | 'river-lift-long' | 'river-boom' | 'river-quake' | 'shuffle' | 'chips-bet' | 'chips-raise' | 'chips-all-in' | 'chips-collect' | 'chips-win'
  | 'check' | 'ui-tap' | 'ui-open' | 'ui-error' | 'your-turn' | 'time-low' | 'all-in' | 'river-tension' | 'win-small' | 'win-big' | 'lose'
  | 'thunder';

// The server caches sounds for a day. Change the revision for the manifest and recordings together.
const soundUrl = (file: string) => `/sounds/${file}?v=6`;

interface PlayOptions {
  /** Seconds until it starts. */
  delay?: number;
  /** How late, in seconds, the sound may start and still make sense. */
  patience?: number;
  /** From left (-1) to right (1). */
  pan?: number;
  /** Seconds at the beginning of the recording to leave out. What is left fades in. */
  skip?: number;
}

/** Seconds in which a recording fades in that does not start at its beginning. */
const FADE_IN = 0.5;

/** Paper and clay never sound exactly the same twice, so their speed varies by up to this much. */
const VARIATION = 0.04;
const varies = (name: SoundName) => /^(card-(deal|flip|fold|gather)|chips|check)/.test(name);

const background = (entry: Entry) => entry.group === 'music' || entry.group === 'ambience';

/** Blend once after decoding. The audio clock can then loop even while tab timers are throttled. */
function startLoop(context: AudioContext, buffer: AudioBuffer, output: GainNode, level: number): void {
  const overlap = 4;
  const frames = overlap * buffer.sampleRate;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      const angle = (i / (frames - 1)) * (Math.PI / 2);
      const end = data.length - frames + i;
      data[end] = data[end]! * Math.cos(angle) + data[i]! * Math.sin(angle);
    }
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = overlap;
  // Firefox otherwise loops from zero and plays the blended introduction twice.
  source.loopEnd = buffer.duration;
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(level, context.currentTime, 0.5);
  source.connect(gain).connect(output);
  source.start();
}

class Audio {
  private context: AudioContext | null = null;
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  /** Sits behind the music slider and makes room for the loudest moments. */
  private ducker: GainNode | null = null;
  private entries: Entry[] = [];
  private readonly families = new Map<string, Entry[]>();
  private readonly buffers = new Map<Entry, Promise<AudioBuffer | null>>();
  private readonly lastTake = new Map<string, number>();
  private readonly playing = new Map<SoundName, Set<{ source: AudioBufferSourceNode; gain: GainNode }>>();

  /** Browsers only allow sound after a click or key press, so this runs on the first one. */
  async unlock(): Promise<void> {
    if (getSettings().muted) return;
    if (this.context) {
      if (this.context.state === 'suspended') await this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    this.effects = context.createGain();
    this.music = context.createGain();
    this.ducker = context.createGain();
    this.effects.connect(context.destination);
    this.music.connect(this.ducker).connect(context.destination);

    try {
      this.entries = (await (await fetch(soundUrl('manifest.json'))).json()) as Entry[];
      for (const entry of this.entries) {
        const family = entry.name.replace(/-\d+$/, '');
        this.families.set(family, [...(this.families.get(family) ?? []), entry]);
      }
    } catch {
      return; // The game works fine without sound.
    }
    this.applySettings(true);
    onSettings(() => this.applySettings());
  }

  play(name: SoundName, { delay = 0, patience = 0.25, pan = 0, skip = 0 }: PlayOptions = {}): void {
    const { context } = this;
    const takes = this.families.get(name);
    if (!context || !takes || getSettings().muted) return;
    let pick = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && pick === this.lastTake.get(name)) pick = (pick + 1) % takes.length;
    this.lastTake.set(name, pick);
    const take = takes[pick]!;
    const output = background(take) ? this.music : this.effects;
    const buffer = this.buffers.get(take);
    if (!output || !buffer) return;
    const at = context.currentTime + delay;
    void buffer.then((sound) => {
      if (!sound || context.currentTime > at + patience || getSettings().muted) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = sound;
      gain.gain.value = take.gain;
      if (varies(name)) source.playbackRate.value = 1 + (Math.random() * 2 - 1) * VARIATION;
      if (pan) {
        const panner = context.createStereoPanner();
        panner.pan.value = pan;
        // A panner spreads the power of a single channel over both. Without one, each side gets all of it.
        if (sound.numberOfChannels === 1) gain.gain.value *= Math.SQRT2;
        source.connect(gain).connect(panner).connect(output);
      } else source.connect(gain).connect(output);
      const start = Math.max(at, context.currentTime);
      if (skip) {
        const level = gain.gain.value;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(level, start + FADE_IN);
      }
      source.start(start, skip);
      const voice = { source, gain };
      const voices = this.playing.get(name) ?? new Set();
      voices.add(voice);
      this.playing.set(name, voices);
      source.onended = () => voices.delete(voice);
    });
  }

  /** Fades out a sound that no longer fits what is happening, now or in a moment. */
  stop(name: SoundName, seconds = 0.3, delay = 0): void {
    if (!this.context) return;
    const at = this.context.currentTime + Math.max(0, delay);
    for (const { source, gain } of this.playing.get(name) ?? []) {
      gain.gain.setTargetAtTime(0, at, seconds / 3);
      source.stop(at + seconds * 1.5);
    }
  }

  /** The music sinks to `level` until a moment that lies a few seconds ahead, and comes back a while after it. */
  duck(until: number, level: number, after: number): void {
    const { context, ducker } = this;
    if (!context || !ducker) return;
    const now = context.currentTime;
    ducker.gain.cancelScheduledValues(now);
    ducker.gain.setTargetAtTime(level, now, until / 5);
    ducker.gain.setTargetAtTime(1, now + until + after, 0.8);
  }

  private applySettings(initial = false): void {
    const { context, effects, music } = this;
    if (!context || !effects || !music) return;
    const settings = getSettings();
    const now = context.currentTime;
    for (const [bus, volume] of [[effects, settings.effects], [music, settings.music]] as const) {
      const level = settings.muted ? 0 : volume ** 1.5;
      if (initial || level === 0) bus.gain.setValueAtTime(level, now);
      else bus.gain.setTargetAtTime(level, now, 0.05);
    }

    if (settings.muted) return;
    for (const entry of this.entries) {
      const volume = background(entry) ? settings.music : settings.effects;
      if (!volume || this.buffers.has(entry)) continue;
      const sound = fetch(soundUrl(entry.file))
        .then((response) => response.arrayBuffer())
        .then((data) => context.decodeAudioData(data))
        .catch(() => null);
      this.buffers.set(entry, sound);
      if (entry.loop) void sound.then((buffer) => {
        if (buffer) startLoop(context, buffer, music, entry.gain);
      });
    }
  }
}

export const audio = new Audio();
