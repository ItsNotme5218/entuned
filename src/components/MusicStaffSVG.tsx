import React from 'react';
import { Volume2 } from 'lucide-react';
import { ClefType, StaffNoteSpec } from '../types/theory';
import { diatonicStepToMidi, midiToNoteName, midiToStaffPosition } from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';

interface MusicStaffSVGProps {
  clef: ClefType;
  notes: StaffNoteSpec[];
  showNoteNames?: boolean;
  onPlayNotes?: () => void;
  highlightColor?: string;
  // Interactive note placement mode (pick_on_staff)
  interactivePick?: boolean;
  selectedMidi?: number | null;
  correctMidi?: number | null;
  wrongMidi?: number | null;
  disabled?: boolean;
  onPickNote?: (picked: { midi: number; noteName: string; step: number }) => void;
}

const PICKABLE_STEPS = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const MusicStaffSVG: React.FC<MusicStaffSVGProps> = ({
  clef,
  notes,
  showNoteNames = false,
  onPlayNotes,
  highlightColor = 'var(--accent-primary)',
  interactivePick = false,
  selectedMidi = null,
  correctMidi = null,
  wrongMidi = null,
  disabled = false,
  onPickNote,
}) => {
  const displayNotes: StaffNoteSpec[] = interactivePick
    ? selectedMidi !== null
      ? [{ midi: selectedMidi, duration: 'quarter' }]
      : correctMidi !== null
      ? [{ midi: correctMidi, duration: 'quarter' }]
      : []
    : notes;

  const width = Math.max(360, 120 + Math.max(1, displayNotes.length) * 64);
  const height = 166;
  // Bottom line (line 1) at y = 110, step height = 7px (line spacing = 14px)
  const bottomLineY = 110;
  const stepPx = 7;

  const handlePlay = () => {
    if (onPlayNotes) {
      onPlayNotes();
      return;
    }
    const midis = displayNotes.map((n) => n.midi);
    if (midis.length === 1) {
      audioEngine.playNote(midis[0], 0.9, 0.72);
    } else if (midis.length > 1) {
      audioEngine.playSequence(midis, 380, 0.65);
    }
  };

  return (
    <div className="theme-subtle rounded-xl border p-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs font-medium text-[var(--text-muted)]">
          {clef === 'treble' ? 'Treble Clef (G Clef)' : 'Bass Clef (F Clef)'}
          {interactivePick ? ' · Click a line or space to place note' : ''}
        </span>
        {displayNotes.length > 0 && (
          <button
            type="button"
            onClick={handlePlay}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 min-h-[36px] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Hear staff</span>
          </button>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto h-40 sm:h-44 w-full max-w-[560px]"
          role="img"
          aria-label={
            interactivePick
              ? `Interactive ${clef} clef music staff. Tap a line or space to place a note.`
              : `${clef} clef music staff showing ${displayNotes.length} ${
                  displayNotes.length === 1 ? 'note' : 'notes'
                }`
          }
        >
          {/* 5 Staff lines (steps 0, 2, 4, 6, 8) */}
          {[0, 2, 4, 6, 8].map((step) => {
            const y = bottomLineY - step * stepPx;
            return (
              <line
                key={step}
                x1="20"
                y1={y}
                x2={width - 20}
                y2={y}
                stroke="var(--staff-line)"
                strokeWidth="1.4"
              />
            );
          })}

          {/* Clef Glyph */}
          {clef === 'treble' ? (
            <g transform="translate(28, 32)">
              <path
                d="M20 74 C10 74 5 67 6 59 C7 51 15 47 21 51 C26 54 27 62 21 66 C16 69 12 65 13 60 M19 88 C26 88 29 82 28 73 L20 12 C19 4 24 -1 27 4 C30 11 23 26 14 38 C7 47 4 56 6 65 C8 74 16 78 24 75 C31 72 34 64 31 56 C28 48 18 46 13 52"
                fill="none"
                stroke="var(--text-primary)"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="19" cy="88" r="2.6" fill="var(--text-primary)" />
            </g>
          ) : (
            <g transform="translate(30, 50)">
              <circle cx="8" cy="18" r="3.8" fill="var(--text-primary)" />
              <path
                d="M8 18 C8 6 24 4 27 16 C30 28 19 40 7 48"
                fill="none"
                stroke="var(--text-primary)"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle cx="34" cy="11" r="2.2" fill="var(--accent-primary)" />
              <circle cx="34" cy="24" r="2.2" fill="var(--accent-primary)" />
            </g>
          )}

          {/* Interactive Clickable Hit Strips for Staff Note Placement */}
          {interactivePick && (
            <g>
              {PICKABLE_STEPS.map((step) => {
                const y = bottomLineY - step * stepPx;
                const midi = diatonicStepToMidi(step, clef);
                const noteName = midiToNoteName(midi);
                const isSelected = selectedMidi === midi;
                const isCorrect = correctMidi === midi;
                const isWrong = wrongMidi === midi;
                const xCenter = 185;

                let noteColor = 'transparent';
                if (isCorrect) noteColor = 'var(--semantic-success)';
                else if (isWrong) noteColor = 'var(--semantic-danger)';
                else if (isSelected) noteColor = 'var(--accent-primary)';

                const needsLedger = step <= -2 || step >= 10;

                return (
                  <g
                    key={step}
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    aria-label={`Place note at ${noteName} (${step % 2 === 0 ? 'line' : 'space'})`}
                    onClick={() => {
                      if (disabled) return;
                      audioEngine.playNote(midi, 0.8, 0.72);
                      onPickNote?.({ midi, noteName, step });
                    }}
                    onKeyDown={(e) => {
                      if (disabled) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        audioEngine.playNote(midi, 0.8, 0.72);
                        onPickNote?.({ midi, noteName, step });
                      }
                    }}
                    className={disabled ? 'cursor-default' : 'cursor-pointer group'}
                  >
                    <rect
                      x="92"
                      y={y - 3.4}
                      width={width - 120}
                      height={6.8}
                      rx="3"
                      fill={
                        isSelected || isCorrect || isWrong
                          ? 'var(--accent-primary-soft)'
                          : 'transparent'
                      }
                      className={!disabled ? 'group-hover:fill-[var(--accent-primary)]/15' : ''}
                    />
                    {needsLedger && (isSelected || isCorrect || isWrong) && (
                      <line
                        x1={xCenter - 14}
                        y1={y}
                        x2={xCenter + 14}
                        y2={y}
                        stroke="var(--staff-ledger)"
                        strokeWidth="1.6"
                      />
                    )}
                    {(isSelected || isCorrect || isWrong) && (
                      <g>
                        <ellipse
                          cx={xCenter}
                          cy={y}
                          rx="8.4"
                          ry="5.8"
                          transform={`rotate(-18 ${xCenter} ${y})`}
                          fill={noteColor}
                          stroke={noteColor}
                          strokeWidth="2"
                        />
                        <line
                          x1={step < 4 ? xCenter + 7.2 : xCenter - 7.2}
                          y1={y}
                          x2={step < 4 ? xCenter + 7.2 : xCenter - 7.2}
                          y2={step < 4 ? y - 32 : y + 32}
                          stroke={noteColor}
                          strokeWidth="2.1"
                          strokeLinecap="round"
                        />
                        {showNoteNames && (
                          <text
                            x={xCenter + 22}
                            y={y + 4}
                            fill="var(--text-primary)"
                            fontSize="11"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {noteName}
                          </text>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Show target correct note when user missed in pick mode */}
              {correctMidi !== null && correctMidi !== selectedMidi && (() => {
                const pos = midiToStaffPosition(correctMidi, clef);
                const y = bottomLineY - pos.stepFromBottomLine * stepPx;
                const xCenter = 245;
                return (
                  <g>
                    {(pos.stepFromBottomLine <= -2 || pos.stepFromBottomLine >= 10) && (
                      <line
                        x1={xCenter - 14}
                        y1={y}
                        x2={xCenter + 14}
                        y2={y}
                        stroke="var(--staff-ledger)"
                        strokeWidth="1.6"
                      />
                    )}
                    <ellipse
                      cx={xCenter}
                      cy={y}
                      rx="8.4"
                      ry="5.8"
                      transform={`rotate(-18 ${xCenter} ${y})`}
                      fill="var(--semantic-success)"
                      stroke="var(--semantic-success)"
                      strokeWidth="2"
                    />
                    <text
                      x={xCenter}
                      y={height - 10}
                      textAnchor="middle"
                      fill="var(--semantic-success)"
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {midiToNoteName(correctMidi)}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}

          {/* Static / Multi-Note Display */}
          {!interactivePick &&
            displayNotes.map((spec, idx) => {
              const pos = midiToStaffPosition(spec.midi, clef, spec.preferFlat);
              const x = 104 + idx * 62;
              const y = bottomLineY - pos.stepFromBottomLine * stepPx;
              const duration = spec.duration ?? 'quarter';
              const isOpen = duration === 'whole' || duration === 'half';
              const hasStem = duration !== 'whole';
              const hasFlag = duration === 'eighth';
              const stemUp = pos.stepFromBottomLine < 4;

              const ledgerSteps: number[] = [];
              if (pos.stepFromBottomLine <= -2) {
                for (let s = -2; s >= pos.stepFromBottomLine; s -= 2) {
                  ledgerSteps.push(s);
                }
              } else if (pos.stepFromBottomLine >= 10) {
                for (let s = 10; s <= pos.stepFromBottomLine; s += 2) {
                  ledgerSteps.push(s);
                }
              }

              return (
                <g
                  key={`${spec.midi}-${idx}`}
                  className="cursor-pointer"
                  onClick={() => audioEngine.playNote(spec.midi, 0.85, 0.72)}
                >
                  {ledgerSteps.map((ls) => {
                    const ly = bottomLineY - ls * stepPx;
                    return (
                      <line
                        key={ls}
                        x1={x - 14}
                        y1={ly}
                        x2={x + 14}
                        y2={ly}
                        stroke="var(--staff-ledger)"
                        strokeWidth="1.6"
                      />
                    );
                  })}

                  {pos.accidental && (
                    <text
                      x={x - 19}
                      y={y + 5}
                      fill="var(--accent-secondary)"
                      fontSize="16"
                      fontWeight="700"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {pos.accidental === '#' ? '♯' : '♭'}
                    </text>
                  )}

                  <ellipse
                    cx={x}
                    cy={y}
                    rx="8.2"
                    ry="5.8"
                    transform={`rotate(-18 ${x} ${y})`}
                    fill={isOpen ? 'var(--bg-subtle)' : highlightColor}
                    stroke={highlightColor}
                    strokeWidth="2.2"
                  />

                  {hasStem && (
                    <line
                      x1={stemUp ? x + 7.2 : x - 7.2}
                      y1={y}
                      x2={stemUp ? x + 7.2 : x - 7.2}
                      y2={stemUp ? y - 34 : y + 34}
                      stroke={highlightColor}
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  )}

                  {hasFlag && (
                    <path
                      d={
                        stemUp
                          ? `M ${x + 7.2} ${y - 34} C ${x + 17} ${y - 26} ${x + 18} ${y - 16} ${x + 12} ${y - 10}`
                          : `M ${x - 7.2} ${y + 34} C ${x + 3} ${y + 26} ${x + 4} ${y + 16} ${x - 2} ${y + 10}`
                      }
                      fill="none"
                      stroke={highlightColor}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  )}

                  {showNoteNames && (
                    <text
                      x={x}
                      y={height - 10}
                      textAnchor="middle"
                      fill="var(--text-secondary)"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {pos.letter}
                      {pos.accidental ?? ''}
                      {pos.octave}
                    </text>
                  )}
                </g>
              );
            })}
        </svg>
      </div>
    </div>
  );
};
