import { ClefType, Exercise, RichExerciseFeedback, StaffNoteSpec } from '../types/theory';
import { getIntervalName, midiToNoteName, midiToPitchClass } from './musicTheory';

export interface UserAnswerSnapshot {
  selectedOptionId?: string | null;
  selectedStaffLetter?: string | null;
  selectedStaffMidi?: number | null;
  selectedPianoMidi?: number | null;
  selectedChordMidis?: number[];
  selectedSequenceIds?: string[];
}

interface UnitPedagogy {
  conceptSummary: string;
  example: string;
  takeaway: string;
}

const UNIT_PEDAGOGY: Record<string, UnitPedagogy> = {
  'unit-1': {
    conceptSummary:
      'Piano keys repeat in 12-note octaves anchored by groups of two and three black keys. Sharps (#) step one key right; flats (b) step one key left.',
    example: 'C sits just left of 2 black keys; C# and Db share the black key immediately right of C.',
    takeaway: 'Use the 2- and 3-black-key groups as visual anchors before naming any key.',
  },
  'unit-2': {
    conceptSummary:
      'Staff lines and spaces map pitch vertically from bottom to top. Treble clef marks G4 on line 2; bass clef marks F3 on line 4.',
    example: 'Treble spaces spell F-A-C-E from bottom to top; bass spaces spell A-C-E-G.',
    takeaway: 'Anchor yourself to the clef reference line (G in treble, F in bass) and step alphabetically.',
  },
  'unit-3': {
    conceptSummary:
      'Time signatures show how many beats fill each measure (top number) and which note gets 1 beat (bottom number). Subdivision splits beats cleanly.',
    example: 'In 4/4, four quarter-note beats fill a bar, counted "1 - 2 - 3 - 4" or "1 & 2 & 3 & 4 &".',
    takeaway: 'Top number = beats per measure; bottom number = beat note value (4 = quarter, 8 = eighth).',
  },
  'unit-4': {
    conceptSummary:
      'Intervals measure exact pitch distance in half steps (semitones). Every quality—minor 2nd, major 3rd, perfect 5th—has a fixed semitone count.',
    example: 'C to E is 4 half steps (Major 3rd); C to G is 7 half steps (Perfect 5th).',
    takeaway: 'Count every adjacent white and black key after your starting note—don’t count the start key as 1.',
  },
  'unit-5': {
    conceptSummary:
      'Scales follow fixed step formulas. Major uses W-W-H-W-W-W-H, and every major key shares its exact key signature with a relative minor 3 half steps below.',
    example: 'G Major needs F# (1 sharp) so the 7th-to-root step stays a half step; its relative minor is E Minor.',
    takeaway: 'Clockwise on the Circle of Fifths adds sharps (+7 half steps); counter-clockwise adds flats.',
  },
  'unit-6': {
    conceptSummary:
      'Triads stack a Root, 3rd, and 5th (Major = 4+3 half steps; Minor = 3+4). Adding a 7th on top creates rich Major 7th, Dominant 7th, or Minor 7th chords.',
    example: 'C Major = C–E–G; Cmaj7 adds B (11 half steps), while C7 adds Bb (10 half steps).',
    takeaway: 'The 3rd gives a chord its major/minor mood; the 7th determines whether it rests or pulls forward.',
  },
  'unit-7': {
    conceptSummary:
      'Diatonic chords are built from the home scale and labeled with Roman numerals. Tonic (I/vi) feels settled, Predominant (ii/IV) moves away, and Dominant (V/vii°) pulls back home.',
    example: 'In C Major, ii–V–I plays Dm -> G -> C, ending with a decisive Authentic Cadence.',
    takeaway: 'Capital Roman numerals = Major chords; lowercase = Minor chords.',
  },
  'unit-8': {
    conceptSummary:
      'Advanced harmony bends or expands the home key using modes, borrowed minor chords (modal interchange), secondary dominants (V/x), and 9th/11th/13th extensions.',
    example: 'In C Major, borrowing Fm (iv) adds bittersweet pull back to C, while D7 acts as V7/V leading into G.',
    takeaway: 'Guide tones (3rd and 7th) anchor smooth voice leading even when chords borrow or extend.',
  },
};

