export type ClefType = 'treble' | 'bass';

export type NoteDuration = 'whole' | 'half' | 'quarter' | 'eighth' | 'quarter_rest' | 'half_rest';

export type ExperienceLevel = 'brand_new' | 'know_a_little' | 'experienced';
export type InstrumentFocus = 'piano' | 'general';

export interface StaffNoteSpec {
  midi: number;
  clef?: ClefType;
  label?: string;
  duration?: NoteDuration;
  preferFlat?: boolean;
}

export type ExerciseType =
  | 'multiple_choice'
  | 'piano_key'
  | 'staff_note'
  | 'chord_build'
  | 'interval_match'
  | 'rhythm_count';

export interface AudioPromptSpec {
  kind: 'note' | 'interval' | 'chord' | 'sequence' | 'rhythm';
  midis?: number[];
  bpm?: number;
  pattern?: boolean[]; // true = beat/hit, false = rest
  arpeggiateMs?: number;
}

export interface Exercise {
  id: string;
  type: ExerciseType;
  prompt: string;
  subtitle?: string;
  conceptTag: string;
  audioPrompt?: AudioPromptSpec;
  // For multiple_choice, interval_match, rhythm_count
  options?: { id: string; label: string; detail?: string }[];
  correctOptionId?: string;
  // For piano_key (single or pitch-class match)
  targetMidi?: number;
  acceptAnyOctave?: boolean;
  showKeyboardLabels?: boolean;
  keyboardRange?: { startMidi: number; endMidi: number };
  // For staff_note (either identify a shown note, or place/select a note on staff)
  staffMode?: 'identify' | 'pick_on_staff';
  staffClef?: ClefType;
  targetStaffNote?: StaffNoteSpec;
  staffChoiceOptions?: string[]; // note names like ['C', 'D', 'E', 'F']
  // For chord_build
  targetChordMidis?: number[];
  acceptPitchClasses?: boolean;
  // For rhythm_count
  rhythmBars?: {
    timeSignature: [number, number];
    beats: { label: string; active: boolean; duration: NoteDuration }[];
  };
  explanation: string;
}

export interface ConceptVisual {
  kind: 'piano' | 'staff' | 'rhythm' | 'circle_of_fifths' | 'interval';
  clef?: ClefType;
  highlightedMidis?: number[];
  staffNotes?: StaffNoteSpec[];
  showLabels?: boolean;
  audioPrompt?: AudioPromptSpec;
  rhythmTimeSig?: [number, number];
  rhythmBeats?: { label: string; active: boolean; duration: NoteDuration }[];
  circleHighlightRoot?: string;
}

export interface ConceptCard {
  id: string;
  title: string;
  body: string;
  takeaway: string;
  visual?: ConceptVisual;
}

export type NodeKind = 'lesson' | 'mid_checkin' | 'end_checkin';

export interface LessonNode {
  id: string;
  unitId: string;
  orderInUnit: number;
  kind: NodeKind;
  title: string;
  summary: string;
  estimatedMinutes: number;
  xpReward: number;
  concepts: ConceptCard[];
  exercises: Exercise[];
  passThreshold?: number; // 0..1 for check-ins, default 0.8
}

export interface UnitDefinition {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  accentTone: 'cyan' | 'violet';
  nodes: LessonNode[];
}

export interface BadgeDefinition {
  id: string;
  title: string;
  description: string;
  criteriaLabel: string;
}

export interface AppSettings {
  pianoAudioEnabled: boolean;
  sfxEnabled: boolean;
  reducedMotion: boolean;
  showPianoLabels: boolean;
  dailyGoalXp: 20 | 50 | 100;
}

export interface LearnerProgress {
  xp: number;
  streakDays: number;
  lastActiveDate: string; // YYYY-MM-DD
  weeklyXp: Record<string, number>; // YYYY-MM-DD -> xp
  hearts: number; // 0..5
  completedNodeIds: string[];
  activeNodeId: string;
  missedExercises: { exerciseId: string; unitId: string; conceptTag: string; missedAt: number }[];
  earnedBadgeIds: string[];
  onboardingCompleted: boolean;
  experienceLevel: ExperienceLevel;
  instrumentFocus: InstrumentFocus;
  lastCheckinMessage?: {
    type: 'passed' | 'review_sent_back';
    message: string;
    movedToNodeId: string;
  } | null;
}

export type AppTab = 'learn' | 'practice' | 'progress' | 'settings';
