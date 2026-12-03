import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Brain,
  CheckCircle2,
  Ear,
  Heart,
  Keyboard,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  CHORD_DEFINITIONS,
  PROGRESSION_PRESETS,
  ROOT_OPTIONS,
  SCALE_DEFINITIONS,
  detectChordName,
  getDiatonicChordsForKey,
  midiToNoteName,
  midiToPitchClass,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { getAllExercisesMap } from '../data/curriculum';
import { getAllTrackedSrsItems, getDueSrsItems } from '../lib/storage';
import { AppSettings, LearnerProgress, StaffNoteSpec } from '../types/theory';
import { InteractivePiano } from './InteractivePiano';
import { MusicStaffSVG } from './MusicStaffSVG';
import { CircleOfFifthsSVG } from './CircleOfFifthsSVG';

interface PracticeSandboxProps {
  progress: LearnerProgress;
  settings: AppSettings;
  onStartRefillDrill: () => void;
  onStartSrsReview: () => void;
  onClearMissedExercise: (exerciseId: string) => void;
  onCompleteListeningQuiz: (correctCount: number, totalCount: number) => void;
}

type SandboxTab = 'review' | 'piano' | 'listening' | 'progressions' | 'explorer';
type ListeningCategory = 'notes' | 'intervals' | 'chords';
type ListeningDifficulty = 'easy' | 'medium' | 'hard';

interface EarQuestion {
  id: string;
  category: ListeningCategory;
  prompt: string;
  midis: number[];
  playKind: 'note' | 'interval' | 'chord';
  options: { id: string; label: string }[];
  correctId: string;
  explanation: string;
}

function buildListeningRound(
  category: ListeningCategory,
  difficulty: ListeningDifficulty
): EarQuestion[] {
  const questions: EarQuestion[] = [];
  const total = 5;

  for (let i = 0; i < total; i++) {
    if (category === 'notes') {
      const pool =
        difficulty === 'easy'
          ? [60, 62, 64, 65, 67]
          : difficulty === 'medium'
          ? [60, 62, 64, 65, 67, 69, 71]
          : [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71];
      const targetMidi = pool[Math.floor(Math.random() * pool.length)];
      const targetLabel = midiToNoteName(targetMidi);

      const distractors: number[] = [];
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      for (const m of shuffled) {
        if (m !== targetMidi && distractors.length < 3) {
          distractors.push(m);
        }
      }
      const choices = [targetMidi, ...distractors]
        .sort((a, b) => a - b)
        .map((m) => ({ id: String(m), label: midiToNoteName(m) }));

      questions.push({
        id: `ear-note-${Date.now()}-${i}`,
        category,
        prompt: 'Listen to the pitch and identify the note name.',
        midis: [targetMidi],
        playKind: 'note',
        options: choices,
        correctId: String(targetMidi),
        explanation: `That pitch was ${targetLabel} (${midiToPitchClass(targetMidi)} in octave 4).`,
      });
    } else if (category === 'intervals') {
      const intervalPool =
        difficulty === 'easy'
          ? [
              { semitones: 2, label: 'Major 2nd (Whole step)' },
              { semitones: 4, label: 'Major 3rd' },
              { semitones: 7, label: 'Perfect 5th' },
              { semitones: 12, label: 'Octave' },
            ]
          : difficulty === 'medium'
          ? [
              { semitones: 1, label: 'Minor 2nd (Half step)' },
              { semitones: 3, label: 'Minor 3rd' },
              { semitones: 4, label: 'Major 3rd' },
              { semitones: 5, label: 'Perfect 4th' },
              { semitones: 7, label: 'Perfect 5th' },
            ]
          : [
              { semitones: 1, label: 'Minor 2nd' },
              { semitones: 3, label: 'Minor 3rd' },
              { semitones: 4, label: 'Major 3rd' },
              { semitones: 5, label: 'Perfect 4th' },
              { semitones: 6, label: 'Tritone' },
              { semitones: 7, label: 'Perfect 5th' },
              { semitones: 10, label: 'Minor 7th' },
              { semitones: 11, label: 'Major 7th' },
            ];

      const chosen = intervalPool[Math.floor(Math.random() * intervalPool.length)];
      const rootOffsets = difficulty === 'easy' ? [60] : [60, 62, 64, 65];
      const root = rootOffsets[Math.floor(Math.random() * rootOffsets.length)];
      const top = root + chosen.semitones;

      const distractors = intervalPool
        .filter((iv) => iv.semitones !== chosen.semitones)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);

      const options = [chosen, ...distractors]
        .sort((a, b) => a.semitones - b.semitones)
        .map((iv) => ({ id: String(iv.semitones), label: iv.label }));

      questions.push({
        id: `ear-iv-${Date.now()}-${i}`,
        category,
        prompt: 'Listen to the two notes in sequence and identify the interval.',
        midis: [root, top],
        playKind: 'interval',
        options,
        correctId: String(chosen.semitones),
        explanation: `${midiToNoteName(root)} up to ${midiToNoteName(top)} spans ${chosen.semitones} half steps — a ${chosen.label}.`,
      });
    } else {
      const chordPool =
        difficulty === 'easy'
          ? CHORD_DEFINITIONS.filter((c) => c.id === 'major' || c.id === 'minor')
          : difficulty === 'medium'
          ? CHORD_DEFINITIONS.filter((c) =>
              ['major', 'minor', 'diminished', 'augmented'].includes(c.id)
            )
          : CHORD_DEFINITIONS.filter((c) =>
              ['major', 'minor', 'maj7', 'dom7', 'min7', 'sus4'].includes(c.id)
            );

      const chosen = chordPool[Math.floor(Math.random() * chordPool.length)];
      const roots = difficulty === 'easy' ? [60, 65, 67] : [60, 62, 64, 65, 67];
      const root = roots[Math.floor(Math.random() * roots.length)];
      const midis = chosen.intervals.map((iv) => root + iv);

      const distractors = chordPool
        .filter((c) => c.id !== chosen.id)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const options = [chosen, ...distractors]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ id: c.id, label: c.name }));

      questions.push({
        id: `ear-ch-${Date.now()}-${i}`,
        category,
        prompt: 'Listen to the chord and identify its quality.',
        midis,
        playKind: 'chord',
        options,
        correctId: chosen.id,
        explanation: `${midiToPitchClass(root)}${chosen.symbol} (${chosen.name}): ${chosen.description}`,
      });
    }
  }

  return questions;
}

