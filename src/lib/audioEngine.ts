import { midiToFrequency } from './musicTheory';
import { AudioPromptSpec } from '../types/theory';

type PlayingNotesListener = (midis: number[]) => void;

export const GRAND_PIANO_SAMPLE_MAP: Record<number, string> = {
  21: 'A0v8.mp3',
  24: 'C1v8.mp3',
  27: 'Ds1v8.mp3',
  30: 'Fs1v8.mp3',
  33: 'A1v8.mp3',
  36: 'C2v8.mp3',
  39: 'Ds2v8.mp3',
  42: 'Fs2v8.mp3',
  45: 'A2v8.mp3',
  48: 'C3v8.mp3',
  51: 'Ds3v8.mp3',
  54: 'Fs3v8.mp3',
  57: 'A3v8.mp3',
  60: 'C4v8.mp3',
  63: 'Ds4v8.mp3',
  66: 'Fs4v8.mp3',
  69: 'A4v8.mp3',
  72: 'C5v8.mp3',
  75: 'Ds5v8.mp3',
  78: 'Fs5v8.mp3',
  81: 'A5v8.mp3',
  84: 'C6v8.mp3',
  87: 'Ds6v8.mp3',
  90: 'Fs6v8.mp3',
  93: 'A6v8.mp3',
  96: 'C7v8.mp3',
  99: 'Ds7v8.mp3',
  102: 'Fs7v8.mp3',
  105: 'A7v8.mp3',
  108: 'C8v8.mp3',
};

const SAMPLE_MIDIS = Object.keys(GRAND_PIANO_SAMPLE_MAP)
  .map(Number)
  .sort((a, b) => a - b);

const CORE_PRELOAD_MIDIS = [48, 51, 54, 57, 60, 63, 66, 69, 72];
const SAMPLE_BASE_URL = '/piano-samples';

interface ActiveVoice {
  midi: number;
  gainNode: GainNode;
  stopNodes: (when: number) => void;
  released: boolean;
}

export function getNearestGrandPianoSample(midi: number): {
  sampleMidi: number;
  fileName: string;
  playbackRate: number;
} {
  let closest = SAMPLE_MIDIS[0];
  let minDiff = Math.abs(midi - closest);
  for (const candidate of SAMPLE_MIDIS) {
    const diff = Math.abs(midi - candidate);
    if (diff < minDiff) {
      minDiff = diff;
      closest = candidate;
    }
  }
  return {
    sampleMidi: closest,
    fileName: GRAND_PIANO_SAMPLE_MAP[closest],
    playbackRate: Math.pow(2, (midi - closest) / 12),
  };
}

class EntunedAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private pianoEnabled = true;
  private sfxEnabled = true;
  private volume = 0.85;

  private rawFetchCache = new Map<number, Promise<ArrayBuffer | null>>();
  private decodedBufferCache = new Map<number, AudioBuffer>();
  private decodingPromises = new Map<number, Promise<AudioBuffer | null>>();
  private preloadStarted = false;

  private activeMidis = new Map<number, number>(); // midi -> UI highlight refCount
  private sustainedVoices = new Map<number, ActiveVoice[]>(); // midi -> active voices held by key
  private pendingStartToken = new Map<number, number>(); // guards async sample decode race
  private nextStartToken = 1;

  private listeners = new Set<PlayingNotesListener>();
  private highlightTimers = new Set<number>();
  private sequenceTimers = new Set<number>();

  public configure(opts: { pianoAudioEnabled: boolean; sfxEnabled: boolean; masterVolume?: number }) {
    this.pianoEnabled = opts.pianoAudioEnabled;
    this.sfxEnabled = opts.sfxEnabled;
    if (typeof opts.masterVolume === 'number' && Number.isFinite(opts.masterVolume)) {
      this.volume = Math.max(0.15, Math.min(1, opts.masterVolume));
      if (this.masterGain && this.ctx && this.ctx.state !== 'closed') {
        try {
          this.masterGain.gain.setTargetAtTime(0.85 * this.volume, this.ctx.currentTime, 0.02);
        } catch {
          // Ignore gain scheduling errors
        }
      }
    }
    if (!this.pianoEnabled) {
      this.stopAll();
    }
  }

  public getLoadedSampleCount(): number {
    return this.decodedBufferCache.size;
  }

  public subscribePlayingMidis(listener: PlayingNotesListener): () => void {
    this.listeners.add(listener);
    listener(Array.from(this.activeMidis.keys()));
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitActiveMidis() {
    const arr = Array.from(this.activeMidis.keys());
    this.listeners.forEach((fn) => fn(arr));
  }

  private addPlayingHighlight(midi: number) {
    this.activeMidis.set(midi, (this.activeMidis.get(midi) ?? 0) + 1);
    this.emitActiveMidis();
  }

  private removePlayingHighlight(midi: number) {
    const count = (this.activeMidis.get(midi) ?? 1) - 1;
    if (count <= 0) {
      this.activeMidis.delete(midi);
    } else {
      this.activeMidis.set(midi, count);
    }
    this.emitActiveMidis();
  }

  private scheduleTimer(bucket: Set<number>, fn: () => void, delayMs: number): number | null {
    if (typeof window === 'undefined') return null;
    const id = window.setTimeout(() => {
      bucket.delete(id);
      fn();
    }, Math.max(0, delayMs));
    bucket.add(id);
    return id;
  }

  private markMidiPlaying(midi: number, durationMs: number) {
    this.addPlayingHighlight(midi);
    this.scheduleTimer(
      this.highlightTimers,
      () => this.removePlayingHighlight(midi),
      Math.max(120, durationMs)
    );
  }

  /**
   * Stops queued sequence/chord/rhythm playback timers without cutting off unrelated UI.
   */
  public stopScheduledPlayback() {
    if (typeof window === 'undefined') return;
    this.sequenceTimers.forEach((id) => window.clearTimeout(id));
    this.sequenceTimers.clear();
  }

  /**
   * Releases all currently held notes, cancels queued sequences, and clears key highlights.
   */
  public stopAll() {
    this.stopScheduledPlayback();
    if (typeof window !== 'undefined') {
      this.highlightTimers.forEach((id) => window.clearTimeout(id));
      this.highlightTimers.clear();
    }
    // Invalidate any in-flight async startNote decodes
    this.pendingStartToken.clear();

    this.sustainedVoices.forEach((voices) => {
      voices.forEach((v) => {
        if (!v.released) {
          this.applyDamperRelease(v);
        }
      });
    });
    this.sustainedVoices.clear();

    if (this.activeMidis.size > 0) {
      this.activeMidis.clear();
      this.emitActiveMidis();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(5, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.22, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.85 * this.volume, this.ctx.currentTime);

        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Mobile Safari/Chrome unlocks audio on first user gesture
        });
      }
      if (!this.preloadStarted) {
        this.preloadStarted = true;
        this.preloadCoreSamples();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private fetchSampleRaw(sampleMidi: number): Promise<ArrayBuffer | null> {
    const cached = this.rawFetchCache.get(sampleMidi);
    if (cached) return cached;

    const fileName = GRAND_PIANO_SAMPLE_MAP[sampleMidi];
    if (!fileName || typeof fetch === 'undefined') {
      return Promise.resolve(null);
    }

    const promise = fetch(`${SAMPLE_BASE_URL}/${fileName}`)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);

    this.rawFetchCache.set(sampleMidi, promise);
    return promise;
  }

  private async getDecodedSample(sampleMidi: number, ctx: AudioContext): Promise<AudioBuffer | null> {
    const ready = this.decodedBufferCache.get(sampleMidi);
    if (ready) return ready;

    const inFlight = this.decodingPromises.get(sampleMidi);
    if (inFlight) return inFlight;

    const task = (async () => {
      try {
        const raw = await this.fetchSampleRaw(sampleMidi);
        if (!raw || ctx.state === 'closed') return null;
        const bufferCopy = raw.slice(0);
        const decoded = await ctx.decodeAudioData(bufferCopy);
        this.decodedBufferCache.set(sampleMidi, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.decodingPromises.delete(sampleMidi);
      }
    })();

    this.decodingPromises.set(sampleMidi, task);
    return task;
  }

  public preloadCoreSamples() {
    if (typeof window === 'undefined') return;
    for (const sm of CORE_PRELOAD_MIDIS) {
      const p = this.fetchSampleRaw(sm);
      if (this.ctx) {
        p.then(() => {
          if (this.ctx && this.ctx.state !== 'closed') {
            void this.getDecodedSample(sm, this.ctx);
          }
        }).catch(() => {});
      }
    }
  }

  /**
   * Emergency fallback acoustic-voiced synthesis used ONLY if MP3 sample files fail
   * to fetch or decode (e.g., restricted offline/headless environment).
   */
  private triggerFallbackVoice(
    ctx: AudioContext,
    midi: number,
    velocity: number,
    autoReleaseAfterSec: number | null
  ): ActiveVoice | null {
    if (!this.compressor || ctx.state === 'closed') return null;
    try {
      const now = ctx.currentTime;
      const freq = midiToFrequency(midi);

      const voiceGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(5200, freq * 7.5), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.8), now + 0.65);

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, now);

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, now);
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.22, now);
      osc2Gain.gain.exponentialRampToValueAtTime(0.02, now + 0.35);

      const peak = Math.max(0.08, Math.min(0.45, velocity * 0.42));
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(peak, now + 0.006);
      voiceGain.gain.exponentialRampToValueAtTime(peak * 0.45, now + 0.25);

      osc1.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(voiceGain);
      voiceGain.connect(this.compressor);

      osc1.start(now);
      osc2.start(now);

      const voice: ActiveVoice = {
        midi,
        gainNode: voiceGain,
        released: false,
        stopNodes: (when: number) => {
          try {
            osc1.stop(when);
            osc2.stop(when);
          } catch {
            // Already stopped
          }
        },
      };

      if (autoReleaseAfterSec !== null) {
        const releaseStart = now + autoReleaseAfterSec;
        voiceGain.gain.setTargetAtTime(0.0001, releaseStart, 0.12);
        voice.stopNodes(releaseStart + 0.6);
      }

      return voice;
    } catch {
      return null;
    }
  }

  private triggerSampleVoice(
    ctx: AudioContext,
    buffer: AudioBuffer,
    midi: number,
    playbackRate: number,
    velocity: number,
    autoReleaseAfterSec: number | null
  ): ActiveVoice | null {
    if (!this.compressor || ctx.state === 'closed') return null;
    try {
      const now = ctx.currentTime;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(playbackRate, now);

      const voiceGain = ctx.createGain();
      const gainLevel = Math.max(0.18, Math.min(1.0, velocity * 0.92));

      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(gainLevel, now + 0.004);

      source.connect(voiceGain);
      voiceGain.connect(this.compressor);
      source.start(now);

      const voice: ActiveVoice = {
        midi,
        gainNode: voiceGain,
        released: false,
        stopNodes: (when: number) => {
          try {
            source.stop(when);
          } catch {
            // Already stopped
          }
        },
      };

      if (autoReleaseAfterSec !== null) {
        const releaseStart = now + autoReleaseAfterSec;
        voiceGain.gain.setTargetAtTime(0.0001, releaseStart, 0.13);
        voice.stopNodes(releaseStart + 0.65);
      }

      return voice;
    } catch {
      return null;
    }
  }

  private applyDamperRelease(voice: ActiveVoice) {
    if (voice.released || !this.ctx || this.ctx.state === 'closed') return;
    voice.released = true;
    const now = this.ctx.currentTime;
    try {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setValueAtTime(Math.max(0.0001, voice.gainNode.gain.value), now);
      voice.gainNode.gain.setTargetAtTime(0.0001, now, 0.11);
      voice.stopNodes(now + 0.58);
    } catch {
      // Ignore if node already torn down
    }
  }

  /**
   * Key-down play for interactive piano keys: holds naturally until releaseNote(midi) is called.
   */
  public startNote(midi: number, velocity = 0.72, force = false) {
    if (!this.pianoEnabled && !force) return;
    this.addPlayingHighlight(midi);

    const ctx = this.ensureContext();
    if (!ctx) return;

    // Softly damp any existing still-held strike on the exact same key
    const existing = this.sustainedVoices.get(midi);
    if (existing && existing.length > 0) {
      existing.forEach((v) => this.applyDamperRelease(v));
      this.sustainedVoices.set(midi, []);
    }

    const token = this.nextStartToken++;
    this.pendingStartToken.set(midi, token);

    const { sampleMidi, playbackRate } = getNearestGrandPianoSample(midi);
    const cachedBuffer = this.decodedBufferCache.get(sampleMidi);

    if (cachedBuffer) {
      this.pendingStartToken.delete(midi);
      const voice = this.triggerSampleVoice(ctx, cachedBuffer, midi, playbackRate, velocity, null);
      if (voice) {
        this.sustainedVoices.set(midi, [voice]);
      }
      return;
    }

    void this.getDecodedSample(sampleMidi, ctx).then((buffer) => {
      const stillHeld = this.pendingStartToken.get(midi) === token;
      if (stillHeld) {
        this.pendingStartToken.delete(midi);
      }
      const autoRelease = stillHeld ? null : 0.25;
      const voice = buffer
        ? this.triggerSampleVoice(ctx, buffer, midi, playbackRate, velocity, autoRelease)
        : this.triggerFallbackVoice(ctx, midi, velocity, autoRelease);

      if (voice && stillHeld) {
        this.sustainedVoices.set(midi, [voice]);
      }
    });
  }

  /**
   * Key-up release for interactive piano keys: engages realistic damper release tail.
   */
  public releaseNote(midi: number) {
    this.removePlayingHighlight(midi);
    this.pendingStartToken.delete(midi);
    const voices = this.sustainedVoices.get(midi);
    if (!voices || voices.length === 0) return;

    voices.forEach((v) => {
      if (!v.released) {
        this.applyDamperRelease(v);
      }
    });
    this.sustainedVoices.delete(midi);
  }

  /**
   * Timed grand piano note playback for chords, scales, exercises, and listening prompts.
   */
  public playNote(midi: number, durationSec = 0.95, velocity = 0.72, force = false) {
    if (!this.pianoEnabled && !force) return;
    this.markMidiPlaying(midi, Math.min(800, durationSec * 650));

    const ctx = this.ensureContext();
    if (!ctx) return;

    const { sampleMidi, playbackRate } = getNearestGrandPianoSample(midi);
    const cachedBuffer = this.decodedBufferCache.get(sampleMidi);

    if (cachedBuffer) {
      this.triggerSampleVoice(ctx, cachedBuffer, midi, playbackRate, velocity, durationSec);
      return;
    }

    void this.getDecodedSample(sampleMidi, ctx).then((buffer) => {
      if (buffer) {
        this.triggerSampleVoice(ctx, buffer, midi, playbackRate, velocity, durationSec);
      } else {
        this.triggerFallbackVoice(ctx, midi, velocity, durationSec);
      }
    });
  }

  public playChord(midis: number[], durationSec = 1.4, arpeggiateMs = 28, cancelPrevious = false) {
    if (!this.pianoEnabled || midis.length === 0 || typeof window === 'undefined') return;
    if (cancelPrevious) {
      this.stopScheduledPlayback();
    }
    const perNoteVel = Math.max(0.32, Math.min(0.68, 0.95 / Math.sqrt(midis.length)));
    midis.forEach((midi, i) => {
      if (arpeggiateMs <= 0) {
        this.playNote(midi, durationSec, perNoteVel);
      } else {
        this.scheduleTimer(
          this.sequenceTimers,
          () => this.playNote(midi, durationSec, perNoteVel),
          i * arpeggiateMs
        );
      }
    });
  }

  public playSequence(midis: number[], stepMs = 360, durationSec = 0.72) {
    if (!this.pianoEnabled || typeof window === 'undefined') return;
    this.stopScheduledPlayback();
    midis.forEach((midi, idx) => {
      this.scheduleTimer(
        this.sequenceTimers,
        () => this.playNote(midi, durationSec, 0.66),
        idx * stepMs
      );
    });
  }

  public playMetronomeClick(accent = false, force = false) {
    if (!force && !this.pianoEnabled && !this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || ctx.state === 'closed') return;

    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(accent ? 1180 : 840, now);
      osc.frequency.exponentialRampToValueAtTime(accent ? 520 : 380, now + 0.045);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(accent ? 0.28 : 0.16, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {
      // Ignore audio errors
    }
  }

  public playAudioPrompt(prompt: AudioPromptSpec) {
    if (!this.pianoEnabled) return;
    this.stopScheduledPlayback();
    if (prompt.kind === 'note' && prompt.midis && prompt.midis[0] !== undefined) {
      this.playNote(prompt.midis[0], 1.15, 0.72);
    } else if (prompt.kind === 'interval' && prompt.midis && prompt.midis.length >= 2) {
      this.playSequence(prompt.midis, 420, 0.85);
    } else if (prompt.kind === 'chord' && prompt.midis) {
      this.playChord(prompt.midis, 1.45, prompt.arpeggiateMs ?? 35, true);
    } else if (prompt.kind === 'sequence' && prompt.midis) {
      this.playSequence(prompt.midis, 320, 0.68);
    } else if (prompt.kind === 'rhythm' && prompt.pattern && typeof window !== 'undefined') {
      const bpm = prompt.bpm ?? 96;
      const beatMs = (60 / bpm) * 1000;
      prompt.pattern.forEach((active, idx) => {
        this.scheduleTimer(
          this.sequenceTimers,
          () => {
            if (active) {
              this.playMetronomeClick(idx === 0);
            }
          },
          idx * beatMs
        );
      });
    }
  }

  public playCorrectChime() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || ctx.state === 'closed') return;
    try {
      const notes = [659.25, 880]; // E5 -> A5
      notes.forEach((freq, idx) => {
        const start = ctx.currentTime + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.16, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(gain);
        gain.connect(this.compressor!);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  public playIncorrectTone() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || ctx.state === 'closed') return;
    try {
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, start);
      osc.frequency.linearRampToValueAtTime(165, start + 0.18);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(start);
      osc.stop(start + 0.26);
    } catch {
      // Ignore
    }
  }

  public playLevelUpFlourish() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || ctx.state === 'closed') return;
    try {
      const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      freqs.forEach((freq, idx) => {
        const start = ctx.currentTime + idx * 0.08;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.15, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
        osc.connect(gain);
        gain.connect(this.compressor!);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    } catch {
      // Ignore
    }
  }
}

export const audioEngine = new EntunedAudioEngine();
