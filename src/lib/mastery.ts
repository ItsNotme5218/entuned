import {
  ConceptMasteryRecord,
  Exercise,
  MasteryConceptId,
  MasteryLevel,
} from '../types/theory';

export interface MasteryConceptDefinition {
  id: MasteryConceptId;
  title: string;
  shortLabel: string;
  description: string;
  unitHint: string;
}

export const MASTERY_CONCEPTS: MasteryConceptDefinition[] = [
  {
    id: 'note_id',
    title: 'Note Identification',
    shortLabel: 'Notes',
    description: 'Musical alphabet cycle, sharps, flats, and enharmonic spellings.',
    unitHint: 'Unit 1',
  },
  {
    id: 'piano_recognition',
    title: 'Piano Key Recognition',
    shortLabel: 'Keyboard',
    description: 'Locating Middle C, octaves, and black/white key landmarks rapidly.',
    unitHint: 'Unit 1',
  },
  {
    id: 'staff_reading',
    title: 'Staff Reading',
    shortLabel: 'Staff',
    description: 'Treble and bass clef lines, spaces, and ledger lines.',
    unitHint: 'Unit 2',
  },
  {
    id: 'rhythm',
    title: 'Rhythm & Meter',
    shortLabel: 'Rhythm',
    description: 'Beat values, time signatures, subdivisions, and syncopation.',
    unitHint: 'Unit 3',
  },
  {
    id: 'intervals',
    title: 'Intervals',
    shortLabel: 'Intervals',
    description: 'Half steps, whole steps, 2nds, 3rds, 4ths, 5ths, and tritones.',
    unitHint: 'Unit 4',
  },
  {
    id: 'scales',
    title: 'Major & Minor Scales',
    shortLabel: 'Scales',
    description: 'Step formulas, harmonic/natural minor, and scale modes.',
    unitHint: 'Unit 5 & 8',
  },
  {
    id: 'key_signatures',
    title: 'Key Signatures',
    shortLabel: 'Keys',
    description: 'Sharps, flats, relative minors, and the Circle of Fifths.',
    unitHint: 'Unit 5',
  },
  {
    id: 'chord_id',
    title: 'Chord Identification',
    shortLabel: 'Chord ID',
    description: 'Recognizing major, minor, diminished, 7th, and inverted chords.',
    unitHint: 'Unit 6 & 7',
  },
  {
    id: 'chord_build',
    title: 'Chord Construction',
    shortLabel: 'Chord Build',
    description: 'Voicing triads, 7ths, and diatonic progressions on the keyboard.',
    unitHint: 'Unit 6–8',
  },
  {
    id: 'ear_training',
    title: 'Ear Training',
    shortLabel: 'Ear',
    description: 'Recognizing pitches, intervals, qualities, and cadences by sound.',
    unitHint: 'Studio & Check-ins',
  },
];

export const MASTERY_LEVEL_META: Record<
  MasteryLevel,
  { label: string; shortLabel: string; rank: number }
> = {
  not_started: { label: 'Not started', shortLabel: 'New', rank: 0 },
  learning: { label: 'Learning', shortLabel: 'Learning', rank: 1 },
  developing: { label: 'Developing', shortLabel: 'Developing', rank: 2 },
  confident: { label: 'Confident', shortLabel: 'Confident', rank: 3 },
  mastered: { label: 'Mastered', shortLabel: 'Mastered', rank: 4 },
};

export function createEmptyConceptMasteryMap(): Record<MasteryConceptId, ConceptMasteryRecord> {
  const map = {} as Record<MasteryConceptId, ConceptMasteryRecord>;
  for (const def of MASTERY_CONCEPTS) {
    map[def.id] = {
      conceptId: def.id,
      attempts: 0,
      correct: 0,
      recentResults: [],
      streak: 0,
      sessionsPracticed: 0,
      daysPracticed: [],
      lastPracticedAt: 0,
      level: 'not_started',
    };
  }
  return map;
}

export function getRollingAccuracy(record: ConceptMasteryRecord): number {
  if (record.recentResults.length > 0) {
    const wins = record.recentResults.filter(Boolean).length;
    return wins / record.recentResults.length;
  }
  if (record.attempts > 0) {
    return record.correct / record.attempts;
  }
  return 0;
}

/**
 * Explainable 5-stage mastery classifier.
 * Requires sustained accuracy over multiple attempts & sessions to reach 'mastered',
 * and naturally steps down if recent accuracy dips.
 */
export function computeMasteryLevel(record: ConceptMasteryRecord): MasteryLevel {
  if (record.attempts <= 0) return 'not_started';

  const recentAcc = getRollingAccuracy(record);
  const overallAcc = record.attempts > 0 ? record.correct / record.attempts : 0;
  const blendedAcc = record.recentResults.length >= 3 ? recentAcc : (recentAcc + overallAcc) / 2;

  if (
    record.attempts >= 8 &&
    blendedAcc >= 0.88 &&
    record.streak >= 3 &&
    (record.sessionsPracticed >= 3 || record.daysPracticed.length >= 2)
  ) {
    return 'mastered';
  }

  if (
    record.attempts >= 6 &&
    blendedAcc >= 0.76 &&
    record.streak >= 2 &&
    record.sessionsPracticed >= 2
  ) {
    return 'confident';
  }

  if (record.attempts >= 4 && blendedAcc >= 0.58) {
    return 'developing';
  }

  return 'learning';
}

