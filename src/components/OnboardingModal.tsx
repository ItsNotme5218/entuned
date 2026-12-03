import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Music2, Piano } from 'lucide-react';
import { ExperienceLevel, InstrumentFocus } from '../types/theory';
import { EntunedLogo } from './EntunedLogo';

interface OnboardingModalProps {
  initialLevel: ExperienceLevel;
  initialFocus: InstrumentFocus;
  onComplete: (level: ExperienceLevel, focus: InstrumentFocus) => void;
  onSkip: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  initialLevel,
  initialFocus,
  onComplete,
  onSkip,
}) => {
  const [level, setLevel] = useState<ExperienceLevel>(initialLevel);
  const [focus, setFocus] = useState<InstrumentFocus>(initialFocus);

  const levels: { id: ExperienceLevel; title: string; detail: string }[] = [
    {
      id: 'brand_new',
      title: 'Brand new to theory',
      detail: 'Start at Unit 1 with piano keys, Middle C, and note reading.',
    },
    {
      id: 'know_a_little',
      title: 'I know the basics',
      detail: 'Skip ahead to Unit 3 (Rhythm & Meter) while keeping Units 1–2 open.',
    },
    {
      id: 'experienced',
      title: 'Experienced player',
      detail: 'Jump into Unit 5 (Scales & Keys) and review earlier topics anytime.',
    },
  ];

  const focuses: { id: InstrumentFocus; title: string; detail: string; icon: React.ReactNode }[] = [
    {
      id: 'piano',
      title: 'Piano & Keyboard',
      detail: 'Emphasize keyboard voicings, intervals, and two-hand layout.',
      icon: <Piano className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />,
    },
    {
      id: 'general',
      title: 'General Music Theory',
      detail: 'Balanced focus across notation, rhythm, ear training, and harmony.',
      icon: <Music2 className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{ backgroundColor: 'var(--overlay-scrim)' }}
      className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="theme-surface w-full max-w-xl rounded-2xl border p-6 sm:p-8 shadow-2xl my-auto"
      >
        <div className="flex items-center justify-between gap-4 mb-6">
          <EntunedLogo />
          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
          >
            Skip for now
          </button>
        </div>

        <h2
          id="onboarding-title"
          className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] leading-tight"
          style={{ textWrap: 'balance' }}
        >
          Pick your starting point
        </h2>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          We will place you on the roadmap accordingly. Every unit stays accessible whenever you want to revisit it.
        </p>

        <div className="mt-6 space-y-6">
          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)] mb-2.5">Your background</p>
            <div className="grid gap-2.5">
              {levels.map((item) => {
                const active = level === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLevel(item.id)}
                    className={`tactile-btn w-full text-left rounded-xl border px-4 py-3 transition-colors ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span
                        className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          active ? 'border-[var(--accent-primary)]' : 'border-[var(--text-muted)]/50'
                        }`}
                      >
                        {active && <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)]" />}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">{item.detail}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)] mb-2.5">Primary focus</p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {focuses.map((item) => {
                const active = focus === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFocus(item.id)}
                    className={`tactile-btn text-left rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {item.icon}
                      <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">{item.detail}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => onComplete(level, focus)}
            className="tactile-btn theme-cta inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold w-full sm:w-auto whitespace-nowrap shrink-0"
          >
            <span>Start learning</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
