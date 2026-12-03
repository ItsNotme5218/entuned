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
          ? [60, 62, 64, 65, 67] // C D E F G
          : difficulty === 'medium'
          ? [60, 62, 64, 65, 67, 69, 71] // Full C major white keys
          : [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71]; // Full chromatic octave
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

  // Free-play piano state
  const [holdMode, setHoldMode] = useState(false);
  const [heldMidis, setHeldMidis] = useState<number[]>([]);
  const [lastPlayedMidi, setLastPlayedMidi] = useState<number | null>(null);
  const [showLabels, setShowLabels] = useState(settings.showPianoLabels);
  const [showShortcuts, setShowShortcuts] = useState(true);

  // Metronome state
  const [bpm, setBpm] = useState(96);
  const [metroRunning, setMetroRunning] = useState(false);
  const [metroBeat, setMetroBeat] = useState(0); // 0..3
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

  // Listening Quiz state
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
      audioEngine.playNote(q.midis[0], 1.0, 0.36);
    } else if (q.playKind === 'interval') {
      audioEngine.playSequence(q.midis, 420, 0.75);
    } else {
      audioEngine.playChord(q.midis, 1.3, 45);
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

  // Chord Progression Playground state
  const [progRootIdx, setProgRootIdx] = useState(0); // C
  const [progMode, setProgMode] = useState<'major' | 'minor'>('major');
  const [progDegrees, setProgDegrees] = useState<number[]>([0, 4, 5, 3]); // I - V - vi - IV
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

  // Chord & Scale Explorer state
  const [explorerMode, setExplorerMode] = useState<'scale' | 'chord'>('chord');
  const [rootIndex, setRootIndex] = useState(0); // C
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
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE]">
            Practice Studio
          </h1>
          <p className="mt-1 text-sm text-[#8FA3C4]">
            Train your ear, jam with the electric piano & metronome, build chord progressions, or clear spaced reviews.
          </p>
        </div>

        {/* Sub-navigation segmented buttons */}
        <div
          className="flex overflow-x-auto rounded-xl border border-[#FAF6EE]/10 bg-[#111B33] p-1 gap-1"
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
                  active ? 'text-[#082F49]' : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sandbox-tab-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#22D3EE] -z-10"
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
                <div className="rounded-2xl border border-[#A78BFA]/30 bg-[#111B33] p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[#A78BFA] font-mono-num">
                      <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Spaced Repetition</span>
                      <span aria-hidden="true">·</span>
                      <span>{dueSrsItems.length} due now</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#FAF6EE]">
                      Due Concepts Review
                    </h2>
                    <p className="text-sm text-[#C5D1E4]">
                      Recall concepts right before you forget them. Nailing items pushes their next review further out.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={dueSrsItems.length === 0}
                    onClick={onStartSrsReview}
                    className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#A78BFA]/20 border border-[#A78BFA]/50 px-5 py-3 min-h-[44px] text-sm font-bold text-[#FAF6EE] hover:bg-[#A78BFA]/30 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Brain className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
                    <span>
                      {dueSrsItems.length > 0
                        ? `Review ${Math.min(5, dueSrsItems.length)} due items`
                        : 'All reviews caught up'}
                    </span>
                  </button>
                </div>

                <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[#8FA3C4] font-mono-num">
                      <span>Hearts: {progress.hearts}/5</span>
                      <span aria-hidden="true">·</span>
                      <span>3-question drill</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#FAF6EE]">
                      Heart Refill Practice
                    </h2>
                    <p className="text-sm text-[#C5D1E4]">
                      Run a quick 3-question warmup drawn from missed or unlocked exercises to restore +2 hearts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onStartRefillDrill}
                    className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-5 py-3 min-h-[44px] text-sm font-bold text-[#082F49] hover:bg-[#38E2FB]"
                  >
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    <span>Start 3-question drill</span>
                  </button>
                </div>
              </div>

              {/* Spaced Repetition Memory Schedule */}
              <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h3 className="font-display text-base font-bold text-[#FAF6EE]">
                    Tracked Memory Schedule
                  </h3>
                  <span className="font-mono-num text-xs text-[#8FA3C4]">
                    {allSrsItems.length} tracked
                  </span>
                </div>

                {allSrsItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#FAF6EE]/12 bg-[#0D162B] p-6 text-center space-y-2">
                    <CheckCircle2 className="h-7 w-7 text-[#34D399] mx-auto" aria-hidden="true" />
                    <p className="font-display text-sm font-semibold text-[#FAF6EE]">
                      No review items queued yet
                    </p>
                    <p className="text-xs text-[#8FA3C4]">
                      As you answer questions in lessons, Daily Mix, or check-ins, spaced repetition tracks your recall intervals here.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#FAF6EE]/8">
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
                              <span className="font-medium text-[#A78BFA]">
                                {item.conceptTag}
                              </span>
                              <span aria-hidden="true" className="text-[#8FA3C4]">·</span>
                              <span
                                className={`font-mono-num font-semibold ${
                                  isDue ? 'text-[#FBBF24]' : 'text-[#34D399]'
                                }`}
                              >
                                {formatSrsSchedule(item.nextReviewAt)}
                              </span>
                              <span aria-hidden="true" className="text-[#8FA3C4]">·</span>
                              <span className="font-mono-num text-[#8FA3C4]">
                                Streak {item.consecutiveCorrect}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-[#FAF6EE]">
                              {found.exercise.prompt}
                            </p>
                            <p className="text-xs text-[#8FA3C4]">{found.exercise.explanation}</p>
                          </div>
                          {progress.missedExercises.some((m) => m.exerciseId === item.exerciseId) && (
                            <button
                              type="button"
                              onClick={() => onClearMissedExercise(item.exerciseId)}
                              aria-label={`Remove ${item.conceptTag} from missed list`}
                              className="rounded-lg p-2 text-[#8FA3C4] hover:bg-[#FAF6EE]/10 hover:text-[#FAF6EE] shrink-0"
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
              <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FAF6EE]">
                      Electric Piano Keyboard
                    </h2>
                    <p className="text-xs text-[#8FA3C4]">
                      Tap keys directly, shift octaves, or use your keyboard (Z–M lower octave, Q–I upper octave).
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
                          ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                          : 'border-[#FAF6EE]/12 bg-[#0D162B] text-[#C5D1E4]'
                      }`}
                    >
                      {holdMode ? 'Chord Hold: On' : 'Chord Hold: Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowLabels((v) => !v)}
                      className="tactile-btn rounded-lg border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-2 min-h-[38px] text-xs font-medium text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap"
                    >
                      {showLabels ? 'Hide note names' : 'Show note names'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowShortcuts((v) => !v)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-2 min-h-[38px] text-xs font-medium text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap"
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

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] px-4 py-3">
                  <div className="text-sm text-[#C5D1E4]">
                    {holdMode ? (
                      <>
                        <span className="text-[#8FA3C4]">Held notes: </span>
                        <span className="font-mono-num font-semibold text-[#FAF6EE]">
                          {heldMidis.length > 0
                            ? heldMidis.map((m) => midiToNoteName(m)).join(' · ')
                            : 'Tap multiple keys to build a chord'}
                        </span>
                        {detectedHeldChord && (
                          <span className="ml-3 font-display font-semibold text-[#22D3EE]">
                            {detectedHeldChord}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-[#8FA3C4]">Last played: </span>
                        <span className="font-mono-num font-semibold text-[#FAF6EE]">
                          {lastPlayedMidi !== null ? midiToNoteName(lastPlayedMidi) : 'Ready to play'}
                        </span>
                      </>
                    )}
                  </div>

                  {holdMode && heldMidis.length > 0 && (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => audioEngine.playChord(heldMidis, 1.3, 35)}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-[#22D3EE] px-3 py-1.5 text-xs font-bold text-[#082F49]"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Play chord</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeldMidis([])}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#FAF6EE]/12 bg-[#172544] px-3 py-1.5 text-xs font-medium text-[#C5D1E4]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Clear</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Metronome Studio Card */}
              <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#FAF6EE]">Metronome</h3>
                    <p className="text-xs text-[#8FA3C4]">
                      Keep steady time while practicing scales, chords, or rhythms.
                    </p>
                  </div>

                  {/* 4-Beat Visual Indicator */}
                  <div className="flex items-center gap-2.5" aria-label="Beat indicator">
                    {[0, 1, 2, 3].map((beat) => {
                      const active = metroRunning && metroBeat === beat;
                      return (
                        <div
                          key={beat}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border font-mono-num text-xs font-bold transition-all ${
                            active
                              ? beat === 0
                                ? 'border-[#22D3EE] bg-[#22D3EE] text-[#082F49] scale-105'
                                : 'border-[#A78BFA] bg-[#A78BFA] text-[#1E1038] scale-105'
                              : 'border-[#FAF6EE]/12 bg-[#0D162B] text-[#8FA3C4]'
                          }`}
                        >
                          {beat + 1}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                    <button
                      type="button"
                      onClick={() => setBpm((b) => Math.max(40, b - 4))}
                      aria-label="Decrease tempo"
                      className="tactile-btn flex h-10 w-10 items-center justify-center rounded-lg border border-[#FAF6EE]/12 bg-[#111B33] text-[#FAF6EE]"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#8FA3C4]">Tempo</span>
                        <span className="font-mono-num font-bold text-[#FAF6EE]">{bpm} BPM</span>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        value={bpm}
                        aria-label="Metronome tempo in beats per minute"
                        onChange={(e) => setBpm(Number(e.target.value))}
                        className="w-full accent-[#22D3EE] cursor-pointer"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setBpm((b) => Math.min(200, b + 4))}
                      aria-label="Increase tempo"
                      className="tactile-btn flex h-10 w-10 items-center justify-center rounded-lg border border-[#FAF6EE]/12 bg-[#111B33] text-[#FAF6EE]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className="tactile-btn rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-3.5 py-2.5 min-h-[42px] text-xs font-semibold text-[#FAF6EE] hover:border-[#22D3EE]/50"
                    >
                      Tap tempo
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetroSoundOn((v) => !v)}
                      className={`tactile-btn rounded-xl border px-3.5 py-2.5 min-h-[42px] text-xs font-semibold ${
                        metroSoundOn
                          ? 'border-[#22D3EE]/40 bg-[#172544] text-[#22D3EE]'
                          : 'border-[#FAF6EE]/12 bg-[#111B33] text-[#8FA3C4]'
                      }`}
                    >
                      {metroSoundOn ? 'Click: On' : 'Click: Visual only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetroRunning((v) => !v)}
                      className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[42px] text-xs font-bold ${
                        metroRunning
                          ? 'bg-[#FB7185] text-[#4C0519]'
                          : 'bg-[#22D3EE] border-b-2 border-[#0891B2] text-[#082F49]'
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
              <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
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
                            ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4]'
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
                            ? 'border-[#A78BFA] bg-[#A78BFA]/20 text-[#FAF6EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#8FA3C4] hover:text-[#FAF6EE]'
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>

                {earRoundComplete ? (
                  <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-6 text-center space-y-4">
                    <Ear className="h-8 w-8 text-[#22D3EE] mx-auto" aria-hidden="true" />
                    <div>
                      <h3 className="font-display text-xl font-bold text-[#FAF6EE]">
                        Listening Round Complete
                      </h3>
                      <p className="mt-1 text-sm text-[#C5D1E4]">
                        You identified <strong className="text-[#FAF6EE]">{earScore}</strong> of{' '}
                        {earQuestions.length} correctly ({Math.round((earScore / earQuestions.length) * 100)}%).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => startNewEarRound(earCategory, earDifficulty)}
                      className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-5 py-2.5 min-h-[44px] text-sm font-bold text-[#082F49]"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Start another round</span>
                    </button>
                  </div>
                ) : currentEarQuestion ? (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between text-xs font-mono-num text-[#8FA3C4]">
                      <span>
                        Question {earIndex + 1} / {earQuestions.length}
                      </span>
                      <span>Score: {earScore}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4">
                      <div>
                        <p className="font-display text-base font-bold text-[#FAF6EE]">
                          {currentEarQuestion.prompt}
                        </p>
                        <p className="text-xs text-[#8FA3C4] mt-0.5 capitalize">
                          {earCategory} · {earDifficulty} tier
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => playEarPrompt(currentEarQuestion)}
                        className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-4 py-2.5 min-h-[44px] text-xs font-bold text-[#082F49]"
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
                                ? 'border-[#34D399] bg-[#34D399]/15 text-[#FAF6EE]'
                                : isWrong
                                ? 'border-[#FB7185] bg-[#FB7185]/15 text-[#FAF6EE]'
                                : selected
                                ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                                : 'border-[#FAF6EE]/12 bg-[#0D162B] text-[#FAF6EE] hover:border-[#22D3EE]/50'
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
                          className="tactile-btn rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-6 py-2.5 min-h-[44px] text-sm font-bold text-[#082F49] disabled:opacity-40"
                        >
                          Check answer
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div
                          className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                            earChecked === 'correct'
                              ? 'border-[#34D399]/40 bg-[#34D399]/10'
                              : 'border-[#FB7185]/40 bg-[#FB7185]/10'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            {earChecked === 'correct' ? (
                              <CheckCircle2 className="h-5 w-5 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-5 w-5 text-[#FB7185] shrink-0 mt-0.5" aria-hidden="true" />
                            )}
                            <div>
                              <p className="font-display text-sm font-bold text-[#FAF6EE]">
                                {earChecked === 'correct' ? 'Correct ear!' : 'Not quite'}
                              </p>
                              <p className="text-xs text-[#C5D1E4] mt-0.5">
                                {currentEarQuestion.explanation}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleNextEar}
                            className="tactile-btn rounded-xl bg-[#FAF6EE] px-4 py-2 min-h-[40px] text-xs font-bold text-[#0A1120]"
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
              <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FAF6EE]">
                      Chord Progression Playground
                    </h2>
                    <p className="text-xs text-[#8FA3C4]">
                      Pick a key, load a classic progression or tap any slot to swap diatonic chords.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {playingSlot !== null ? (
                      <button
                        type="button"
                        onClick={stopProgressionPlayback}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FB7185] px-4 py-2.5 min-h-[42px] text-xs font-bold text-[#4C0519]"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={playFullProgression}
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-4 py-2.5 min-h-[42px] text-xs font-bold text-[#082F49]"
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
                            ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4]'
                        }`}
                      >
                        {r.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-1">
                    {(['major', 'minor'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setProgMode(m)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                          progMode === m
                            ? 'bg-[#22D3EE] text-[#082F49]'
                            : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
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
                      className="tactile-btn rounded-lg border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-2 text-xs text-[#C5D1E4] hover:border-[#22D3EE]/50 hover:text-[#FAF6EE]"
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
                            ? 'border-[#34D399] bg-[#34D399]/15'
                            : isSelected
                            ? 'border-[#22D3EE] bg-[#172544]'
                            : 'border-[#FAF6EE]/12 bg-[#0D162B] hover:border-[#22D3EE]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono-num text-[#8FA3C4]">
                          <span>Bar {slotIdx + 1}</span>
                          <span className="text-[#A78BFA]">{chord.roman}</span>
                        </div>
                        <p className="mt-1 font-display text-xl font-bold text-[#FAF6EE]">
                          {chord.symbol}
                        </p>
                        <p className="text-[11px] text-[#8FA3C4]">{chord.functionLabel}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Diatonic Chord Palette for Active Slot */}
                <div className="space-y-2">
                  <p className="text-xs text-[#8FA3C4]">
                    Swap Bar {activeSlot + 1} with any diatonic chord in{' '}
                    <strong className="text-[#FAF6EE]">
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
                              ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                              : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#FAF6EE] hover:border-[#22D3EE]/50'
                          }`}
                        >
                          <span className="block font-mono-num text-[11px] text-[#A78BFA]">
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
              <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-2 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-1">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('chord')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        explorerMode === 'chord'
                          ? 'bg-[#22D3EE] text-[#082F49]'
                          : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                      }`}
                    >
                      Chords
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerMode('scale')}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        explorerMode === 'scale'
                          ? 'bg-[#22D3EE] text-[#082F49]'
                          : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                      }`}
                    >
                      Scales & Modes
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (explorerMode === 'chord') {
                        audioEngine.playChord(explorerMidis, 1.3, 45);
                      } else {
                        audioEngine.playSequence(explorerMidis, 280, 0.55);
                      }
                    }}
                    className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-4 py-2 min-h-[40px] text-xs font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>{explorerMode === 'chord' ? 'Hear chord' : 'Hear scale'}</span>
                  </button>
                </div>

                {/* Root selector */}
                <div>
                  <p className="text-xs font-medium text-[#8FA3C4] mb-2">Root Note</p>
                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
                    {ROOT_OPTIONS.map((r, idx) => (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => setRootIndex(idx)}
                        className={`tactile-btn rounded-lg border py-2 px-1 text-xs font-semibold font-mono-num transition-colors ${
                          rootIndex === idx
                            ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                        }`}
                      >
                        {r.label.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quality selector */}
                <div>
                  <p className="text-xs font-medium text-[#8FA3C4] mb-2">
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
                              audioEngine.playChord(midis, 1.1, 40);
                            }}
                            className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                              selectedChordId === c.id
                                ? 'border-[#22D3EE] bg-[#172544] text-[#FAF6EE]'
                                : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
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
                              audioEngine.playSequence(midis, 240, 0.45);
                            }}
                            className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                              selectedScaleId === s.id
                                ? 'border-[#22D3EE] bg-[#172544] text-[#FAF6EE]'
                                : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                            }`}
                          >
                            {s.name}
                          </button>
                        ))}
                  </div>
                </div>

                {/* Live description */}
                <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#FAF6EE]">
                      {selectedRoot.label.split(' ')[0]}{' '}
                      {explorerMode === 'chord' ? selectedChord.name : selectedScale.name}
                    </h3>
                    <p className="text-xs text-[#C5D1E4] mt-0.5">
                      {explorerMode === 'chord'
                        ? selectedChord.description
                        : `${selectedScale.description} Formula: ${selectedScale.formula}`}
                    </p>
                  </div>
                  <p className="font-mono-num text-xs font-semibold text-[#22D3EE] shrink-0">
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
                      audioEngine.playChord(explorerMidis, 1.3, 45);
                    } else {
                      audioEngine.playSequence(explorerMidis, 280, 0.55);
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
