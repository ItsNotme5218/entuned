import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Heart,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { BADGES, getAllExercisesMap } from '../data/curriculum';
import { audioEngine } from '../lib/audioEngine';
import { buildRichExerciseFeedback } from '../lib/feedbackEngine';
import { mapExerciseToMasteryConcept } from '../lib/mastery';
import { midiToNoteName, midiToPitchClass } from '../lib/musicTheory';
import { SessionCompletionOutcome, calculateSessionXpAndPass } from '../lib/storage';
import {
  AppSettings,
  DailyMixItem,
  Exercise,
  LessonNode,
  LearnerProgress,
  MasteryConceptId,
  RichExerciseFeedback,
  SessionMode,
} from '../types/theory';
import { InteractivePiano } from './InteractivePiano';
import { MusicStaffSVG } from './MusicStaffSVG';
import { RhythmVisualizer } from './RhythmVisualizer';
import { CircleOfFifthsSVG } from './CircleOfFifthsSVG';
import { AnimatedProgressBar } from './AnimatedProgressBar';
import { StreakFlame } from './StreakFlame';
import { TheoryGlossaryText } from './TheoryTermTooltip';

interface LessonRunnerProps {
  node: LessonNode;
  progress: LearnerProgress;
  settings: AppSettings;
  isRefillMode?: boolean;
  mode?: SessionMode;
  customExercises?: Exercise[];
  dailyMixItems?: DailyMixItem[];
  onRecordMistake: (exercise: Exercise) => void;
  onAnswerEvaluated?: (exercise: Exercise, unitId: string, isCorrect: boolean) => void;
  onLoseHeart: () => number;
  onStartRefillFromOutOfHearts: () => void;
  onCompleteSession: (result: {
    sessionId: string;
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    isRefillMode: boolean;
    mode?: SessionMode;
    completedExerciseIds?: string[];
    correctExerciseIds?: string[];
    durationSeconds?: number;
    conceptIds?: MasteryConceptId[];
  }) => Omit<SessionCompletionOutcome, 'nextProgress'>;
  onExit: () => void;
  onOpenNextNode?: () => void;
}