export function mapExerciseToMasteryConcept(
  exercise: Exercise,
  unitId: string
): MasteryConceptId {
  const tag = exercise.conceptTag.toLowerCase();

  // Explicit ear / listening items
  if (
    tag.includes('ear') ||
    tag.includes('recognition') && exercise.audioPrompt?.kind !== undefined ||
    (exercise.audioPrompt &&
      (exercise.type === 'interval_match' ||
        tag.includes('quality by ear') ||
        tag.includes('7th chord ear')))
  ) {
    return 'ear_training';
  }

  if (exercise.type === 'staff_note' || tag.includes('treble') || tag.includes('bass') || tag.includes('ledger') || tag.includes('staff')) {
    return 'staff_reading';
  }

  if (exercise.type === 'rhythm_count' || unitId === 'unit-3' || tag.includes('syncopation') || tag.includes('beat') || tag.includes('meter') || tag.includes('eighth') || tag.includes('measure') || tag.includes('subdivision') || tag.includes('duration') || tag.includes('rest')) {
    return 'rhythm';
  }

  if (exercise.type === 'chord_build') {
    return 'chord_build';
  }

  if (
    tag.includes('key signature') ||
    tag.includes('circle of fifths') ||
    tag.includes('order of flats') ||
    tag.includes('order of sharps') ||
    tag.includes('relative minor') ||
    tag.includes('relative major')
  ) {
    return 'key_signatures';
  }

  if (
    tag.includes('scale') ||
    tag.includes('dorian') ||
    tag.includes('lydian') ||
    tag.includes('mixolydian') ||
    tag.includes('phrygian') ||
    tag.includes('leading tone') ||
    tag.includes('major sharp') ||
    tag.includes('major flat') ||
    tag.includes('parallel minor')
  ) {
    return 'scales';
  }

  if (
    unitId === 'unit-4' ||
    tag.includes('interval') ||
    tag.includes('half step') ||
    tag.includes('whole step') ||
    tag.includes('tritone') ||
    tag.includes('3rd') ||
    tag.includes('4th') ||
    tag.includes('5th') ||
    tag.includes('2nd')
  ) {
    return 'intervals';
  }

  if (
    unitId === 'unit-6' ||
    unitId === 'unit-7' ||
    unitId === 'unit-8' ||
    tag.includes('triad') ||
    tag.includes('chord') ||
    tag.includes('inversion') ||
    tag.includes('slash') ||
    tag.includes('cadence') ||
    tag.includes('roman') ||
    tag.includes('diatonic') ||
    tag.includes('dominant') ||
    tag.includes('extension') ||
    tag.includes('guide tone') ||
    tag.includes('modulation') ||
    tag.includes('modal interchange')
  ) {
    return 'chord_id';
  }

  if (
    exercise.type === 'piano_key' &&
    (unitId === 'unit-1' || tag.includes('landmark') || tag.includes('middle c') || tag.includes('octave'))
  ) {
    return 'piano_recognition';
  }

  if (exercise.type === 'piano_key') {
    return 'piano_recognition';
  }

  return 'note_id';
}

export function applyConceptAttempt(
  currentMap: Record<MasteryConceptId, ConceptMasteryRecord>,
  conceptId: MasteryConceptId,
  isCorrect: boolean,
  dateKey: string,
  now: number = Date.now(),
  incrementSession = false
): Record<MasteryConceptId, ConceptMasteryRecord> {
  const prev = currentMap[conceptId] ?? {
    conceptId,
    attempts: 0,
    correct: 0,
    recentResults: [],
    streak: 0,
    sessionsPracticed: 0,
    daysPracticed: [],
    lastPracticedAt: 0,
    level: 'not_started' as MasteryLevel,
  };

  const nextRecent = [...prev.recentResults, isCorrect].slice(-10);
  const nextDays = prev.daysPracticed.includes(dateKey)
    ? prev.daysPracticed
    : [...prev.daysPracticed, dateKey].slice(-14);

  const nextRecord: ConceptMasteryRecord = {
    ...prev,
    attempts: prev.attempts + 1,
    correct: prev.correct + (isCorrect ? 1 : 0),
    recentResults: nextRecent,
    streak: isCorrect ? prev.streak + 1 : 0,
    sessionsPracticed: Math.max(
      1,
      prev.sessionsPracticed + (incrementSession || prev.sessionsPracticed === 0 ? 1 : 0)
    ),
    daysPracticed: nextDays,
    lastPracticedAt: now,
    level: 'learning',
  };

  nextRecord.level = computeMasteryLevel(nextRecord);

  return {
    ...currentMap,
    [conceptId]: nextRecord,
  };
}

export function bumpConceptsSessionCount(
  currentMap: Record<MasteryConceptId, ConceptMasteryRecord>,
  conceptIds: MasteryConceptId[],
  dateKey: string,
  now: number = Date.now()
): Record<MasteryConceptId, ConceptMasteryRecord> {
  const unique = Array.from(new Set(conceptIds));
  if (unique.length === 0) return currentMap;
  const next = { ...currentMap };
  for (const cid of unique) {
    const prev = next[cid];
    if (!prev) continue;
    const nextDays = prev.daysPracticed.includes(dateKey)
      ? prev.daysPracticed
      : [...prev.daysPracticed, dateKey].slice(-14);
    const updated: ConceptMasteryRecord = {
      ...prev,
      sessionsPracticed: prev.sessionsPracticed + 1,
      daysPracticed: nextDays,
      lastPracticedAt: Math.max(prev.lastPracticedAt, now),
    };
    updated.level = computeMasteryLevel(updated);
    next[cid] = updated;
  }
  return next;
}

export function getMasteryDefinition(conceptId: MasteryConceptId): MasteryConceptDefinition {
  return MASTERY_CONCEPTS.find((c) => c.id === conceptId) ?? MASTERY_CONCEPTS[0];
}
