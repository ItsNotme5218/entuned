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
  | 'rhythm_count'
  | 'sequence_order'
  | 'predict_next';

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
  // For multiple_choice, interval_match, rhythm_count, predict_next
  options?: { id: string; label: string; detail?: string }[];
  correctOptionId?: string;
  // For piano_key (single or pitch-class match)
  targetMidi?: number;
  acceptAnyOctave?: boolean;
  showKeyboardLabels?: boolean;
  keyboardRange?: { startMidi: number; endMidi: number };
  // For staff_note (identify shown note OR click/place target note on staff)
  staffMode?: 'identify' | 'pick_on_staff';
  staffClef?: ClefType;
  targetStaffNote?: StaffNoteSpec;
  staffChoiceOptions?: string[]; // note names like ['C', 'D', 'E', 'F']
  // For chord_build
  targetChordMidis?: number[];
  acceptPitchClasses?: boolean;
  // For sequence_order
  sequenceItems?: { id: string; label: string; midi?: number }[];
  correctSequenceOrder?: string[]; // ordered array of ids
  // For predict_next (optional visual pattern shown on staff)
  patternStaffNotes?: StaffNoteSpec[];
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
  category?: 'milestone' | 'unit' | 'streak' | 'mastery';
}

export type ThemePreference = 'light' | 'dark' | 'system';

export type PianoThemeId = 'classic_slate' | 'concert_ebony' | 'ivory_rosewood' | 'midnight_cyan';

export interface AppSettings {
  theme: ThemePreference;
  pianoAudioEnabled: boolean;
  sfxEnabled: boolean;
  reducedMotion: boolean;
  showPianoLabels: boolean;
  dailyGoalXp: 20 | 50 | 100;
  masterVolume: number; // 0.2..1.0
  pianoTheme: PianoThemeId;
}

export type MasteryConceptId =
  | 'note_id'
  | 'staff_reading'
  | 'intervals'
  | 'scales'
  | 'chord_id'
  | 'chord_build'
  | 'key_signatures'
  | 'rhythm'
  | 'ear_training'
  | 'piano_recognition';

export type MasteryLevel = 'not_started' | 'learning' | 'developing' | 'confident' | 'mastered';

export interface ConceptMasteryRecord {
  conceptId: MasteryConceptId;
  attempts: number;
  correct: number;
  recentResults: boolean[]; // rolling window of up to 10 most recent attempts
  streak: number;
  sessionsPracticed: number;
  daysPracticed: string[]; // up to last 14 YYYY-MM-DD dates
  lastPracticedAt: number;
  level: MasteryLevel;
}

export interface SrsItem {
  exerciseId: string;
  unitId: string;
  conceptTag: string;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: number; // epoch ms
  lastReviewedAt?: number;
  consecutiveCorrect: number;
  consecutiveIncorrect: number;
  totalAttempts: number;
}

export type DailyMixDuration = 5 | 10 | 15;

export type DailyMixStage =
  | 'recommended'
  | 'weakness'
  | 'piano'
  | 'quiz'
  | 'review'
  | 'new_material'
  | 'listening';

export interface DailyMixItem {
  exerciseId: string;
  stage: DailyMixStage;
  stageLabel: string;
  xpValue: number;
  conceptId?: MasteryConceptId;
}

export interface DailyMixState {
  dateKey: string;
  durationMinutes: DailyMixDuration;
  recommendedNodeId: string;
  items: DailyMixItem[];
  completedExerciseIds: string[];
  claimedExerciseIds: string[];
  completed: boolean;
  estimatedMinutes: number;
}

export interface WeeklyChallengeProgress {
  weekKey: string;
  lessonsCompleted: number;
  perfectLessons: number;
  reviewsOrMixCompleted: number;
  listeningQuizzesCompleted: number;
  claimedChallengeIds: string[];
}

export interface WeeklyChallengeDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  xpReward: number;
  metric: 'lessonsCompleted' | 'perfectLessons' | 'reviewsOrMixCompleted' | 'listeningQuizzesCompleted';
}

export interface PracticeSessionRecord {
  id: string;
  dateKey: string;
  timestamp: number;
  mode: SessionMode | 'listening_quiz' | 'challenge';
  durationSeconds: number;
  correctCount: number;
  totalCount: number;
  xpEarned: number;
  conceptIds: MasteryConceptId[];
}

export interface ChallengeRecord {
  bestScore: number;
  total: number;
  lastDateKey: string;
  completions: number;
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
  srsItems: Record<string, SrsItem>;
  dailyMix: DailyMixState | null;
  preferredDailyMixMinutes: DailyMixDuration;
  perfectNodeIds: string[];
  bestAccuracyByNode: Record<string, number>; // 0..100
  totalCorrectAnswers: number;
  totalAnswered: number;
  srsReviewsCompleted: number; // count of completed review sessions
  srsAnswersCorrect: number;
  srsAnswersTotal: number;
  dailyMixesCompleted: number;
  listeningQuizzesCompleted: number;
  notesIdentifiedCount: number;
  chordProgressionsExplored: number;
  completedSessionIds: string[]; // deduplication for submissions
  dailyPracticeXpDate: string;
  dailyPracticeXpEarned: number;
  dailyChallengeXpDate: string;
  dailyChallengeXpEarned: number;
  challengeBestByKey: Record<string, ChallengeRecord>;
  conceptMastery: Record<MasteryConceptId, ConceptMasteryRecord>;
  sessionHistory: PracticeSessionRecord[];
  weeklyChallenge: WeeklyChallengeProgress;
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

export type SessionMode = 'curriculum' | 'refill' | 'daily_mix' | 'srs_review';

export interface RichExerciseFeedback {
  isCorrect: boolean;
  headline: string;
  correctAnswerLabel: string;
  whyWrong?: string;
  whyRight?: string;
  conceptExplanation: string;
  example: string;
  takeaway: string;
  semitoneDistance?: number;
  noteBreakdown?: string[];
  staffDemoNotes?: StaffNoteSpec[];
  staffClef?: ClefType;
  demoMidis?: number[];
  demoKind?: 'note' | 'chord' | 'sequence';
}

export interface TheoryGlossaryEntry {
  term: string;
  shortDef: string;
  example?: string;
}

export type AppTab = 'learn' | 'practice' | 'progress' | 'settings';
