import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { HelpCircle } from 'lucide-react';
import { THEORY_GLOSSARY } from '../lib/musicTheory';

interface TheoryTermTooltipProps {
  termKey: string;
  label?: string;
}

export const TheoryTermTooltip: React.FC<TheoryTermTooltipProps> = ({ termKey, label }) => {
  const entry = THEORY_GLOSSARY[termKey.toLowerCase()];
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (!entry) {
    return <span>{label ?? termKey}</span>;
  }

  return (
    <span ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Explain term: ${entry.term}`}
        className="inline-flex items-center gap-0.5 border-b border-dotted border-[var(--accent-primary)]/75 text-[var(--text-primary)] hover:text-[var(--accent-primary)] transition-colors font-medium focus-visible:rounded"
      >
        <span>{label ?? termKey}</span>
        <HelpCircle className="h-3 w-3 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.span
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 2, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="dialog"
            aria-label={entry.term}
            className="theme-surface absolute left-0 top-full z-50 mt-2 w-64 sm:w-72 rounded-xl border border-[var(--accent-primary)]/40 p-3.5 text-left shadow-xl block"
          >
            <span className="block font-display text-xs font-bold text-[var(--accent-primary)]">
              {entry.term}
            </span>
            <span className="mt-1 block text-xs text-[var(--text-secondary)] leading-relaxed font-normal">
              {entry.shortDef}
            </span>
            {entry.example && (
              <span className="theme-subtle mt-2 block rounded-lg border px-2.5 py-1.5 text-[11px] text-[var(--text-primary)] font-normal">
                <strong className="text-[var(--accent-secondary)]">Ex:</strong> {entry.example}
              </span>
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
};

const GLOSSARY_KEYS = Object.keys(THEORY_GLOSSARY).sort((a, b) => b.length - a.length);

export const TheoryGlossaryText: React.FC<{ text: string }> = ({ text }) => {
  const lower = text.toLowerCase();
  let bestMatch: { key: string; index: number; raw: string } | null = null;

  for (const key of GLOSSARY_KEYS) {
    const regex = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const match = regex.exec(lower);
    if (match && (!bestMatch || match.index < bestMatch.index)) {
      bestMatch = {
        key,
        index: match.index,
        raw: text.slice(match.index, match.index + match[0].length),
      };
    }
  }

  if (!bestMatch) {
    return <>{text}</>;
  }

  const before = text.slice(0, bestMatch.index);
  const after = text.slice(bestMatch.index + bestMatch.raw.length);

  return (
    <>
      {before}
      <TheoryTermTooltip termKey={bestMatch.key} label={bestMatch.raw} />
      {after}
    </>
  );
};
