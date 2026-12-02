import React from 'react';
import { Volume2 } from 'lucide-react';
import { ClefType, StaffNoteSpec } from '../types/theory';
import { midiToStaffPosition } from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';

interface MusicStaffSVGProps {
  clef: ClefType;
  notes: StaffNoteSpec[];
  showNoteNames?: boolean;
  onPlayNotes?: () => void;
  highlightColor?: string;
}

export const MusicStaffSVG: React.FC<MusicStaffSVGProps> = ({
  clef,
  notes,
  showNoteNames = false,
  onPlayNotes,
  highlightColor = '#22D3EE',
}) => {
  const width = Math.max(360, 120 + notes.length * 64);
  const height = 160;
  // Bottom line (line 1) at y = 108, step height = 7px (line spacing = 14px)
  const bottomLineY = 108;
  const stepPx = 7;

  const handlePlay = () => {
    if (onPlayNotes) {
      onPlayNotes();
      return;
    }
    const midis = notes.map((n) => n.midi);
    if (midis.length === 1) {
      audioEngine.playNote(midis[0], 0.9, 0.34);
    } else if (midis.length > 1) {
      audioEngine.playSequence(midis, 380, 0.6);
    }
  };

  return (
    <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-[#9DB0CE]">
          {clef === 'treble' ? 'Treble Clef (G Clef)' : 'Bass Clef (F Clef)'}
        </span>
        {notes.length > 0 && (
          <button
            type="button"
            onClick={handlePlay}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#FAF6EE]/12 bg-[#172544] px-3 py-1.5 text-xs font-medium text-[#FAF6EE] hover:border-[#22D3EE]/50 hover:text-[#22D3EE] whitespace-nowrap shrink-0"
          >
            <Volume2 className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
            <span>Hear staff</span>
          </button>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="mx-auto h-36 sm:h-40 w-full max-w-[560px]"
          role="img"
          aria-label={`${clef} clef music staff showing ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}`}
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
                stroke="rgba(250, 246, 238, 0.34)"
                strokeWidth="1.4"
              />
            );
          })}

          {/* Clef Glyph */}
          {clef === 'treble' ? (
            <g transform="translate(28, 30)">
              {/* Clean stylized vector Treble Clef */}
              <path
                d="M20 74 C10 74 5 67 6 59 C7 51 15 47 21 51 C26 54 27 62 21 66 C16 69 12 65 13 60 M19 88 C26 88 29 82 28 73 L20 12 C19 4 24 -1 27 4 C30 11 23 26 14 38 C7 47 4 56 6 65 C8 74 16 78 24 75 C31 72 34 64 31 56 C28 48 18 46 13 52"
                fill="none"
                stroke="#FAF6EE"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="19" cy="88" r="2.6" fill="#FAF6EE" />
            </g>
          ) : (
            <g transform="translate(30, 48)">
              {/* Clean vector Bass Clef wrapping line 4 (F3) */}
              <circle cx="8" cy="18" r="3.8" fill="#FAF6EE" />
              <path
                d="M8 18 C8 6 24 4 27 16 C30 28 19 40 7 48"
                fill="none"
                stroke="#FAF6EE"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              <circle cx="34" cy="11" r="2.2" fill="#22D3EE" />
              <circle cx="34" cy="24" r="2.2" fill="#22D3EE" />
            </g>
          )}

          {/* Notes */}
          {notes.map((spec, idx) => {
            const pos = midiToStaffPosition(spec.midi, clef, spec.preferFlat);
            const x = 104 + idx * 62;
            const y = bottomLineY - pos.stepFromBottomLine * stepPx;
            const duration = spec.duration ?? 'quarter';
            const isOpen = duration === 'whole' || duration === 'half';
            const hasStem = duration !== 'whole';
            const hasFlag = duration === 'eighth';
            const stemUp = pos.stepFromBottomLine < 4;

            // Compute required ledger lines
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
                onClick={() => audioEngine.playNote(spec.midi, 0.85, 0.34)}
              >
                {/* Ledger lines */}
                {ledgerSteps.map((ls) => {
                  const ly = bottomLineY - ls * stepPx;
                  return (
                    <line
                      key={ls}
                      x1={x - 14}
                      y1={ly}
                      x2={x + 14}
                      y2={ly}
                      stroke="rgba(250, 246, 238, 0.55)"
                      strokeWidth="1.6"
                    />
                  );
                })}

                {/* Accidental */}
                {pos.accidental && (
                  <text
                    x={x - 19}
                    y={y + 5}
                    fill="#A78BFA"
                    fontSize="16"
                    fontWeight="700"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {pos.accidental === '#' ? '♯' : '♭'}
                  </text>
                )}

                {/* Note head */}
                <ellipse
                  cx={x}
                  cy={y}
                  rx="8.2"
                  ry="5.8"
                  transform={`rotate(-18 ${x} ${y})`}
                  fill={isOpen ? '#0D162B' : highlightColor}
                  stroke={highlightColor}
                  strokeWidth="2.2"
                />

                {/* Stem */}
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

                {/* Eighth Flag */}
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

                {/* Optional note label */}
                {showNoteNames && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    fill="#C5D1E4"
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