const CORRECT_HEADLINES = ['Spot on', 'Nice work', 'Clean answer', 'Locked in', 'Great ear'];

function getCorrectLabel(exercise: Exercise): string {
  if (
    (exercise.type === 'multiple_choice' ||
      exercise.type === 'interval_match' ||
      exercise.type === 'rhythm_count' ||
      exercise.type === 'predict_next') &&
    exercise.options
  ) {
    const match = exercise.options.find((o) => o.id === exercise.correctOptionId);
    return match?.label ?? 'Correct option';
  }
  if (exercise.type === 'staff_note' && exercise.targetStaffNote) {
    const useFlat = Boolean(exercise.targetStaffNote.preferFlat);
    return midiToNoteName(exercise.targetStaffNote.midi, useFlat);
  }
  if (exercise.type === 'piano_key' && exercise.targetMidi !== undefined) {
    return exercise.acceptAnyOctave
      ? `${midiToPitchClass(exercise.targetMidi)} (any octave)`
      : midiToNoteName(exercise.targetMidi);
  }
  if (exercise.type === 'chord_build' && exercise.targetChordMidis) {
    return exercise.targetChordMidis.map((m) => midiToPitchClass(m)).join(' · ');
  }
  if (exercise.type === 'sequence_order' && exercise.sequenceItems && exercise.correctSequenceOrder) {
    return exercise.correctSequenceOrder
      .map((id) => exercise.sequenceItems?.find((it) => it.id === id)?.label ?? id)
      .join(' → ');
  }
  return 'Correct answer';
}

function getDemoAudioForExercise(exercise: Exercise): {
  demoMidis?: number[];
  demoKind?: 'note' | 'chord' | 'sequence';
} {
  if (exercise.audioPrompt?.midis && exercise.audioPrompt.midis.length > 0) {
    const kind =
      exercise.audioPrompt.kind === 'chord'
        ? 'chord'
        : exercise.audioPrompt.kind === 'note'
        ? 'note'
        : 'sequence';
    return { demoMidis: exercise.audioPrompt.midis, demoKind: kind };
  }
  if (exercise.type === 'piano_key' && exercise.targetMidi !== undefined) {
    return { demoMidis: [exercise.targetMidi], demoKind: 'note' };
  }
  if (exercise.type === 'chord_build' && exercise.targetChordMidis?.length) {
    return { demoMidis: exercise.targetChordMidis, demoKind: 'chord' };
  }
  if (exercise.type === 'staff_note' && exercise.targetStaffNote) {
    return { demoMidis: [exercise.targetStaffNote.midi], demoKind: 'note' };
  }
  if (exercise.type === 'sequence_order' && exercise.sequenceItems && exercise.correctSequenceOrder) {
    const midis = exercise.correctSequenceOrder
      .map((id) => exercise.sequenceItems?.find((it) => it.id === id)?.midi)
      .filter((m): m is number => typeof m === 'number');
    if (midis.length > 0) return { demoMidis: midis, demoKind: 'sequence' };
  }
  return {};
}

function getStaffDemoForExercise(exercise: Exercise): {
  staffDemoNotes?: StaffNoteSpec[];
  staffClef?: ClefType;
} {
  if (exercise.type === 'staff_note' && exercise.targetStaffNote) {
    return {
      staffDemoNotes: [exercise.targetStaffNote],
      staffClef: exercise.staffClef ?? 'treble',
    };
  }
  if (exercise.type === 'interval_match' && exercise.audioPrompt?.midis && exercise.audioPrompt.midis.length >= 2) {
    return {
      staffDemoNotes: exercise.audioPrompt.midis.map((m) => ({ midi: m, duration: 'half' })),
      staffClef: exercise.audioPrompt.midis[0] < 58 ? 'bass' : 'treble',
    };
  }
  if (exercise.type === 'chord_build' && exercise.targetChordMidis?.length) {
    return {
      staffDemoNotes: exercise.targetChordMidis.map((m) => ({ midi: m, duration: 'quarter' })),
      staffClef: exercise.targetChordMidis[0] < 57 ? 'bass' : 'treble',
    };
  }
  if (exercise.patternStaffNotes?.length) {
    return {
      staffDemoNotes: exercise.patternStaffNotes,
      staffClef: exercise.staffClef ?? 'treble',
    };
  }
  return {};
}

