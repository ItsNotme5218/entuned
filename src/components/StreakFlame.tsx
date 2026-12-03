import React from 'react';
import { motion } from 'motion/react';
import { Flame } from 'lucide-react';

interface StreakFlameProps {
  lit: boolean;
  justLit?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const StreakFlame: React.FC<StreakFlameProps> = ({
  lit,
  justLit = false,
  size = 'md',
}) => {
  const iconSize =
    size === 'lg' ? 'h-7 w-7' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const boxSize =
    size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';

  if (!lit) {
    return (
      <span
        className={`relative inline-flex ${boxSize} items-center justify-center rounded-lg text-[var(--text-muted)]`}
        aria-hidden="true"
      >
        <Flame className={iconSize} />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex ${boxSize} items-center justify-center`}
      aria-hidden="true"
    >
      {/* Warm ambient glow that flickers with the flame */}
      <motion.span
        initial={justLit ? { scale: 0.4, opacity: 0 } : { scale: 0.9, opacity: 0.45 }}
        animate={
          justLit
            ? {
                scale: [0.5, 1.8, 1.1, 1.45, 1.05],
                opacity: [0, 0.95, 0.55, 0.85, 0.5],
              }
            : {
                scale: [0.92, 1.14, 0.96, 1.1, 0.92],
                opacity: [0.38, 0.65, 0.42, 0.6, 0.38],
              }
        }
        transition={
          justLit
            ? { duration: 1.1, ease: 'easeOut' }
            : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
        }
        className="absolute inset-0 rounded-full bg-[#F59E0B]/40 blur-md pointer-events-none"
      />

      {/* Ignition ring burst when a new day is added */}
      {justLit && (
        <motion.span
          initial={{ scale: 0.6, opacity: 0.9 }}
          animate={{ scale: 2.1, opacity: 0 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0 rounded-full border-2 border-[#FDE68A] pointer-events-none"
        />
      )}

      {/* Living flickering flame */}
      <motion.span
        initial={justLit ? { scale: 0.5, rotate: -8 } : undefined}
        animate={
          justLit
            ? {
                scale: [0.6, 1.35, 0.95, 1.18, 1],
                scaleY: [0.7, 1.4, 0.95, 1.2, 1],
                rotate: [-6, 5, -4, 3, 0],
              }
            : {
                scaleY: [1, 1.1, 0.95, 1.08, 0.98, 1],
                scaleX: [1, 0.95, 1.04, 0.97, 1.02, 1],
                rotate: [-2, 2.5, -1.5, 2, -1, -2],
                opacity: [0.95, 1, 0.86, 1, 0.9, 0.95],
              }
        }
        transition={
          justLit
            ? { duration: 0.9, ease: [0.16, 1, 0.3, 1] }
            : { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
        }
        style={{ transformOrigin: '50% 82%' }}
        className="relative inline-flex items-center justify-center text-[#FBBF24] drop-shadow-[0_0_8px_rgba(251,191,36,0.75)]"
      >
        <Flame className={`${iconSize} fill-[#F59E0B] text-[#FDE68A]`} />
      </motion.span>
    </span>
  );
};
