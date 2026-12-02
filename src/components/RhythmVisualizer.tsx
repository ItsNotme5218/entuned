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
    <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="flex flex-col items-center justify-center rounded-lg border border-[#FAF6EE]/15 bg-[#172544] px-2.5 py-1 font-mono-num text-sm font-semibold leading-tight text-[#FAF6EE]">
            <span>{timeSignature[0]}</span>
            <span className="border-t border-[#FAF6EE]/20 w-full text-center">{timeSignature[1]}</span>
          </div>
          <div>
            <p className="text-sm font-medium text-[#FAF6EE]">Measure Pulse</p>
            <p className="font-mono-num text-xs text-[#8FA3C4]">{bpm} BPM</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleTogglePlay}
          className="tactile-btn inline-flex items-center gap-2 rounded-lg bg-[#22D3EE] px-3.5 py-2 text-xs font-semibold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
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

      <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${beats.length}, minmax(0, 1fr))` }}>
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
                  ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[#FAF6EE]'
                  : beat.active
                  ? 'border-[#FAF6EE]/15 bg-[#172544] text-[#FAF6EE] hover:border-[#22D3EE]/40'
                  : 'border-dashed border-[#FAF6EE]/12 bg-[#0A1120] text-[#8FA3C4]'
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
