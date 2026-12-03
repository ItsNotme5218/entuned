import React from 'react';
import { motion } from 'motion/react';

interface AnimatedProgressBarProps {
  percent: number;
  colorClass?: string;
  trackClass?: string;
  heightClass?: string;
  shimmer?: boolean;
}

export const AnimatedProgressBar: React.FC<AnimatedProgressBarProps> = ({
  percent,
  colorClass = 'bg-[var(--accent-primary)]',
  trackClass = 'bg-[var(--bg-subtle)] border border-[var(--border-hairline)]',
  heightClass = 'h-2.5',
  shimmer = true,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className={`${heightClass} w-full rounded-md ${trackClass} overflow-hidden relative`}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
        className={`relative h-full ${colorClass} overflow-hidden rounded-r-sm`}
      >
        {shimmer && clamped > 0 && (
          <motion.span
            aria-hidden="true"
            initial={{ x: '-100%' }}
            animate={{ x: '220%' }}
            transition={{
              duration: 1.9,
              repeat: Infinity,
              repeatDelay: 1.2,
              ease: 'easeInOut',
            }}
            className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none"
          />
        )}
      </motion.div>
    </div>
  );
};
