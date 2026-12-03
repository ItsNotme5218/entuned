import { midiToFrequency } from './musicTheory';
import { AudioPromptSpec } from '../types/theory';

type PlayingNotesListener = (midis: number[]) => void;

class EntunedAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private pianoEnabled = true;
  private sfxEnabled = true;
  private volume = 0.85;
  private activeMidis = new Map<number, number>(); // midi -> refCount
  private listeners = new Set<PlayingNotesListener>();
  private scheduledTimers: number[] = [];

  public configure(opts: { pianoAudioEnabled: boolean; sfxEnabled: boolean; masterVolume?: number }) {
    this.pianoEnabled = opts.pianoAudioEnabled;
    this.sfxEnabled = opts.sfxEnabled;
    if (typeof opts.masterVolume === 'number') {
      this.volume = Math.max(0.15, Math.min(1, opts.masterVolume));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.75 * this.volume, this.ctx.currentTime, 0.02);
      }
    }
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

  private markMidiPlaying(midi: number, durationMs: number) {
    this.activeMidis.set(midi, (this.activeMidis.get(midi) ?? 0) + 1);
    this.emitActiveMidis();
    if (typeof window !== 'undefined') {
      const id = window.setTimeout(() => {
        const count = (this.activeMidis.get(midi) ?? 1) - 1;
        if (count <= 0) {
          this.activeMidis.delete(midi);
        } else {
          this.activeMidis.set(midi, count);
        }
        this.emitActiveMidis();
      }, Math.max(120, durationMs));
      this.scheduledTimers.push(id);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(16, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.75 * this.volume, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Autoplay blocked until user gesture; fail silently
      });
    }
    return this.ctx;
  }

  /**
   * Warm electric piano timbre:
   * - Fundamental sine + gentle triangle warmth
   * - Bell/tine transient harmonic (2x) with quick decay
   * - Smooth low-pass filter sweep
   */
  public playNote(midi: number, durationSec = 0.85, velocity = 0.34, force = false) {
    if (!this.pianoEnabled && !force) return;
    this.markMidiPlaying(midi, Math.min(750, durationSec * 650));

    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

    const now = ctx.currentTime;
    const freq = midiToFrequency(midi);

    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(450, freq * 2.1),
      now + Math.min(durationSec, 0.55)
    );
    filter.Q.setValueAtTime(0.7, now);

    // Body oscillators
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq, now);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.28, now);

    // Warm Rhodes-style tine attack
    const tineOsc = ctx.createOscillator();
    tineOsc.type = 'sine';
    tineOsc.frequency.setValueAtTime(freq * 2, now);
    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.18, now);
    tineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    // Envelope
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(velocity, now + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(velocity * 0.42, now + 0.18);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    tineOsc.connect(tineGain);
    tineGain.connect(filter);

    filter.connect(noteGain);
    noteGain.connect(this.compressor);

    osc1.start(now);
    osc2.start(now);
    tineOsc.start(now);

    const stopTime = now + durationSec + 0.05;
    osc1.stop(stopTime);
    osc2.stop(stopTime);
    tineOsc.stop(now + 0.16);
  }

  public playChord(midis: number[], durationSec = 1.2, arpeggiateMs = 35) {
    if (!this.pianoEnabled || midis.length === 0 || typeof window === 'undefined') return;
    const perNoteVel = Math.max(0.16, 0.42 / Math.sqrt(midis.length));
    midis.forEach((midi, i) => {
      const id = window.setTimeout(() => {
        this.playNote(midi, durationSec, perNoteVel);
      }, i * arpeggiateMs);
      this.scheduledTimers.push(id);
    });
  }

  public playSequence(midis: number[], stepMs = 360, durationSec = 0.6) {
    if (!this.pianoEnabled || typeof window === 'undefined') return;
    midis.forEach((midi, idx) => {
      const id = window.setTimeout(() => {
        this.playNote(midi, durationSec, 0.3);
      }, idx * stepMs);
      this.scheduledTimers.push(id);
    });
  }

  public playMetronomeClick(accent = false, force = false) {
    if (!force && !this.pianoEnabled && !this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;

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
  }

  public playAudioPrompt(prompt: AudioPromptSpec) {
    if (!this.pianoEnabled) return;
    if (prompt.kind === 'note' && prompt.midis && prompt.midis[0] !== undefined) {
      this.playNote(prompt.midis[0], 1.0, 0.35);
    } else if (prompt.kind === 'interval' && prompt.midis && prompt.midis.length >= 2) {
      this.playSequence(prompt.midis, 420, 0.75);
    } else if (prompt.kind === 'chord' && prompt.midis) {
      this.playChord(prompt.midis, 1.3, prompt.arpeggiateMs ?? 45);
    } else if (prompt.kind === 'sequence' && prompt.midis) {
      this.playSequence(prompt.midis, 320, 0.55);
    } else if (prompt.kind === 'rhythm' && prompt.pattern && typeof window !== 'undefined') {
      const bpm = prompt.bpm ?? 96;
      const beatMs = (60 / bpm) * 1000;
      prompt.pattern.forEach((active, idx) => {
        const id = window.setTimeout(() => {
          if (active) {
            this.playMetronomeClick(idx === 0);
          }
        }, idx * beatMs);
        this.scheduledTimers.push(id);
      });
    }
  }

  public playCorrectChime() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const notes = [659.25, 880]; // E5 -> A5 warm fifth/fourth chime
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playIncorrectTone() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const start = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, start);
    osc.frequency.linearRampToValueAtTime(165, start + 0.18);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.16, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(start);
    osc.stop(start + 0.26);
  }

  public playLevelUpFlourish() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    freqs.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.compressor!);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }
}

export const audioEngine = new EntunedAudioEngine();