function buildSpecificConceptTakeaway(exercise: Exercise, unitId: string): {
  conceptExplanation: string;
  example: string;
  takeaway: string;
} {
  const unitInfo = UNIT_PEDAGOGY[unitId] ?? UNIT_PEDAGOGY['unit-1'];
  const tag = exercise.conceptTag.toLowerCase();

  if (tag.includes('enharmonic')) {
    return {
      conceptExplanation:
        'Enharmonic notes are two spellings for the exact same piano key—sharps raise the lower letter, flats lower the upper letter.',
      example: 'Moving one key up from C gives C#; moving one key down from D lands on that same key as Db.',
      takeaway: 'C# = Db, F# = Gb, and G# = Ab on the keyboard.',
    };
  }
  if (tag.includes('middle c')) {
    return {
      conceptExplanation:
        'Middle C (C4) sits near the center of the piano and acts as the bridge ledger line between treble and bass clefs.',
      example: 'On the staff, Middle C sits on its own short ledger line directly below the treble staff (or above the bass staff).',
      takeaway: 'C4 is Middle C — immediately left of the center 2-black-key pair.',
    };
  }
  if (tag.includes('treble') || tag.includes('bass') || tag.includes('ledger')) {
    return {
      conceptExplanation:
        'Each line and space on the staff steps up by one musical letter. Knowing one landmark line lets you count directly to any neighbor.',
      example:
        exercise.staffClef === 'bass'
          ? 'In Bass Clef, bottom-to-top lines are G-B-D-F-A and spaces are A-C-E-G.'
          : 'In Treble Clef, spaces spell F-A-C-E and lines read E-G-B-D-F from bottom to top.',
      takeaway:
        exercise.staffClef === 'bass'
          ? 'Bass Clef dots frame F3 (4th line); spaces spell All Cows Eat Grass (A-C-E-G).'
          : 'Treble spaces spell F-A-C-E from bottom to top.',
    };
  }
  if (tag.includes('syncopation')) {
    return {
      conceptExplanation:
        'Syncopation shifts musical emphasis away from expected strong beats (1 and 3) onto weak beats or off-beat "and" subdivisions.',
      example: 'Counting "1 & 2 & 3 & 4 &" and accenting the "&" of beat 2 creates instant forward bounce.',
      takeaway: 'Off-beat accents = syncopation; steady 1 & 3 accents = on-beat pulse.',
    };
  }
  if (
    tag.includes('3rd') ||
    tag.includes('5th') ||
    tag.includes('4th') ||
    tag.includes('tritone') ||
    tag.includes('half step') ||
    tag.includes('whole step') ||
    tag.includes('interval')
  ) {
    return {
      conceptExplanation:
        'Intervals depend on exact half-step count: Minor 2nd = 1, Major 2nd = 2, Minor 3rd = 3, Major 3rd = 4, Perfect 4th = 5, Tritone = 6, Perfect 5th = 7.',
      example: 'From C: C->E is 4 half steps (Major 3rd), C->Eb is 3 (Minor 3rd), and C->G is 7 (Perfect 5th).',
      takeaway: 'Major intervals are 1 half step wider than their Minor counterparts.',
    };
  }
  if (tag.includes('relative minor') || tag.includes('relative major') || tag.includes('circle of fifths') || tag.includes('key signature')) {
    return {
      conceptExplanation:
        'Every Major scale has a Relative Minor sharing the exact same notes and key signature, starting on the 6th scale degree (3 half steps below the Major root).',
      example: 'C Major and A Minor both have zero sharps or flats; G Major and E Minor both use one sharp (F#).',
      takeaway: 'Count down 3 half steps from any Major root to find its Relative Minor.',
    };
  }
  if (tag.includes('inversion') || tag.includes('slash')) {
    return {
      conceptExplanation:
        'Chord inversions keep the exact same pitch classes while placing a chord tone other than the root in the lowest bass position (written Root/Bass).',
      example: 'C/E plays C Major (C-E-G) with E as the lowest note — that is 1st inversion.',
      takeaway: 'In slash notation (X/Y), X is the chord above and Y is the lowest bass note.',
    };
  }
  if (tag.includes('maj7') || tag.includes('dom7') || tag.includes('dm7') || tag.includes('7th')) {
    return {
      conceptExplanation:
        'Seventh chords stack one more 3rd above a triad: Maj7 adds an 11-semitone major 7th; Dominant 7th adds a 10-semitone minor 7th over a major triad.',
      example: 'Cmaj7 = C-E-G-B (dreamy); G7 = G-B-D-F (contains the B–F tritone pulling toward C).',
      takeaway: 'Maj7 = major triad + major 7th; Dom7 = major triad + minor 7th.',
    };
  }

  return {
    conceptExplanation: unitInfo.conceptSummary,
    example: unitInfo.example,
    takeaway: unitInfo.takeaway,
  };
}