function useAnimatedCounter(target: number, enabled: boolean, durationMs = 650): number {
  const [value, setValue] = useState(enabled ? 0 : target);

  useEffect(() => {
    if (!enabled || target <= 0) {
      setValue(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    setValue(0);
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, enabled, durationMs]);

  return value;
}

function makeSessionId(nodeId: string, mode: SessionMode): string {
  return `${mode}-${nodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export const LessonRunner: React.FC<LessonRunnerProps> = ({
  node,
  progress,
  settings,
  isRefillMode = false,
  mode: explicitMode,
  customExercises,
  dailyMixItems,
  onRecordMistake,
  onAnswerEvaluated,
  onLoseHeart,
  onStartRefillFromOutOfHearts,
  onCompleteSession,
  onExit,
  onOpenNextNode,
}) => {
  const mode: SessionMode = explicitMode ?? (isRefillMode ? 'refill' : 'curriculum');
  const exerciseLookup = useMemo(() => getAllExercisesMap(), []);

  const refillExercises = useMemo(() => {
    if (mode !== 'refill') return [];
    const fromMissed = progress.missedExercises
      .map((m) => exerciseLookup[m.exerciseId]?.exercise)
      .filter((x): x is Exercise => Boolean(x));
    const fallbackPool = Object.values(exerciseLookup).map((item) => item.exercise);
    const combined = [...fromMissed];
    for (const ex of fallbackPool) {
      if (combined.length >= 3) break;
      if (!combined.some((c) => c.id === ex.id)) combined.push(ex);
    }
    return combined.slice(0, 3);
  }, [mode, progress.missedExercises, exerciseLookup]);

  const activeConcepts = useMemo(() => {
    if (mode === 'refill' || mode === 'srs_review') return [];
    if (mode === 'daily_mix') return node.concepts.slice(0, 1);
    return node.concepts;
  }, [mode, node.concepts]);

  const activeExercises = useMemo(() => {
    if (mode === 'refill') return refillExercises;
    if ((mode === 'daily_mix' || mode === 'srs_review') && customExercises && customExercises.length > 0) {
      return customExercises;
    }
    return node.exercises;
  }, [mode, refillExercises, customExercises, node.exercises]);

  const totalSteps = activeConcepts.length + activeExercises.length;

  const [stepIdx, setStepIdx] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [selectedStaffLetter, setSelectedStaffLetter] = useState<string | null>(null);
  const [selectedStaffMidi, setSelectedStaffMidi] = useState<number | null>(null);
  const [selectedPianoMidi, setSelectedPianoMidi] = useState<number | null>(null);
  const [selectedChordMidis, setSelectedChordMidis] = useState<number[]>([]);
  const [selectedSequenceIds, setSelectedSequenceIds] = useState<string[]>([]);
  const [checkedStatus, setCheckedStatus] = useState<'idle' | 'correct' | 'incorrect'>('idle');
  const [feedbackDetail, setFeedbackDetail] = useState<RichExerciseFeedback | null>(null);
  const [secondChanceUsedIds, setSecondChanceUsedIds] = useState<string[]>([]);
  const [isSecondAttemptSuccess, setIsSecondAttemptSuccess] = useState(false);

  const [correctCount, setCorrectCount] = useState(0);
  const [answeredExerciseIds, setAnsweredExerciseIds] = useState<string[]>([]);
  const [correctExerciseIds, setCorrectExerciseIds] = useState<string[]>([]);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const [summary, setSummary] = useState<Omit<SessionCompletionOutcome, 'nextProgress'> | null>(null);

  const sessionIdRef = useRef<string>(makeSessionId(node.id, mode));
  const sessionStartMsRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

  useEffect(() => {
    audioEngine.stopAll();
    sessionIdRef.current = makeSessionId(node.id, mode);
    sessionStartMsRef.current = Date.now();
    submittedRef.current = false;

    setStepIdx(0);
    setSelectedOptionId(null);
    setSelectedStaffLetter(null);
    setSelectedStaffMidi(null);
    setSelectedPianoMidi(null);
    setSelectedChordMidis([]);
    setSelectedSequenceIds([]);
    setCheckedStatus('idle');
    setFeedbackDetail(null);
    setSecondChanceUsedIds([]);
    setIsSecondAttemptSuccess(false);
    setCorrectCount(0);
    setAnsweredExerciseIds([]);
    setCorrectExerciseIds([]);
    setOutOfHearts(false);
    setSummary(null);

    return () => {
      audioEngine.stopAll();
    };
  }, [node.id, mode]);

  const animatedXp = useAnimatedCounter(
    summary?.xpEarned ?? 0,
    Boolean(summary) && !settings.reducedMotion
  );

  const inConceptPhase = stepIdx < activeConcepts.length;
  const currentConcept = inConceptPhase ? activeConcepts[stepIdx] : null;
  const exerciseIdx = stepIdx - activeConcepts.length;
  const currentExercise = !inConceptPhase ? activeExercises[exerciseIdx] : null;
  const currentDailyMixMeta =
    mode === 'daily_mix' && !inConceptPhase && dailyMixItems
      ? dailyMixItems[exerciseIdx]
      : undefined;

  const resetInputs = () => {
    setSelectedOptionId(null);
    setSelectedStaffLetter(null);
    setSelectedStaffMidi(null);
    setSelectedPianoMidi(null);
    setSelectedChordMidis([]);
    setSelectedSequenceIds([]);
    setCheckedStatus('idle');
    setFeedbackDetail(null);
    setIsSecondAttemptSuccess(false);
  };

  const canCheckExercise = (): boolean => {
    if (!currentExercise) return false;
    if (
      currentExercise.type === 'multiple_choice' ||
      currentExercise.type === 'interval_match' ||
      currentExercise.type === 'rhythm_count' ||
      currentExercise.type === 'predict_next'
    ) {
      return selectedOptionId !== null;
    }
    if (currentExercise.type === 'staff_note') {
      if (currentExercise.staffMode === 'pick_on_staff') {
        return selectedStaffMidi !== null;
      }
      return selectedStaffLetter !== null;
    }
    if (currentExercise.type === 'piano_key') {
      return selectedPianoMidi !== null;
    }
    if (currentExercise.type === 'chord_build') {
      return selectedChordMidis.length > 0;
    }
    if (currentExercise.type === 'sequence_order') {
      return (
        selectedSequenceIds.length > 0 &&
        selectedSequenceIds.length === (currentExercise.sequenceItems?.length ?? 0)
      );
    }
    return false;
  };

  const evaluateExercise = (): boolean => {
    if (!currentExercise) return false;
    if (
      currentExercise.type === 'multiple_choice' ||
      currentExercise.type === 'interval_match' ||
      currentExercise.type === 'rhythm_count' ||
      currentExercise.type === 'predict_next'
    ) {
      return selectedOptionId === currentExercise.correctOptionId;
    }
    if (currentExercise.type === 'staff_note' && currentExercise.targetStaffNote) {
      if (currentExercise.staffMode === 'pick_on_staff') {
        return selectedStaffMidi === currentExercise.targetStaffNote.midi;
      }
      const targetLetter = midiToPitchClass(currentExercise.targetStaffNote.midi).replace('#', '');
      return selectedStaffLetter === targetLetter;
    }
    if (currentExercise.type === 'piano_key' && currentExercise.targetMidi !== undefined) {
      if (selectedPianoMidi === null) return false;
      if (currentExercise.acceptAnyOctave) {
        return ((selectedPianoMidi % 12) + 12) % 12 === ((currentExercise.targetMidi % 12) + 12) % 12;
      }
      return selectedPianoMidi === currentExercise.targetMidi;
    }
    if (currentExercise.type === 'chord_build' && currentExercise.targetChordMidis) {
      const targetPcs = new Set(currentExercise.targetChordMidis.map((m) => ((m % 12) + 12) % 12));
      const userPcs = new Set(selectedChordMidis.map((m) => ((m % 12) + 12) % 12));
      if (targetPcs.size !== userPcs.size) return false;
      return Array.from(targetPcs).every((pc) => userPcs.has(pc));
    }
    if (currentExercise.type === 'sequence_order' && currentExercise.correctSequenceOrder) {
      if (selectedSequenceIds.length !== currentExercise.correctSequenceOrder.length) return false;
      return currentExercise.correctSequenceOrder.every(
        (id, idx) => selectedSequenceIds[idx] === id
      );
    }
    return false;
  };

  const handleCheck = () => {
    if (!currentExercise || checkedStatus !== 'idle') return;
    const isCorrect = evaluateExercise();
    const isSecondTry = secondChanceUsedIds.includes(currentExercise.id);
    const unitId = exerciseLookup[currentExercise.id]?.unitId ?? node.unitId;

    const rich = buildRichExerciseFeedback(
      currentExercise,
      {
        selectedOptionId,
        selectedStaffLetter,
        selectedStaffMidi,
        selectedPianoMidi,
        selectedChordMidis,
        selectedSequenceIds,
      },
      isCorrect,
      unitId,
      exerciseIdx
    );
    setFeedbackDetail(rich);

    // Record SRS / mastery & accuracy ONLY on the initial check (prevents second-chance XP/accuracy inflation)
    if (!isSecondTry) {
      setAnsweredExerciseIds((prev) =>
        prev.includes(currentExercise.id) ? prev : [...prev, currentExercise.id]
      );
      onAnswerEvaluated?.(currentExercise, unitId, isCorrect);
    }

    if (isCorrect) {
      setCheckedStatus('correct');
      if (!isSecondTry) {
        setCorrectCount((c) => c + 1);
        setCorrectExerciseIds((prev) =>
          prev.includes(currentExercise.id) ? prev : [...prev, currentExercise.id]
        );
      } else {
        setIsSecondAttemptSuccess(true);
      }
      audioEngine.playCorrectChime();
      if (currentExercise.type === 'chord_build' && selectedChordMidis.length > 0) {
        audioEngine.playChord(selectedChordMidis, 1.0, 35);
      }
    } else {
      setCheckedStatus('incorrect');
      audioEngine.playIncorrectTone();
      if (!isSecondTry) {
        onRecordMistake(currentExercise);
        if (mode === 'curriculum') {
          const remaining = onLoseHeart();
          if (remaining <= 0) {
            setOutOfHearts(true);
          }
        }
      }
    }
  };

  const handleTryAnotherAttempt = () => {
    if (!currentExercise || outOfHearts) return;
    setSecondChanceUsedIds((prev) =>
      prev.includes(currentExercise.id) ? prev : [...prev, currentExercise.id]
    );
    resetInputs();
  };

  const handleRetryLesson = () => {
    if (mode === 'curriculum' && progress.hearts <= 0) {
      onStartRefillFromOutOfHearts();
      return;
    }
    audioEngine.stopAll();
    sessionIdRef.current = makeSessionId(node.id, mode);
    sessionStartMsRef.current = Date.now();
    submittedRef.current = false;

    setStepIdx(0);
    resetInputs();
    setSecondChanceUsedIds([]);
    setCorrectCount(0);
    setAnsweredExerciseIds([]);
    setCorrectExerciseIds([]);
    setOutOfHearts(false);
    setSummary(null);
  };

  const handleAdvance = () => {
    audioEngine.stopScheduledPlayback();
    if (stepIdx + 1 < totalSteps) {
      setStepIdx((s) => s + 1);
      resetInputs();
      return;
    }

    if (submittedRef.current) return;
    submittedRef.current = true;

    const totalQ = activeExercises.length;
    const { xpEarned } = calculateSessionXpAndPass(
      node,
      correctCount,
      totalQ,
      mode === 'refill',
      mode,
      { alreadyCompleted: progress.completedNodeIds.includes(node.id) }
    );

    const conceptIds = Array.from(
      new Set(
        activeExercises.map((ex) => {
          const uId = exerciseLookup[ex.id]?.unitId ?? node.unitId;
          return mapExerciseToMasteryConcept(ex, uId);
        })
      )
    );

    const durationSeconds = Math.max(
      15,
      Math.round((Date.now() - sessionStartMsRef.current) / 1000)
    );

    const outcome = onCompleteSession({
      sessionId: sessionIdRef.current,
      nodeId: node.id,
      correctCount,
      totalCount: totalQ,
      xpEarned,
      isRefillMode: mode === 'refill',
      mode,
      completedExerciseIds: answeredExerciseIds,
      correctExerciseIds,
      durationSeconds,
      conceptIds,
    });

    if (outcome.passed) {
      audioEngine.playLevelUpFlourish();
    }

    setSummary(outcome);
  };

  const playFeedbackDemo = (fb: RichExerciseFeedback) => {
    if (!fb.demoMidis || fb.demoMidis.length === 0) return;
    if (fb.demoKind === 'chord') {
      audioEngine.playChord(fb.demoMidis, 1.25, 45, true);
    } else if (fb.demoKind === 'sequence') {
      audioEngine.playSequence(fb.demoMidis, 340, 0.65);
    } else {
      audioEngine.playNote(fb.demoMidis[0], 1.0, 0.72);
    }
  };

  const progressPct = summary
    ? 100
    : Math.round(((stepIdx + (checkedStatus !== 'idle' ? 0.75 : 0.15)) / Math.max(1, totalSteps)) * 100);

  const sessionConceptsSummary = useMemo(() => {
    const tags = Array.from(new Set(activeExercises.map((e) => e.conceptTag)));
    return tags.slice(0, 5);
  }, [activeExercises]);

  if (summary) {
    const totalQ = activeExercises.length;
    const accuracyPct = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 0;

    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto max-w-2xl py-6 sm:py-8"
      >
        <div className="theme-surface rounded-2xl border p-6 sm:p-9 text-center space-y-6">
          <motion.div
            initial={{ scale: 0.72, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 20, delay: 0.06 }}
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border ${
              summary.unitJustCompletedNumber
                ? 'border-[var(--semantic-warn)]/50 bg-[var(--semantic-warn-soft)]'
                : summary.passed
                ? 'border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]'
                : 'border-[var(--semantic-warn)]/40 bg-[var(--bg-elevated)]'
            }`}
          >
            {summary.unitJustCompletedNumber ? (
              <Trophy className="h-8 w-8 text-[var(--semantic-warn)]" aria-hidden="true" />
            ) : summary.passed ? (
              <Award className="h-8 w-8 text-[var(--accent-primary)]" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-8 w-8 text-[var(--semantic-warn)]" aria-hidden="true" />
            )}
          </motion.div>

          <div className="space-y-2">
            <p className="text-xs font-mono-num text-[var(--text-muted)]">
              {mode === 'refill'
                ? 'Practice Refill Results'
                : mode === 'daily_mix'
                ? 'Daily Mix Complete'
                : mode === 'srs_review'
                ? 'Spaced Repetition Complete'
                : node.kind === 'lesson'
                ? summary.passed
                  ? 'Lesson Passed'
                  : 'Lesson Needs Review'
                : 'Check-In Results'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {summary.unitJustCompletedNumber
                ? `Unit ${summary.unitJustCompletedNumber} Complete!`
                : mode === 'refill'
                ? (summary.heartsRestored ?? 0) > 0
                  ? 'Hearts restored'
                  : 'Keep practicing to refill'
                : mode === 'daily_mix'
                ? 'Daily Mix complete!'
                : mode === 'srs_review'
                ? 'Review session complete'
                : node.kind === 'lesson'
                ? summary.passed
                  ? 'Lesson completed!'
                  : 'Keep practicing!'
                : summary.passed
                ? 'Strong work'
                : 'Quick review scheduled'}
            </h2>
            <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-md mx-auto">
              {summary.unitJustCompletedTitle
                ? `You mastered "${summary.unitJustCompletedTitle}" and unlocked the next chapter.`
                : mode === 'curriculum' && node.kind === 'lesson' && summary.passed
                ? `Great work on "${node.title}".`
                : summary.message}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
            <div className="theme-subtle rounded-xl border p-4">
              <p className="text-xs text-[var(--text-muted)]">First-Try Accuracy</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[var(--text-primary)]">
                {correctCount}/{totalQ}
                <span className="ml-1.5 text-sm font-medium text-[var(--text-muted)]">
                  ({accuracyPct}%)
                </span>
              </p>
              {summary.isPerfectScore ? (
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--semantic-success)]">
                  Perfect 100%
                </p>
              ) : summary.isNewPersonalBest ? (
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--accent-primary)]">
                  Personal best
                </p>
              ) : null}
            </div>
            <div className="theme-subtle rounded-xl border p-4">
              <p className="text-xs text-[var(--text-muted)]">XP Earned</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[var(--accent-primary)]">
                +{animatedXp} XP
              </p>
              {mode === 'curriculum' && node.kind === 'lesson' && !summary.passed && (
                <p className="mt-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                  of {node.xpReward} XP max
                </p>
              )}
            </div>
          </div>

          {summary.unlockedNodeTitle && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.08 }}
              className="rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-4 py-3 flex items-center justify-center gap-2.5 max-w-md mx-auto"
            >
              <Sparkles className="h-4 w-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <p className="text-sm text-[var(--text-primary)]">
                Unlocked next:{' '}
                <strong className="text-[var(--accent-primary)]">{summary.unlockedNodeTitle}</strong>
              </p>
            </motion.div>
          )}

          {sessionConceptsSummary.length > 0 && (
            <div className="theme-subtle rounded-xl border p-4 text-left max-w-md mx-auto space-y-2">
              <p className="text-xs font-semibold text-[var(--text-muted)]">Concepts practiced</p>
              <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                {sessionConceptsSummary.map((tag) => (
                  <li key={tag} className="flex items-center gap-2">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[var(--semantic-success)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{tag}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summary.streakJustLit && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.25, delay: 0.12 }}
              className="rounded-xl border border-[var(--semantic-warn)]/40 bg-[var(--semantic-warn-soft)] px-4 py-3 flex items-center justify-center gap-3 max-w-sm mx-auto"
            >
              <StreakFlame lit justLit size="md" />
              <div className="text-left">
                <p className="font-display text-sm font-bold text-[var(--semantic-warn)]">
                  {summary.newStreakDays === 1 ? 'Streak started!' : 'Streak extended!'}
                </p>
                <p className="font-mono-num text-xs text-[var(--text-primary)]">
                  {summary.newStreakDays} {summary.newStreakDays === 1 ? 'day' : 'days'} active
                </p>
              </div>
            </motion.div>
          )}

          {summary.newlyEarnedBadgeIds.length > 0 && (
            <div className="rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary-soft)] p-4 text-left max-w-md mx-auto space-y-1.5">
              <p className="text-xs font-semibold text-[var(--accent-secondary)]">
                {summary.newlyEarnedBadgeIds.length === 1 ? 'Milestone Unlocked' : 'Milestones Unlocked'}
              </p>
              {summary.newlyEarnedBadgeIds.map((bId) => {
                const badge = BADGES.find((b) => b.id === bId);
                if (!badge) return null;
                return (
                  <p key={bId} className="text-sm font-medium text-[var(--text-primary)]">
                    {badge.title} —{' '}
                    <span className="text-[var(--text-secondary)] font-normal">{badge.description}</span>
                  </p>
                );
              })}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {((mode === 'curriculum' && node.kind === 'lesson' && !summary.passed) ||
              (mode === 'refill' && !summary.passed)) ? (
              <>
                <button
                  type="button"
                  onClick={handleRetryLesson}
                  className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-6 py-3 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {mode === 'curriculum' && progress.hearts <= 0
                      ? 'Refill hearts to retry'
                      : 'Retry drill'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.stopAll();
                    onExit();
                  }}
                  className="tactile-btn theme-elevated inline-flex items-center gap-2 rounded-xl border px-6 py-3 min-h-[44px] text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  <span>Return to Roadmap</span>
                </button>
              </>
            ) : mode === 'curriculum' && summary.passed && onOpenNextNode ? (
              <>
                <button
                  type="button"
                  onClick={onOpenNextNode}
                  className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-7 py-3 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
                >
                  <span>Continue to next lesson</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.stopAll();
                    onExit();
                  }}
                  className="tactile-btn theme-elevated inline-flex items-center gap-2 rounded-xl border px-6 py-3 min-h-[44px] text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                >
                  <span>Return to Roadmap</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  audioEngine.stopAll();
                  onExit();
                }}
                className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-7 py-3 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
              >
                <span>Back to Dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  const headerTitle =
    mode === 'refill'
      ? 'Heart Refill Practice'
      : mode === 'daily_mix'
      ? `Daily Mix · ${currentDailyMixMeta?.stageLabel ?? `Warmup: ${node.title}`}`
      : mode === 'srs_review'
      ? 'Spaced Repetition Review'
      : node.title;

  return (
    <div className="mx-auto max-w-3xl pb-10 space-y-6">
      {/* Lesson Top Bar */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => {
            audioEngine.stopAll();
            onExit();
          }}
          aria-label="Exit session"
          className="tactile-btn theme-surface flex h-11 w-11 items-center justify-center rounded-xl border text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex-1">
          <AnimatedProgressBar
            percent={progressPct}
            heightClass="h-3"
            colorClass="bg-[var(--accent-primary)]"
            trackClass="bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
          />
        </div>

        <motion.div
          key={progress.hearts}
          initial={{ scale: 1.15 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 450, damping: 22 }}
          className="theme-surface flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono-num text-sm font-bold text-[var(--text-primary)] shrink-0"
          aria-label={`${progress.hearts} of 5 hearts remaining`}
        >
          <Heart className="h-4 w-4 text-[var(--semantic-danger)] fill-[var(--semantic-danger)]" aria-hidden="true" />
          <span>{progress.hearts}</span>
        </motion.div>
      </div>

      {/* Header Label */}
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>{headerTitle}</span>
        <span className="font-mono-num">
          Step {stepIdx + 1} / {Math.max(1, totalSteps)}
        </span>
      </div>

      {/* Main Stage: Concept Card OR Interactive Exercise */}
      <AnimatePresence mode="wait">
        {inConceptPhase && currentConcept ? (
          <motion.div
            key={`concept-${currentConcept.id}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="theme-surface rounded-2xl border p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[var(--accent-primary)]">
                {mode === 'daily_mix' ? 'Daily Mix Primer' : 'Concept'}
              </p>
              <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                {currentConcept.title}
              </h2>
              <p className="text-base text-[var(--text-secondary)] leading-relaxed">
                <TheoryGlossaryText text={currentConcept.body} />
              </p>
            </div>

            {currentConcept.visual?.kind === 'piano' && (
              <div className="space-y-3">
                {currentConcept.visual.audioPrompt && (
                  <button
                    type="button"
                    onClick={() => audioEngine.playAudioPrompt(currentConcept.visual!.audioPrompt!)}
                    className="tactile-btn theme-elevated inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                  >
                    <Volume2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>Play example</span>
                  </button>
                )}
                <InteractivePiano
                  highlightedMidis={currentConcept.visual.highlightedMidis}
                  showLabels={currentConcept.visual.showLabels ?? settings.showPianoLabels}
                  pianoTheme={settings.pianoTheme}
                  compact
                />
              </div>
            )}

            {currentConcept.visual?.kind === 'staff' && (
              <MusicStaffSVG
                clef={currentConcept.visual.clef ?? 'treble'}
                notes={currentConcept.visual.staffNotes ?? []}
                showNoteNames
              />
            )}

            {currentConcept.visual?.kind === 'rhythm' && (
              <RhythmVisualizer
                timeSignature={currentConcept.visual.rhythmTimeSig ?? [4, 4]}
                beats={currentConcept.visual.rhythmBeats ?? []}
              />
            )}

            {currentConcept.visual?.kind === 'circle_of_fifths' && (
              <CircleOfFifthsSVG initialRoot={currentConcept.visual.circleHighlightRoot ?? 'C'} />
            )}

            <div className="theme-subtle rounded-xl border px-4 py-3 text-sm text-[var(--text-primary)]">
              <span className="font-semibold text-[var(--accent-primary)]">Key point: </span>
              {currentConcept.takeaway}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleAdvance}
                className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-6 py-3 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        ) : currentExercise ? (
          <motion.div
            key={`exercise-${currentExercise.id}-${exerciseIdx}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="theme-surface rounded-2xl border p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--accent-secondary)]">
                {currentExercise.conceptTag}
                {secondChanceUsedIds.includes(currentExercise.id) && checkedStatus === 'idle'
                  ? ' · Practice retry (unscored)'
                  : ''}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
                {currentExercise.prompt}
              </h2>
              {currentExercise.subtitle && (
                <p className="text-sm text-[var(--text-muted)]">
                  <TheoryGlossaryText text={currentExercise.subtitle} />
                </p>
              )}
            </div>

            {currentExercise.audioPrompt && currentExercise.type !== 'rhythm_count' && (
              <div>
                <button
                  type="button"
                  onClick={() => audioEngine.playAudioPrompt(currentExercise.audioPrompt!)}
                  className="tactile-btn theme-elevated inline-flex items-center gap-2 rounded-xl border border-[var(--accent-primary)]/35 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                >
                  <Volume2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Listen</span>
                </button>
              </div>
            )}

            {currentExercise.type === 'predict_next' && currentExercise.patternStaffNotes && (
              <MusicStaffSVG
                clef={currentExercise.staffClef ?? 'treble'}
                notes={currentExercise.patternStaffNotes}
                showNoteNames
              />
            )}

            {(currentExercise.type === 'multiple_choice' ||
              currentExercise.type === 'interval_match' ||
              currentExercise.type === 'predict_next') &&
              currentExercise.options && (
                <div className="grid gap-3">
                  {currentExercise.options.map((opt, idx) => {
                    const isSelected = selectedOptionId === opt.id;
                    const isRightOption =
                      checkedStatus !== 'idle' && opt.id === currentExercise.correctOptionId;
                    const isWrongSelected =
                      checkedStatus === 'incorrect' && isSelected && opt.id !== currentExercise.correctOptionId;

                    let style =
                      'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/60';
                    if (isRightOption) {
                      style = 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)] text-[var(--text-primary)]';
                    } else if (isWrongSelected) {
                      style = 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]';
                    } else if (isSelected) {
                      style = 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]';
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={checkedStatus !== 'idle'}
                        onClick={() => setSelectedOptionId(opt.id)}
                        className={`tactile-btn w-full text-left rounded-xl border px-4 py-3.5 min-h-[48px] flex items-center gap-3.5 transition-colors ${style}`}
                      >
                        <span className="font-mono-num text-xs font-bold text-[var(--text-muted)] w-5 shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-sm sm:text-base font-medium">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

            {currentExercise.type === 'rhythm_count' && (
              <div className="space-y-4">
                {currentExercise.rhythmBars && (
                  <RhythmVisualizer
                    timeSignature={currentExercise.rhythmBars.timeSignature}
                    beats={currentExercise.rhythmBars.beats}
                    bpm={currentExercise.audioPrompt?.bpm ?? 96}
                  />
                )}
                <div className="grid gap-2.5">
                  {currentExercise.options?.map((opt, idx) => {
                    const isSelected = selectedOptionId === opt.id;
                    const isRight =
                      checkedStatus !== 'idle' && opt.id === currentExercise.correctOptionId;
                    const isWrong =
                      checkedStatus === 'incorrect' && isSelected && opt.id !== currentExercise.correctOptionId;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={checkedStatus !== 'idle'}
                        onClick={() => setSelectedOptionId(opt.id)}
                        className={`tactile-btn w-full text-left rounded-xl border px-4 py-3 min-h-[46px] flex items-center gap-3 transition-colors ${
                          isRight
                            ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)]'
                            : isWrong
                            ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)]'
                            : isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-primary)]/60'
                        }`}
                      >
                        <span className="font-mono-num text-xs font-bold text-[var(--text-muted)]">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-medium text-[var(--text-primary)]">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {currentExercise.type === 'staff_note' && currentExercise.targetStaffNote && (
              currentExercise.staffMode === 'pick_on_staff' ? (
                <div className="space-y-3">
                  <MusicStaffSVG
                    clef={currentExercise.staffClef ?? 'treble'}
                    notes={[]}
                    interactivePick
                    selectedMidi={selectedStaffMidi}
                    correctMidi={
                      checkedStatus !== 'idle' ? currentExercise.targetStaffNote.midi : null
                    }
                    wrongMidi={
                      checkedStatus === 'incorrect' &&
                      selectedStaffMidi !== currentExercise.targetStaffNote.midi
                        ? selectedStaffMidi
                        : null
                    }
                    showNoteNames={checkedStatus !== 'idle'}
                    disabled={checkedStatus !== 'idle'}
                    onPickNote={(picked) => {
                      if (checkedStatus !== 'idle') return;
                      setSelectedStaffMidi(picked.midi);
                    }}
                  />
                  <p className="text-xs font-mono-num text-[var(--text-muted)]">
                    Placed note:{' '}
                    <span className="text-[var(--text-primary)] font-semibold">
                      {selectedStaffMidi !== null ? midiToNoteName(selectedStaffMidi) : 'Click a staff line or space'}
                    </span>
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <MusicStaffSVG
                    clef={currentExercise.staffClef ?? 'treble'}
                    notes={[currentExercise.targetStaffNote]}
                    showNoteNames={checkedStatus !== 'idle'}
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(currentExercise.staffChoiceOptions ?? ['C', 'D', 'E', 'F']).map((letter) => {
                      const targetLetter = midiToPitchClass(currentExercise.targetStaffNote!.midi).replace('#', '');
                      const isSelected = selectedStaffLetter === letter;
                      const isRight = checkedStatus !== 'idle' && letter === targetLetter;
                      const isWrong = checkedStatus === 'incorrect' && isSelected && letter !== targetLetter;

                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={checkedStatus !== 'idle'}
                          onClick={() => setSelectedStaffLetter(letter)}
                          className={`tactile-btn rounded-xl border py-3.5 min-h-[48px] font-display text-lg font-bold transition-colors ${
                            isRight
                              ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                              : isWrong
                              ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]'
                              : isSelected
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/60'
                          }`}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )
            )}

            {currentExercise.type === 'sequence_order' && currentExercise.sequenceItems && (
              <div className="space-y-4">
                <div className="theme-subtle rounded-xl border p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span>Your order ({selectedSequenceIds.length}/{currentExercise.sequenceItems.length})</span>
                    {selectedSequenceIds.length > 0 && checkedStatus === 'idle' && (
                      <button
                        type="button"
                        onClick={() => setSelectedSequenceIds([])}
                        className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                      >
                        Reset order
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 min-h-[44px] items-center">
                    {selectedSequenceIds.length === 0 ? (
                      <span className="text-xs text-[var(--text-muted)]">
                        Tap the items below in order from first to last.
                      </span>
                    ) : (
                      selectedSequenceIds.map((id, idx) => {
                        const item = currentExercise.sequenceItems?.find((it) => it.id === id);
                        const isRightSlot =
                          checkedStatus !== 'idle' && currentExercise.correctSequenceOrder?.[idx] === id;
                        const isWrongSlot =
                          checkedStatus === 'incorrect' &&
                          currentExercise.correctSequenceOrder?.[idx] !== id;
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={checkedStatus !== 'idle'}
                            onClick={() =>
                              setSelectedSequenceIds((prev) => prev.filter((x) => x !== id))
                            }
                            className={`tactile-btn inline-flex items-center gap-2 rounded-lg border px-3 py-2 min-h-[40px] text-xs font-semibold ${
                              isRightSlot
                                ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                                : isWrongSlot
                                ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]'
                                : 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="font-mono-num text-[var(--accent-primary)]">{idx + 1}.</span>
                            <span>{item?.label ?? id}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  {currentExercise.sequenceItems.map((item) => {
                    const alreadyUsed = selectedSequenceIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={checkedStatus !== 'idle' || alreadyUsed}
                        onClick={() => {
                          if (typeof item.midi === 'number') {
                            audioEngine.playNote(item.midi, 0.7, 0.7);
                          }
                          setSelectedSequenceIds((prev) => [...prev, item.id]);
                        }}
                        className={`tactile-btn rounded-xl border px-4 py-2.5 min-h-[44px] text-sm font-medium transition-colors ${
                          alreadyUsed
                            ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 text-[var(--text-muted)] opacity-45 cursor-not-allowed'
                            : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {currentExercise.type === 'piano_key' && (
              <div className="space-y-3">
                <InteractivePiano
                  showLabels={currentExercise.showKeyboardLabels ?? false}
                  pianoTheme={settings.pianoTheme}
                  selectedMidis={selectedPianoMidi !== null && checkedStatus === 'idle' ? [selectedPianoMidi] : []}
                  correctMidis={
                    checkedStatus !== 'idle' && currentExercise.targetMidi !== undefined
                      ? [currentExercise.targetMidi]
                      : []
                  }
                  wrongMidis={
                    checkedStatus === 'incorrect' && selectedPianoMidi !== null
                      ? [selectedPianoMidi]
                      : []
                  }
                  disabled={checkedStatus !== 'idle'}
                  onKeyPress={(key) => {
                    if (checkedStatus !== 'idle') return;
                    setSelectedPianoMidi(key.midi);
                  }}
                />
                <p className="text-xs font-mono-num text-[var(--text-muted)]">
                  Selected key:{' '}
                  <span className="text-[var(--text-primary)] font-semibold">
                    {selectedPianoMidi !== null ? midiToNoteName(selectedPianoMidi) : 'None yet'}
                  </span>
                </p>
              </div>
            )}

            {currentExercise.type === 'chord_build' && (
              <div className="space-y-3">
                <InteractivePiano
                  showLabels={currentExercise.showKeyboardLabels ?? true}
                  pianoTheme={settings.pianoTheme}
                  selectedMidis={checkedStatus === 'idle' ? selectedChordMidis : []}
                  correctMidis={
                    checkedStatus !== 'idle' ? currentExercise.targetChordMidis ?? [] : []
                  }
                  wrongMidis={
                    checkedStatus === 'incorrect'
                      ? selectedChordMidis.filter(
                          (m) =>
                            !(currentExercise.targetChordMidis ?? []).some(
                              (t) => ((t % 12) + 12) % 12 === ((m % 12) + 12) % 12
                            )
                        )
                      : []
                  }
                  disabled={checkedStatus !== 'idle'}
                  onKeyPress={(key) => {
                    if (checkedStatus !== 'idle') return;
                    setSelectedChordMidis((prev) =>
                      prev.includes(key.midi)
                        ? prev.filter((m) => m !== key.midi)
                        : [...prev, key.midi].sort((a, b) => a - b)
                    );
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-mono-num text-[var(--text-muted)]">
                    Notes selected:{' '}
                    <span className="text-[var(--text-primary)] font-semibold">
                      {selectedChordMidis.length > 0
                        ? selectedChordMidis.map((m) => midiToPitchClass(m)).join(' · ')
                        : 'Tap keys to stack your chord'}
                    </span>
                  </p>
                  {selectedChordMidis.length > 0 && checkedStatus === 'idle' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => audioEngine.playChord(selectedChordMidis, 1.0, 35, true)}
                        className="text-xs font-medium text-[var(--accent-primary)] hover:underline py-1 px-2"
                      >
                        Hear chord
                      </button>
                      <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedChordMidis([])}
                        className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] py-1 px-2"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Feedback & Action Footer */}
            {checkedStatus === 'idle' ? (
              <div className="pt-3 flex justify-end">
                <button
                  type="button"
                  disabled={!canCheckExercise()}
                  onClick={handleCheck}
                  className="tactile-btn theme-cta rounded-xl px-6 py-3 min-h-[44px] text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  Check answer
                </button>
              </div>
            ) : checkedStatus === 'correct' ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-xl border border-[var(--semantic-success)]/45 bg-[var(--semantic-success-soft)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[var(--semantic-success)] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                      {isSecondAttemptSuccess
                        ? 'Nice adjustment — you nailed it!'
                        : feedbackDetail?.headline ?? 'Correct'}
                    </p>
                    {feedbackDetail?.whyRight ? (
                      <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{feedbackDetail.whyRight}</p>
                    ) : (
                      <p className="mt-0.5 text-xs text-[var(--semantic-success)] font-medium">
                        {isSecondAttemptSuccess
                          ? 'Second-try practice builds lasting recall.'
                          : 'Keep that momentum going.'}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAdvance}
                  className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--semantic-success)] px-5 py-2.5 min-h-[44px] text-sm font-bold text-white whitespace-nowrap shrink-0"
                >
                  <span>{stepIdx + 1 < totalSteps ? 'Next' : 'Finish'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-xl border border-[var(--semantic-danger)]/45 bg-[var(--semantic-danger-soft)] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <XCircle className="h-5 w-5 text-[var(--semantic-danger)] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-display text-base font-bold text-[var(--text-primary)]">
                        {feedbackDetail?.headline ?? 'Let’s unpack that'}
                      </p>
                      <p className="mt-1 text-sm text-[var(--text-primary)]">
                        <span className="text-[var(--text-muted)]">Target answer: </span>
                        <strong className="text-[var(--semantic-success)]">
                          {feedbackDetail?.correctAnswerLabel}
                        </strong>
                        {typeof feedbackDetail?.semitoneDistance === 'number' && (
                          <span className="ml-2 font-mono-num text-xs text-[var(--text-muted)]">
                            · {feedbackDetail.semitoneDistance} semitone
                            {feedbackDetail.semitoneDistance === 1 ? '' : 's'}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {feedbackDetail?.demoMidis && feedbackDetail.demoMidis.length > 0 && (
                    <button
                      type="button"
                      onClick={() => playFeedbackDemo(feedbackDetail)}
                      className="tactile-btn theme-surface inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 px-3 py-2 min-h-[40px] text-xs font-semibold text-[var(--accent-primary)] hover:border-[var(--accent-primary)] whitespace-nowrap"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hear right answer</span>
                    </button>
                  )}
                </div>

                {feedbackDetail && (
                  <div className="space-y-3 text-sm">
                    {feedbackDetail.whyWrong && (
                      <div className="theme-surface rounded-lg border border-[var(--semantic-danger)]/30 px-3.5 py-2.5 text-[var(--text-primary)]">
                        <span className="font-semibold text-[var(--semantic-danger)]">Why that missed: </span>
                        {feedbackDetail.whyWrong}
                      </div>
                    )}

                    {feedbackDetail.noteBreakdown && feedbackDetail.noteBreakdown.length > 0 && (
                      <div className="theme-surface rounded-lg border px-3.5 py-2.5 text-xs text-[var(--text-secondary)] font-mono-num">
                        <span className="font-semibold text-[var(--text-primary)]">Note breakdown: </span>
                        {feedbackDetail.noteBreakdown.join(' · ')}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="theme-surface rounded-lg border p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-[var(--accent-primary)]">Concept</p>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          <TheoryGlossaryText text={feedbackDetail.conceptExplanation} />
                        </p>
                      </div>
                      <div className="theme-surface rounded-lg border p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-[var(--accent-secondary)]">Example</p>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {feedbackDetail.example}
                        </p>
                      </div>
                    </div>

                    {feedbackDetail.staffDemoNotes &&
                      feedbackDetail.staffDemoNotes.length > 0 &&
                      currentExercise.type !== 'staff_note' && (
                        <MusicStaffSVG
                          clef={feedbackDetail.staffClef ?? 'treble'}
                          notes={feedbackDetail.staffDemoNotes}
                          showNoteNames
                        />
                      )}

                    {feedbackDetail.demoMidis &&
                      feedbackDetail.demoMidis.length > 0 &&
                      currentExercise.type !== 'piano_key' &&
                      currentExercise.type !== 'chord_build' && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-[var(--text-muted)]">
                            See it on the keyboard (tap any key to hear):
                          </p>
                          <InteractivePiano
                            highlightedMidis={feedbackDetail.demoMidis}
                            pianoTheme={settings.pianoTheme}
                            showLabels
                            compact
                          />
                        </div>
                      )}

                    <div className="theme-surface rounded-lg border border-[var(--semantic-warn)]/35 px-3.5 py-2.5 flex items-start gap-2.5">
                      <Lightbulb className="h-4 w-4 text-[var(--semantic-warn)] shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-xs text-[var(--text-primary)]">
                        <strong className="text-[var(--semantic-warn)]">Remember this: </strong>
                        {feedbackDetail.takeaway}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  {!outOfHearts && !secondChanceUsedIds.includes(currentExercise.id) && (
                    <button
                      type="button"
                      onClick={handleTryAnotherAttempt}
                      className="tactile-btn theme-elevated inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Try another attempt</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAdvance}
                    className="tactile-btn theme-cta inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
                  >
                    <span>{stepIdx + 1 < totalSteps ? 'Got it — Next' : 'See results'}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </motion.div>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Out of Hearts Modal */}
      <AnimatePresence>
        {outOfHearts && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{ backgroundColor: 'var(--overlay-scrim)' }}
            className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hearts-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="theme-surface w-full max-w-md rounded-2xl border p-6 text-center space-y-5 shadow-2xl"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--semantic-danger-soft)] border border-[var(--semantic-danger)]/35">
                <Heart className="h-6 w-6 text-[var(--semantic-danger)]" aria-hidden="true" />
              </div>
              <div>
                <h3 id="hearts-modal-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
                  Out of hearts
                </h3>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  Run a quick 3-question practice drill to restore up to 2 hearts and keep going.
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onStartRefillFromOutOfHearts}
                  className="tactile-btn theme-cta w-full rounded-xl px-5 py-3 min-h-[44px] text-sm font-bold"
                >
                  Practice to refill (+2 hearts)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.stopAll();
                    onExit();
                  }}
                  className="tactile-btn theme-elevated w-full rounded-xl border px-5 py-2.5 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Return to roadmap
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
