import { getSettings, onSettings } from './settings.ts';

interface Entry {
  name: string;
  file: string;
  group: 'effect' | 'interface' | 'cue' | 'ambience' | 'music';
  duration: number;
  gain: number;
  loop: boolean;
}

/** Sounds with several takes are asked for by family, and a different take plays each time. */
export type SoundName =
  | 'card-deal' | 'card-flip' | 'card-fold' | 'shuffle' | 'chips-bet' | 'chips-raise' | 'chips-all-in' | 'chips-collect' | 'chips-win'
  | 'check' | 'ui-tap' | 'ui-open' | 'ui-error' | 'your-turn' | 'time-low' | 'all-in' | 'river-tension' | 'win-small' | 'win-big' | 'lose'
  | 'title' | 'thunder';
export type BedName = 'night-ambience' | 'wind-storm' | 'music-dusk';

const CROSSFADE = 4;
const CURVE_STEPS = 32;
const curve = (rising: boolean): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: CURVE_STEPS }, (_, i) => {
    const t = i / (CURVE_STEPS - 1);
    return Math.sin((rising ? t : 1 - t) * (Math.PI / 2));
  });
const FADE_IN = curve(true);
const FADE_OUT = curve(false);

class Bed {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private readonly sources = new Set<AudioBufferSourceNode>();
  readonly output: GainNode;
  private readonly context: AudioContext;
  private readonly buffer: AudioBuffer;

  constructor(context: AudioContext, buffer: AudioBuffer, destination: AudioNode) {
    this.context = context;
    this.buffer = buffer;
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.output.connect(destination);
  }

  /** Plays the recording over and over, blending the end of each round into the start of the next. */
  play(): void {
    if (this.timer) return;
    const round = (at: number) => {
      const { duration } = this.buffer;
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = this.buffer;
      gain.gain.setValueCurveAtTime(FADE_IN, at, CROSSFADE);
      gain.gain.setValueCurveAtTime(FADE_OUT, at + duration - CROSSFADE, CROSSFADE);
      source.connect(gain).connect(this.output);
      source.start(at);
      this.sources.add(source);
      source.onended = () => {
        this.sources.delete(source);
        gain.disconnect();
      };
      const next = at + duration - CROSSFADE;
      this.timer = setTimeout(() => round(next), Math.max(0, (next - this.context.currentTime - 1) * 1000));
    };
    round(this.context.currentTime + 0.05);
  }

  fade(level: number, seconds: number): void {
    const { gain } = this.output;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(level, now, seconds / 3);
    clearTimeout(this.rest);
    if (level > 0) this.play();
    else this.rest = setTimeout(() => this.halt(), seconds * 2000);
  }

  /** Nothing keeps running once it cannot be heard any more. */
  private halt(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const source of this.sources) source.stop();
  }
}

class Audio {
  private context: AudioContext | null = null;
  private effects: GainNode | null = null;
  private music: GainNode | null = null;
  private entries = new Map<string, Entry>();
  private readonly families = new Map<string, string[]>();
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly beds = new Map<BedName, Promise<Bed | null>>();
  private readonly wanted = new Map<BedName, { on: boolean; seconds: number }>();
  private readonly lastTake = new Map<string, number>();
  private readonly playing = new Map<SoundName, Set<{ source: AudioBufferSourceNode; gain: GainNode }>>();

  /** Browsers only allow sound after a click or key press, so this runs on the first one. */
  async unlock(): Promise<void> {
    if (this.context) {
      if (this.context.state === 'suspended') await this.context.resume();
      return;
    }
    const context = new AudioContext();
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 8;
    limiter.connect(context.destination);
    this.effects = context.createGain();
    this.music = context.createGain();
    this.effects.connect(limiter);
    this.music.connect(limiter);
    this.applySettings(true);
    onSettings(() => this.applySettings());

    try {
      const list = (await (await fetch('/sounds/manifest.json')).json()) as Entry[];
      for (const entry of list) {
        this.entries.set(entry.name, entry);
        const family = entry.name.replace(/-\d+$/, '');
        this.families.set(family, [...(this.families.get(family) ?? []), entry.name]);
      }
    } catch {
      return; // The game works fine without sound.
    }
    for (const entry of this.entries.values()) if (!entry.loop) void this.load(entry.name);
    for (const [name, { on, seconds }] of this.wanted) this.bed(name, on, seconds);
  }

  /** Patience is how late, in seconds, the sound may start and still make sense. */
  play(name: SoundName, delay = 0, level = 1, patience = 0.25): void {
    const { context } = this;
    const output = name === 'title' ? this.music : this.effects;
    const takes = this.families.get(name);
    if (!context || !output || !takes || getSettings().muted) return;
    let pick = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && pick === this.lastTake.get(name)) pick = (pick + 1) % takes.length;
    this.lastTake.set(name, pick);
    const take = takes[pick]!;
    const at = context.currentTime + delay;
    void this.load(take).then((buffer) => {
      if (!buffer || context.currentTime > at + patience) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = (this.entries.get(take)?.gain ?? 0.6) * level;
      source.connect(gain).connect(output);
      source.start(Math.max(at, context.currentTime));
      const voice = { source, gain };
      const voices = this.playing.get(name) ?? new Set();
      voices.add(voice);
      this.playing.set(name, voices);
      source.onended = () => voices.delete(voice);
    });
  }

  /** Fades out a sound that no longer fits what is happening. */
  stop(name: SoundName, seconds = 0.3): void {
    if (!this.context) return;
    for (const { source, gain } of this.playing.get(name) ?? []) {
      gain.gain.setTargetAtTime(0, this.context.currentTime, seconds / 3);
      source.stop(this.context.currentTime + seconds * 1.5);
    }
  }

  /** Fades a background in or out. */
  bed(name: BedName, on: boolean, seconds = 3): void {
    this.wanted.set(name, { on, seconds });
    const { context } = this;
    const entry = this.entries.get(name);
    if (!context || !entry || (!on && !this.beds.has(name))) return;
    let bed = this.beds.get(name);
    if (!bed) {
      bed = this.load(name).then((buffer) => {
        const output = entry.group === 'music' ? this.music : this.effects;
        return buffer && output ? new Bed(context, buffer, output) : null;
      });
      this.beds.set(name, bed);
    }
    void bed.then((ready) => {
      const latest = this.wanted.get(name);
      ready?.fade(latest?.on ? entry.gain : 0, latest?.seconds ?? seconds);
    });
  }

  private applySettings(initial = false): void {
    const { effects, music, muted } = getSettings();
    const now = this.context?.currentTime ?? 0;
    this.effects?.gain.setTargetAtTime(muted ? 0 : effects ** 1.5, now, 0.05);
    const musicLevel = muted ? 0 : music ** 1.5;
    if (initial || musicLevel === 0) this.music?.gain.setValueAtTime(musicLevel, now);
    else this.music?.gain.setTargetAtTime(musicLevel, now, 0.05);
  }

  private load(name: string): Promise<AudioBuffer | null> {
    let buffer = this.buffers.get(name);
    const entry = this.entries.get(name);
    if (!buffer) {
      buffer = entry && this.context
        ? fetch(`/sounds/${entry.file}`)
            .then((response) => response.arrayBuffer())
            .then((data) => (this.context!).decodeAudioData(data))
            .catch(() => null)
        : Promise.resolve(null);
      this.buffers.set(name, buffer);
    }
    return buffer;
  }
}

export const audio = new Audio();
