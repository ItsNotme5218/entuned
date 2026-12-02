import { ClefType } from '../types/theory';

export interface PianoKeyInfo {
  midi: number;
  noteName: string; // e.g., C4, C#4
  pitchClass: string; // e.g., C, C#
  flatPitchClass: string; // e.g., C, Db
  octave: number;
  isBlack: boolean;
  whiteIndex: number; // index among white keys, or left white anchor for black keys
  keyboardShortcut?: string;
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NATURAL_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

const KEYBOARD_MAP: Record<number, string> = {
  48: 'Z', 49: 'S', 50: 'X', 51: 'D', 52: 'C', 53: 'V', 54: 'G', 55: 'B', 56: 'H', 57: 'N', 58: 'J', 59: 'M',
  60: 'Q', 61: '2', 62: 'W', 63: '3', 64: 'E', 65: 'R', 66: '5', 67: 'T', 68: '6', 69: 'Y', 70: '7', 71: 'U', 72: 'I',
};

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToPitchClass(midi: number, preferFlat = false): string {
  const idx = ((midi % 12) + 12) % 12;
  return preferFlat ? FLAT_NAMES[idx] : SHARP_NAMES[idx];
}

export function midiToNoteName(midi: number, preferFlat = false): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${midiToPitchClass(midi, preferFlat)}${octave}`;
}

export function isBlackMidi(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export function buildPianoKeys(startMidi = 48, endMidi = 72): PianoKeyInfo[] {
  const keys: PianoKeyInfo[] = [];
  let whiteCount = 0;

  for (let midi = startMidi; midi <= endMidi; midi++) {
    const black = isBlackMidi(midi);
    const octave = Math.floor(midi / 12) - 1;
    const pcSharp = midiToPitchClass(midi, false);
    const pcFlat = midiToPitchClass(midi, true);

    keys.push({
      midi,
      noteName: `${pcSharp}${octave}`,
      pitchClass: pcSharp,
      flatPitchClass: pcFlat,
      octave,
      isBlack: black,
      whiteIndex: black ? whiteCount - 1 : whiteCount,
      keyboardShortcut: KEYBOARD_MAP[midi],
    });

    if (!black) {
      whiteCount++;
    }
  }
  return keys;
}

export const KEYBOARD_SHORTCUT_TO_MIDI: Record<string, number> = Object.entries(KEYBOARD_MAP).reduce(
  (acc, [midi, key]) => {
    acc[key.toLowerCase()] = Number(midi);
    return acc;
  },
  {} as Record<string, number>
);

export interface ScaleDefinition {
  id: string;
  name: string;
  intervals: number[]; // semitones from root
  formula: string;
  description: string;
}

export const SCALE_DEFINITIONS: ScaleDefinition[] = [
  { id: 'major', name: 'Major (Ionian)', intervals: [0, 2, 4, 5, 7, 9, 11], formula: 'W-W-H-W-W-W-H', description: 'Bright, resolved seven-note foundation scale.' },
  { id: 'natural_minor', name: 'Natural Minor (Aeolian)', intervals: [0, 2, 3, 5, 7, 8, 10], formula: 'W-H-W-W-H-W-W', description: 'Reflective, darker counterpart to the major scale.' },
  { id: 'harmonic_minor', name: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11], formula: 'W-H-W-W-H-3H-H', description: 'Minor scale with a raised 7th creating strong pull to the tonic.' },
  { id: 'dorian', name: 'Dorian Mode', intervals: [0, 2, 3, 5, 7, 9, 10], formula: 'W-H-W-W-W-H-W', description: 'Minor color lifted by a natural 6th; staple of jazz and funk.' },
  { id: 'mixolydian', name: 'Mixolydian Mode', intervals: [0, 2, 4, 5, 7, 9, 10], formula: 'W-W-H-W-W-H-W', description: 'Major scale with a lowered 7th; warm, bluesy dominant feel.' },
  { id: 'lydian', name: 'Lydian Mode', intervals: [0, 2, 4, 6, 7, 9, 11], formula: 'W-W-W-H-W-W-H', description: 'Major scale with a raised 4th for an open, floating lift.' },
  { id: 'pentatonic_major', name: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9], formula: '1-2-3-5-6', description: 'Five-note melodic scale free of semitone tension.' },
  { id: 'pentatonic_minor', name: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10], formula: '1-b3-4-5-b7', description: 'Versatile five-note scale central to rock, soul, and pop.' },
];

export interface ChordDefinition {
  id: string;
  name: string;
  symbol: string;
  intervals: number[];
  description: string;
}

export const CHORD_DEFINITIONS: ChordDefinition[] = [
  { id: 'major', name: 'Major Triad', symbol: '', intervals: [0, 4, 7], description: 'Root, major 3rd, and perfect 5th. Stable and bright.' },
  { id: 'minor', name: 'Minor Triad', symbol: 'm', intervals: [0, 3, 7], description: 'Root, minor 3rd, and perfect 5th. Warm and inward.' },
  { id: 'diminished', name: 'Diminished Triad', symbol: 'dim', intervals: [0, 3, 6], description: 'Stacked minor 3rds with a tense tritone outer frame.' },
  { id: 'augmented', name: 'Augmented Triad', symbol: 'aug', intervals: [0, 4, 8], description: 'Symmetrical major 3rds with a lifted, unsettled 5th.' },
  { id: 'maj7', name: 'Major 7th', symbol: 'maj7', intervals: [0, 4, 7, 11], description: 'Major triad plus a shimmering major 7th.' },
  { id: 'dom7', name: 'Dominant 7th', symbol: '7', intervals: [0, 4, 7, 10], description: 'Major triad plus minor 7th; drives strongly toward resolution.' },
  { id: 'min7', name: 'Minor 7th', symbol: 'm7', intervals: [0, 3, 7, 10], description: 'Minor triad softened with a minor 7th.' },
  { id: 'sus4', name: 'Suspended 4th', symbol: 'sus4', intervals: [0, 5, 7], description: 'Replaces the 3rd with a 4th, holding harmonic suspense.' },
];

export const ROOT_OPTIONS = [
  { label: 'C', midiBase: 60, preferFlat: false },
  { label: 'C# / Db', midiBase: 61, preferFlat: true },
  { label: 'D', midiBase: 62, preferFlat: false },
  { label: 'Eb', midiBase: 63, preferFlat: true },
  { label: 'E', midiBase: 64, preferFlat: false },
  { label: 'F', midiBase: 65, preferFlat: true },
  { label: 'F# / Gb', midiBase: 66, preferFlat: false },
  { label: 'G', midiBase: 67, preferFlat: false },
  { label: 'Ab', midiBase: 68, preferFlat: true },
  { label: 'A', midiBase: 69, preferFlat: false },
  { label: 'Bb', midiBase: 70, preferFlat: true },
  { label: 'B', midiBase: 71, preferFlat: false },
];

export function detectChordName(midis: number[]): string | null {
  if (midis.length < 3) return null;
  const uniquePcs = Array.from(new Set(midis.map((m) => ((m % 12) + 12) % 12)));
  if (uniquePcs.length < 3) return null;

  for (const rootPc of uniquePcs) {
    const normalized = uniquePcs
      .map((pc) => (pc - rootPc + 12) % 12)
      .sort((a, b) => a - b);

    for (const chord of CHORD_DEFINITIONS) {
      if (
        chord.intervals.length === normalized.length &&
        chord.intervals.every((iv, idx) => iv === normalized[idx])
      ) {
        const rootName = SHARP_NAMES[rootPc];
        return `${rootName}${chord.symbol} (${chord.name})`;
      }
    }
  }
  return null;
}

export interface CircleFifthsKey {
  major: string;
  minor: string;
  accidentals: string;
  rootPc: number;
  preferFlat: boolean;
}

export const CIRCLE_OF_FIFTHS: CircleFifthsKey[] = [
  { major: 'C', minor: 'Am', accidentals: '0 sharps/flats', rootPc: 0, preferFlat: false },
  { major: 'G', minor: 'Em', accidentals: '1 sharp (F#)', rootPc: 7, preferFlat: false },
  { major: 'D', minor: 'Bm', accidentals: '2 sharps (F#, C#)', rootPc: 2, preferFlat: false },
  { major: 'A', minor: 'F#m', accidentals: '3 sharps', rootPc: 9, preferFlat: false },
  { major: 'E', minor: 'C#m', accidentals: '4 sharps', rootPc: 4, preferFlat: false },
  { major: 'B', minor: 'G#m', accidentals: '5 sharps', rootPc: 11, preferFlat: false },
  { major: 'F# / Gb', minor: 'D#m / Ebm', accidentals: '6 sharps / 6 flats', rootPc: 6, preferFlat: false },
  { major: 'Db', minor: 'Bbm', accidentals: '5 flats', rootPc: 1, preferFlat: true },
  { major: 'Ab', minor: 'Fm', accidentals: '4 flats', rootPc: 8, preferFlat: true },
  { major: 'Eb', minor: 'Cm', accidentals: '3 flats', rootPc: 3, preferFlat: true },
  { major: 'Bb', minor: 'Gm', accidentals: '2 flats (Bb, Eb)', rootPc: 10, preferFlat: true },
  { major: 'F', minor: 'Dm', accidentals: '1 flat (Bb)', rootPc: 5, preferFlat: true },
];

/**
 * Computes diatonic staff step relative to C4 (Middle C = 28 in diatonic index C0=0..B9).
 * Treble bottom line is E4 (diatonic 30), top line is F5 (diatonic 38).
 * Bass bottom line is G2 (diatonic 18), top line is A3 (diatonic 26).
 */
export function midiToStaffPosition(
  midi: number,
  clef: ClefType,
  preferFlat = false
): { stepFromBottomLine: number; accidental: '#' | 'b' | null; letter: string; octave: number } {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  const sharpMap: { letter: string; acc: '#' | null }[] = [
    { letter: 'C', acc: null },
    { letter: 'C', acc: '#' },
    { letter: 'D', acc: null },
    { letter: 'D', acc: '#' },
    { letter: 'E', acc: null },
    { letter: 'F', acc: null },
    { letter: 'F', acc: '#' },
    { letter: 'G', acc: null },
    { letter: 'G', acc: '#' },
    { letter: 'A', acc: null },
    { letter: 'A', acc: '#' },
    { letter: 'B', acc: null },
  ];
  const flatMap: { letter: string; acc: 'b' | null }[] = [
    { letter: 'C', acc: null },
    { letter: 'D', acc: 'b' },
    { letter: 'D', acc: null },
    { letter: 'E', acc: 'b' },
    { letter: 'E', acc: null },
    { letter: 'F', acc: null },
    { letter: 'G', acc: 'b' },
    { letter: 'G', acc: null },
    { letter: 'A', acc: 'b' },
    { letter: 'A', acc: null },
    { letter: 'B', acc: 'b' },
    { letter: 'B', acc: null },
  ];

  const chosen = preferFlat ? flatMap[pc] : sharpMap[pc];
  const letterIdx = NATURAL_LETTERS.indexOf(chosen.letter);
  const diatonicIndex = octave * 7 + letterIdx;
  const bottomLineDiatonic = clef === 'treble' ? 4 * 7 + 2 : 2 * 7 + 4; // E4=30, G2=18

  return {
    stepFromBottomLine: diatonicIndex - bottomLineDiatonic,
    accidental: chosen.acc,
    letter: chosen.letter,
    octave,
  };
}

export function diatonicStepToMidi(stepFromBottomLine: number, clef: ClefType): number {
  const bottomLineDiatonic = clef === 'treble' ? 4 * 7 + 2 : 2 * 7 + 4;
  const diatonicIndex = bottomLineDiatonic + stepFromBottomLine;
  const octave = Math.floor(diatonicIndex / 7);
  const letterIdx = ((diatonicIndex % 7) + 7) % 7;
  const semitoneOffsets = [0, 2, 4, 5, 7, 9, 11];
  return (octave + 1) * 12 + semitoneOffsets[letterIdx];
}
