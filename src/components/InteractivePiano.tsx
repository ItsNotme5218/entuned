import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  KEYBOARD_SHORTCUT_TO_MIDI,
  PianoKeyInfo,
  buildPianoKeys,
  midiToNoteName,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { PianoThemeId } from '../types/theory';

interface InteractivePianoProps {
  startMidi?: number; // Default C3 (48)
  endMidi?: number;   // Default C5 (72) -> 25 keys (2 full octaves + C5)
  showLabels?: boolean;
  showShortcuts?: boolean;
  highlightedMidis?: number[];
  selectedMidis?: number[];
  correctMidis?: number[];
  wrongMidis?: number[];
  playingMidis?: number[];
  disabled?: boolean;
  enableKeyboardInput?: boolean;
  allowOctaveShift?: boolean;
  onKeyPress?: (key: PianoKeyInfo) => void;
  compact?: boolean;
  pianoTheme?: PianoThemeId;
}

const KEYBED_THEMES: Record<
  PianoThemeId,
  { chassis: string; whiteIdle: string; blackIdle: string }
> = {
  classic_slate: {
    chassis: 'bg-[#0F172A] border-[var(--border-strong)]',
    whiteIdle: 'bg-[#FCFBF8] hover:bg-[#F1ECE1] text-[#0F172A] border-[#CBD5E1]',
    blackIdle: 'bg-[#111B33] hover:bg-[#1E293B] text-[#FAF6EE] border-[#050912]',
  },
  concert_ebony: {
    chassis: 'bg-[#09090D] border-[#2D2A24]',
    whiteIdle: 'bg-[#FFFEF9] hover:bg-[#F3EFE4] text-[#111827] border-[#D6D0C2]',
    blackIdle: 'bg-[#141418] hover:bg-[#23232A] text-[#FAF6EE] border-[#040406]',
  },
  ivory_rosewood: {
    chassis: 'bg-[#2C1814] border-[#5D3327]',
    whiteIdle: 'bg-[#FBF6EB] hover:bg-[#EFE6D4] text-[#1F1512] border-[#D4C5AA]',
    blackIdle: 'bg-[#201414] hover:bg-[#311F1E] text-[#FAF3E6] border-[#0F0808]',
  },
  midnight_cyan: {
    chassis: 'bg-[#071628] border-[#0E7490]',
    whiteIdle: 'bg-[#F8FCFF] hover:bg-[#E7F5FA] text-[#082F49] border-[#B6DCE8]',
    blackIdle: 'bg-[#0D213A] hover:bg-[#153152] text-[#E0F7FE] border-[#040E1C]',
  },
};

