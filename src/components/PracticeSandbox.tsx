import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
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
  Sparkles,
  Square,
  Trash2,
  Trophy,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  CHORD_DEFINITIONS,
  CIRCLE_OF_FIFTHS,
  INTERVAL_NAMES,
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
import {
  AppSettings,
  LearnerProgress,
  MasteryConceptId,
  StaffNoteSpec,
} from '../types/theory';
import { InteractivePiano } from './InteractivePiano';
import { MusicStaffSVG } from './MusicStaffSVG';
import { CircleOfFifthsSVG } from './CircleOfFifthsSVG';

interface PracticeSandboxProps {
  progress: LearnerProgress;
  settings: AppSettings;
  onStartRefillDrill: () => void;
  onStartSrsReview: () => void;
  onClearMissedExercise: (exerciseId: string) => void;
  onCompleteListeningQuiz: (payload: {
    correctCount: number;
    totalCount: number;
    category: 'notes' | 'intervals' | 'chords';
    sessionId: string;
    durationSeconds: number;
  }) => { xpEarned: number; passed: boolean };
  onCompleteChallenge: (payload: {
    challengeKey: string;
    correctCount: number;
    totalCount: number;
    baseXpReward: number;
    conceptIds: MasteryConceptId[];
    sessionId: string;
    durationSeconds: number;
  }) => { xpEarned: number; passed: boolean };
  onExploreProgression?: () => void;
}

type SandboxTab = 'review' | 'piano' | 'listening' | 'progressions' | 'explorer';
type ListeningCategory = 'notes' | 'intervals' | 'chords';
type ListeningDifficulty = 'easy' | 'medium' | 'hard';

type ChallengeId =
  | 'note-sprint'
  | 'chord-sprint'
  | 'ear-interval-sprint'
  | 'scale-degree-sprint'
  | 'key-sig-sprint'
  | 'rhythm-pulse-sprint';

interface ChallengeMeta {
  id: ChallengeId;
  title: string;
  tier: 'Beginner' | 'Intermediate' | 'Mastery';
  description: string;
  xpReward: number;
  conceptIds: MasteryConceptId[];
}

const CHALLENGE_CATALOG: ChallengeMeta[] = [
  {
    id: 'note-sprint',
    title: '5-Note Keyboard Sprint',
    tier: 'Beginner',
    description: 'Locate five target white and black keys across the piano keyboard.',
    xpReward: 15,
    conceptIds: ['note_id', 'piano_recognition'],
  },
  {
    id: 'rhythm-pulse-sprint',
    title: 'Rhythm Pulse Match',
    tier: 'Beginner',
    description: 'Listen to short 4-beat patterns and spot the matching beat notation.',
    xpReward: 15,
    conceptIds: ['rhythm', 'ear_training'],
  },
  {
    id: 'chord-sprint',
    title: 'Triad & 7th Builder',
    tier: 'Intermediate',
    description: 'Voice five requested major, minor, or seventh chords on the keyboard.',
    xpReward: 20,
    conceptIds: ['chord_build', 'chord_id'],
  },
  {
    id: 'scale-degree-sprint',
    title: 'Scale Tone Finder',
    tier: 'Intermediate',
    description: 'Tap specific scale degrees (3rd, 5th, 7th) on the piano in major & minor keys.',
    xpReward: 20,
    conceptIds: ['scales', 'piano_recognition'],
  },
  {
    id: 'ear-interval-sprint',
    title: 'Interval Ear Sprint',
    tier: 'Intermediate',
    description: 'Identify five melodic intervals strictly by ear.',
    xpReward: 20,
    conceptIds: ['ear_training', 'intervals'],
  },
  {
    id: 'key-sig-sprint',
    title: 'Key Signature Blitz',
    tier: 'Mastery',
    description: 'Match sharp counts, flat counts, and relative minor keys rapidly.',
    xpReward: 25,
    conceptIds: ['key_signatures', 'scales'],
  },
];

interface ChallengeQuestion {
  id: string;
  kind: 'piano_note' | 'piano_chord' | 'mcq';
  prompt: string;
  hint?: string;
  targetMidi?: number;
  targetChordMidis?: number[];
  options?: { id: string; label: string }[];
  correctOptionId?: string;
  audioSpec?:
    | { kind: 'note'; midis: number[] }
    | { kind: 'interval'; midis: number[] }
    | { kind: 'rhythm'; pattern: boolean[]; bpm: number };
  explanation: string;
}