export function buildRichExerciseFeedback(
  exercise: Exercise,
  userAttempt: UserAnswerSnapshot,
  isCorrect: boolean,
  unitId: string,
  questionIndex: number
): RichExerciseFeedback {
  const correctAnswerLabel = getCorrectLabel(exercise);
  const { demoMidis, demoKind } = getDemoAudioForExercise(exercise);
  const { staffDemoNotes, staffClef } = getStaffDemoForExercise(exercise);
  const { conceptExplanation, example, takeaway } = buildSpecificConceptTakeaway(exercise, unitId);

  let semitoneDistance: number | undefined;
  let noteBreakdown: string[] | undefined;

  if (exercise.type === 'interval_match' && exercise.audioPrompt?.midis && exercise.audioPrompt.midis.length >= 2) {
    const [low, high] = exercise.audioPrompt.midis;
    semitoneDistance = Math.abs(high - low);
    noteBreakdown = [`${midiToNoteName(low)} → ${midiToNoteName(high)} (${semitoneDistance} semitones)`];
  } else if (exercise.type === 'chord_build' && exercise.targetChordMidis?.length) {
    const sorted = [...exercise.targetChordMidis].sort((a, b) => a - b);
    noteBreakdown = sorted.map((m, idx) => {
      if (idx === 0) return `${midiToPitchClass(m)} (Root)`;
      const diff = ((m - sorted[0]) % 12 + 12) % 12;
      return `${midiToPitchClass(m)} (+${diff} semitones · ${getIntervalName(diff)})`;
    });
  } else if (exercise.type === 'piano_key' && exercise.targetMidi !== undefined) {
    noteBreakdown = [`Target key: ${midiToNoteName(exercise.targetMidi)}`];
  }

  if (isCorrect) {
    const headline = CORRECT_HEADLINES[questionIndex % CORRECT_HEADLINES.length];
    const showBriefWhy = questionIndex % 2 === 0;
    return {
      isCorrect: true,
      headline,
      correctAnswerLabel,
      whyRight: showBriefWhy ? exercise.explanation : undefined,
      conceptExplanation,
      example,
      takeaway,
      semitoneDistance,
      noteBreakdown,
      staffDemoNotes,
      staffClef,
      demoMidis,
      demoKind,
    };
  }

  let whyWrong = 'That choice does not match the target pitch or rule for this prompt.';

  if (
    exercise.type === 'piano_key' &&
    exercise.targetMidi !== undefined &&
    userAttempt.selectedPianoMidi !== null &&
    userAttempt.selectedPianoMidi !== undefined
  ) {
    const userMidi = userAttempt.selectedPianoMidi;
    const userNote = midiToNoteName(userMidi);
    const targetPc = midiToPitchClass(exercise.targetMidi);
    const userPc = midiToPitchClass(userMidi);

    if (exercise.acceptAnyOctave) {
      const semiDiff = (((userMidi - exercise.targetMidi) % 12) + 12) % 12;
      const dist = Math.min(semiDiff, 12 - semiDiff);
      semitoneDistance = dist;
      whyWrong = `You tapped ${userNote} (${userPc}), which is ${getIntervalName(dist)} (${dist} semitone${dist === 1 ? '' : 's'}) away from ${targetPc}.`;
    } else if (userPc === targetPc && userMidi !== exercise.targetMidi) {
      const octDiff = Math.round((userMidi - exercise.targetMidi) / 12);
      semitoneDistance = Math.abs(userMidi - exercise.targetMidi);
      whyWrong = `You tapped ${userNote} — right note letter (${userPc}), but ${
        octDiff > 0 ? 'an octave too high' : 'an octave too low'
      }. The prompt asked specifically for ${correctAnswerLabel}.`;
    } else {
      const diff = userMidi - exercise.targetMidi;
      semitoneDistance = Math.abs(diff);
      const dir = diff > 0 ? 'higher (to the right)' : 'lower (to the left)';
      whyWrong = `You tapped ${userNote}, which is ${Math.abs(diff)} half ${
        Math.abs(diff) === 1 ? 'step' : 'steps'
      } ${dir} than ${correctAnswerLabel}.`;
    }
  } else if (exercise.type === 'chord_build' && exercise.targetChordMidis) {
    const targetPcs = Array.from(
      new Set(exercise.targetChordMidis.map((m) => midiToPitchClass(m)))
    );
    const userMidis = userAttempt.selectedChordMidis ?? [];
    const userPcs = Array.from(new Set(userMidis.map((m) => midiToPitchClass(m))));

    const missing = targetPcs.filter((pc) => !userPcs.includes(pc));
    const extra = userPcs.filter((pc) => !targetPcs.includes(pc));

    const parts: string[] = [];
    if (userPcs.length > 0) {
      parts.push(`You built ${userPcs.join(' – ')}`);
    } else {
      parts.push('No chord notes were selected');
    }
    if (missing.length > 0) {
      parts.push(`missing ${missing.join(', ')}`);
    }
    if (extra.length > 0) {
      parts.push(`with extra/wrong note${extra.length > 1 ? 's' : ''} ${extra.join(', ')}`);
    }
    whyWrong = `${parts.join(', ')}.`;
  } else if (exercise.type === 'staff_note' && exercise.targetStaffNote) {
    const clefLabel = (exercise.staffClef ?? 'treble') === 'bass' ? 'Bass' : 'Treble';
    const targetNote = midiToNoteName(
      exercise.targetStaffNote.midi,
      Boolean(exercise.targetStaffNote.preferFlat)
    );
    if (exercise.staffMode === 'pick_on_staff' && typeof userAttempt.selectedStaffMidi === 'number') {
      const pickedName = midiToNoteName(userAttempt.selectedStaffMidi);
      const diff = Math.abs(userAttempt.selectedStaffMidi - exercise.targetStaffNote.midi);
      semitoneDistance = diff;
      whyWrong = `You placed the note on ${pickedName}, while ${targetNote} sits ${
        userAttempt.selectedStaffMidi > exercise.targetStaffNote.midi ? 'lower' : 'higher'
      } on the ${clefLabel} staff.`;
    } else {
      const picked = userAttempt.selectedStaffLetter ?? 'none';
      whyWrong = `You chose ${picked}, while that note position on the ${clefLabel} staff reads as ${targetNote}.`;
    }
  } else if (
    exercise.type === 'sequence_order' &&
    exercise.sequenceItems &&
    exercise.correctSequenceOrder
  ) {
    const userLabels = (userAttempt.selectedSequenceIds ?? []).map(
      (id) => exercise.sequenceItems?.find((it) => it.id === id)?.label ?? id
    );
    whyWrong =
      userLabels.length > 0
        ? `You ordered: ${userLabels.join(' → ')}. Check how each step progresses cleanly in pitch or scale order.`
        : 'Complete the sequence order from first to last.';
  } else if (
    (exercise.type === 'multiple_choice' ||
      exercise.type === 'interval_match' ||
      exercise.type === 'rhythm_count' ||
      exercise.type === 'predict_next') &&
    exercise.options
  ) {
    const pickedOpt = exercise.options.find((o) => o.id === userAttempt.selectedOptionId);
    if (pickedOpt) {
      whyWrong = `You picked "${pickedOpt.label}", which doesn't match here: ${exercise.explanation}`;
    } else {
      whyWrong = exercise.explanation;
    }
  }

  return {
    isCorrect: false,
    headline: 'Let’s unpack that',
    correctAnswerLabel,
    whyWrong,
    conceptExplanation: `${exercise.explanation} ${conceptExplanation}`,
    example,
    takeaway,
    semitoneDistance,
    noteBreakdown,
    staffDemoNotes,
    staffClef,
    demoMidis,
    demoKind,
  };
}