export const PracticeSandbox: React.FC<PracticeSandboxProps> = ({
  progress,
  settings,
  onStartRefillDrill,
  onStartSrsReview,
  onClearMissedExercise,
  onCompleteListeningQuiz,
}) => {
  const [subTab, setSubTab] = useState<SandboxTab>('review');

  const [holdMode, setHoldMode] = useState(false);
  const [heldMidis, setHeldMidis] = useState<number[]>([]);
  const [lastPlayedMidi, setLastPlayedMidi] = useState<number | null>(null);
  const [showLabels, setShowLabels] = useState(settings.showPianoLabels);
  const [showShortcuts, setShowShortcuts] = useState(true);

  const [bpm, setBpm] = useState(96);
  const [metroRunning, setMetroRunning] = useState(false);
  const [metroBeat, setMetroBeat] = useState(0);
  const [metroSoundOn, setMetroSoundOn] = useState(true);
  const tapTimesRef = useRef<number[]>([]);

  useEffect(() => {
    if (!metroRunning) {
      setMetroBeat(0);
      return;
    }
    const intervalMs = Math.round((60 / bpm) * 1000);
    let beatIdx = 0;

    const tick = () => {
      setMetroBeat(beatIdx);
      if (metroSoundOn) {
        audioEngine.playMetronomeClick(beatIdx === 0, true);
      }
      beatIdx = (beatIdx + 1) % 4;
    };

    tick();
    const timer = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(timer);
  }, [metroRunning, bpm, metroSoundOn]);

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < recent.length; i++) {
        diffs.push(recent[i] - recent[i - 1]);
      }
      const avgMs = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      const estimatedBpm = Math.max(40, Math.min(200, Math.round(60000 / avgMs)));
      setBpm(estimatedBpm);
    }
  };

  const [earCategory, setEarCategory] = useState<ListeningCategory>('intervals');
  const [earDifficulty, setEarDifficulty] = useState<ListeningDifficulty>('easy');
  const [earQuestions, setEarQuestions] = useState<EarQuestion[]>(() =>
    buildListeningRound('intervals', 'easy')
  );
  const [earIndex, setEarIndex] = useState(0);
  const [earSelectedId, setEarSelectedId] = useState<string | null>(null);
  const [earChecked, setEarChecked] = useState<'idle' | 'correct' | 'incorrect'>('idle');
  const [earScore, setEarScore] = useState(0);
  const [earRoundComplete, setEarRoundComplete] = useState(false);

  const playEarPrompt = useCallback((q: EarQuestion) => {
    if (q.playKind === 'note') {
      audioEngine.playNote(q.midis[0], 1.1, 0.72);
    } else if (q.playKind === 'interval') {
      audioEngine.playSequence(q.midis, 420, 0.85);
    } else {
      audioEngine.playChord(q.midis, 1.4, 45);
    }
  }, []);

  const startNewEarRound = (cat: ListeningCategory, diff: ListeningDifficulty) => {
    const round = buildListeningRound(cat, diff);
    setEarCategory(cat);
    setEarDifficulty(diff);
    setEarQuestions(round);
    setEarIndex(0);
    setEarSelectedId(null);
    setEarChecked('idle');
    setEarScore(0);
    setEarRoundComplete(false);
  };

  const currentEarQuestion = earQuestions[earIndex];

  const handleCheckEar = () => {
    if (!currentEarQuestion || !earSelectedId) return;
    const ok = earSelectedId === currentEarQuestion.correctId;
    if (ok) {
      setEarChecked('correct');
      setEarScore((s) => s + 1);
      audioEngine.playCorrectChime();
    } else {
      setEarChecked('incorrect');
      audioEngine.playIncorrectTone();
    }
  };

  const handleNextEar = () => {
    if (earIndex + 1 < earQuestions.length) {
      setEarIndex((i) => i + 1);
      setEarSelectedId(null);
      setEarChecked('idle');
    } else {
      setEarRoundComplete(true);
      onCompleteListeningQuiz(earScore, earQuestions.length);
      audioEngine.playLevelUpFlourish();
    }
  };

  const [progRootIdx, setProgRootIdx] = useState(0);
  const [progMode, setProgMode] = useState<'major' | 'minor'>('major');
  const [progDegrees, setProgDegrees] = useState<number[]>([0, 4, 5, 3]);
  const [activeSlot, setActiveSlot] = useState<number>(0);
  const [playingSlot, setPlayingSlot] = useState<number | null>(null);
  const progTimersRef = useRef<number[]>([]);

  const progRoot = ROOT_OPTIONS[progRootIdx] ?? ROOT_OPTIONS[0];
  const diatonicChords = useMemo(
    () => getDiatonicChordsForKey(progRoot.midiBase, progMode, progRoot.preferFlat),
    [progRoot, progMode]
  );

  const stopProgressionPlayback = useCallback(() => {
    progTimersRef.current.forEach((id) => window.clearTimeout(id));
    progTimersRef.current = [];
    setPlayingSlot(null);
  }, []);

  useEffect(() => {
    return () => stopProgressionPlayback();
  }, [stopProgressionPlayback]);

  const playFullProgression = () => {
    stopProgressionPlayback();
    const stepMs = 1100;
    progDegrees.forEach((degIdx, slotIdx) => {
      const chord = diatonicChords[degIdx] ?? diatonicChords[0];
      const id = window.setTimeout(() => {
        setPlayingSlot(slotIdx);
        audioEngine.playChord(chord.midis, 1.0, 35);
      }, slotIdx * stepMs);
      progTimersRef.current.push(id);
    });
    const endId = window.setTimeout(() => {
      setPlayingSlot(null);
    }, progDegrees.length * stepMs);
    progTimersRef.current.push(endId);
  };

  const activeProgChord =
    diatonicChords[progDegrees[playingSlot ?? activeSlot] ?? 0] ?? diatonicChords[0];

  const [explorerMode, setExplorerMode] = useState<'scale' | 'chord'>('chord');
  const [rootIndex, setRootIndex] = useState(0);
  const [selectedScaleId, setSelectedScaleId] = useState(SCALE_DEFINITIONS[0].id);
  const [selectedChordId, setSelectedChordId] = useState(CHORD_DEFINITIONS[0].id);

  const selectedRoot = ROOT_OPTIONS[rootIndex] ?? ROOT_OPTIONS[0];
  const selectedScale =
    SCALE_DEFINITIONS.find((s) => s.id === selectedScaleId) ?? SCALE_DEFINITIONS[0];
  const selectedChord =
    CHORD_DEFINITIONS.find((c) => c.id === selectedChordId) ?? CHORD_DEFINITIONS[0];

  const explorerMidis = useMemo(() => {
    const intervals = explorerMode === 'scale' ? selectedScale.intervals : selectedChord.intervals;
    return intervals.map((iv) => selectedRoot.midiBase + iv).filter((m) => m <= 72);
  }, [explorerMode, selectedScale, selectedChord, selectedRoot]);

  const explorerStaffNotes: StaffNoteSpec[] = useMemo(() => {
    return explorerMidis.map((m) => ({
      midi: m,
      duration: explorerMode === 'scale' ? 'quarter' : 'half',
      preferFlat: selectedRoot.preferFlat,
    }));
  }, [explorerMidis, explorerMode, selectedRoot]);

  const exerciseLookup = useMemo(() => getAllExercisesMap(), []);
  const detectedHeldChord = useMemo(() => detectChordName(heldMidis), [heldMidis]);

  const dueSrsItems = useMemo(() => getDueSrsItems(progress), [progress]);
  const allSrsItems = useMemo(() => getAllTrackedSrsItems(progress), [progress]);

  const formatSrsSchedule = (nextReviewAt: number): string => {
    const diffMs = nextReviewAt - Date.now();
    if (diffMs <= 0) return 'Due now';
    const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
    return days === 1 ? 'In 1 day' : `In ${days} days`;
  };

  const tabs: { id: SandboxTab; label: string }[] = [
    { id: 'review', label: 'Review Drills' },
    { id: 'piano', label: 'Piano & Metronome' },
    { id: 'listening', label: 'Listening Quizzes' },
    { id: 'progressions', label: 'Chord Progressions' },
    { id: 'explorer', label: 'Scales & Chords' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Practice Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Train your ear, play the acoustic grand piano & metronome, build chord progressions, or clear spaced reviews.
          </p>
        </div>

        {/* Sub-navigation segmented buttons */}
        <div
          className="theme-surface flex overflow-x-auto rounded-xl border p-1 gap-1"
          role="tablist"
          aria-label="Practice studio tools"
        >
          {tabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`relative rounded-lg px-3.5 py-2.5 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 z-10 ${
                  active
                    ? 'text-[var(--accent-primary-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sandbox-tab-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[var(--accent-primary)] -z-10"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={subTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* TAB 1: REVIEW DRILLS & SPACED REPETITION */}
          {subTab === 'review' && (
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="theme-surface rounded-2xl border border-[var(--accent-secondary)]/35 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[var(--accent-secondary)] font-mono-num">
                      <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Spaced Repetition</span>
                      <span aria-hidden="true">·</span>
                      <span>{dueSrsItems.length} due now</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                      Due Concepts Review
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)]">
                      Recall concepts right before you forget them. Nailing items pushes their next review further out.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={dueSrsItems.length === 0}
                    onClick={onStartSrsReview}
                    className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent-secondary-soft)] border border-[var(--accent-secondary)]/45 px-5 py-3 min-h-[44px] text-sm font-bold text-[var(--accent-secondary)] hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Brain className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {dueSrsItems.length > 0
                        ? `Review ${Math.min(5, dueSrsItems.length)} due items`
                        : 'All reviews caught up'}
                    </span>
                  </button>
                </div>

                <div className="theme-surface rounded-2xl border p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono-num">
                      <span>Hearts: {progress.hearts}/5</span>
                      <span aria-hidden="true">·</span>
                      <span>3-question drill</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                      Heart Refill Practice
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)]">
                      Run a quick 3-question warmup drawn from missed or unlocked exercises to restore +2 hearts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onStartRefillDrill}
                    className="tactile-btn theme-cta inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 min-h-[44px] text-sm font-bold"
                  >
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    <span>Start 3-question drill</span>
                  </button>
                </div>
              </div>

              <div className="theme-surface rounded-2xl border p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    Tracked Memory Schedule
                  </h3>
                  <span className="font-mono-num text-xs text-[var(--text-muted)]">
                    {allSrsItems.length} tracked
                  </span>
                </div>

                {allSrsItems.length === 0 ? (
                  <div className="theme-subtle rounded-xl border border-dashed p-6 text-center space-y-2">
                    <CheckCircle2 className="h-7 w-7 text-[var(--semantic-success)] mx-auto" aria-hidden="true" />
                    <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      No review items queued yet
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      As you answer questions in lessons, Daily Mix, or check-ins, spaced repetition tracks your recall intervals here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {allSrsItems.slice(0, 12).map((item) => {
                      const found = exerciseLookup[item.exerciseId];
                      if (!found) return null;
                      const isDue = item.nextReviewAt <= Date.now();
                      return (
                        <div
                          key={item.exerciseId}
                          className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-medium text-[var(--accent-secondary)]">
                                {item.conceptTag}
                              </span>
                              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                              <span
                                className={`font-mono-num font-semibold ${
                                  isDue ? 'text-[var(--semantic-warn)]' : 'text-[var(--semantic-success)]'
                                }`}
                              >
                                {formatSrsSchedule(item.nextReviewAt)}
                              </span>
                              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                              <span className="font-mono-num text-[var(--text-muted)]">
                                Streak {item.consecutiveCorrect}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {found.exercise.prompt}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">{found.exercise.explanation}</p>
                          </div>
                          {progress.missedExercises.some((m) => m.exerciseId === item.exerciseId) && (
                            <button
                              type="button"
                              onClick={() => onClearMissedExercise(item.exerciseId)}
                              aria-label={`Remove ${item.conceptTag} from missed list`}
                              className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
                              title="Clear from missed list"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PIANO & METRONOME */}
          {subTab === 'piano' && (
            <div className="space-y-5">
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Grand Piano Keyboard
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Hold keys to sustain or release softly, shift octaves, or use your keyboard (Z–M lower, Q–I upper).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setHoldMode((v) => !v);
                        setHeldMidis([]);
                      }}
                      className={`tactile-btn rounded-lg border px-3 py-2 min-h-[38px] text-xs font-semibold transition-colors whitespace-nowrap ${
                        holdMode
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {holdMode ? 'Chord Hold: On' : 'Chord Hold: Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowLabels((v) => !v)}
                      className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[38px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      {showLabels ? 'Hide note names' : 'Show note names'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowShortcuts((v) => !v)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[38px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{showShortcuts ? 'Hide keys' : 'Show keys'}</span>
                    </button>
                  </div>
                </div>

                <InteractivePiano
                  showLabels={showLabels}
                  showShortcuts={showShortcuts}
                  enableKeyboardInput
                  allowOctaveShift
                  selectedMidis={holdMode ? heldMidis : []}
                  onKeyPress={(key) => {
                    setLastPlayedMidi(key.midi);
                    if (holdMode) {
                      setHeldMidis((prev) =>
                        prev.includes(key.midi)
                          ? prev.filter((m) => m !== key.midi)
                          : [...prev, key.midi].sort((a, b) => a - b)
                      );
                    }
                  }}
                />

                <div className="theme-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3">
                  <div className="text-sm text-[var(--text-secondary)]">
                    {holdMode ? (
                      <>
                        <span className="text-[var(--text-muted)]">Held notes: </span>
                        <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                          {heldMidis.length > 0
                            ? heldMidis.map((m) => midiToNoteName(m)).join(' · ')
                            : 'Tap multiple keys to build a chord'}
                        </span>
                        {detectedHeldChord && (
                          <span className="ml-3 font-display font-semibold text-[var(--accent-primary)]">
                            {detectedHeldChord}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-[var(--text-muted)]">Last played: </span>
                        <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                          {lastPlayedMidi !== null ? midiToNoteName(lastPlayedMidi) : 'Ready to play'}
                        </span>
                      </>
                    )}
                  </div>

                  {holdMode && heldMidis.length > 0 && (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => audioEngine.playChord(heldMidis, 1.4, 35)}
                        className="tactile-btn theme-cta inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Play chord</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeldMidis([])}
                        className="tactile-btn theme-elevated inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Metronome Studio Card */}
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Metronome
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Keep steady time while practicing scales, chords, or rhythms.
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5" aria-label="Beat indicator">
                    {[0, 1, 2, 3].map((beat) => {
                      const active = metroRunning && metroBeat === beat;
                      return (
                        <div
                          key={beat}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono-num text-xs font-bold transition-all ${
                            active
                              ? beat === 0
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] scale-105'
                                : 'border-[var(--accent-secondary)] bg-[var(--accent-secondary)] text-white scale-105'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {beat + 1}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="theme-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                    <button
                      type="button"
                      onClick={() => setBpm((b) => Math.max(40, b - 4))}
                      aria-label="Decrease tempo"
                      className="tactile-btn theme-surface flex h-10 w-10 items-center justify-center rounded-lg border text-[var(--text-primary)]"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-muted)]">Tempo</span>
                        <span className="font-mono-num font-bold text-[var(--text-primary)]">
                          {bpm} BPM
                        </span>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        value={bpm}
                        aria-label="Metronome tempo in beats per minute"
                        onChange={(e) => setBpm(Number(e.target.value))}
                        className="w-full accent-[var(--accent-primary)] cursor-pointer"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setBpm((b) => Math.min(200, b + 4))}
                      aria-label="Increase tempo"
                      className="tactile-btn theme-surface flex h-10 w-10 items-center justify-center rounded-lg border text-[var(--text-primary)]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className="tactile-btn theme-elevated rounded-xl border px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      Tap tempo
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetroSoundOn((v) => !v)}
                      className={`tactile-btn rounded-xl border px-3.5 py-2.5 min-h-[42px] text-xs font-semibold ${
                        metroSoundOn
                          ? 'border-[var(--accent-primary)]/45 bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                      }`}
                    >
                      {metroSoundOn ? 'Click: On' : 'Click: Visual only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetroRunning((v) => !v)}
                      className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-bold ${
                        metroRunning
                          ? 'bg-[var(--semantic-danger)] text-white'
                          : 'theme-cta'
                      }`}
                    >
                      {metroRunning ? (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>Start</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LISTENING QUIZZES */}
          {subTab === 'listening' && (
            <div className="space-y-5">
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: 'notes', label: 'Notes' },
                        { id: 'intervals', label: 'Intervals' },
                        { id: 'chords', label: 'Chords' },
                      ] as { id: ListeningCategory; label: string }[]
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => startNewEarRound(cat.id, earDifficulty)}
                        className={`tactile-btn rounded-lg border px-3.5 py-2 min-h-[40px] text-xs font-semibold transition-colors ${
                          earCategory === cat.id
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['easy', 'medium', 'hard'] as ListeningDifficulty[]).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => startNewEarRound(earCategory, diff)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                          earDifficulty === diff
                            ? 'border-[var(--accent-secondary)] bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] font-semibold'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>

                {earRoundComplete ? (
                  <div className="theme-subtle rounded-xl border p-6 text-center space-y-4">
                    <Ear className="h-8 w-8 text-[var(--accent-primary)] mx-auto" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
                        Listening Round Complete
                      </h3>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">
                        You identified{' '}
                        <strong className="text-[var(--text-primary)]">{earScore}</strong> of{' '}
                        {earQuestions.length} correctly (
                        {Math.round((earScore / earQuestions.length) * 100)}%).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startNewEarRound(earCategory, earDifficulty)}
                      className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-bold"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Start another round</span>
                    </button>
                  </div>
                ) : currentEarQuestion ? (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between text-xs font-mono-num text-[var(--text-muted)]">
                      <span>
                        Question {earIndex + 1} / {earQuestions.length}
                      </span>
                      <span>Score: {earScore}</span>
                    </div>

                    <div className="theme-subtle flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
                      <div>
                        <p className="font-display text-base font-bold text-[var(--text-primary)]">
                          {currentEarQuestion.prompt}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5 capitalize">
                          {earCategory} · {earDifficulty} tier
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => playEarPrompt(currentEarQuestion)}
                        className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-bold"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                        <span>Play / Replay</span>
                      </button>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {currentEarQuestion.options.map((opt) => {
                        const selected = earSelectedId === opt.id;
                        const isRight = earChecked !== 'idle' && opt.id === currentEarQuestion.correctId;
                        const isWrong =
                          earChecked === 'incorrect' && selected && opt.id !== currentEarQuestion.correctId;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={earChecked !== 'idle'}
                            onClick={() => setEarSelectedId(opt.id)}
                            className={`tactile-btn rounded-xl border px-4 py-3.5 min-h-[48px] text-left text-sm font-semibold transition-colors ${
                              isRight
                                ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                                : isWrong
                                ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]'
                                : selected
                                ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {earChecked === 'idle' ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!earSelectedId}
                          onClick={handleCheckEar}
                          className="tactile-btn theme-cta rounded-xl px-6 py-2.5 min-h-[44px] text-sm font-bold disabled:opacity-40"
                        >
                          Check answer
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div
                          className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                            earChecked === 'correct'
                              ? 'border-[var(--semantic-success)]/45 bg-[var(--semantic-success-soft)]'
                              : 'border-[var(--semantic-danger)]/45 bg-[var(--semantic-danger-soft)]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            {earChecked === 'correct' ? (
                              <CheckCircle2 className="h-5 w-5 text-[var(--semantic-success)] shrink-0 mt-0.5" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-5 w-5 text-[var(--semantic-danger)] shrink-0 mt-0.5" aria-hidden="true" />
                            )}
                            <div>
                              <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                                {earChecked === 'correct' ? 'Correct ear!' : 'Not quite'}
                              </p>
                              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                {currentEarQuestion.explanation}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleNextEar}
                            className="tactile-btn theme-cta rounded-xl px-4 py-2 min-h-[40px] text-xs font-bold"
                          >
                            {earIndex + 1 < earQuestions.length ? 'Next question' : 'Finish round'}
                          </button>
                        </div>

                        <InteractivePiano
                          highlightedMidis={currentEarQuestion.midis}
                          showLabels
                          compact
                        />
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {/* TAB 4: CHORD PROGRESSION PLAYGROUND */}
          {subTab === 'progressions' && (
            <div className="space-y-5">
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Chord Progression Playground
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Pick a key, load a classic progression or tap any slot to swap diatonic chords.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {playingSlot !== null ? (
                      <button
                        type="button"
                        onClick={stopProgressionPlayback}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-4 py-2.5 min-h-[42px] text-xs font-bold text-white"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={playFullProgression}
                        className="tactile-btn theme-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-bold"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Play 4-bar progression</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Key & Mode Selector */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {ROOT_OPTIONS.map((r, idx) => (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => setProgRootIdx(idx)}
                        className={`tactile-btn rounded-lg border px-2.5 py-1.5 min-h-[36px] font-mono-num text-xs font-semibold ${
                          progRootIdx === idx
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {r.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>

                  <div className="theme-subtle inline-flex rounded-xl border p-1">
                    {(['major', 'minor'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setProgMode(m)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                          progMode === m
                            ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {m} Key
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preset Buttons */}
                <div className="flex flex-wrap gap-2">
                  {PROGRESSION_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setProgMode(preset.mode);
                        setProgDegrees([...preset.degrees]);
                        setActiveSlot(0);
                      }}
                      className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/50 hover:text-[var(--text-primary)]"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>

                {/* 4 Progression Slots */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {progDegrees.map((degIdx, slotIdx) => {
                    const chord = diatonicChords[degIdx] ?? diatonicChords[0];
                    const isPlaying = playingSlot === slotIdx;
                    const isSelected = activeSlot === slotIdx;
                    return (
                      <button
                        key={slotIdx}
                        type="button"
                        onClick={() => {
                          setActiveSlot(slotIdx);
                          audioEngine.playChord(chord.midis, 1.1, 35);
                        }}
                        className={`tactile-btn rounded-xl border p-4 text-left transition-colors ${
                          isPlaying
                            ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)]'
                            : isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-primary)]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--text-muted)]">
                          <span>Bar {slotIdx + 1}</span>
                          <span className="text-[var(--accent-secondary)] font-semibold">{chord.roman}</span>
                        </div>
                        <p className="mt-1 font-display text-xl font-bold text-[var(--text-primary)]">
                          {chord.symbol}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">{chord.functionLabel}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Diatonic Chord Palette for Active Slot */}
                <div className="space-y-2">
                  <p className="text-xs text-[var(--text-muted)]">
                    Swap Bar {activeSlot + 1} with any diatonic chord in{' '}
                    <strong className="text-[var(--text-primary)]">
                      {progRoot.label.split(' ')[0]} {progMode}
                    </strong>
                    :
                  </p>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {diatonicChords.map((chord) => {
                      const isCurrent = progDegrees[activeSlot] === chord.degreeIndex;
                      return (
                        <button
                          key={chord.roman}
                          type="button"
                          onClick={() => {
                            setProgDegrees((prev) =>
                              prev.map((d, idx) => (idx === activeSlot ? chord.degreeIndex : d))
                            );
                            audioEngine.playChord(chord.midis, 1.0, 35);
                          }}
                          className={`tactile-btn rounded-lg border py-2.5 px-2 text-center transition-colors ${
                            isCurrent
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50'
                          }`}
                        >
                          <span className="block font-mono-num text-[11px] text-[var(--accent-secondary)]">
                            {chord.roman}
                          </span>
                          <span className="block font-display text-sm font-bold">{chord.symbol}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <InteractivePiano
                  highlightedMidis={activeProgChord.midis}
                  showLabels
                  compact
                />
              </div>
            </div>
          )}

          {/* TAB 5: CHORD & SCALE EXPLORER */}
          {subTab === 'explorer' && (
            <div className="space-y-5">
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="theme-subtle flex items-center gap-2 rounded-xl border p-1">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('chord')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        explorerMode === 'chord'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Chords
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerMode('scale')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        explorerMode === 'scale'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Scales & Modes
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (explorerMode === 'chord') {
                        audioEngine.playChord(explorerMidis, 1.4, 45);
                      } else {
                        audioEngine.playSequence(explorerMidis, 280, 0.65);
                      }
                    }}
                    className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-4 py-2 min-h-[40px] text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>{explorerMode === 'chord' ? 'Hear chord' : 'Hear scale'}</span>
                  </button>
                </div>

                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)] mb-2">Root Note</p>
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
                    {ROOT_OPTIONS.map((r, idx) => (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => setRootIndex(idx)}
                        className={`tactile-btn rounded-lg border py-2 px-1 text-xs font-semibold font-mono-num transition-colors ${
                          rootIndex === idx
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {r.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-[var(--text-muted)] mb-2">
                    {explorerMode === 'chord' ? 'Chord Quality' : 'Scale / Mode'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {explorerMode === 'chord'
                      ? CHORD_DEFINITIONS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedChordId(c.id);
                              const midis = c.intervals
                                .map((iv) => selectedRoot.midiBase + iv)
                                .filter((m) => m <= 72);
                              audioEngine.playChord(midis, 1.2, 40);
                            }}
                            className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                              selectedChordId === c.id
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-semibold'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {c.name}
                          </button>
                        ))
                      : SCALE_DEFINITIONS.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSelectedScaleId(s.id);
                              const midis = s.intervals
                                .map((iv) => selectedRoot.midiBase + iv)
                                .filter((m) => m <= 72);
                              audioEngine.playSequence(midis, 240, 0.55);
                            }}
                            className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                              selectedScaleId === s.id
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] font-semibold'
                                : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {s.name}
                          </button>
                        ))}
                  </div>
                </div>

                <div className="theme-subtle rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {selectedRoot.label.split(' ')[0]}{' '}
                      {explorerMode === 'chord' ? selectedChord.name : selectedScale.name}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {explorerMode === 'chord'
                        ? selectedChord.description
                        : `${selectedScale.description} Formula: ${selectedScale.formula}`}
                    </p>
                  </div>
                  <p className="font-mono-num text-xs font-semibold text-[var(--accent-primary)] shrink-0">
                    {explorerMidis.map((m) => midiToPitchClass(m, selectedRoot.preferFlat)).join(' · ')}
                  </p>
                </div>

                <InteractivePiano
                  highlightedMidis={explorerMidis}
                  showLabels={settings.showPianoLabels}
                  compact
                />

                <MusicStaffSVG
                  clef="treble"
                  notes={explorerStaffNotes}
                  showNoteNames
                  onPlayNotes={() => {
                    if (explorerMode === 'chord') {
                      audioEngine.playChord(explorerMidis, 1.4, 45);
                    } else {
                      audioEngine.playSequence(explorerMidis, 280, 0.65);
                    }
                  }}
                />
              </div>

              <CircleOfFifthsSVG />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