function buildChallengeQuestions(challengeId: ChallengeId): ChallengeQuestion[] {
  if (challengeId === 'note-sprint') {
    const pool = [
      { midi: 60, name: 'C4 (Middle C)' },
      { midi: 62, name: 'D4' },
      { midi: 64, name: 'E4' },
      { midi: 65, name: 'F4' },
      { midi: 67, name: 'G4' },
      { midi: 69, name: 'A4' },
      { midi: 71, name: 'B4' },
      { midi: 61, name: 'C#4 / Db4' },
      { midi: 66, name: 'F#4 / Gb4' },
      { midi: 70, name: 'Bb4 / A#4' },
    ].sort(() => Math.random() - 0.5);

    return pool.slice(0, 5).map((item, idx) => ({
      id: `ch-note-${idx}-${item.midi}`,
      kind: 'piano_note',
      prompt: `Tap ${item.name} on the piano keyboard.`,
      targetMidi: item.midi,
      explanation: `${item.name} corresponds to MIDI note ${item.midi} relative to Middle C (C4).`,
    }));
  }

  if (challengeId === 'chord-sprint') {
    const specs = [
      { name: 'C Major triad', midis: [60, 64, 67], desc: 'C – E – G (root, M3, P5)' },
      { name: 'A Minor triad', midis: [57, 60, 64], desc: 'A – C – E (root, m3, P5)' },
      { name: 'G Major triad', midis: [55, 59, 62], desc: 'G – B – D (root, M3, P5)' },
      { name: 'F Major triad', midis: [53, 57, 60], desc: 'F – A – C (root, M3, P5)' },
      { name: 'D Minor triad', midis: [62, 65, 69], desc: 'D – F – A (root, m3, P5)' },
      { name: 'E Minor triad', midis: [64, 67, 71], desc: 'E – G – B (root, m3, P5)' },
      { name: 'G7 (Dominant 7th)', midis: [55, 59, 62, 65], desc: 'G – B – D – F' },
    ].sort(() => Math.random() - 0.5);

    return specs.slice(0, 5).map((ch, idx) => ({
      id: `ch-chord-${idx}`,
      kind: 'piano_chord',
      prompt: `Build a ${ch.name} (${ch.midis.length} keys), then check.`,
      targetChordMidis: ch.midis,
      explanation: `${ch.name} uses ${ch.desc}.`,
    }));
  }

  if (challengeId === 'scale-degree-sprint') {
    const specs = [
      { prompt: 'Tap the 3rd degree of the G Major scale.', midi: 71, exp: 'G Major is G–A–B–C–D–E–F#, so the 3rd degree is B.' },
      { prompt: 'Tap the 7th (leading tone) of the D Major scale.', midi: 61, exp: 'D Major has F# and C#, so the 7th degree is C#.' },
      { prompt: 'Tap the 4th degree of the F Major scale.', midi: 70, exp: 'F Major contains one flat (Bb) as its 4th degree.' },
      { prompt: 'Tap the 3rd degree of the C Natural Minor scale.', midi: 63, exp: 'C Natural Minor lowers the 3rd degree to Eb (3 half steps above C).' },
      { prompt: 'Tap the 5th degree of the A Major scale.', midi: 64, exp: 'A–B–C#–D–E puts E on the 5th degree (7 half steps above A).' },
      { prompt: 'Tap the raised 7th of the A Harmonic Minor scale.', midi: 68, exp: 'Harmonic minor raises the 7th of A minor (G) up to G#.' },
    ].sort(() => Math.random() - 0.5);

    return specs.slice(0, 5).map((s, idx) => ({
      id: `ch-scale-${idx}`,
      kind: 'piano_note',
      prompt: s.prompt,
      targetMidi: s.midi,
      explanation: s.exp,
    }));
  }

  if (challengeId === 'ear-interval-sprint') {
    const ivs = [
      { id: '2', label: 'Major 2nd (2 st)', semi: 2 },
      { id: '3', label: 'Minor 3rd (3 st)', semi: 3 },
      { id: '4', label: 'Major 3rd (4 st)', semi: 4 },
      { id: '5', label: 'Perfect 4th (5 st)', semi: 5 },
      { id: '7', label: 'Perfect 5th (7 st)', semi: 7 },
      { id: '12', label: 'Octave (12 st)', semi: 12 },
    ];
    return Array.from({ length: 5 }).map((_, idx) => {
      const target = ivs[Math.floor(Math.random() * ivs.length)];
      const root = [60, 62, 64, 65][idx % 4];
      const distractors = ivs.filter((x) => x.id !== target.id).sort(() => Math.random() - 0.5).slice(0, 3);
      const opts = [target, ...distractors].sort((a, b) => a.semi - b.semi);
      return {
        id: `ch-ear-${idx}-${target.id}`,
        kind: 'mcq',
        prompt: 'Listen to the two notes and choose the matching interval.',
        audioSpec: { kind: 'interval', midis: [root, root + target.semi] },
        options: opts.map((o) => ({ id: o.id, label: o.label })),
        correctOptionId: target.id,
        explanation: `${midiToNoteName(root)} up to ${midiToNoteName(root + target.semi)} is a ${target.label}.`,
      };
    });
  }

  if (challengeId === 'key-sig-sprint') {
    const pool = CIRCLE_OF_FIFTHS.slice(0, 6).concat(CIRCLE_OF_FIFTHS.slice(8)).sort(() => Math.random() - 0.5).slice(0, 5);
    return pool.map((k, idx) => {
      const askMinor = idx % 2 === 1;
      const distractors = CIRCLE_OF_FIFTHS.filter((x) => x.major !== k.major)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      const choices = [k, ...distractors].sort((a, b) => a.major.localeCompare(b.major));
      return {
        id: `ch-key-${idx}`,
        kind: 'mcq',
        prompt: askMinor
          ? `Which minor key shares the key signature of ${k.major} Major (${k.accidentals})?`
          : `Which major key has ${k.accidentals}?`,
        options: choices.map((c) => ({
          id: c.major,
          label: askMinor ? c.minor : `${c.major} Major`,
        })),
        correctOptionId: k.major,
        explanation: `${k.major} Major and its relative minor ${k.minor} share ${k.accidentals}.`,
      };
    });
  }

  // rhythm-pulse-sprint
  const patterns = [
    { id: 'p1', label: 'Hits on 1, 2, 3, 4 (Steady quarters)', pattern: [true, true, true, true], exp: 'Four even hits across all four beats.' },
    { id: 'p2', label: 'Hits on 1 and 3 (Half-note feel)', pattern: [true, false, true, false], exp: 'Hits on beats 1 and 3 with rests on beats 2 and 4.' },
    { id: 'p3', label: 'Hits on 2 and 4 (Backbeat)', pattern: [false, true, false, true], exp: 'Rests on 1 and 3, accenting the backbeats 2 and 4.' },
    { id: 'p4', label: 'Hits on 1, 2, 4 (Rest on 3)', pattern: [true, true, false, true], exp: 'Beat 3 stays silent while 1, 2, and 4 sound.' },
    { id: 'p5', label: 'Hit on Beat 1 only (Whole bar hold)', pattern: [true, false, false, false], exp: 'Only the downbeat (beat 1) strikes, followed by 3 silent beats.' },
  ].sort(() => Math.random() - 0.5);

  return patterns.map((p, idx) => {
    const others = patterns.filter((x) => x.id !== p.id).slice(0, 3);
    const opts = [p, ...others].sort((a, b) => a.id.localeCompare(b.id));
    return {
      id: `ch-rhy-${idx}`,
      kind: 'mcq',
      prompt: 'Listen to the 4-beat bar and identify which pattern played.',
      audioSpec: { kind: 'rhythm', pattern: p.pattern, bpm: 96 },
      options: opts.map((o) => ({ id: o.id, label: o.label })),
      correctOptionId: p.id,
      explanation: p.exp,
    };
  });
}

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
  onCompleteChallenge,
  onExploreProgression,
}) => {
  const [subTab, setSubTab] = useState<SandboxTab>('review');

  // Piano & Metronome state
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
    setShowLabels(settings.showPianoLabels);
  }, [settings.showPianoLabels]);

  useEffect(() => {
    return () => {
      audioEngine.stopAll();
    };
  }, []);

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

  // Interactive Music Challenge runner state
  const [activeChallengeId, setActiveChallengeId] = useState<ChallengeId | null>(null);
  const [challengeQuestions, setChallengeQuestions] = useState<ChallengeQuestion[]>([]);
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [challengeSelectedOpt, setChallengeSelectedOpt] = useState<string | null>(null);
  const [challengeSelectedMidi, setChallengeSelectedMidi] = useState<number | null>(null);
  const [challengeSelectedChord, setChallengeSelectedChord] = useState<number[]>([]);
  const [challengeChecked, setChallengeChecked] = useState<'idle' | 'correct' | 'incorrect'>('idle');
  const [challengeScore, setChallengeScore] = useState(0);
  const [challengeSessionId, setChallengeSessionId] = useState('');
  const [challengeStartTime, setChallengeStartTime] = useState(Date.now());
  const [challengeOutcome, setChallengeOutcome] = useState<{
    xpEarned: number;
    passed: boolean;
  } | null>(null);

  const activeChallengeMeta = CHALLENGE_CATALOG.find((c) => c.id === activeChallengeId) ?? null;
  const currentChallengeQ = challengeQuestions[challengeIndex] ?? null;

  const startChallenge = (id: ChallengeId) => {
    audioEngine.stopAll();
    const qs = buildChallengeQuestions(id);
    setActiveChallengeId(id);
    setChallengeQuestions(qs);
    setChallengeIndex(0);
    setChallengeSelectedOpt(null);
    setChallengeSelectedMidi(null);
    setChallengeSelectedChord([]);
    setChallengeChecked('idle');
    setChallengeScore(0);
    setChallengeSessionId(`challenge-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    setChallengeStartTime(Date.now());
    setChallengeOutcome(null);
  };

  const playChallengeAudio = (q: ChallengeQuestion) => {
    if (!q.audioSpec) return;
    if (q.audioSpec.kind === 'note') {
      audioEngine.playNote(q.audioSpec.midis[0], 1.0, 0.72);
    } else if (q.audioSpec.kind === 'interval') {
      audioEngine.playSequence(q.audioSpec.midis, 400, 0.8);
    } else if (q.audioSpec.kind === 'rhythm') {
      audioEngine.playAudioPrompt({
        kind: 'rhythm',
        pattern: q.audioSpec.pattern,
        bpm: q.audioSpec.bpm,
      });
    }
  };

  const checkChallengeAnswer = () => {
    if (!currentChallengeQ || challengeChecked !== 'idle') return;
    let isOk = false;
    if (currentChallengeQ.kind === 'piano_note' && currentChallengeQ.targetMidi !== undefined) {
      if (challengeSelectedMidi === null) return;
      isOk = ((challengeSelectedMidi % 12) + 12) % 12 === ((currentChallengeQ.targetMidi % 12) + 12) % 12;
    } else if (currentChallengeQ.kind === 'piano_chord' && currentChallengeQ.targetChordMidis) {
      if (challengeSelectedChord.length === 0) return;
      const targetPcs = Array.from(
        new Set(currentChallengeQ.targetChordMidis.map((m) => ((m % 12) + 12) % 12))
      ).sort((a, b) => a - b);
      const userPcs = Array.from(
        new Set(challengeSelectedChord.map((m) => ((m % 12) + 12) % 12))
      ).sort((a, b) => a - b);
      isOk =
        targetPcs.length === userPcs.length &&
        targetPcs.every((pc, i) => pc === userPcs[i]);
      if (isOk) {
        audioEngine.playChord(currentChallengeQ.targetChordMidis, 1.1, 35);
      }
    } else if (currentChallengeQ.kind === 'mcq' && currentChallengeQ.correctOptionId) {
      if (!challengeSelectedOpt) return;
      isOk = challengeSelectedOpt === currentChallengeQ.correctOptionId;
    }

    if (isOk) {
      setChallengeChecked('correct');
      setChallengeScore((s) => s + 1);
      audioEngine.playCorrectChime();
    } else {
      setChallengeChecked('incorrect');
      audioEngine.playIncorrectTone();
    }
  };

  const nextChallengeStep = () => {
    if (challengeIndex + 1 < challengeQuestions.length) {
      setChallengeIndex((i) => i + 1);
      setChallengeSelectedOpt(null);
      setChallengeSelectedMidi(null);
      setChallengeSelectedChord([]);
      setChallengeChecked('idle');
    } else if (activeChallengeMeta) {
      const durationSeconds = Math.max(15, Math.round((Date.now() - challengeStartTime) / 1000));
      const outcome = onCompleteChallenge({
        challengeKey: activeChallengeMeta.id,
        correctCount: challengeScore,
        totalCount: challengeQuestions.length,
        baseXpReward: activeChallengeMeta.xpReward,
        conceptIds: activeChallengeMeta.conceptIds,
        sessionId: challengeSessionId,
        durationSeconds,
      });
      setChallengeOutcome(outcome);
      if (outcome.passed) {
        audioEngine.playLevelUpFlourish();
      }
    }
  };

  // Listening Quizzes state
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
  const [earSessionId, setEarSessionId] = useState(
    () => `ear-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const [earStartTime, setEarStartTime] = useState(Date.now());
  const [earOutcome, setEarOutcome] = useState<{ xpEarned: number; passed: boolean } | null>(null);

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
    audioEngine.stopScheduledPlayback();
    const round = buildListeningRound(cat, diff);
    setEarCategory(cat);
    setEarDifficulty(diff);
    setEarQuestions(round);
    setEarIndex(0);
    setEarSelectedId(null);
    setEarChecked('idle');
    setEarScore(0);
    setEarRoundComplete(false);
    setEarSessionId(`ear-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    setEarStartTime(Date.now());
    setEarOutcome(null);
  };

  const currentEarQuestion = earQuestions[earIndex];

  const handleCheckEar = () => {
    if (!currentEarQuestion || !earSelectedId || earChecked !== 'idle') return;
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
      const durationSeconds = Math.max(15, Math.round((Date.now() - earStartTime) / 1000));
      const outcome = onCompleteListeningQuiz({
        correctCount: earScore,
        totalCount: earQuestions.length,
        category: earCategory,
        sessionId: earSessionId,
        durationSeconds,
      });
      setEarOutcome(outcome);
      setEarRoundComplete(true);
      if (outcome.passed) {
        audioEngine.playLevelUpFlourish();
      }
    }
  };

  // Chord Progressions state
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
    onExploreProgression?.();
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

  // Scales, Chords, Inversions & Interval Comparator state
  const [explorerMode, setExplorerMode] = useState<'scale' | 'chord'>('chord');
  const [rootIndex, setRootIndex] = useState(0);
  const [selectedScaleId, setSelectedScaleId] = useState(SCALE_DEFINITIONS[0].id);
  const [selectedChordId, setSelectedChordId] = useState(CHORD_DEFINITIONS[0].id);
  const [chordInversion, setChordInversion] = useState<0 | 1 | 2 | 3>(0);

  const [intervalASemi, setIntervalASemi] = useState(4); // Major 3rd
  const [intervalBSemi, setIntervalBSemi] = useState(7); // Perfect 5th

  const selectedRoot = ROOT_OPTIONS[rootIndex] ?? ROOT_OPTIONS[0];
  const selectedScale =
    SCALE_DEFINITIONS.find((s) => s.id === selectedScaleId) ?? SCALE_DEFINITIONS[0];
  const selectedChord =
    CHORD_DEFINITIONS.find((c) => c.id === selectedChordId) ?? CHORD_DEFINITIONS[0];

  // Clamp inversion when switching between triad (3 notes) and 7th chord (4 notes)
  const effectiveInversion = Math.min(chordInversion, Math.max(0, selectedChord.intervals.length - 1));

  const explorerMidis = useMemo(() => {
    if (explorerMode === 'scale') {
      return selectedScale.intervals.map((iv) => selectedRoot.midiBase + iv).filter((m) => m <= 72);
    }
    const base = selectedChord.intervals.map((iv) => {
      const raw = selectedRoot.midiBase + iv;
      return raw > 72 ? raw - 12 : raw;
    });
    const inverted = base.map((m, idx) => (idx < effectiveInversion ? m + 12 : m)).sort((a, b) => a - b);
    // Keep within C3..C5 if shifted past 72
    if (inverted[inverted.length - 1] > 72) {
      return inverted.map((m) => m - 12);
    }
    return inverted;
  }, [explorerMode, selectedScale, selectedChord, selectedRoot, effectiveInversion]);

  const bassPitchLabel =
    explorerMode === 'chord' && explorerMidis.length > 0
      ? midiToPitchClass(explorerMidis[0], selectedRoot.preferFlat)
      : '';
  const chordRootLabel = selectedRoot.label.split(' ')[0];
  const chordSlashName =
    explorerMode === 'chord'
      ? effectiveInversion === 0
        ? `${chordRootLabel}${selectedChord.symbol}`
        : `${chordRootLabel}${selectedChord.symbol}/${bassPitchLabel}`
      : `${chordRootLabel} ${selectedScale.name}`;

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

  const switchSubTab = (tab: SandboxTab) => {
    audioEngine.stopScheduledPlayback();
    setSubTab(tab);
  };

  const tabs: { id: SandboxTab; label: string }[] = [
    { id: 'review', label: 'Review & Challenges' },
    { id: 'piano', label: 'Piano & Metronome' },
    { id: 'listening', label: 'Listening Quizzes' },
    { id: 'progressions', label: 'Chord Progressions' },
    { id: 'explorer', label: 'Scales, Chords & Intervals' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Practice Studio
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Train your ear, take skill challenges, play the acoustic grand piano, or explore chord inversions and intervals.
          </p>
        </div>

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
                onClick={() => switchSubTab(tab.id)}
                className={`relative rounded-lg px-3.5 py-2.5 min-h-[44px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 z-10 ${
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
          {/* TAB 1: REVIEW DRILLS, CHALLENGES & SPACED REPETITION */}
          {subTab === 'review' && (
            <div className="space-y-6">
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
                      Run a quick 3-question warmup drawn from missed or unlocked exercises to restore up to +2 hearts.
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

              {/* Interactive Music Challenges */}
              <div className="theme-surface rounded-2xl border p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-[var(--semantic-warn)]" aria-hidden="true" />
                      <span>Interactive Music Challenges</span>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Short 5-step skill drills. Pass with 70%+ accuracy (4/5) to earn XP (capped daily to keep practice fair).
                    </p>
                  </div>
                  {activeChallengeMeta && (
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.stopAll();
                        setActiveChallengeId(null);
                      }}
                      className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[40px] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      All challenges
                    </button>
                  )}
                </div>

                {activeChallengeMeta && challengeOutcome ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="theme-subtle rounded-xl border p-6 text-center space-y-4"
                  >
                    <Sparkles className="h-8 w-8 text-[var(--accent-primary)] mx-auto" aria-hidden="true" />
                    <div className="space-y-1">
                      <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
                        {challengeOutcome.passed ? 'Challenge Cleared!' : 'Good Effort — Keep Practicing'}
                      </h3>
                      <p className="text-sm text-[var(--text-secondary)]">
                        You scored{' '}
                        <strong className="text-[var(--text-primary)]">
                          {challengeScore} / {challengeQuestions.length}
                        </strong>{' '}
                        ({Math.round((challengeScore / Math.max(1, challengeQuestions.length)) * 100)}%).
                      </p>
                      <p className="font-mono-num text-xs font-semibold text-[var(--accent-primary)]">
                        {challengeOutcome.xpEarned > 0
                          ? `+${challengeOutcome.xpEarned} XP earned`
                          : challengeOutcome.passed
                          ? 'Daily challenge XP cap reached — progress recorded'
                          : 'Score at least 4/5 (70%+) to pass and earn XP'}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => startChallenge(activeChallengeMeta.id)}
                        className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-bold"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>Play again</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveChallengeId(null)}
                        className="tactile-btn theme-elevated rounded-xl border px-4 py-2.5 min-h-[44px] text-sm font-semibold text-[var(--text-primary)]"
                      >
                        Choose another challenge
                      </button>
                    </div>
                  </div>
                ) : activeChallengeMeta && currentChallengeQ ? (
                  <div className="theme-subtle rounded-xl border p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num text-[var(--text-muted)]">
                      <span className="font-semibold text-[var(--accent-primary)]">
                        {activeChallengeMeta.title} · {activeChallengeMeta.tier}
                      </span>
                      <span>
                        Step {challengeIndex + 1} / {challengeQuestions.length} · Score {challengeScore}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                        {currentChallengeQ.prompt}
                      </p>
                      {currentChallengeQ.audioSpec && (
                        <button
                          type="button"
                          onClick={() => playChallengeAudio(currentChallengeQ)}
                          className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-bold shrink-0"
                        >
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                          <span>Play audio</span>
                        </button>
                      )}
                    </div>

                    {currentChallengeQ.kind === 'piano_note' && (
                      <InteractivePiano
                        startMidi={48}
                        endMidi={72}
                        showLabels={settings.showPianoLabels}
                        pianoTheme={settings.pianoTheme}
                        disabled={challengeChecked !== 'idle'}
                        selectedMidis={
                          challengeChecked === 'idle' && challengeSelectedMidi !== null
                            ? [challengeSelectedMidi]
                            : []
                        }
                        correctMidis={
                          challengeChecked !== 'idle' && currentChallengeQ.targetMidi !== undefined
                            ? [currentChallengeQ.targetMidi]
                            : []
                        }
                        wrongMidis={
                          challengeChecked === 'incorrect' && challengeSelectedMidi !== null
                            ? [challengeSelectedMidi]
                            : []
                        }
                        onKeyPress={(key) => {
                          if (challengeChecked === 'idle') {
                            setChallengeSelectedMidi(key.midi);
                          }
                        }}
                      />
                    )}

                    {currentChallengeQ.kind === 'piano_chord' && (
                      <div className="space-y-2.5">
                        <InteractivePiano
                          startMidi={48}
                          endMidi={72}
                          showLabels={settings.showPianoLabels}
                          pianoTheme={settings.pianoTheme}
                          disabled={challengeChecked !== 'idle'}
                          selectedMidis={challengeChecked === 'idle' ? challengeSelectedChord : []}
                          correctMidis={
                            challengeChecked !== 'idle'
                              ? currentChallengeQ.targetChordMidis ?? []
                              : []
                          }
                          onKeyPress={(key) => {
                            if (challengeChecked !== 'idle') return;
                            setChallengeSelectedChord((prev) =>
                              prev.includes(key.midi)
                                ? prev.filter((m) => m !== key.midi)
                                : [...prev, key.midi].sort((a, b) => a - b)
                            );
                          }}
                        />
                        <p className="text-xs font-mono-num text-[var(--text-muted)]">
                          Selected notes:{' '}
                          {challengeSelectedChord.length > 0
                            ? challengeSelectedChord.map((m) => midiToPitchClass(m)).join(' · ')
                            : 'Tap keys to select'}
                        </p>
                      </div>
                    )}

                    {currentChallengeQ.kind === 'mcq' && currentChallengeQ.options && (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {currentChallengeQ.options.map((opt) => {
                          const selected = challengeSelectedOpt === opt.id;
                          const isRight =
                            challengeChecked !== 'idle' && opt.id === currentChallengeQ.correctOptionId;
                          const isWrong =
                            challengeChecked === 'incorrect' &&
                            selected &&
                            opt.id !== currentChallengeQ.correctOptionId;

                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={challengeChecked !== 'idle'}
                              onClick={() => setChallengeSelectedOpt(opt.id)}
                              className={`tactile-btn rounded-xl border px-4 py-3 min-h-[48px] text-left text-sm font-semibold transition-colors ${
                                isRight
                                  ? 'border-[var(--semantic-success)] bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                                  : isWrong
                                  ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)] text-[var(--text-primary)]'
                                  : selected
                                  ? 'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {challengeChecked === 'idle' ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={
                            currentChallengeQ.kind === 'piano_note'
                              ? challengeSelectedMidi === null
                              : currentChallengeQ.kind === 'piano_chord'
                              ? challengeSelectedChord.length === 0
                              : !challengeSelectedOpt
                          }
                          onClick={checkChallengeAnswer}
                          className="tactile-btn theme-cta rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-bold disabled:opacity-40"
                        >
                          Check answer
                        </button>
                      </div>
                    ) : (
                      <div
                        role="status"
                        aria-live="polite"
                        className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                          challengeChecked === 'correct'
                            ? 'border-[var(--semantic-success)]/45 bg-[var(--semantic-success-soft)]'
                            : 'border-[var(--semantic-danger)]/45 bg-[var(--semantic-danger-soft)]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {challengeChecked === 'correct' ? (
                            <CheckCircle2 className="h-5 w-5 text-[var(--semantic-success)] shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-5 w-5 text-[var(--semantic-danger)] shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                          <div>
                            <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                              {challengeChecked === 'correct' ? 'Right on target!' : 'Not quite'}
                            </p>
                            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                              {currentChallengeQ.explanation}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={nextChallengeStep}
                          className="tactile-btn theme-cta rounded-xl px-4 py-2 min-h-[44px] text-xs font-bold"
                        >
                          {challengeIndex + 1 < challengeQuestions.length ? 'Next' : 'Finish challenge'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {CHALLENGE_CATALOG.map((ch) => {
                      const rec = progress.challengeBestByKey?.[ch.id];
                      return (
                        <div
                          key={ch.id}
                          className="theme-subtle rounded-xl border p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                              <span
                                className={
                                  ch.tier === 'Mastery'
                                    ? 'text-[var(--accent-secondary)] font-semibold'
                                    : ch.tier === 'Intermediate'
                                    ? 'text-[var(--accent-primary)] font-semibold'
                                    : 'text-[var(--semantic-success)] font-semibold'
                                }
                              >
                                {ch.tier}
                              </span>
                              <span className="text-[var(--text-muted)]">+{ch.xpReward} XP</span>
                            </div>
                            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                              {ch.title}
                            </h3>
                            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                              {ch.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                              {rec ? `Best: ${rec.bestScore}/${rec.total}` : 'Not played'}
                            </span>
                            <button
                              type="button"
                              onClick={() => startChallenge(ch.id)}
                              className="tactile-btn rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--bg-surface)] px-3 py-1.5 min-h-[38px] text-xs font-bold text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                            >
                              Start
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Tracked Memory Schedule */}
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
                              className="rounded-lg p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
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
                      className={`tactile-btn rounded-lg border px-3 py-2 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap ${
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
                      className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                    >
                      {showLabels ? 'Hide note names' : 'Show note names'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowShortcuts((v) => !v)}
                      className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[40px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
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
                  pianoTheme={settings.pianoTheme}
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
                        className="tactile-btn theme-cta inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 min-h-[38px] text-xs font-bold"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Play chord</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHeldMidis([])}
                        className="tactile-btn theme-elevated inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 min-h-[38px] text-xs font-medium text-[var(--text-secondary)]"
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
                      className="tactile-btn theme-surface flex h-11 w-11 items-center justify-center rounded-lg border text-[var(--text-primary)]"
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
                      className="tactile-btn theme-surface flex h-11 w-11 items-center justify-center rounded-lg border text-[var(--text-primary)]"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className="tactile-btn theme-elevated rounded-xl border px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                    >
                      Tap tempo
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetroSoundOn((v) => !v)}
                      className={`tactile-btn rounded-xl border px-3.5 py-2.5 min-h-[44px] text-xs font-semibold ${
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
                      className={`tactile-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-bold ${
                        metroRunning ? 'bg-[var(--semantic-danger)] text-white' : 'theme-cta'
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
                        className={`tactile-btn rounded-lg border px-3.5 py-2 min-h-[42px] text-xs font-semibold transition-colors ${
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
                        className={`rounded-lg border px-3 py-2 min-h-[38px] text-xs font-medium capitalize transition-colors ${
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

                <p className="text-xs text-[var(--text-muted)]">
                  Score at least 60% (3/5) to earn up to 20 XP and advance your Studio Listener challenge.
                </p>

                {earRoundComplete ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="theme-subtle rounded-xl border p-6 text-center space-y-4"
                  >
                    <Ear className="h-8 w-8 text-[var(--accent-primary)] mx-auto" aria-hidden="true" />
                    <div className="space-y-1">
                      <h3 className="font-display text-xl font-bold text-[var(--text-primary)]">
                        {earOutcome?.passed ? 'Listening Round Passed!' : 'Listening Round Complete'}
                      </h3>
                      <p className="text-sm text-[var(--text-secondary)]">
                        You identified{' '}
                        <strong className="text-[var(--text-primary)]">{earScore}</strong> of{' '}
                        {earQuestions.length} correctly (
                        {Math.round((earScore / earQuestions.length) * 100)}%).
                      </p>
                      <p className="font-mono-num text-xs font-semibold text-[var(--accent-primary)]">
                        {earOutcome && earOutcome.xpEarned > 0
                          ? `+${earOutcome.xpEarned} XP earned`
                          : earOutcome?.passed
                          ? 'Daily practice XP cap reached — progress recorded'
                          : 'Score 60%+ (3/5) on your next round to earn XP'}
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
                          role="status"
                          aria-live="polite"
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
                            className="tactile-btn theme-cta rounded-xl px-4 py-2 min-h-[44px] text-xs font-bold"
                          >
                            {earIndex + 1 < earQuestions.length ? 'Next question' : 'Finish round'}
                          </button>
                        </div>

                        <InteractivePiano
                          highlightedMidis={currentEarQuestion.midis}
                          pianoTheme={settings.pianoTheme}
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
                        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--semantic-danger)] px-4 py-2.5 min-h-[44px] text-xs font-bold text-white"
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={playFullProgression}
                        className="tactile-btn theme-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 min-h-[44px] text-xs font-bold"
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
                        className={`tactile-btn rounded-lg border px-2.5 py-1.5 min-h-[38px] font-mono-num text-xs font-semibold ${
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
                        className={`rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold capitalize ${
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
                      className="tactile-btn rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 min-h-[38px] text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/50 hover:text-[var(--text-primary)]"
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
                          className={`tactile-btn rounded-lg border py-2.5 px-2 min-h-[44px] text-center transition-colors ${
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
                  pianoTheme={settings.pianoTheme}
                  showLabels
                  compact
                />
              </div>
            </div>
          )}

          {/* TAB 5: CHORDS, SCALES, INVERSIONS & INTERVAL COMPARATOR */}
          {subTab === 'explorer' && (
            <div className="space-y-5">
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="theme-subtle flex items-center gap-2 rounded-xl border p-1">
                    <button
                      type="button"
                      onClick={() => setExplorerMode('chord')}
                      className={`rounded-lg px-3.5 py-1.5 min-h-[38px] text-xs font-semibold transition-colors ${
                        explorerMode === 'chord'
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Chords & Inversions
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerMode('scale')}
                      className={`rounded-lg px-3.5 py-1.5 min-h-[38px] text-xs font-semibold transition-colors ${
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
                    className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-4 py-2 min-h-[44px] text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>{explorerMode === 'chord' ? 'Hear voicing' : 'Hear scale'}</span>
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
                        className={`tactile-btn rounded-lg border py-2 px-1 min-h-[38px] text-xs font-semibold font-mono-num transition-colors ${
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
                              setChordInversion((inv) =>
                                Math.min(inv, c.intervals.length - 1) as 0 | 1 | 2 | 3
                              );
                            }}
                            className={`tactile-btn rounded-lg border px-3 py-2 min-h-[38px] text-xs font-medium transition-colors ${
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
                            className={`tactile-btn rounded-lg border px-3 py-2 min-h-[38px] text-xs font-medium transition-colors ${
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

                {explorerMode === 'chord' && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--text-muted)]">
                      Inversion (lowest bass note)
                    </span>
                    <div className="theme-subtle inline-flex flex-wrap rounded-xl border p-1 gap-1">
                      {[0, 1, 2, 3].slice(0, selectedChord.intervals.length).map((inv) => {
                        const label =
                          inv === 0
                            ? 'Root'
                            : inv === 1
                            ? '1st Inv'
                            : inv === 2
                            ? '2nd Inv'
                            : '3rd Inv';
                        const active = effectiveInversion === inv;
                        return (
                          <button
                            key={inv}
                            type="button"
                            onClick={() => setChordInversion(inv as 0 | 1 | 2 | 3)}
                            className={`rounded-lg px-3 py-1.5 min-h-[36px] text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-[var(--accent-secondary)] text-white'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="theme-subtle rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {chordSlashName}
                      {explorerMode === 'chord' && effectiveInversion > 0 && (
                        <span className="ml-2 text-xs font-normal text-[var(--accent-secondary)]">
                          ({bassPitchLabel} in bass)
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {explorerMode === 'chord'
                        ? selectedChord.description
                        : `${selectedScale.description} Formula: ${selectedScale.formula}`}
                    </p>
                  </div>
                  <p className="font-mono-num text-xs font-semibold text-[var(--accent-primary)] shrink-0">
                    {explorerMidis.map((m) => midiToNoteName(m, selectedRoot.preferFlat)).join(' · ')}
                  </p>
                </div>

                <InteractivePiano
                  highlightedMidis={explorerMidis}
                  pianoTheme={settings.pianoTheme}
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

              {/* Interval Comparator */}
              <div className="theme-surface rounded-2xl border p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <ArrowLeftRight className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                      <span>Interval Comparator</span>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      Compare two intervals side-by-side above {selectedRoot.label.split(' ')[0]}4 to train your ear on subtle color shifts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const base = selectedRoot.midiBase;
                      audioEngine.playSequence([base, base + intervalASemi], 360, 0.6);
                      window.setTimeout(() => {
                        audioEngine.playSequence([base, base + intervalBSemi], 360, 0.75);
                      }, 1050);
                    }}
                    className="tactile-btn theme-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[42px] text-xs font-bold whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Compare A → B</span>
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      label: 'Interval A',
                      value: intervalASemi,
                      setter: setIntervalASemi,
                      accent: 'text-[var(--accent-primary)]',
                    },
                    {
                      label: 'Interval B',
                      value: intervalBSemi,
                      setter: setIntervalBSemi,
                      accent: 'text-[var(--accent-secondary)]',
                    },
                  ].map((side) => {
                    const base = selectedRoot.midiBase;
                    const top = base + side.value;
                    return (
                      <div key={side.label} className="theme-subtle rounded-xl border p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-display text-xs font-bold uppercase tracking-wide ${side.accent}`}>
                            {side.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => audioEngine.playSequence([base, top], 380, 0.75)}
                            className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-[var(--text-primary)]"
                          >
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Hear</span>
                          </button>
                        </div>

                        <select
                          aria-label={`${side.label} selector`}
                          value={side.value}
                          onChange={(e) => side.setter(Number(e.target.value))}
                          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 min-h-[42px] text-sm font-medium text-[var(--text-primary)]"
                        >
                          {Object.entries(INTERVAL_NAMES)
                            .filter(([s]) => Number(s) > 0)
                            .map(([semi, name]) => (
                              <option key={semi} value={semi}>
                                {name} ({semi} {Number(semi) === 1 ? 'half step' : 'half steps'})
                              </option>
                            ))}
                        </select>

                        <p className="font-mono-num text-xs text-[var(--text-secondary)]">
                          {midiToNoteName(base, selectedRoot.preferFlat)} →{' '}
                          {midiToNoteName(top, selectedRoot.preferFlat)} · {side.value} half steps
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <CircleOfFifthsSVG />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
