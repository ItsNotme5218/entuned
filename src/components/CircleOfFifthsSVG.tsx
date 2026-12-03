import React, { useState } from 'react';
import { CIRCLE_OF_FIFTHS, CircleFifthsKey } from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';

interface CircleOfFifthsSVGProps {
  initialRoot?: string;
  onSelectKey?: (keyInfo: CircleFifthsKey) => void;
}

export const CircleOfFifthsSVG: React.FC<CircleOfFifthsSVGProps> = ({
  initialRoot = 'C',
  onSelectKey,
}) => {
  const [selectedMajor, setSelectedMajor] = useState(initialRoot);
  const selectedKey = CIRCLE_OF_FIFTHS.find((k) => k.major === selectedMajor) ?? CIRCLE_OF_FIFTHS[0];

  const handleSelect = (item: CircleFifthsKey) => {
    setSelectedMajor(item.major);
    const rootMidi = 60 + item.rootPc;
    audioEngine.playChord([rootMidi, rootMidi + 4, rootMidi + 7], 1.1, 45);
    onSelectKey?.(item);
  };

  return (
    <div className="theme-subtle rounded-xl border p-4 flex flex-col sm:flex-row items-center gap-6">
      <svg
        viewBox="0 0 280 280"
        className="h-56 w-56 shrink-0"
        role="img"
        aria-label="Interactive Circle of Fifths"
      >
        <circle
          cx="140"
          cy="140"
          r="126"
          fill="var(--bg-canvas)"
          stroke="var(--border-hairline)"
          strokeWidth="1.5"
        />
        <circle
          cx="140"
          cy="140"
          r="78"
          fill="var(--bg-surface)"
          stroke="var(--border-hairline)"
          strokeWidth="1"
        />
        <circle
          cx="140"
          cy="140"
          r="40"
          fill="var(--bg-canvas)"
          stroke="var(--border-hairline)"
          strokeWidth="1"
        />

        {CIRCLE_OF_FIFTHS.map((item, idx) => {
          const angleDeg = idx * 30 - 90;
          const angleRad = (angleDeg * Math.PI) / 180;
          const majorX = 140 + Math.cos(angleRad) * 102;
          const majorY = 140 + Math.sin(angleRad) * 102;
          const minorX = 140 + Math.cos(angleRad) * 59;
          const minorY = 140 + Math.sin(angleRad) * 59;
          const isSelected = item.major === selectedMajor;

          return (
            <g
              key={item.major}
              onClick={() => handleSelect(item)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Key of ${item.major} major, relative minor ${item.minor}, ${item.accidentals}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSelect(item);
                }
              }}
            >
              <circle
                cx={majorX}
                cy={majorY}
                r={isSelected ? 19 : 16}
                fill={isSelected ? 'var(--accent-primary)' : 'var(--bg-elevated)'}
                stroke={isSelected ? 'var(--text-primary)' : 'var(--border-strong)'}
                strokeWidth="1.2"
              />
              <text
                x={majorX}
                y={majorY + 4}
                textAnchor="middle"
                fill={isSelected ? 'var(--accent-primary-ink)' : 'var(--text-primary)'}
                fontSize={item.major.length > 3 ? '8.5' : '11'}
                fontWeight="700"
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {item.major}
              </text>
              <text
                x={minorX}
                y={minorY + 3.5}
                textAnchor="middle"
                fill={isSelected ? 'var(--accent-secondary)' : 'var(--text-muted)'}
                fontSize={item.minor.length > 4 ? '7.5' : '9.5'}
                fontWeight="600"
                fontFamily="DM Sans, sans-serif"
              >
                {item.minor}
              </text>
            </g>
          );
        })}

        <text
          x="140"
          y="137"
          textAnchor="middle"
          fill="var(--text-primary)"
          fontSize="13"
          fontWeight="700"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          {selectedKey.major}
        </text>
        <text
          x="140"
          y="153"
          textAnchor="middle"
          fill="var(--text-muted)"
          fontSize="9.5"
          fontFamily="DM Sans, sans-serif"
        >
          {selectedKey.minor}
        </text>
      </svg>

      <div className="space-y-2 text-center sm:text-left">
        <p className="text-xs font-medium text-[var(--text-muted)]">Selected Key Signature</p>
        <h4 className="font-display text-xl font-bold text-[var(--text-primary)]">
          {selectedKey.major} Major · {selectedKey.minor}
        </h4>
        <p className="text-sm text-[var(--text-secondary)]">{selectedKey.accidentals}</p>
        <p className="text-xs text-[var(--text-muted)]">
          Tap any key around the ring to hear its grand piano tonic triad and inspect its relative minor.
        </p>
      </div>
    </div>
  );
};
