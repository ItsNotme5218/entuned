import React, { useEffect, useMemo, useState } from 'react';
import {
  KEYBOARD_SHORTCUT_TO_MIDI,
  PianoKeyInfo,
  buildPianoKeys,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';

interface InteractivePianoProps {
  startMidi?: number; // Default C3 (48)
  endMidi?: number;   // Default C5 (72) -> 25 keys (2 full octaves + C5)
  showLabels?: boolean;
  showShortcuts?: boolean;
  highlightedMidis?: number[];
  selectedMidis?: number[];
  correctMidis?: number[];
  wrongMidis?: number[];
  disabled?: boolean;
  enableKeyboardInput?: boolean;
  onKeyPress?: (key: PianoKeyInfo) => void;
  compact?: boolean;
}

export const InteractivePiano: React.FC<InteractivePianoProps> = ({
  startMidi = 48,
  endMidi = 72,
  showLabels = true,
  showShortcuts = false,
  highlightedMidis = [],
  selectedMidis = [],
  correctMidis = [],
  wrongMidis = [],
  disabled = false,
  enableKeyboardInput = false,
  onKeyPress,
  compact = false,
}) => {
  const keys = useMemo(() => buildPianoKeys(startMidi, endMidi), [startMidi, endMidi]);
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys]);
  const [pressedMidis, setPressedMidis] = useState<number[]>([]);

  const triggerKey = (key: PianoKeyInfo) => {
    if (disabled) return;
    audioEngine.playNote(key.midi, 0.8, 0.34);
    setPressedMidis((prev) => (prev.includes(key.midi) ? prev : [...prev, key.midi]));
    window.setTimeout(() => {
      setPressedMidis((prev) => prev.filter((m) => m !== key.midi));
    }, 180);
    onKeyPress?.(key);
  };

  useEffect(() => {
    if (!enableKeyboardInput || disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const midi = KEYBOARD_SHORTCUT_TO_MIDI[e.key.toLowerCase()];
      if (midi === undefined) return;
      const matchedKey = keys.find((k) => k.midi === midi);
      if (matchedKey) {
        triggerKey(matchedKey);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enableKeyboardInput, disabled, keys, onKeyPress]);

  const whiteCount = whiteKeys.length;
  const whiteHeightClass = compact ? 'h-32 sm:h-36' : 'h-40 sm:h-48';
  const blackHeightClass = compact ? 'h-20 sm:h-22' : 'h-24 sm:h-28';

  return (
    <div className="w-full overflow-x-auto pb-1">
      <div
        className="relative mx-auto min-w-[540px] max-w-4xl select-none rounded-xl border border-[#FAF6EE]/12 bg-[#070D19] p-2.5 shadow-inner"
        role="group"
        aria-label="Interactive two-octave piano keyboard"
      >
        <div className={`relative flex w-full ${whiteHeightClass}`}>
          {whiteKeys.map((key) => {
            const isPressed = pressedMidis.includes(key.midi);
            const isCorrect = correctMidis.includes(key.midi);
            const isWrong = wrongMidis.includes(key.midi);
            const isSelected = selectedMidis.includes(key.midi);
            const isHighlighted = highlightedMidis.includes(key.midi);
            const isMiddleC = key.midi === 60;

            let surfaceClasses =
              'bg-[#FAF6EE] hover:bg-[#EFE9DC] text-[#0A1120] border-[#CBD5E1]';
            if (isCorrect) {
              surfaceClasses =
                'bg-[#34D399] text-[#052E16] border-[#10B981]';
            } else if (isWrong) {
              surfaceClasses =
                'bg-[#FB7185] text-[#4C0519] border-[#E11D48]';
            } else if (isSelected) {
              surfaceClasses =
                'bg-[#22D3EE] text-[#082F49] border-[#06B6D4]';
            } else if (isHighlighted) {
              surfaceClasses =
                'bg-[#A5F3FC] text-[#082F49] border-[#22D3EE]';
            } else if (isPressed) {
              surfaceClasses =
                'bg-[#CFFAFE] text-[#0A1120] border-[#22D3EE]';
            }

            return (
              <button
                key={key.midi}
                type="button"
                disabled={disabled}
                onClick={() => triggerKey(key)}
                aria-label={`Piano key ${key.noteName}`}
                className={`relative flex-1 mx-[1.5px] rounded-b-lg rounded-t-sm border-b-4 transition-transform duration-100 flex flex-col items-center justify-end pb-2 focus-visible:z-30 ${surfaceClasses} ${
                  isPressed ? 'translate-y-[2px] border-b-2' : ''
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
                {showShortcuts && key.keyboardShortcut && (
                  <span className="mt-1 font-mono-num text-[9px] opacity-55">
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
            const isCorrect = correctMidis.includes(key.midi);
            const isWrong = wrongMidis.includes(key.midi);
            const isSelected = selectedMidis.includes(key.midi);
            const isHighlighted = highlightedMidis.includes(key.midi);

            let surfaceClasses =
              'bg-[#111B33] hover:bg-[#1B2B4F] text-[#FAF6EE] border-[#050912]';
            if (isCorrect) {
              surfaceClasses =
                'bg-[#10B981] text-[#052E16] border-[#059669]';
            } else if (isWrong) {
              surfaceClasses =
                'bg-[#E11D48] text-[#FAF6EE] border-[#9F1239]';
            } else if (isSelected) {
              surfaceClasses =
                'bg-[#0891B2] text-[#FAF6EE] border-[#0E7490]';
            } else if (isHighlighted) {
              surfaceClasses =
                'bg-[#7C3AED] text-[#FAF6EE] border-[#5B21B6]';
            } else if (isPressed) {
              surfaceClasses =
                'bg-[#22D3EE] text-[#082F49] border-[#0891B2]';
            }

            return (
              <button
                key={key.midi}
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerKey(key);
                }}
                style={{
                  left: `${leftPercent}%`,
                  width: `${widthPercent}%`,
                }}
                aria-label={`Piano key ${key.noteName} (${key.flatPitchClass}${key.octave})`}
                className={`absolute top-0 z-20 ${blackHeightClass} rounded-b-md rounded-t-sm border-b-4 border-x border-t shadow-md transition-transform duration-100 flex flex-col items-center justify-end pb-1.5 focus-visible:z-30 ${surfaceClasses} ${
                  isPressed ? 'translate-y-[2px] border-b-2' : ''
                }`}
              >
                {showLabels && (
                  <span className="font-mono-num text-[9px] font-medium leading-tight">
                    {key.pitchClass}
                  </span>
                )}
                {showShortcuts && key.keyboardShortcut && (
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
  );
};