export const InteractivePiano: React.FC<InteractivePianoProps> = ({
  startMidi = 48,
  endMidi = 72,
  showLabels = true,
  showShortcuts = false,
  highlightedMidis = [],
  selectedMidis = [],
  correctMidis = [],
  wrongMidis = [],
  playingMidis,
  disabled = false,
  enableKeyboardInput = false,
  allowOctaveShift = false,
  onKeyPress,
  compact = false,
  pianoTheme = 'classic_slate',
}) => {
  const [octaveOffset, setOctaveOffset] = useState(0); // -1, 0, +1
  const effectiveStart = startMidi + octaveOffset * 12;
  const effectiveEnd = endMidi + octaveOffset * 12;

  const keys = useMemo(
    () => buildPianoKeys(effectiveStart, effectiveEnd),
    [effectiveStart, effectiveEnd]
  );
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys]);
  const [pressedMidis, setPressedMidis] = useState<number[]>([]);
  const [enginePlayingMidis, setEnginePlayingMidis] = useState<number[]>([]);
  const heldMidisRef = useRef<Set<number>>(new Set());
  const tapTimersRef = useRef<Set<number>>(new Set());

  const releaseAllHeldKeys = useCallback(() => {
    heldMidisRef.current.forEach((midi) => {
      audioEngine.releaseNote(midi);
    });
    heldMidisRef.current.clear();
    setPressedMidis([]);
  }, []);

  useEffect(() => {
    if (playingMidis !== undefined) return;
    return audioEngine.subscribePlayingMidis(setEnginePlayingMidis);
  }, [playingMidis]);

  // Release any still-held keys on unmount, tab switch, or window blur
  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) releaseAllHeldKeys();
    };
    window.addEventListener('blur', releaseAllHeldKeys);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', releaseAllHeldKeys);
      document.removeEventListener('visibilitychange', handleVisibility);
      tapTimersRef.current.forEach((id) => window.clearTimeout(id));
      tapTimersRef.current.clear();
      releaseAllHeldKeys();
    };
  }, [releaseAllHeldKeys]);

  useEffect(() => {
    if (!disabled) return;
    releaseAllHeldKeys();
  }, [disabled, releaseAllHeldKeys]);

  const activePlaying = playingMidis ?? enginePlayingMidis;
  const themeStyle = KEYBED_THEMES[pianoTheme] ?? KEYBED_THEMES.classic_slate;

  const pressKeyDown = useCallback(
    (key: PianoKeyInfo) => {
      if (disabled) return;
      if (!heldMidisRef.current.has(key.midi)) {
        heldMidisRef.current.add(key.midi);
        audioEngine.startNote(key.midi, 0.72);
      }
      setPressedMidis((prev) => (prev.includes(key.midi) ? prev : [...prev, key.midi]));
      onKeyPress?.(key);
    },
    [disabled, onKeyPress]
  );

  const releaseKeyUp = useCallback((midi: number) => {
    if (!heldMidisRef.current.has(midi)) return;
    heldMidisRef.current.delete(midi);
    audioEngine.releaseNote(midi);
    setPressedMidis((prev) => prev.filter((m) => m !== midi));
  }, []);

  // Accessible Enter/Space activation (detail === 0) without double-firing on touch/mouse
  const triggerTap = (key: PianoKeyInfo) => {
    if (disabled) return;
    audioEngine.playNote(key.midi, 0.85, 0.72);
    setPressedMidis((prev) => (prev.includes(key.midi) ? prev : [...prev, key.midi]));
    const id = window.setTimeout(() => {
      tapTimersRef.current.delete(id);
      setPressedMidis((prev) => prev.filter((m) => m !== key.midi));
    }, 180);
    tapTimersRef.current.add(id);
    onKeyPress?.(key);
  };

  useEffect(() => {
    if (!enableKeyboardInput || disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      const baseMidi = KEYBOARD_SHORTCUT_TO_MIDI[e.key.toLowerCase()];
      if (baseMidi === undefined) return;
      const shiftedMidi = baseMidi + octaveOffset * 12;
      const matchedKey = keys.find((k) => k.midi === shiftedMidi);
      if (matchedKey) {
        pressKeyDown(matchedKey);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const baseMidi = KEYBOARD_SHORTCUT_TO_MIDI[e.key.toLowerCase()];
      if (baseMidi === undefined) return;
      const shiftedMidi = baseMidi + octaveOffset * 12;
      releaseKeyUp(shiftedMidi);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [enableKeyboardInput, disabled, keys, octaveOffset, pressKeyDown, releaseKeyUp]);

  const whiteCount = whiteKeys.length;
  const whiteHeightClass = compact ? 'h-32 sm:h-36' : 'h-40 sm:h-48';
  const blackHeightClass = compact ? 'h-20 sm:h-22' : 'h-24 sm:h-28';

  return (
    <div className="space-y-2">
      {allowOctaveShift && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono-num text-[var(--text-muted)]">
            Range:{' '}
            <strong className="text-[var(--text-primary)]">
              {midiToNoteName(effectiveStart)} – {midiToNoteName(effectiveEnd)}
            </strong>
          </span>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={octaveOffset <= -1}
              onClick={() => {
                releaseAllHeldKeys();
                setOctaveOffset((o) => Math.max(-1, o - 1));
              }}
              aria-label="Shift piano down one octave"
              className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 min-h-[38px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Octave -</span>
            </button>
            {octaveOffset !== 0 && (
              <button
                type="button"
                onClick={() => {
                  releaseAllHeldKeys();
                  setOctaveOffset(0);
                }}
                className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 min-h-[38px] text-xs font-mono-num text-[var(--accent-primary)] whitespace-nowrap"
              >
                Reset
              </button>
            )}
            <button
              type="button"
              disabled={octaveOffset >= 1}
              onClick={() => {
                releaseAllHeldKeys();
                setOctaveOffset((o) => Math.min(1, o + 1));
              }}
              aria-label="Shift piano up one octave"
              className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 min-h-[38px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 whitespace-nowrap"
            >
              <span>Octave +</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="w-full overflow-x-auto pb-1 touch-pan-x">
        <div
          className={`relative mx-auto min-w-[540px] max-w-4xl select-none rounded-xl border p-2.5 shadow-inner ${themeStyle.chassis}`}
          role="group"
          aria-label={`Interactive grand piano keyboard from ${midiToNoteName(effectiveStart)} to ${midiToNoteName(effectiveEnd)}`}
        >
          <div className={`relative flex w-full ${whiteHeightClass}`}>
            {whiteKeys.map((key) => {
              const isPressed = pressedMidis.includes(key.midi);
              const isPlaying = activePlaying.includes(key.midi);
              const isCorrect = correctMidis.includes(key.midi);
              const isWrong = wrongMidis.includes(key.midi);
              const isSelected = selectedMidis.includes(key.midi);
              const isHighlighted = highlightedMidis.includes(key.midi);
              const isMiddleC = key.midi === 60;

              let surfaceClasses = themeStyle.whiteIdle;
              if (isCorrect) {
                surfaceClasses =
                  'bg-[#34D399] text-[#052E16] border-[#10B981]';
              } else if (isWrong) {
                surfaceClasses =
                  'bg-[#FB7185] text-[#4C0519] border-[#E11D48]';
              } else if (isSelected) {
                surfaceClasses =
                  'bg-[#22D3EE] text-[#082F49] border-[#06B6D4]';
              } else if (isPressed || isPlaying) {
                surfaceClasses =
                  'bg-[#67E8F9] text-[#082F49] border-[#06B6D4]';
              } else if (isHighlighted) {
                surfaceClasses =
                  'bg-[#A5F3FC] text-[#082F49] border-[#22D3EE]';
              }

              return (
                <button
                  key={key.midi}
                  type="button"
                  disabled={disabled}
                  onPointerDown={() => pressKeyDown(key)}
                  onPointerUp={() => releaseKeyUp(key.midi)}
                  onPointerCancel={() => releaseKeyUp(key.midi)}
                  onPointerLeave={() => releaseKeyUp(key.midi)}
                  onClick={(e) => {
                    if (e.detail === 0) {
                      triggerTap(key);
                    }
                  }}
                  aria-label={`Piano key ${key.noteName}${isMiddleC ? ' (Middle C)' : ''}`}
                  aria-pressed={isSelected || isPlaying || isPressed}
                  className={`relative flex-1 mx-[1.5px] rounded-b-lg rounded-t-sm border-b-4 transition-transform duration-100 flex flex-col items-center justify-end pb-2 touch-manipulation focus-visible:z-30 ${surfaceClasses} ${
                    isPressed || isPlaying ? 'translate-y-[2px] border-b-2' : ''
                  }`}
                >
                  {isMiddleC && !isSelected && !isHighlighted && !isCorrect && (
                    <span
                      className="mb-1 h-1.5 w-1.5 rounded-full bg-[#0891B2]"
                      title="Middle C (C4)"
                    />
                  )}
                  {showLabels && (
                    <span className="font-mono-num text-[11px] font-semibold leading-none tracking-tight">
                      {key.pitchClass}
                      <span className="text-[9px] opacity-70">{key.octave}</span>
                    </span>
                  )}
                  {showShortcuts && key.keyboardShortcut && octaveOffset === 0 && (
                    <span className="mt-1 font-mono-num text-[9px] opacity-60">
                      {key.keyboardShortcut}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Black Keys Layer */}
            {blackKeys.map((key) => {
              const leftPercent = ((key.whiteIndex + 0.68) / whiteCount) * 100;
              const widthPercent = (0.64 / whiteCount) * 100;

              const isPressed = pressedMidis.includes(key.midi);
              const isPlaying = activePlaying.includes(key.midi);
              const isCorrect = correctMidis.includes(key.midi);
              const isWrong = wrongMidis.includes(key.midi);
              const isSelected = selectedMidis.includes(key.midi);
              const isHighlighted = highlightedMidis.includes(key.midi);

              let surfaceClasses = themeStyle.blackIdle;
              if (isCorrect) {
                surfaceClasses =
                  'bg-[#10B981] text-[#052E16] border-[#059669]';
              } else if (isWrong) {
                surfaceClasses =
                  'bg-[#E11D48] text-[#FAF6EE] border-[#9F1239]';
              } else if (isSelected) {
                surfaceClasses =
                  'bg-[#0891B2] text-[#FAF6EE] border-[#0E7490]';
              } else if (isPressed || isPlaying) {
                surfaceClasses =
                  'bg-[#22D3EE] text-[#082F49] border-[#0891B2]';
              } else if (isHighlighted) {
                surfaceClasses =
                  'bg-[#7C3AED] text-[#FAF6EE] border-[#5B21B6]';
              }

              return (
                <button
                  key={key.midi}
                  type="button"
                  disabled={disabled}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    pressKeyDown(key);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    releaseKeyUp(key.midi);
                  }}
                  onPointerCancel={() => releaseKeyUp(key.midi)}
                  onPointerLeave={() => releaseKeyUp(key.midi)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.detail === 0) {
                      triggerTap(key);
                    }
                  }}
                  style={{
                    left: `${leftPercent}%`,
                    width: `${widthPercent}%`,
                  }}
                  aria-label={`Piano key ${key.noteName} (${key.flatPitchClass}${key.octave})`}
                  aria-pressed={isSelected || isPlaying || isPressed}
                  className={`absolute top-0 z-20 ${blackHeightClass} rounded-b-md rounded-t-sm border-b-4 border-x border-t shadow-md transition-transform duration-100 flex flex-col items-center justify-end pb-1.5 touch-manipulation focus-visible:z-30 ${surfaceClasses} ${
                    isPressed || isPlaying ? 'translate-y-[2px] border-b-2' : ''
                  }`}
                >
                  {showLabels && (
                    <span className="font-mono-num text-[9px] font-medium leading-tight">
                      {key.pitchClass}
                    </span>
                  )}
                  {showShortcuts && key.keyboardShortcut && octaveOffset === 0 && (
                    <span className="mt-0.5 font-mono-num text-[8px] opacity-65">
                      {key.keyboardShortcut}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
