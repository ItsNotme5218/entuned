import React, { useEffect, useMemo, useState } from 'react';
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
import { midiToNoteName, midiToPitchClass } from '../lib/musicTheory';
import { SessionCompletionOutcome, calculateSessionXpAndPass } from '../lib/storage';
import {
  AppSettings,
  DailyMixItem,
  Exercise,
  LessonNode,
  LearnerProgress,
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
  onLoseHeart: () => number; // returns updated hearts
  onStartRefillFromOutOfHearts: () => void;
  onCompleteSession: (result: {
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    isRefillMode: boolean;
    mode?: SessionMode;
    completedExerciseIds?: string[];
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
      // Ease out cubic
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
  const [selectedPianoMidi, setSelectedPianoMidi] = useState<number | null>(null);
  const [selectedChordMidis, setSelectedChordMidis] = useState<number[]>([]);
  const [checkedStatus, setCheckedStatus] = useState<'idle' | 'correct' | 'incorrect'>('idle');
  const [feedbackDetail, setFeedbackDetail] = useState<RichExerciseFeedback | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredExerciseIds, setAnsweredExerciseIds] = useState<string[]>([]);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const [summary, setSummary] = useState<Omit<SessionCompletionOutcome, 'nextProgress'> | null>(null);

  // Reset local step state when switching node/mode
  useEffect(() => {
    setStepIdx(0);
    setSelectedOptionId(null);
    setSelectedStaffLetter(null);
    setSelectedPianoMidi(null);
    setSelectedChordMidis([]);
    setCheckedStatus('idle');
    setFeedbackDetail(null);
    setCorrectCount(0);
    setAnsweredExerciseIds([]);
    setOutOfHearts(false);
    setSummary(null);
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
    setSelectedPianoMidi(null);
    setSelectedChordMidis([]);
    setCheckedStatus('idle');
    setFeedbackDetail(null);
  };

  const canCheckExercise = (): boolean => {
    if (!currentExercise) return false;
    if (
      currentExercise.type === 'multiple_choice' ||
      currentExercise.type === 'interval_match' ||
      currentExercise.type === 'rhythm_count'
    ) {
      return selectedOptionId !== null;
    }
    if (currentExercise.type === 'staff_note') {
      return selectedStaffLetter !== null;
    }
    if (currentExercise.type === 'piano_key') {
      return selectedPianoMidi !== null;
    }
    if (currentExercise.type === 'chord_build') {
      return selectedChordMidis.length > 0;
    }
    return false;
  };

  const evaluateExercise = (): boolean => {
    if (!currentExercise) return false;
    if (
      currentExercise.type === 'multiple_choice' ||
      currentExercise.type === 'interval_match' ||
      currentExercise.type === 'rhythm_count'
    ) {
      return selectedOptionId === currentExercise.correctOptionId;
    }
    if (currentExercise.type === 'staff_note' && currentExercise.targetStaffNote) {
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
    return false;
  };

  const handleCheck = () => {
    if (!currentExercise) return;
    const isCorrect = evaluateExercise();
    const unitId = exerciseLookup[currentExercise.id]?.unitId ?? node.unitId;

    const rich = buildRichExerciseFeedback(
      currentExercise,
      {
        selectedOptionId,
        selectedStaffLetter,
        selectedPianoMidi,
        selectedChordMidis,
      },
      isCorrect,
      unitId,
      exerciseIdx
    );
    setFeedbackDetail(rich);
    setAnsweredExerciseIds((prev) =>
      prev.includes(currentExercise.id) ? prev : [...prev, currentExercise.id]
    );

    onAnswerEvaluated?.(currentExercise, unitId, isCorrect);

    if (isCorrect) {
      setCheckedStatus('correct');
      setCorrectCount((c) => c + 1);
      audioEngine.playCorrectChime();
      if (currentExercise.type === 'chord_build' && selectedChordMidis.length > 0) {
        audioEngine.playChord(selectedChordMidis, 1.0, 35);
      }
    } else {
      setCheckedStatus('incorrect');
      audioEngine.playIncorrectTone();
      onRecordMistake(currentExercise);
      if (mode === 'curriculum') {
        const remaining = onLoseHeart();
        if (remaining <= 0) {
          setOutOfHearts(true);
        }
      }
    }
  };

  const handleRetryLesson = () => {
    if (mode === 'curriculum' && progress.hearts <= 0) {
      onStartRefillFromOutOfHearts();
      return;
    }
    setStepIdx(0);
    setSelectedOptionId(null);
    setSelectedStaffLetter(null);
    setSelectedPianoMidi(null);
    setSelectedChordMidis([]);
    setCheckedStatus('idle');
    setFeedbackDetail(null);
    setCorrectCount(0);
    setAnsweredExerciseIds([]);
    setOutOfHearts(false);
    setSummary(null);
  };

  const handleAdvance = () => {
    if (stepIdx + 1 < totalSteps) {
      setStepIdx((s) => s + 1);
      resetInputs();
      return;
    }

    const totalQ = activeExercises.length;
    const { xpEarned } = calculateSessionXpAndPass(
      node,
      correctCount,
      totalQ,
      mode === 'refill',
      mode
    );

    const outcome = onCompleteSession({
      nodeId: node.id,
      correctCount,
      totalCount: totalQ,
      xpEarned,
      isRefillMode: mode === 'refill',
      mode,
      completedExerciseIds: answeredExerciseIds,
    });

    if (outcome.passed) {
      audioEngine.playLevelUpFlourish();
    }

    setSummary(outcome);
  };

  const playFeedbackDemo = (fb: RichExerciseFeedback) => {
    if (!fb.demoMidis || fb.demoMidis.length === 0) return;
    if (fb.demoKind === 'chord') {
      audioEngine.playChord(fb.demoMidis, 1.25, 45);
    } else if (fb.demoKind === 'sequence') {
      audioEngine.playSequence(fb.demoMidis, 340, 0.65);
    } else {
      audioEngine.playNote(fb.demoMidis[0], 1.0, 0.36);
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
        <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 sm:p-9 text-center space-y-6">
          {/* Icon / Unit Trophy Celebration */}
          <motion.div
            initial={{ scale: 0.72, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 360, damping: 20, delay: 0.06 }}
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border ${
              summary.unitJustCompletedNumber
                ? 'border-[#FBBF24]/50 bg-[#F59E0B]/15'
                : summary.passed
                ? 'border-[#22D3EE]/35 bg-[#172544]'
                : 'border-[#FBBF24]/35 bg-[#172544]'
            }`}
          >
            {summary.unitJustCompletedNumber ? (
              <Trophy className="h-8 w-8 text-[#FBBF24]" aria-hidden="true" />
            ) : summary.passed ? (
              <Award className="h-8 w-8 text-[#22D3EE]" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-8 w-8 text-[#FBBF24]" aria-hidden="true" />
            )}
          </motion.div>

          <div className="space-y-2">
            <p className="text-xs font-mono-num text-[#8FA3C4]">
              {mode === 'refill'
                ? 'Practice Refill Complete'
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
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE]">
              {summary.unitJustCompletedNumber
                ? `Unit ${summary.unitJustCompletedNumber} Complete!`
                : mode === 'refill'
                ? 'Hearts refilled'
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
            <p className="text-sm sm:text-base text-[#C5D1E4] max-w-md mx-auto">
              {summary.unitJustCompletedTitle
                ? `You mastered "${summary.unitJustCompletedTitle}" and unlocked the next chapter.`
                : mode === 'refill'
                ? 'You completed the practice drill and restored +2 hearts.'
                : mode === 'curriculum' && node.kind === 'lesson' && summary.passed
                ? `Great work on "${node.title}".`
                : summary.message}
            </p>
          </div>

          {/* Core Stats with Animated XP Counter */}
          <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
            <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
              <p className="text-xs text-[#8FA3C4]">Accuracy</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[#FAF6EE]">
                {correctCount}/{totalQ}
                <span className="ml-1.5 text-sm font-medium text-[#8FA3C4]">
                  ({accuracyPct}%)
                </span>
              </p>
              {summary.isPerfectScore ? (
                <p className="mt-0.5 text-[11px] font-semibold text-[#34D399]">Perfect 100%</p>
              ) : summary.isNewPersonalBest ? (
                <p className="mt-0.5 text-[11px] font-semibold text-[#22D3EE]">Personal best</p>
              ) : null}
            </div>
            <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
              <p className="text-xs text-[#8FA3C4]">XP Earned</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[#22D3EE]">
                +{animatedXp} XP
              </p>
              {mode === 'curriculum' && node.kind === 'lesson' && !summary.passed && (
                <p className="mt-0.5 font-mono-num text-[11px] text-[#8FA3C4]">
                  of {node.xpReward} XP max
                </p>
              )}
            </div>
          </div>

          {/* Unlocked Next Lesson Callout */}
          {summary.unlockedNodeTitle && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.08 }}
              className="rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-4 py-3 flex items-center justify-center gap-2.5 max-w-md mx-auto"
            >
              <Sparkles className="h-4 w-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
              <p className="text-sm text-[#FAF6EE]">
                Unlocked next: <strong className="text-[#22D3EE]">{summary.unlockedNodeTitle}</strong>
              </p>
            </motion.div>
          )}

          {/* Concepts Practiced Summary */}
          {sessionConceptsSummary.length > 0 && (
            <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4 text-left max-w-md mx-auto space-y-2">
              <p className="text-xs font-semibold text-[#8FA3C4]">Concepts practiced</p>
              <ul className="space-y-1 text-xs text-[#C5D1E4]">
                {sessionConceptsSummary.map((tag) => (
                  <li key={tag} className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
                    <span>{tag}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Streak Celebration */}
          {summary.streakJustLit && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.25, delay: 0.12 }}
              className="rounded-xl border border-[#FBBF24]/35 bg-[#F59E0B]/10 px-4 py-3 flex items-center justify-center gap-3 max-w-sm mx-auto"
            >
              <StreakFlame lit justLit size="md" />
              <div className="text-left">
                <p className="font-display text-sm font-bold text-[#FDE68A]">
                  {summary.newStreakDays === 1 ? 'Streak started!' : 'Streak extended!'}
                </p>
                <p className="font-mono-num text-xs text-[#FAF6EE]">
                  {summary.newStreakDays} {summary.newStreakDays === 1 ? 'day' : 'days'} active
                </p>
              </div>
            </motion.div>
          )}

          {/* Milestone Badges Unlocked */}
          {summary.newlyEarnedBadgeIds.length > 0 && (
            <div className="rounded-xl border border-[#A78BFA]/35 bg-[#A78BFA]/10 p-4 text-left max-w-md mx-auto space-y-1.5">
              <p className="text-xs font-semibold text-[#A78BFA]">
                {summary.newlyEarnedBadgeIds.length === 1 ? 'Milestone Unlocked' : 'Milestones Unlocked'}
              </p>
              {summary.newlyEarnedBadgeIds.map((bId) => {
                const badge = BADGES.find((b) => b.id === bId);
                if (!badge) return null;
                return (
                  <p key={bId} className="text-sm font-medium text-[#FAF6EE]">
                    {badge.title} — <span className="text-[#C5D1E4] font-normal">{badge.description}</span>
                  </p>
                );
              })}
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {mode === 'curriculum' && node.kind === 'lesson' && !summary.passed ? (
              <>
                <button
                  type="button"
                  onClick={handleRetryLesson}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-6 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{progress.hearts <= 0 ? 'Refill hearts to retry' : 'Retry lesson'}</span>
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-6 py-3 min-h-[44px] text-sm font-semibold text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap shrink-0"
                >
                  <span>Return to Roadmap</span>
                </button>
              </>
            ) : mode === 'curriculum' && summary.passed && onOpenNextNode ? (
              <>
                <button
                  type="button"
                  onClick={onOpenNextNode}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-7 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
                >
                  <span>Continue to next lesson</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-6 py-3 min-h-[44px] text-sm font-semibold text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap shrink-0"
                >
                  <span>Return to Roadmap</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onExit}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-7 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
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
          onClick={onExit}
          aria-label="Exit session"
          className="tactile-btn flex h-11 w-11 items-center justify-center rounded-xl border border-[#FAF6EE]/12 bg-[#111B33] text-[#C5D1E4] hover:text-[#FAF6EE] shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex-1">
          <AnimatedProgressBar
            percent={progressPct}
            heightClass="h-3"
            trackClass="bg-[#111B33] border border-[#FAF6EE]/10"
          />
        </div>

        <motion.div
          key={progress.hearts}
          initial={{ scale: 1.15 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 450, damping: 22 }}
          className="flex items-center gap-1.5 rounded-xl border border-[#FAF6EE]/10 bg-[#111B33] px-3 py-2 font-mono-num text-sm font-bold text-[#FAF6EE] shrink-0"
          aria-label={`${progress.hearts} of 5 hearts remaining`}
        >
          <Heart className="h-4 w-4 text-[#FB7185] fill-[#FB7185]" aria-hidden="true" />
          <span>{progress.hearts}</span>
        </motion.div>
      </div>

      {/* Header Label */}
      <div className="flex items-center justify-between text-xs text-[#8FA3C4]">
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
            className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#22D3EE]">
                {mode === 'daily_mix' ? 'Daily Mix Primer' : 'Concept'}
              </p>
              <h2 className="font-display text-2xl font-bold text-[#FAF6EE]">
                {currentConcept.title}
              </h2>
              <p className="text-base text-[#C5D1E4] leading-relaxed">
                <TheoryGlossaryText text={currentConcept.body} />
              </p>
            </div>

            {/* Interactive Concept Visual */}
            {currentConcept.visual?.kind === 'piano' && (
              <div className="space-y-3">
                {currentConcept.visual.audioPrompt && (
                  <button
                    type="button"
                    onClick={() => audioEngine.playAudioPrompt(currentConcept.visual!.audioPrompt!)}
                    className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#FAF6EE] hover:border-[#22D3EE]/50"
                  >
                    <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                    <span>Play example</span>
                  </button>
                )}
                <InteractivePiano
                  highlightedMidis={currentConcept.visual.highlightedMidis}
                  showLabels={currentConcept.visual.showLabels ?? settings.showPianoLabels}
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

            <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] px-4 py-3 text-sm text-[#FAF6EE]">
              <span className="font-semibold text-[#22D3EE]">Key point: </span>
              {currentConcept.takeaway}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleAdvance}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-6 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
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
            className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 sm:p-8 space-y-6"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#A78BFA]">
                {currentExercise.conceptTag}
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FAF6EE]">
                {currentExercise.prompt}
              </h2>
              {currentExercise.subtitle && (
                <p className="text-sm text-[#8FA3C4]">
                  <TheoryGlossaryText text={currentExercise.subtitle} />
                </p>
              )}
            </div>

            {/* Optional Audio Prompt */}
            {currentExercise.audioPrompt && currentExercise.type !== 'rhythm_count' && (
              <div>
                <button
                  type="button"
                  onClick={() => audioEngine.playAudioPrompt(currentExercise.audioPrompt!)}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#22D3EE]/35 bg-[#172544] px-4 py-2.5 min-h-[44px] text-sm font-semibold text-[#FAF6EE] hover:border-[#22D3EE]"
                >
                  <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                  <span>Listen</span>
                </button>
              </div>
            )}

            {/* Exercise Type: Multiple Choice / Interval Match */}
            {(currentExercise.type === 'multiple_choice' ||
              currentExercise.type === 'interval_match') &&
              currentExercise.options && (
                <div className="grid gap-3">
                  {currentExercise.options.map((opt, idx) => {
                    const isSelected = selectedOptionId === opt.id;
                    const isRightOption =
                      checkedStatus !== 'idle' && opt.id === currentExercise.correctOptionId;
                    const isWrongSelected =
                      checkedStatus === 'incorrect' && isSelected && opt.id !== currentExercise.correctOptionId;

                    let style =
                      'border-[#FAF6EE]/12 bg-[#0D162B] text-[#FAF6EE] hover:border-[#22D3EE]/50';
                    if (isRightOption) {
                      style = 'border-[#34D399] bg-[#34D399]/15 text-[#FAF6EE]';
                    } else if (isWrongSelected) {
                      style = 'border-[#FB7185] bg-[#FB7185]/15 text-[#FAF6EE]';
                    } else if (isSelected) {
                      style = 'border-[#22D3EE] bg-[#172544] text-[#FAF6EE]';
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={checkedStatus !== 'idle'}
                        onClick={() => setSelectedOptionId(opt.id)}
                        className={`tactile-btn w-full text-left rounded-xl border px-4 py-3.5 min-h-[48px] flex items-center gap-3.5 transition-colors ${style}`}
                      >
                        <span className="font-mono-num text-xs font-bold text-[#8FA3C4] w-5 shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-sm sm:text-base font-medium">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

            {/* Exercise Type: Rhythm Count */}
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
                            ? 'border-[#34D399] bg-[#34D399]/15'
                            : isWrong
                            ? 'border-[#FB7185] bg-[#FB7185]/15'
                            : isSelected
                            ? 'border-[#22D3EE] bg-[#172544]'
                            : 'border-[#FAF6EE]/12 bg-[#0D162B] hover:border-[#22D3EE]/50'
                        }`}
                      >
                        <span className="font-mono-num text-xs font-bold text-[#8FA3C4]">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-medium text-[#FAF6EE]">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Exercise Type: Staff Note Identification */}
            {currentExercise.type === 'staff_note' && currentExercise.targetStaffNote && (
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
                            ? 'border-[#34D399] bg-[#34D399]/15 text-[#FAF6EE]'
                            : isWrong
                            ? 'border-[#FB7185] bg-[#FB7185]/15 text-[#FAF6EE]'
                            : isSelected
                            ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                            : 'border-[#FAF6EE]/12 bg-[#0D162B] text-[#FAF6EE] hover:border-[#22D3EE]/50'
                        }`}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Exercise Type: Tap Piano Key */}
            {currentExercise.type === 'piano_key' && (
              <div className="space-y-3">
                <InteractivePiano
                  showLabels={currentExercise.showKeyboardLabels ?? false}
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
                <p className="text-xs font-mono-num text-[#8FA3C4]">
                  Selected key:{' '}
                  <span className="text-[#FAF6EE] font-semibold">
                    {selectedPianoMidi !== null ? midiToNoteName(selectedPianoMidi) : 'None yet'}
                  </span>
                </p>
              </div>
            )}

            {/* Exercise Type: Construct / Spell a Chord */}
            {currentExercise.type === 'chord_build' && (
              <div className="space-y-3">
                <InteractivePiano
                  showLabels={currentExercise.showKeyboardLabels ?? true}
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
                  <p className="text-xs font-mono-num text-[#8FA3C4]">
                    Notes selected:{' '}
                    <span className="text-[#FAF6EE] font-semibold">
                      {selectedChordMidis.length > 0
                        ? selectedChordMidis.map((m) => midiToPitchClass(m)).join(' · ')
                        : 'Tap keys to stack your chord'}
                    </span>
                  </p>
                  {selectedChordMidis.length > 0 && checkedStatus === 'idle' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => audioEngine.playChord(selectedChordMidis, 1.0, 35)}
                        className="text-xs font-medium text-[#22D3EE] hover:underline py-1 px-2"
                      >
                        Hear chord
                      </button>
                      <span className="text-[#8FA3C4]" aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedChordMidis([])}
                        className="text-xs font-medium text-[#8FA3C4] hover:text-[#FAF6EE] py-1 px-2"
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
                  className="tactile-btn rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-6 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  Check answer
                </button>
              </div>
            ) : checkedStatus === 'correct' ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-xl border border-[#34D399]/40 bg-[#34D399]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-display text-sm font-bold text-[#FAF6EE]">
                      {feedbackDetail?.headline ?? 'Correct'}
                    </p>
                    {feedbackDetail?.whyRight ? (
                      <p className="mt-0.5 text-sm text-[#C5D1E4]">{feedbackDetail.whyRight}</p>
                    ) : (
                      <p className="mt-0.5 text-xs text-[#A7F3D0]">Keep that momentum going.</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAdvance}
                  className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#34D399] border-b-2 border-[#059669] px-5 py-2.5 min-h-[44px] text-sm font-bold text-[#052E16] whitespace-nowrap shrink-0"
                >
                  <span>{stepIdx + 1 < totalSteps ? 'Next' : 'Finish'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </motion.div>
            ) : (
              /* Phase 1 Rich Educational Feedback for Incorrect Answers */
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-xl border border-[#FB7185]/40 bg-[#1B1325]/90 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <XCircle className="h-5 w-5 text-[#FB7185] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-display text-base font-bold text-[#FAF6EE]">
                        {feedbackDetail?.headline ?? 'Not quite'}
                      </p>
                      <p className="mt-1 text-sm text-[#FAF6EE]">
                        <span className="text-[#8FA3C4]">Correct answer: </span>
                        <strong className="text-[#34D399]">{feedbackDetail?.correctAnswerLabel}</strong>
                      </p>
                    </div>
                  </div>

                  {feedbackDetail?.demoMidis && feedbackDetail.demoMidis.length > 0 && (
                    <button
                      type="button"
                      onClick={() => playFeedbackDemo(feedbackDetail)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#22D3EE]/35 bg-[#172544] px-3 py-2 min-h-[40px] text-xs font-semibold text-[#22D3EE] hover:border-[#22D3EE]"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hear right answer</span>
                    </button>
                  )}
                </div>

                {feedbackDetail && (
                  <div className="space-y-3 text-sm">
                    {feedbackDetail.whyWrong && (
                      <div className="rounded-lg border border-[#FB7185]/20 bg-[#0D162B]/80 px-3.5 py-2.5 text-[#FDE8EC]">
                        <span className="font-semibold text-[#FB7185]">Why that missed: </span>
                        {feedbackDetail.whyWrong}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-[#FAF6EE]/10 bg-[#0D162B] p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-[#22D3EE]">Concept</p>
                        <p className="text-xs text-[#C5D1E4] leading-relaxed">
                          <TheoryGlossaryText text={feedbackDetail.conceptExplanation} />
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#FAF6EE]/10 bg-[#0D162B] p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-[#A78BFA]">Example</p>
                        <p className="text-xs text-[#C5D1E4] leading-relaxed">
                          {feedbackDetail.example}
                        </p>
                      </div>
                    </div>

                    {/* Visual Piano Demonstration when relevant */}
                    {feedbackDetail.demoMidis &&
                      feedbackDetail.demoMidis.length > 0 &&
                      currentExercise.type !== 'piano_key' &&
                      currentExercise.type !== 'chord_build' && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-[#8FA3C4]">
                            See it on the keyboard (tap any key to hear):
                          </p>
                          <InteractivePiano
                            highlightedMidis={feedbackDetail.demoMidis}
                            showLabels
                            compact
                          />
                        </div>
                      )}

                    <div className="rounded-lg border border-[#22D3EE]/25 bg-[#0A1120] px-3.5 py-2.5 flex items-start gap-2.5">
                      <Lightbulb className="h-4 w-4 text-[#FBBF24] shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-xs text-[#FAF6EE]">
                        <strong className="text-[#FBBF24]">Remember this: </strong>
                        {feedbackDetail.takeaway}
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleAdvance}
                    className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#FAF6EE] border-b-2 border-[#CBD5E1] px-5 py-2.5 min-h-[44px] text-sm font-bold text-[#0A1120] whitespace-nowrap shrink-0"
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050914]/85 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hearts-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 text-center space-y-5 shadow-2xl"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FB7185]/15 border border-[#FB7185]/35">
                <Heart className="h-6 w-6 text-[#FB7185]" aria-hidden="true" />
              </div>
              <div>
                <h3 id="hearts-modal-title" className="font-display text-xl font-bold text-[#FAF6EE]">
                  Out of hearts
                </h3>
                <p className="mt-1.5 text-sm text-[#C5D1E4]">
                  Run a quick 3-question practice drill to restore 2 hearts and keep going.
                </p>
              </div>
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onStartRefillFromOutOfHearts}
                  className="tactile-btn w-full rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-5 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB]"
                >
                  Practice to refill (+2 hearts)
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="tactile-btn w-full rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-5 py-2.5 min-h-[44px] text-sm font-medium text-[#C5D1E4] hover:text-[#FAF6EE]"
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
