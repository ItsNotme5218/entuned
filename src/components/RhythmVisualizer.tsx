import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Play, Square } from 'lucide-react';
import { NoteDuration } from '../types/theory';
import { audioEngine } from '../lib/audioEngine';

interface RhythmVisualizerProps {
  timeSignature: [number, number];
  beats: { label: string; active: boolean; duration: NoteDuration }[];
  bpm?: number;
}

export const RhythmVisualizer: React.FC<RhythmVisualizerProps> = ({
  timeSignature,
  beats,
  bpm = 96,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeBeatIdx, setActiveBeatIdx] = useState<number | null>(null);
  const timersRef = useRef<number[]>([]);

  const stopPlayback = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setIsPlaying(false);
    setActiveBeatIdx(null);
  };

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }

    setIsPlaying(true);
    const beatMs = (60 / bpm) * 1000;

    beats.forEach((beat, idx) => {
      const t = window.setTimeout(() => {
        setActiveBeatIdx(idx);
        if (beat.active) {
          audioEngine.playMetronomeClick(idx === 0);
        }
      }, idx * beatMs);
      timersRef.current.push(t);
    });

    const endTimer = window.setTimeout(() => {
      setIsPlaying(false);
      setActiveBeatIdx(null);
    }, beats.length * beatMs + 80);
    timersRef.current.push(endTimer);
  };

  return (
    <div className="theme-subtle rounded-xl border p-4">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="theme-surface flex flex-col items-center justify-center rounded-lg border px-2.5 py-1 font-mono-num text-sm font-semibold leading-tight text-[var(--text-primary)]">
            <span>{timeSignature[0]}</span>
            <span className="border-t border-[var(--border-strong)] w-full text-center">
              {timeSignature[1]}
            </span>
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">Measure Pulse</p>
            <p className="font-mono-num text-xs text-[var(--text-muted)]">{bpm} BPM</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleTogglePlay}
          className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
        >
          {isPlaying ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>Play beat</span>
            </>
          )}
        </button>
      </div>

      <div
        className="grid gap-2.5"
        style={{ gridTemplateColumns: `repeat(${beats.length}, minmax(0, 1fr))` }}
      >
        {beats.map((beat, idx) => {
          const isNow = activeBeatIdx === idx;
          return (
            <motion.button
              key={`${beat.label}-${idx}`}
              type="button"
              animate={{ scale: isNow ? 1.04 : 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 28 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setActiveBeatIdx(idx);
                if (beat.active) audioEngine.playMetronomeClick(idx === 0);
                window.setTimeout(() => setActiveBeatIdx(null), 160);
              }}
              className={`tactile-btn flex flex-col items-center justify-center rounded-lg border py-3 px-2 transition-colors ${
                isNow
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                  : beat.active
                  ? 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50'
                  : 'border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
              }`}
            >
              <span className="font-mono-num text-base font-bold">{beat.label}</span>
              <span className="mt-1 text-[11px] font-medium">
                {beat.active ? 'Strike' : 'Rest'}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
