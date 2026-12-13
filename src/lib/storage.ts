import { ALL_NODES, UNITS, getAllExercisesMap, getNodeById, getUnitById } from '../data/curriculum';
import {
  AppSettings,
  ConceptMasteryRecord,
  DailyMixDuration,
  DailyMixItem,
  DailyMixState,
  ExperienceLevel,
  InstrumentFocus,
  LearnerProgress,
  LessonNode,
  MasteryConceptId,
  PianoThemeId,
  PracticeSessionRecord,
  SessionMode,
  SrsItem,
  ThemePreference,
  WeeklyChallengeDefinition,
  WeeklyChallengeProgress,
} from '../types/theory';
import {
  MASTERY_CONCEPTS,
  applyConceptAttempt,
  bumpConceptsSessionCount,
  createEmptyConceptMasteryMap,
  getMasteryDefinition,
  getRollingAccuracy,
  mapExerciseToMasteryConcept,
} from './mastery';

const PROGRESS_KEY = 'entuned_progress_v1';
const SETTINGS_KEY = 'entuned_settings_v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_PRACTICE_XP_CAP = 120;
const DAILY_CHALLENGE_XP_CAP = 60;

export interface PianoThemeDefinition {
  id: PianoThemeId;
  name: string;
  description: string;
  unlockRequirement: string;
}

export const PIANO_THEMES: PianoThemeDefinition[] = [
  {
    id: 'classic_slate',
    name: 'Studio Slate',
    description: 'Deep navy chassis with warm ivory and crisp dark keys.',
    unlockRequirement: 'Unlocked by default',
  },
  {
    id: 'concert_ebony',
    name: 'Concert Ebony',
    description: 'Obsidian concert grand finish with high-contrast ivory keys.',
    unlockRequirement: 'Complete any unit or earn 100 XP',
  },
  {
    id: 'ivory_rosewood',
    name: 'Ivory & Rosewood',
    description: 'Warm parlor rosewood frame paired with mellow cream keys.',
    unlockRequirement: 'Reach Confident mastery in any concept or earn 250 XP',
  },
  {
    id: 'midnight_cyan',
    name: 'Midnight Resonant',
    description: 'Electric cyan-trimmed keybed reserved for dedicated players.',
    unlockRequirement: 'Reach a 7-day streak, 3 mastered concepts, or 1,000 XP',
  },
];

export function isPianoThemeUnlocked(themeId: PianoThemeId, progress: LearnerProgress): boolean {
  if (themeId === 'classic_slate') return true;
  const completedCount = progress.completedNodeIds.length;
  const unitEndIds = ['u1-end', 'u2-end', 'u3-end', 'u4-end', 'u5-end', 'u6-end', 'u7-end', 'u8-end'];
  const completedAnyUnit = unitEndIds.some((id) => progress.completedNodeIds.includes(id));
  const masteryValues = Object.values(progress.conceptMastery ?? {});
  const masteredCount = masteryValues.filter((m) => m.level === 'mastered').length;
  const confidentOrHigherCount = masteryValues.filter(
    (m) => m.level === 'confident' || m.level === 'mastered'
  ).length;

  if (themeId === 'concert_ebony') {
    return completedAnyUnit || progress.xp >= 100 || completedCount >= 5;
  }
  if (themeId === 'ivory_rosewood') {
    return (
      confidentOrHigherCount >= 1 ||
      (progress.notesIdentifiedCount ?? 0) >= 100 ||
      progress.xp >= 250
    );
  }
  if (themeId === 'midnight_cyan') {
    return progress.streakDays >= 7 || masteredCount >= 3 || progress.xp >= 1000;
  }
  return false;
}

export const WEEKLY_CHALLENGES: WeeklyChallengeDefinition[] = [
  {
    id: 'wc-lessons',
    title: 'Steady Climber',
    description: 'Pass 3 curriculum lessons or check-ins this week.',
    target: 3,
    xpReward: 40,
    metric: 'lessonsCompleted',
  },
  {
    id: 'wc-perfect',
    title: 'Precision Ear',
    description: 'Finish any lesson or check-in with 100% accuracy this week.',
    target: 1,
    xpReward: 30,
    metric: 'perfectLessons',
  },
  {
    id: 'wc-mix-srs',
    title: 'Memory Loop',
    description: 'Complete 2 Daily Mix or Spaced Review sessions this week.',
    target: 2,
    xpReward: 35,
    metric: 'reviewsOrMixCompleted',
  },
  {
    id: 'wc-listening',
    title: 'Studio Listener',
    description: 'Pass 3 Listening Studio ear-training quizzes (60%+) this week.',
    target: 3,
    xpReward: 25,
    metric: 'listeningQuizzesCompleted',
  },
];

// =========================================================================
// TIMEZONE & DST-SAFE DATE HELPERS
// =========================================================================

export function parseDateKeyLocal(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  }
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  // Local noon avoids DST 23h/25h midnight shifts when adding/subtracting days
  return new Date(yyyy, mm - 1, dd, 12, 0, 0, 0);
}

export function getTodayKey(referenceDate: Date = new Date()): string {
  const yyyy = referenceDate.getFullYear();
  const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const dd = String(referenceDate.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return getTodayKey(d);
}

export function getYesterdayKey(referenceDate: Date = new Date()): string {
  const d = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  d.setDate(d.getDate() - 1);
  return getTodayKey(d);
}

export function getWeekKey(referenceDate: Date = new Date()): string {
  const d = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMonday);
  return getTodayKey(d);
}

export function getWeekKeyFromDateKey(dateKey: string): string {
  return getWeekKey(parseDateKeyLocal(dateKey));
}

export function getLast7DateKeys(referenceDate: Date = new Date()): { dateKey: string; label: string }[] {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const result: { dateKey: string; label: string }[] = [];
  const base = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    result.push({
      dateKey: getTodayKey(d),
      label: days[d.getDay()],
    });
  }
  return result;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  pianoAudioEnabled: true,
  sfxEnabled: true,
  reducedMotion: false,
  showPianoLabels: true,
  dailyGoalXp: 50,
  masterVolume: 0.85,
  pianoTheme: 'classic_slate',
};

export function createEmptyWeeklyChallenge(weekKey: string = getWeekKey()): WeeklyChallengeProgress {
  return {
    weekKey,
    lessonsCompleted: 0,
    perfectLessons: 0,
    reviewsOrMixCompleted: 0,
    listeningQuizzesCompleted: 0,
    claimedChallengeIds: [],
  };
}

export function createInitialProgress(): LearnerProgress {
  const todayKey = getTodayKey();
  return {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    weeklyXp: { [todayKey]: 0 },
    hearts: 5,
    completedNodeIds: [],
    activeNodeId: ALL_NODES[0].id,
    missedExercises: [],
    srsItems: {},
    dailyMix: null,
    preferredDailyMixMinutes: 5,
    perfectNodeIds: [],
    bestAccuracyByNode: {},
    totalCorrectAnswers: 0,
    totalAnswered: 0,
    srsReviewsCompleted: 0,
    srsAnswersCorrect: 0,
    srsAnswersTotal: 0,
    dailyMixesCompleted: 0,
    listeningQuizzesCompleted: 0,
    notesIdentifiedCount: 0,
    chordProgressionsExplored: 0,
    completedSessionIds: [],
    dailyPracticeXpDate: todayKey,
    dailyPracticeXpEarned: 0,
    dailyChallengeXpDate: todayKey,
    dailyChallengeXpEarned: 0,
    challengeBestByKey: {},
    conceptMastery: createEmptyConceptMasteryMap(),
    sessionHistory: [],
    weeklyChallenge: createEmptyWeeklyChallenge(),
    earnedBadgeIds: [],
    onboardingCompleted: false,
    experienceLevel: 'brand_new',
    instrumentFocus: 'piano',
    lastCheckinMessage: null,
  };
}

function nonNegInt(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : fallback;
}

function sanitizeStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((x): x is string => typeof x === 'string' && x.length > 0);
}

function sanitizeConceptMastery(
  raw: unknown,
  srsItems: Record<string, SrsItem>,
  completedNodeIds: string[]
): Record<MasteryConceptId, ConceptMasteryRecord> {
  const base = createEmptyConceptMasteryMap();
  const exMap = getAllExercisesMap();

  if (raw && typeof raw === 'object') {
    const rawMap = raw as Partial<Record<MasteryConceptId, Partial<ConceptMasteryRecord>>>;
    for (const def of MASTERY_CONCEPTS) {
      const entry = rawMap[def.id];
      if (!entry || typeof entry !== 'object') continue;
      const attempts = nonNegInt(entry.attempts, 0);
      const correct = Math.min(attempts, nonNegInt(entry.correct, 0));
      const recentResults = Array.isArray(entry.recentResults)
        ? entry.recentResults.filter((x): x is boolean => typeof x === 'boolean').slice(-10)
        : [];
      const streak = nonNegInt(entry.streak, 0);
      const sessionsPracticed = nonNegInt(entry.sessionsPracticed, attempts > 0 ? 1 : 0);
      const daysPracticed = sanitizeStringArray(entry.daysPracticed).slice(-14);
      const lastPracticedAt = nonNegInt(entry.lastPracticedAt, 0);

      const candidate: ConceptMasteryRecord = {
        conceptId: def.id,
        attempts,
        correct,
        recentResults,
        streak,
        sessionsPracticed,
        daysPracticed,
        lastPracticedAt,
        level: 'not_started',
      };
      // Re-compute level deterministically from sanitized stats
      if (candidate.attempts > 0) {
        const recentAcc =
          candidate.recentResults.length > 0
            ? candidate.recentResults.filter(Boolean).length / candidate.recentResults.length
            : candidate.correct / candidate.attempts;
        if (
          candidate.attempts >= 8 &&
          recentAcc >= 0.88 &&
          candidate.streak >= 3 &&
          (candidate.sessionsPracticed >= 3 || candidate.daysPracticed.length >= 2)
        ) {
          candidate.level = 'mastered';
        } else if (
          candidate.attempts >= 6 &&
          recentAcc >= 0.76 &&
          candidate.streak >= 2 &&
          candidate.sessionsPracticed >= 2
        ) {
          candidate.level = 'confident';
        } else if (candidate.attempts >= 4 && recentAcc >= 0.58) {
          candidate.level = 'developing';
        } else {
          candidate.level = 'learning';
        }
      }
      base[def.id] = candidate;
    }
    return base;
  }

  // First-time migration from legacy srsItems + completedNodeIds
  const todayKey = getTodayKey();
  for (const srs of Object.values(srsItems)) {
    const found = exMap[srs.exerciseId];
    if (!found) continue;
    const cid = mapExerciseToMasteryConcept(found.exercise, found.unitId);
    const prev = base[cid];
    const wins = Math.max(0, srs.consecutiveCorrect);
    const losses = Math.max(0, srs.consecutiveIncorrect);
    const attempts = Math.max(prev.attempts, srs.totalAttempts || wins + losses);
    base[cid] = {
      ...prev,
      attempts: prev.attempts + attempts,
      correct: prev.correct + Math.min(attempts, wins > 0 ? Math.max(1, attempts - losses) : 0),
      recentResults: [
        ...prev.recentResults,
        ...Array(Math.min(5, wins)).fill(true),
        ...Array(Math.min(3, losses)).fill(false),
      ].slice(-10),
      streak: Math.max(prev.streak, wins),
      sessionsPracticed: Math.max(prev.sessionsPracticed, 1),
      daysPracticed: prev.daysPracticed.length > 0 ? prev.daysPracticed : [todayKey],
      lastPracticedAt: Math.max(prev.lastPracticedAt, srs.lastReviewedAt ?? Date.now()),
      level: wins >= 2 ? 'developing' : 'learning',
    };
  }

  // Also ensure completed nodes mark touched concepts at least 'learning'
  for (const nodeId of completedNodeIds) {
    const node = getNodeById(nodeId);
    if (!node) continue;
    for (const ex of node.exercises) {
      const cid = mapExerciseToMasteryConcept(ex, node.unitId);
      if (base[cid].attempts === 0) {
        base[cid] = {
          ...base[cid],
          attempts: 2,
          correct: 2,
          recentResults: [true, true],
          streak: 2,
          sessionsPracticed: 1,
          daysPracticed: [todayKey],
          lastPracticedAt: Date.now(),
          level: 'learning',
        };
      }
    }
  }

  return base;
}

export function loadProgress(): LearnerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<LearnerProgress> | null;
    if (!parsed || typeof parsed !== 'object') return createInitialProgress();

    const base = createInitialProgress();
    const todayKey = getTodayKey();
    const currentWeekKey = getWeekKey();

    const completedNodeIds = sanitizeStringArray(parsed.completedNodeIds).filter((id) =>
      Boolean(getNodeById(id))
    );

    const missed = Array.isArray(parsed.missedExercises)
      ? parsed.missedExercises.filter(
          (m): m is { exerciseId: string; unitId: string; conceptTag: string; missedAt: number } =>
            Boolean(m && typeof m === 'object' && typeof m.exerciseId === 'string')
        )
      : [];

    const rawSrs =
      parsed.srsItems && typeof parsed.srsItems === 'object' ? parsed.srsItems : {};
    const migratedSrs: Record<string, SrsItem> = {};
    for (const [k, item] of Object.entries(rawSrs)) {
      if (item && typeof item === 'object' && typeof item.exerciseId === 'string') {
        migratedSrs[k] = {
          exerciseId: item.exerciseId,
          unitId: typeof item.unitId === 'string' ? item.unitId : 'unit-1',
          conceptTag: typeof item.conceptTag === 'string' ? item.conceptTag : 'Theory',
          intervalDays: nonNegInt(item.intervalDays, 0),
          easeFactor:
            typeof item.easeFactor === 'number' && Number.isFinite(item.easeFactor)
              ? Math.max(1.3, Math.min(2.8, item.easeFactor))
              : 2.3,
          nextReviewAt: nonNegInt(item.nextReviewAt, Date.now()),
          lastReviewedAt:
            typeof item.lastReviewedAt === 'number' && Number.isFinite(item.lastReviewedAt)
              ? item.lastReviewedAt
              : undefined,
          consecutiveCorrect: nonNegInt(item.consecutiveCorrect, 0),
          consecutiveIncorrect: nonNegInt(item.consecutiveIncorrect, 0),
          totalAttempts: nonNegInt(item.totalAttempts, 1),
        };
      }
    }

    for (const m of missed) {
      if (!migratedSrs[m.exerciseId]) {
        migratedSrs[m.exerciseId] = {
          exerciseId: m.exerciseId,
          unitId: m.unitId,
          conceptTag: m.conceptTag,
          intervalDays: 0,
          easeFactor: 2.3,
          nextReviewAt: m.missedAt || Date.now(),
          consecutiveCorrect: 0,
          consecutiveIncorrect: 1,
          totalAttempts: 1,
        };
      }
    }

    const parsedWeekly = parsed.weeklyChallenge;
    const weeklyChallenge: WeeklyChallengeProgress =
      parsedWeekly && typeof parsedWeekly === 'object' && parsedWeekly.weekKey === currentWeekKey
        ? {
            weekKey: currentWeekKey,
            lessonsCompleted: nonNegInt(parsedWeekly.lessonsCompleted, 0),
            perfectLessons: nonNegInt(parsedWeekly.perfectLessons, 0),
            reviewsOrMixCompleted: nonNegInt(parsedWeekly.reviewsOrMixCompleted, 0),
            listeningQuizzesCompleted: nonNegInt(parsedWeekly.listeningQuizzesCompleted, 0),
            claimedChallengeIds: sanitizeStringArray(parsedWeekly.claimedChallengeIds),
          }
        : createEmptyWeeklyChallenge(currentWeekKey);

    const sanitizedWeeklyXp: Record<string, number> = {};
    if (parsed.weeklyXp && typeof parsed.weeklyXp === 'object') {
      for (const [k, v] of Object.entries(parsed.weeklyXp)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          sanitizedWeeklyXp[k] = Math.round(v);
        }
      }
    }
    if (sanitizedWeeklyXp[todayKey] === undefined) {
      sanitizedWeeklyXp[todayKey] = 0;
    }

    const activeNodeId =
      typeof parsed.activeNodeId === 'string' && getNodeById(parsed.activeNodeId)
        ? parsed.activeNodeId
        : ALL_NODES[0].id;

    const bestAccuracyByNode: Record<string, number> = {};
    if (parsed.bestAccuracyByNode && typeof parsed.bestAccuracyByNode === 'object') {
      for (const [nid, acc] of Object.entries(parsed.bestAccuracyByNode)) {
        if (typeof acc === 'number' && Number.isFinite(acc)) {
          bestAccuracyByNode[nid] = Math.max(0, Math.min(100, Math.round(acc)));
        }
      }
    }

    const prefMixMin: DailyMixDuration =
      parsed.preferredDailyMixMinutes === 10 || parsed.preferredDailyMixMinutes === 15
        ? parsed.preferredDailyMixMinutes
        : 5;

    const validDailyMix: DailyMixState | null =
      parsed.dailyMix &&
      typeof parsed.dailyMix === 'object' &&
      typeof parsed.dailyMix.dateKey === 'string' &&
      Array.isArray(parsed.dailyMix.items)
        ? {
            dateKey: parsed.dailyMix.dateKey,
            durationMinutes:
              parsed.dailyMix.durationMinutes === 10 || parsed.dailyMix.durationMinutes === 15
                ? parsed.dailyMix.durationMinutes
                : 5,
            recommendedNodeId:
              typeof parsed.dailyMix.recommendedNodeId === 'string' &&
              getNodeById(parsed.dailyMix.recommendedNodeId)
                ? parsed.dailyMix.recommendedNodeId
                : activeNodeId,
            items: parsed.dailyMix.items.filter(
              (it) => it && typeof it.exerciseId === 'string'
            ),
            completedExerciseIds: sanitizeStringArray(parsed.dailyMix.completedExerciseIds),
            claimedExerciseIds: sanitizeStringArray(parsed.dailyMix.claimedExerciseIds),
            completed: Boolean(parsed.dailyMix.completed),
            estimatedMinutes: nonNegInt(parsed.dailyMix.estimatedMinutes, 5),
          }
        : null;

    const sessionHistory: PracticeSessionRecord[] = Array.isArray(parsed.sessionHistory)
      ? parsed.sessionHistory
          .filter(
            (s): s is PracticeSessionRecord =>
              Boolean(
                s &&
                  typeof s === 'object' &&
                  typeof s.id === 'string' &&
                  typeof s.dateKey === 'string' &&
                  typeof s.timestamp === 'number'
              )
          )
          .slice(-150)
      : [];

    const totalCorrectAnswers = nonNegInt(parsed.totalCorrectAnswers, 0);
    const totalAnswered = Math.max(totalCorrectAnswers, nonNegInt(parsed.totalAnswered, 0));

    const conceptMastery = sanitizeConceptMastery(
      parsed.conceptMastery,
      migratedSrs,
      completedNodeIds
    );

    const expLevel: ExperienceLevel =
      parsed.experienceLevel === 'know_a_little' || parsed.experienceLevel === 'experienced'
        ? parsed.experienceLevel
        : 'brand_new';

    const focus: InstrumentFocus =
      parsed.instrumentFocus === 'general' ? 'general' : 'piano';

    const hydrated: LearnerProgress = {
      ...base,
      xp: nonNegInt(parsed.xp, 0),
      streakDays: nonNegInt(parsed.streakDays, 0),
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : '',
      weeklyXp: sanitizedWeeklyXp,
      hearts:
        typeof parsed.hearts === 'number' && Number.isFinite(parsed.hearts)
          ? Math.max(0, Math.min(5, Math.round(parsed.hearts)))
          : 5,
      completedNodeIds,
      activeNodeId,
      missedExercises: missed,
      srsItems: migratedSrs,
      dailyMix: validDailyMix,
      preferredDailyMixMinutes: prefMixMin,
      perfectNodeIds: sanitizeStringArray(parsed.perfectNodeIds),
      bestAccuracyByNode,
      totalCorrectAnswers,
      totalAnswered,
      srsReviewsCompleted: nonNegInt(parsed.srsReviewsCompleted, 0),
      srsAnswersCorrect: nonNegInt(parsed.srsAnswersCorrect, 0),
      srsAnswersTotal: nonNegInt(parsed.srsAnswersTotal, 0),
      dailyMixesCompleted: nonNegInt(parsed.dailyMixesCompleted, 0),
      listeningQuizzesCompleted: nonNegInt(parsed.listeningQuizzesCompleted, 0),
      notesIdentifiedCount: nonNegInt(parsed.notesIdentifiedCount, totalCorrectAnswers),
      chordProgressionsExplored: nonNegInt(parsed.chordProgressionsExplored, 0),
      completedSessionIds: sanitizeStringArray(parsed.completedSessionIds).slice(-120),
      dailyPracticeXpDate:
        typeof parsed.dailyPracticeXpDate === 'string' ? parsed.dailyPracticeXpDate : todayKey,
      dailyPracticeXpEarned:
        parsed.dailyPracticeXpDate === todayKey ? nonNegInt(parsed.dailyPracticeXpEarned, 0) : 0,
      dailyChallengeXpDate:
        typeof parsed.dailyChallengeXpDate === 'string' ? parsed.dailyChallengeXpDate : todayKey,
      dailyChallengeXpEarned:
        parsed.dailyChallengeXpDate === todayKey
          ? nonNegInt(parsed.dailyChallengeXpEarned, 0)
          : 0,
      challengeBestByKey:
        parsed.challengeBestByKey && typeof parsed.challengeBestByKey === 'object'
          ? parsed.challengeBestByKey
          : {},
      conceptMastery,
      sessionHistory,
      weeklyChallenge,
      earnedBadgeIds: sanitizeStringArray(parsed.earnedBadgeIds),
      onboardingCompleted: Boolean(parsed.onboardingCompleted),
      experienceLevel: expLevel,
      instrumentFocus: focus,
      lastCheckinMessage:
        parsed.lastCheckinMessage &&
        typeof parsed.lastCheckinMessage === 'object' &&
        typeof parsed.lastCheckinMessage.message === 'string'
          ? parsed.lastCheckinMessage
          : null,
    };

    hydrated.earnedBadgeIds = evaluateBadges(hydrated);
    return hydrated;
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(progress: LearnerProgress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SETTINGS;

    const theme: ThemePreference =
      parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
        ? parsed.theme
        : DEFAULT_SETTINGS.theme;

    const dailyGoalXp: 20 | 50 | 100 =
      parsed.dailyGoalXp === 20 || parsed.dailyGoalXp === 50 || parsed.dailyGoalXp === 100
        ? parsed.dailyGoalXp
        : DEFAULT_SETTINGS.dailyGoalXp;

    const pianoTheme: PianoThemeId =
      parsed.pianoTheme === 'concert_ebony' ||
      parsed.pianoTheme === 'ivory_rosewood' ||
      parsed.pianoTheme === 'midnight_cyan' ||
      parsed.pianoTheme === 'classic_slate'
        ? parsed.pianoTheme
        : DEFAULT_SETTINGS.pianoTheme;

    const masterVolume =
      typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
        ? Math.max(0.2, Math.min(1, parsed.masterVolume))
        : DEFAULT_SETTINGS.masterVolume;

    return {
      theme,
      pianoAudioEnabled:
        typeof parsed.pianoAudioEnabled === 'boolean'
          ? parsed.pianoAudioEnabled
          : DEFAULT_SETTINGS.pianoAudioEnabled,
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
      showPianoLabels:
        typeof parsed.showPianoLabels === 'boolean'
          ? parsed.showPianoLabels
          : DEFAULT_SETTINGS.showPianoLabels,
      dailyGoalXp,
      masterVolume,
      pianoTheme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function resolveEffectiveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function applyDocumentTheme(pref: ThemePreference): 'light' | 'dark' {
  const effective = resolveEffectiveTheme(pref);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', effective === 'dark');
    root.setAttribute('data-theme', effective);
  }
  return effective;
}

export function computeLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  let threshold = 100;
  while (remaining >= threshold) {
    remaining -= threshold;
    level++;
    threshold = 100 + (level - 1) * 40;
  }
  return { level, currentLevelXp: remaining, nextLevelXp: threshold };
}

export function applyOnboardingSelection(
  current: LearnerProgress,
  level: ExperienceLevel,
  focus: InstrumentFocus
): LearnerProgress {
  let startingUnitNumber = 1;
  if (level === 'know_a_little') startingUnitNumber = 3;
  if (level === 'experienced') startingUnitNumber = 5;

  const preCompleted: string[] = [];
  for (const unit of UNITS) {
    if (unit.number < startingUnitNumber) {
      unit.nodes.forEach((n) => preCompleted.push(n.id));
    }
  }

  const targetUnit = UNITS.find((u) => u.number === startingUnitNumber) ?? UNITS[0];
  const mergedCompleted = Array.from(new Set([...current.completedNodeIds, ...preCompleted]));
  const firstUnfinished =
    targetUnit.nodes.find((n) => !mergedCompleted.includes(n.id)) ?? targetUnit.nodes[0];

  return {
    ...current,
    onboardingCompleted: true,
    experienceLevel: level,
    instrumentFocus: focus,
    completedNodeIds: mergedCompleted,
    activeNodeId: firstUnfinished.id,
    dailyMix: null,
  };
}

export function evaluateBadges(progress: LearnerProgress): string[] {
  const badges = new Set(progress.earnedBadgeIds);
  const completedSet = new Set(progress.completedNodeIds);

  if (completedSet.size >= 1) badges.add('first-lesson');
  if ((progress.perfectNodeIds?.length ?? 0) >= 1) badges.add('first-perfect');

  const unitEndIds = [
    'u1-end',
    'u2-end',
    'u3-end',
    'u4-end',
    'u5-end',
    'u6-end',
    'u7-end',
    'u8-end',
  ];
  if (unitEndIds.some((id) => completedSet.has(id))) {
    badges.add('first-unit');
  }

  if (completedSet.has('u1-end')) badges.add('unit-1-clear');
  if (completedSet.has('u2-end')) badges.add('unit-2-clear');
  if (completedSet.has('u3-end')) badges.add('unit-3-clear');
  if (completedSet.has('u4-end')) badges.add('unit-4-clear');
  if (completedSet.has('u5-end')) badges.add('unit-5-clear');
  if (completedSet.has('u6-end')) badges.add('chord-architect');
  if (completedSet.has('u7-end')) badges.add('unit-7-clear');
  if (completedSet.has('u8-end')) badges.add('theory-graduate');

  if (progress.streakDays >= 3) badges.add('streak-3');
  if (progress.streakDays >= 7) badges.add('streak-7');
  if (progress.streakDays >= 14) badges.add('streak-14');
  if (progress.streakDays >= 30) badges.add('streak-30');

  if (progress.xp >= 250) badges.add('xp-250');
  if (progress.xp >= 1000) badges.add('xp-1000');

  if ((progress.dailyMixesCompleted ?? 0) >= 1) badges.add('daily-mix-starter');
  if ((progress.srsReviewsCompleted ?? 0) >= 5) badges.add('srs-reviewer');
  if ((progress.listeningQuizzesCompleted ?? 0) >= 3) badges.add('ear-sharpener');

  // Musical milestones
  if ((progress.notesIdentifiedCount ?? 0) >= 100) badges.add('hundred-notes');
  if ((progress.chordProgressionsExplored ?? 0) >= 5) badges.add('progression-explorer');
  const masteredConcepts = Object.values(progress.conceptMastery ?? {}).filter(
    (c) => c.level === 'mastered'
  ).length;
  if (masteredConcepts >= 1) badges.add('first-concept-mastered');

  return Array.from(badges);
}

// =========================================================================
// SPACED REPETITION (SRS)
// =========================================================================

export function updateSrsOutcome(
  progress: LearnerProgress,
  input: {
    exerciseId: string;
    unitId: string;
    conceptTag: string;
    isCorrect: boolean;
  },
  now: number = Date.now(),
  dateKey: string = getTodayKey()
): LearnerProgress {
  const existing = progress.srsItems[input.exerciseId];
  const prevEase = existing?.easeFactor ?? 2.3;
  const prevInterval = existing?.intervalDays ?? 0;

  let nextItem: SrsItem;
  let nextMissed = [...progress.missedExercises];

  if (input.isCorrect) {
    const nextCorrect = (existing?.consecutiveCorrect ?? 0) + 1;
    const nextEase = Math.min(2.6, Number((prevEase + 0.08).toFixed(2)));
    let nextIntervalDays = 1;
    if (nextCorrect === 1) nextIntervalDays = 1;
    else if (nextCorrect === 2) nextIntervalDays = 3;
    else if (nextCorrect === 3) nextIntervalDays = 7;
    else nextIntervalDays = Math.min(30, Math.max(7, Math.round(prevInterval * nextEase)));

    nextItem = {
      exerciseId: input.exerciseId,
      unitId: input.unitId,
      conceptTag: input.conceptTag,
      intervalDays: nextIntervalDays,
      easeFactor: nextEase,
      nextReviewAt: now + nextIntervalDays * DAY_MS,
      lastReviewedAt: now,
      consecutiveCorrect: nextCorrect,
      consecutiveIncorrect: 0,
      totalAttempts: (existing?.totalAttempts ?? 0) + 1,
    };

    if (nextCorrect >= 2) {
      nextMissed = nextMissed.filter((m) => m.exerciseId !== input.exerciseId);
    }
  } else {
    const nextIncorrect = (existing?.consecutiveIncorrect ?? 0) + 1;
    const nextEase = Math.max(1.3, Number((prevEase - 0.2).toFixed(2)));

    nextItem = {
      exerciseId: input.exerciseId,
      unitId: input.unitId,
      conceptTag: input.conceptTag,
      intervalDays: 0,
      easeFactor: nextEase,
      nextReviewAt: now,
      lastReviewedAt: now,
      consecutiveCorrect: 0,
      consecutiveIncorrect: nextIncorrect,
      totalAttempts: (existing?.totalAttempts ?? 0) + 1,
    };

    if (!nextMissed.some((m) => m.exerciseId === input.exerciseId)) {
      nextMissed = [
        {
          exerciseId: input.exerciseId,
          unitId: input.unitId,
          conceptTag: input.conceptTag,
          missedAt: now,
        },
        ...nextMissed,
      ].slice(0, 35);
    }
  }

  // Update concept mastery in lockstep with every evaluated answer
  const exFound = getAllExercisesMap()[input.exerciseId];
  let nextMastery = progress.conceptMastery ?? createEmptyConceptMasteryMap();
  if (exFound) {
    const conceptId = mapExerciseToMasteryConcept(exFound.exercise, input.unitId);
    nextMastery = applyConceptAttempt(nextMastery, conceptId, input.isCorrect, dateKey, now);
  }

  return {
    ...progress,
    missedExercises: nextMissed,
    srsItems: {
      ...progress.srsItems,
      [input.exerciseId]: nextItem,
    },
    conceptMastery: nextMastery,
    notesIdentifiedCount:
      (progress.notesIdentifiedCount ?? 0) + (input.isCorrect ? 1 : 0),
  };
}

export function getDueSrsItems(progress: LearnerProgress, now: number = Date.now()): SrsItem[] {
  const exMap = getAllExercisesMap();
  return Object.values(progress.srsItems ?? {})
    .filter((item) => item.nextReviewAt <= now && Boolean(exMap[item.exerciseId]))
    .sort((a, b) => {
      if (b.consecutiveIncorrect !== a.consecutiveIncorrect) {
        return b.consecutiveIncorrect - a.consecutiveIncorrect;
      }
      return a.nextReviewAt - b.nextReviewAt;
    });
}

export function getAllTrackedSrsItems(progress: LearnerProgress): SrsItem[] {
  const exMap = getAllExercisesMap();
  return Object.values(progress.srsItems ?? {})
    .filter((item) => Boolean(exMap[item.exerciseId]))
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}

// =========================================================================
// DAILY MIX GENERATOR (5 / 10 / 15 MIN BALANCED SESSION)
// =========================================================================

export function isNodeUnlocked(nodeId: string, progress: LearnerProgress): boolean {
  if (progress.completedNodeIds.includes(nodeId)) return true;
  if (progress.activeNodeId === nodeId) return true;
  const idx = ALL_NODES.findIndex((n) => n.id === nodeId);
  if (idx <= 0) return true;
  const prev = ALL_NODES[idx - 1];
  return progress.completedNodeIds.includes(prev.id);
}

export function getRecommendedUnlockedNode(
  progress: LearnerProgress,
  todayKey: string = getTodayKey()
): LessonNode {
  const active = getNodeById(progress.activeNodeId);
  if (active && !progress.completedNodeIds.includes(active.id) && isNodeUnlocked(active.id, progress)) {
    return active;
  }
  const firstOpen = ALL_NODES.find(
    (n) => !progress.completedNodeIds.includes(n.id) && isNodeUnlocked(n.id, progress)
  );
  if (firstOpen) return firstOpen;

  const unlockedLessons = ALL_NODES.filter(
    (n) => n.kind === 'lesson' && isNodeUnlocked(n.id, progress)
  );
  const dayHash = todayKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  if (unlockedLessons.length > 0) {
    return unlockedLessons[dayHash % unlockedLessons.length];
  }
  return ALL_NODES[0];
}

export function generateDailyMix(
  progress: LearnerProgress,
  todayKey: string = getTodayKey(),
  requestedDuration?: DailyMixDuration,
  now: number = Date.now()
): DailyMixState {
  const duration: DailyMixDuration =
    requestedDuration ?? progress.preferredDailyMixMinutes ?? 5;

  if (
    progress.dailyMix &&
    progress.dailyMix.dateKey === todayKey &&
    progress.dailyMix.durationMinutes === duration &&
    progress.dailyMix.items.length > 0 &&
    isNodeUnlocked(progress.dailyMix.recommendedNodeId, progress)
  ) {
    return progress.dailyMix;
  }

  const targetCount = duration === 15 ? 10 : duration === 10 ? 7 : 4;
  const recommendedNode = getRecommendedUnlockedNode(progress, todayKey);
  const unlockedNodes = ALL_NODES.filter((n) => isNodeUnlocked(n.id, progress));
  const unlockedEntries = unlockedNodes.flatMap((n) =>
    n.exercises.map((ex) => ({ exercise: ex, unitId: n.unitId }))
  );
  const exMap = getAllExercisesMap();
  const usedIds = new Set<string>();
  const items: DailyMixItem[] = [];

  const pushEntry = (
    exId: string,
    stage: DailyMixItem['stage'],
    stageLabel: string,
    xpValue = 10
  ): boolean => {
    if (usedIds.has(exId) || !exMap[exId]) return false;
    usedIds.add(exId);
    const found = exMap[exId];
    items.push({
      exerciseId: exId,
      stage,
      stageLabel,
      xpValue,
      conceptId: mapExerciseToMasteryConcept(found.exercise, found.unitId),
    });
    return true;
  };

  // 1. Due SRS & missed items first (Review quota: 1 for 5m, 2 for 10m, 3 for 15m)
  const reviewQuota = duration === 15 ? 3 : duration === 10 ? 2 : 1;
  const dueSrs = getDueSrsItems(progress, now);
  const fallbackSrs = getAllTrackedSrsItems(progress);
  const reviewIds = [
    ...dueSrs.map((s) => s.exerciseId),
    ...progress.missedExercises.map((m) => m.exerciseId),
    ...fallbackSrs.map((s) => s.exerciseId),
  ];
  let reviewAdded = 0;
  for (const id of reviewIds) {
    if (reviewAdded >= reviewQuota) break;
    if (pushEntry(id, 'review', 'Spaced Review', 10)) {
      reviewAdded++;
    }
  }

  // 2. Weakest concepts based on 10-concept mastery (Weakness quota: 1 for 5m, 2 for 10m, 3 for 15m)
  const weaknessQuota = duration === 15 ? 3 : duration === 10 ? 2 : 1;
  const masteryMap = progress.conceptMastery ?? createEmptyConceptMasteryMap();
  const weakConceptIds = Object.values(masteryMap)
    .filter((m) => m.attempts > 0)
    .sort((a, b) => getRollingAccuracy(a) - getRollingAccuracy(b))
    .map((m) => m.conceptId);

  let weaknessAdded = 0;
  for (const cid of weakConceptIds) {
    if (weaknessAdded >= weaknessQuota) break;
    const match = unlockedEntries.find(
      (entry) =>
        !usedIds.has(entry.exercise.id) &&
        mapExerciseToMasteryConcept(entry.exercise, entry.unitId) === cid
    );
    if (match) {
      const def = getMasteryDefinition(cid);
      if (pushEntry(match.exercise.id, 'weakness', `Focus: ${def.shortLabel}`, 10)) {
        weaknessAdded++;
      }
    }
  }

  // 3. New / current recommended material (1 for 5m/10m, 2 for 15m)
  const newQuota = duration === 15 ? 2 : 1;
  let newAdded = 0;
  for (const ex of recommendedNode.exercises) {
    if (newAdded >= newQuota) break;
    if (pushEntry(ex.id, 'new_material', 'Up Next Concept', 10)) {
      newAdded++;
    }
  }

  // 4. Piano & Listening drills (remaining slots, balanced across piano_key/chord_build & audioPrompt)
  const listeningCandidate = unlockedEntries.find(
    (entry) =>
      !usedIds.has(entry.exercise.id) &&
      (Boolean(entry.exercise.audioPrompt) || entry.exercise.type === 'interval_match')
  );
  if (listeningCandidate && items.length < targetCount) {
    pushEntry(listeningCandidate.exercise.id, 'listening', 'Ear & Audio Drill', 10);
  }

  const pianoCandidate = unlockedEntries.find(
    (entry) =>
      !usedIds.has(entry.exercise.id) &&
      (entry.exercise.type === 'piano_key' || entry.exercise.type === 'chord_build')
  );
  if (pianoCandidate && items.length < targetCount) {
    pushEntry(pianoCandidate.exercise.id, 'piano', 'Interactive Piano Drill', 10);
  }

  // 5. Fill any remaining slots cleanly across unlocked exercises with varied types
  for (const entry of unlockedEntries) {
    if (items.length >= targetCount) break;
    pushEntry(entry.exercise.id, 'quiz', 'Mixed Practice', 10);
  }

  // Preserve claimed/completed progress from earlier today if regenerating at new duration
  const prevClaimed =
    progress.dailyMix?.dateKey === todayKey ? progress.dailyMix.claimedExerciseIds : [];
  const prevCompleted =
    progress.dailyMix?.dateKey === todayKey ? progress.dailyMix.completedExerciseIds : [];
  const itemIds = new Set(items.map((i) => i.exerciseId));
  const preservedCompleted = prevCompleted.filter((id) => itemIds.has(id));
  const preservedClaimed = prevClaimed.filter((id) => itemIds.has(id));
  const completed =
    items.length > 0 && items.every((it) => preservedCompleted.includes(it.exerciseId));

  return {
    dateKey: todayKey,
    durationMinutes: duration,
    recommendedNodeId: recommendedNode.id,
    items,
    completedExerciseIds: preservedCompleted,
    claimedExerciseIds: preservedClaimed,
    completed,
    estimatedMinutes: duration,
  };
}

// =========================================================================
// WEEKLY CHALLENGES & STREAK HELPERS
// =========================================================================

function applyWeeklyChallengeClaims(
  progress: LearnerProgress,
  today: string
): { nextProgress: LearnerProgress; challengeXpAwarded: number } {
  const weekKey = getWeekKeyFromDateKey(today);
  const wc: WeeklyChallengeProgress =
    progress.weeklyChallenge?.weekKey === weekKey
      ? { ...progress.weeklyChallenge }
      : createEmptyWeeklyChallenge(weekKey);

  let bonusXp = 0;
  const claimed = new Set(wc.claimedChallengeIds);

  for (const def of WEEKLY_CHALLENGES) {
    if (claimed.has(def.id)) continue;
    if (wc[def.metric] >= def.target) {
      claimed.add(def.id);
      bonusXp += def.xpReward;
    }
  }

  wc.claimedChallengeIds = Array.from(claimed);

  const nextWeeklyXp =
    bonusXp > 0
      ? {
          ...progress.weeklyXp,
          [today]: (progress.weeklyXp[today] ?? 0) + bonusXp,
        }
      : progress.weeklyXp;

  return {
    nextProgress: {
      ...progress,
      xp: progress.xp + bonusXp,
      weeklyXp: nextWeeklyXp,
      weeklyChallenge: wc,
    },
    challengeXpAwarded: bonusXp,
  };
}

function advanceStreak(
  progress: LearnerProgress,
  xpEarned: number,
  today: string,
  yesterday: string
): {
  nextStreak: number;
  nextLastActive: string;
  streakJustLit: boolean;
  nextWeeklyXp: Record<string, number>;
} {
  const wasLitToday = (progress.weeklyXp[today] ?? 0) > 0 && progress.streakDays > 0;
  let nextStreak = progress.streakDays;
  let nextLastActive = progress.lastActiveDate;

  if (xpEarned > 0) {
    if (progress.streakDays === 0 || !progress.lastActiveDate) {
      nextStreak = 1;
    } else if (progress.lastActiveDate !== today) {
      nextStreak = progress.lastActiveDate === yesterday ? progress.streakDays + 1 : 1;
    }
    nextLastActive = today;
  }

  const nextWeeklyXp =
    xpEarned > 0
      ? {
          ...progress.weeklyXp,
          [today]: (progress.weeklyXp[today] ?? 0) + xpEarned,
        }
      : progress.weeklyXp;

  return {
    nextStreak,
    nextLastActive,
    streakJustLit: !wasLitToday && xpEarned > 0,
    nextWeeklyXp,
  };
}

function getRemainingDailyBudget(
  savedDate: string,
  savedEarned: number,
  today: string,
  cap: number
): { currentEarned: number; remaining: number } {
  const currentEarned = savedDate === today ? savedEarned : 0;
  return {
    currentEarned,
    remaining: Math.max(0, cap - currentEarned),
  };
}

// =========================================================================
// CHECK-IN & SESSION COMPLETION
// =========================================================================

export function resolveCheckinOutcome(
  progress: LearnerProgress,
  nodeId: string,
  correctCount: number,
  totalCount: number
): {
  passed: boolean;
  stepsBack: number;
  nextActiveNodeId: string;
  completedNodeIds: string[];
  message: string;
} {
  const node = getNodeById(nodeId);
  const unit = node ? getUnitById(node.unitId) : undefined;
  if (!node || !unit) {
    return {
      passed: true,
      stepsBack: 0,
      nextActiveNodeId: progress.activeNodeId,
      completedNodeIds: progress.completedNodeIds,
      message: 'Check-in recorded.',
    };
  }

  const ratio = totalCount > 0 ? Math.max(0, correctCount) / totalCount : 0;
  const threshold = node.passThreshold ?? 0.8;

  if (ratio >= threshold) {
    const updatedCompleted = Array.from(new Set([...progress.completedNodeIds, node.id]));
    const globalIdx = ALL_NODES.findIndex((n) => n.id === node.id);
    const nextNode = ALL_NODES[globalIdx + 1] ?? node;
    return {
      passed: true,
      stepsBack: 0,
      nextActiveNodeId: nextNode.id,
      completedNodeIds: updatedCompleted,
      message: `Check-in passed (${Math.round(ratio * 100)}%). Next section unlocked.`,
    };
  }

  let stepsBack = 1;
  if (ratio < 0.4) {
    stepsBack = 3;
  } else if (ratio < 0.6) {
    stepsBack = 2;
  }

  const lessonsBeforeCheckin = unit.nodes.filter(
    (n) => n.kind === 'lesson' && n.orderInUnit < node.orderInUnit
  );

  const allLessonsUpToHere = ALL_NODES.filter(
    (n) =>
      n.kind === 'lesson' &&
      ALL_NODES.findIndex((x) => x.id === n.id) < ALL_NODES.findIndex((x) => x.id === node.id)
  );

  const pool = allLessonsUpToHere.length >= stepsBack ? allLessonsUpToHere : lessonsBeforeCheckin;
  const targetIndex = Math.max(0, pool.length - stepsBack);
  const targetLesson = pool[targetIndex] ?? unit.nodes[0];

  const targetGlobalIdx = ALL_NODES.findIndex((n) => n.id === targetLesson.id);
  const currentGlobalIdx = ALL_NODES.findIndex((n) => n.id === node.id);
  const idsToRefresh = new Set(
    ALL_NODES.slice(targetGlobalIdx, currentGlobalIdx + 1).map((n) => n.id)
  );
  const updatedCompleted = progress.completedNodeIds.filter((id) => !idsToRefresh.has(id));

  return {
    passed: false,
    stepsBack,
    nextActiveNodeId: targetLesson.id,
    completedNodeIds: updatedCompleted,
    message: `Scored ${correctCount}/${totalCount}. Let's revisit ${stepsBack} ${
      stepsBack === 1 ? 'lesson' : 'lessons'
    } starting at "${targetLesson.title}" to solidify these concepts.`,
  };
}

export function calculateSessionXpAndPass(
  node: LessonNode,
  correctCount: number,
  totalCount: number,
  isRefillMode: boolean,
  mode: SessionMode = isRefillMode ? 'refill' : 'curriculum',
  options?: { alreadyCompleted?: boolean }
): {
  accuracy: number;
  accuracyPct: number;
  passed: boolean;
  xpEarned: number;
  heartsRestored?: number;
} {
  const safeTotal = Math.max(0, totalCount);
  const safeCorrect = safeTotal > 0 ? Math.max(0, Math.min(safeTotal, correctCount)) : 0;
  const accuracy = safeTotal > 0 ? safeCorrect / safeTotal : 0;
  const accuracyPct = Math.round(accuracy * 100);

  if (mode === 'refill') {
    if (safeTotal === 0 || safeCorrect === 0) {
      return { accuracy, accuracyPct, passed: false, xpEarned: 0, heartsRestored: 0 };
    }
    const passed = safeCorrect >= Math.min(2, safeTotal);
    const heartsRestored = passed ? 2 : 1;
    const xpEarned = passed ? 10 : 5;
    return {
      accuracy,
      accuracyPct,
      passed,
      xpEarned,
      heartsRestored,
    };
  }

  if (mode === 'srs_review') {
    if (safeTotal === 0 || safeCorrect === 0) {
      return { accuracy, accuracyPct, passed: false, xpEarned: 0 };
    }
    const rawXp = Math.round(25 * accuracy);
    return {
      accuracy,
      accuracyPct,
      passed: accuracy >= 0.5,
      xpEarned: Math.max(0, Math.min(25, rawXp)),
    };
  }

  if (mode === 'daily_mix') {
    const maxMixXp = Math.max(0, safeTotal * 10);
    return {
      accuracy,
      accuracyPct,
      passed: safeTotal > 0 && accuracy >= 0.5,
      xpEarned: Math.min(maxMixXp, safeCorrect * 10),
    };
  }

  const threshold = node.passThreshold ?? 0.8;
  const passed = safeTotal > 0 && accuracy >= threshold;

  if (node.kind === 'lesson') {
    if (options?.alreadyCompleted) {
      const replayXp = passed ? Math.min(10, Math.max(2, Math.round(node.xpReward * 0.25 * accuracy))) : 0;
      return {
        accuracy,
        accuracyPct,
        passed,
        xpEarned: replayXp,
      };
    }
    const rawXp = passed ? node.xpReward : Math.round(node.xpReward * accuracy);
    const xpEarned = Math.min(node.xpReward, Math.max(0, rawXp));
    return {
      accuracy,
      accuracyPct,
      passed,
      xpEarned,
    };
  }

  // Check-ins
  if (options?.alreadyCompleted) {
    return {
      accuracy,
      accuracyPct,
      passed,
      xpEarned: passed ? 10 : 0,
    };
  }
  const failCheckinXp = Math.min(15, Math.round(node.xpReward * 0.25 * accuracy));
  return {
    accuracy,
    accuracyPct,
    passed,
    xpEarned: passed ? node.xpReward : failCheckinXp,
  };
}

export interface SessionCompletionOutcome {
  nextProgress: LearnerProgress;
  passed: boolean;
  stepsBack: number;
  message: string;
  newlyEarnedBadgeIds: string[];
  streakJustLit: boolean;
  newStreakDays: number;
  xpEarned: number;
  heartsRestored?: number;
  unlockedNodeTitle?: string;
  unitJustCompletedNumber?: number;
  unitJustCompletedTitle?: string;
  isNewPersonalBest?: boolean;
  isPerfectScore?: boolean;
}

export function applySessionCompletion(
  progress: LearnerProgress,
  result: {
    sessionId?: string;
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned?: number;
    isRefillMode: boolean;
    mode?: SessionMode;
    completedExerciseIds?: string[];
    correctExerciseIds?: string[];
    durationSeconds?: number;
    conceptIds?: MasteryConceptId[];
  },
  today: string = getTodayKey(),
  yesterday: string = shiftDateKey(today, -1)
): SessionCompletionOutcome {
  const mode: SessionMode = result.mode ?? (result.isRefillMode ? 'refill' : 'curriculum');

  // Idempotency guard: prevent double-submission of the same sessionId
  if (result.sessionId && progress.completedSessionIds?.includes(result.sessionId)) {
    return {
      nextProgress: progress,
      passed: true,
      stepsBack: 0,
      message: 'Session already recorded.',
      newlyEarnedBadgeIds: [],
      streakJustLit: false,
      newStreakDays: progress.streakDays,
      xpEarned: 0,
    };
  }

  const nextCompletedSessionIds = result.sessionId
    ? [...(progress.completedSessionIds ?? []), result.sessionId].slice(-120)
    : progress.completedSessionIds ?? [];

  const weekKey = getWeekKeyFromDateKey(today);
  const baseWeeklyChallenge: WeeklyChallengeProgress =
    progress.weeklyChallenge?.weekKey === weekKey
      ? { ...progress.weeklyChallenge }
      : createEmptyWeeklyChallenge(weekKey);

  const safeTotal = Math.max(0, result.totalCount);
  const safeCorrect = safeTotal > 0 ? Math.max(0, Math.min(safeTotal, result.correctCount)) : 0;
  const accuracyPct = safeTotal > 0 ? Math.round((safeCorrect / safeTotal) * 100) : 0;
  const isPerfectScore = safeTotal > 0 && safeCorrect === safeTotal;
  const durationSeconds = Math.max(15, Math.min(3600, Math.round(result.durationSeconds ?? safeTotal * 35)));
  const sessionConcepts: MasteryConceptId[] = result.conceptIds ?? [];

  const updatedTotals = {
    totalCorrectAnswers: (progress.totalCorrectAnswers ?? 0) + safeCorrect,
    totalAnswered: (progress.totalAnswered ?? 0) + safeTotal,
    completedSessionIds: nextCompletedSessionIds,
    conceptMastery: bumpConceptsSessionCount(
      progress.conceptMastery ?? createEmptyConceptMasteryMap(),
      sessionConcepts,
      today
    ),
  };

  const pushHistory = (
    hist: PracticeSessionRecord[],
    xpGranted: number
  ): PracticeSessionRecord[] => [
    ...hist.slice(-149),
    {
      id: result.sessionId ?? `${mode}-${Date.now()}`,
      dateKey: today,
      timestamp: Date.now(),
      mode,
      durationSeconds,
      correctCount: safeCorrect,
      totalCount: safeTotal,
      xpEarned: xpGranted,
      conceptIds: sessionConcepts,
    },
  ];

  // 1. HEART REFILL MODE
  if (mode === 'refill') {
    const calc = calculateSessionXpAndPass(
      getNodeById(result.nodeId) ?? ALL_NODES[0],
      safeCorrect,
      safeTotal,
      true,
      'refill'
    );
    const heartsRestored = calc.heartsRestored ?? 0;
    const budget = getRemainingDailyBudget(
      progress.dailyPracticeXpDate,
      progress.dailyPracticeXpEarned,
      today,
      DAILY_PRACTICE_XP_CAP
    );
    const xpEarned = Math.min(calc.xpEarned, budget.remaining);

    const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
      progress,
      xpEarned,
      today,
      yesterday
    );

    const updated: LearnerProgress = {
      ...progress,
      ...updatedTotals,
      xp: progress.xp + xpEarned,
      streakDays: nextStreak,
      lastActiveDate: nextLastActive,
      weeklyXp: nextWeeklyXp,
      hearts: Math.min(5, progress.hearts + heartsRestored),
      dailyPracticeXpDate: today,
      dailyPracticeXpEarned: budget.currentEarned + xpEarned,
      weeklyChallenge: baseWeeklyChallenge,
      sessionHistory: pushHistory(progress.sessionHistory ?? [], xpEarned),
    };
    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: calc.passed,
      stepsBack: 0,
      heartsRestored,
      message:
        heartsRestored > 0
          ? `Restored +${heartsRestored} ${heartsRestored === 1 ? 'heart' : 'hearts'}.`
          : 'Answer at least 1 question correctly to restore hearts.',
      newlyEarnedBadgeIds,
      streakJustLit,
      newStreakDays: nextStreak,
      xpEarned,
    };
  }

  // 2. DAILY MIX MODE (Only correctly answered items earn XP; claimedExerciseIds enforces once/day)
  if (mode === 'daily_mix') {
    const mix = generateDailyMix(progress, today);
    const completedSet = new Set(mix.completedExerciseIds);
    const claimedSet = new Set(mix.claimedExerciseIds);

    let mixXpEarned = 0;
    const attemptedIds = result.completedExerciseIds ?? [];
    const correctIds = result.correctExerciseIds ?? [];

    for (const item of mix.items) {
      if (attemptedIds.includes(item.exerciseId)) {
        completedSet.add(item.exerciseId);
      }
      if (correctIds.includes(item.exerciseId) && !claimedSet.has(item.exerciseId)) {
        claimedSet.add(item.exerciseId);
        mixXpEarned += item.xpValue;
      }
    }

    const allMixDone = mix.items.length > 0 && mix.items.every((item) => completedSet.has(item.exerciseId));
    const wasAlreadyCompletedToday = mix.completed;
    const newlyCompletedMix = allMixDone && !wasAlreadyCompletedToday && safeCorrect > 0;

    const nextDailyMix: DailyMixState = {
      ...mix,
      completedExerciseIds: Array.from(completedSet),
      claimedExerciseIds: Array.from(claimedSet),
      completed: allMixDone,
    };

    if (newlyCompletedMix) {
      baseWeeklyChallenge.reviewsOrMixCompleted += 1;
    }

    const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
      progress,
      mixXpEarned,
      today,
      yesterday
    );

    const updated: LearnerProgress = {
      ...progress,
      ...updatedTotals,
      xp: progress.xp + mixXpEarned,
      streakDays: nextStreak,
      lastActiveDate: nextLastActive,
      weeklyXp: nextWeeklyXp,
      dailyMix: nextDailyMix,
      dailyMixesCompleted: (progress.dailyMixesCompleted ?? 0) + (newlyCompletedMix ? 1 : 0),
      weeklyChallenge: baseWeeklyChallenge,
      sessionHistory: pushHistory(progress.sessionHistory ?? [], mixXpEarned),
    };

    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: safeTotal > 0 && safeCorrect > 0,
      stepsBack: 0,
      message:
        mixXpEarned > 0
          ? 'Daily Mix completed — fresh recall locked in.'
          : safeCorrect === 0
          ? 'Mix finished. Review missed concepts and try again to earn XP.'
          : 'Daily Mix replayed for extra mastery (XP already claimed today).',
      newlyEarnedBadgeIds,
      streakJustLit,
      newStreakDays: nextStreak,
      xpEarned: mixXpEarned,
      isPerfectScore,
    };
  }

  // 3. SPACED REPETITION REVIEW MODE
  if (mode === 'srs_review') {
    const calc = calculateSessionXpAndPass(
      getNodeById(result.nodeId) ?? ALL_NODES[0],
      safeCorrect,
      safeTotal,
      false,
      'srs_review'
    );
    const budget = getRemainingDailyBudget(
      progress.dailyPracticeXpDate,
      progress.dailyPracticeXpEarned,
      today,
      DAILY_PRACTICE_XP_CAP
    );
    const xpEarned = Math.min(calc.xpEarned, budget.remaining);

    if (calc.passed) {
      baseWeeklyChallenge.reviewsOrMixCompleted += 1;
    }

    const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
      progress,
      xpEarned,
      today,
      yesterday
    );

    const updated: LearnerProgress = {
      ...progress,
      ...updatedTotals,
      xp: progress.xp + xpEarned,
      streakDays: nextStreak,
      lastActiveDate: nextLastActive,
      weeklyXp: nextWeeklyXp,
      srsReviewsCompleted: (progress.srsReviewsCompleted ?? 0) + 1,
      srsAnswersCorrect: (progress.srsAnswersCorrect ?? 0) + safeCorrect,
      srsAnswersTotal: (progress.srsAnswersTotal ?? 0) + safeTotal,
      dailyPracticeXpDate: today,
      dailyPracticeXpEarned: budget.currentEarned + xpEarned,
      weeklyChallenge: baseWeeklyChallenge,
      sessionHistory: pushHistory(progress.sessionHistory ?? [], xpEarned),
    };

    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: calc.passed,
      stepsBack: 0,
      message: calc.passed
        ? 'Spaced review complete — intervals extended for the concepts you nailed.'
        : 'Review complete — tough items will return sooner so they stick.',
      newlyEarnedBadgeIds,
      streakJustLit,
      newStreakDays: nextStreak,
      xpEarned,
      isPerfectScore,
    };
  }

  // 4. CURRICULUM LESSON / CHECK-IN MODE
  const node = getNodeById(result.nodeId);
  if (!node) {
    return {
      nextProgress: progress,
      passed: true,
      stepsBack: 0,
      message: 'Session complete.',
      newlyEarnedBadgeIds: [],
      streakJustLit: false,
      newStreakDays: progress.streakDays,
      xpEarned: 0,
    };
  }

  const wasAlreadyCompleted = progress.completedNodeIds.includes(node.id);
  const calc = calculateSessionXpAndPass(
    node,
    safeCorrect,
    safeTotal,
    false,
    'curriculum',
    { alreadyCompleted: wasAlreadyCompleted }
  );

  // Cap replay/retry XP via dailyPracticeXp budget while never gating first-time passes
  let xpEarned = calc.xpEarned;
  let nextDailyPracticeEarned =
    progress.dailyPracticeXpDate === today ? progress.dailyPracticeXpEarned : 0;

  if (wasAlreadyCompleted || !calc.passed) {
    const remaining = Math.max(0, DAILY_PRACTICE_XP_CAP - nextDailyPracticeEarned);
    xpEarned = Math.min(xpEarned, remaining);
    nextDailyPracticeEarned += xpEarned;
  }

  const prevBest = progress.bestAccuracyByNode?.[node.id] ?? -1;
  const isNewPersonalBest =
    safeTotal > 0 && (prevBest >= 0 ? accuracyPct > prevBest : calc.passed);
  const nextBestMap =
    safeTotal > 0
      ? {
          ...(progress.bestAccuracyByNode ?? {}),
          [node.id]: Math.max(prevBest, accuracyPct),
        }
      : progress.bestAccuracyByNode ?? {};
  const nextPerfectIds =
    isPerfectScore && calc.passed
      ? Array.from(new Set([...(progress.perfectNodeIds ?? []), node.id]))
      : progress.perfectNodeIds ?? [];

  const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
    progress,
    xpEarned,
    today,
    yesterday
  );

  if (node.kind === 'lesson') {
    if (calc.passed) {
      const updatedCompleted = Array.from(new Set([...progress.completedNodeIds, node.id]));
      const idx = ALL_NODES.findIndex((n) => n.id === node.id);
      const nextNode = ALL_NODES[idx + 1];
      const nextActive =
        progress.activeNodeId === node.id || !progress.completedNodeIds.includes(progress.activeNodeId)
          ? (nextNode ?? node).id
          : progress.activeNodeId;

      if (!wasAlreadyCompleted) {
        baseWeeklyChallenge.lessonsCompleted += 1;
      }
      if (isPerfectScore && !wasAlreadyCompleted) {
        baseWeeklyChallenge.perfectLessons += 1;
      }

      const unlockedNodeTitle =
        !wasAlreadyCompleted && nextNode && !progress.completedNodeIds.includes(nextNode.id)
          ? nextNode.title
          : undefined;

      const updated: LearnerProgress = {
        ...progress,
        ...updatedTotals,
        xp: progress.xp + xpEarned,
        streakDays: nextStreak,
        lastActiveDate: nextLastActive,
        weeklyXp: nextWeeklyXp,
        completedNodeIds: updatedCompleted,
        activeNodeId: nextActive,
        bestAccuracyByNode: nextBestMap,
        perfectNodeIds: nextPerfectIds,
        dailyPracticeXpDate: today,
        dailyPracticeXpEarned: nextDailyPracticeEarned,
        weeklyChallenge: baseWeeklyChallenge,
        lastCheckinMessage: null,
        sessionHistory: pushHistory(progress.sessionHistory ?? [], xpEarned),
      };

      const challenged = applyWeeklyChallengeClaims(updated, today);
      const badges = evaluateBadges(challenged.nextProgress);
      const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

      return {
        nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
        passed: true,
        stepsBack: 0,
        message: wasAlreadyCompleted ? 'Practice replay complete.' : 'Lesson completed!',
        newlyEarnedBadgeIds,
        streakJustLit,
        newStreakDays: nextStreak,
        xpEarned,
        unlockedNodeTitle,
        isNewPersonalBest,
        isPerfectScore,
      };
    }

    // Failed lesson: keep current node active & NOT completed
    const nextActive = progress.completedNodeIds.includes(node.id)
      ? progress.activeNodeId
      : node.id;

    const updated: LearnerProgress = {
      ...progress,
      ...updatedTotals,
      xp: progress.xp + xpEarned,
      streakDays: nextStreak,
      lastActiveDate: nextLastActive,
      weeklyXp: nextWeeklyXp,
      completedNodeIds: progress.completedNodeIds,
      activeNodeId: nextActive,
      bestAccuracyByNode: nextBestMap,
      perfectNodeIds: nextPerfectIds,
      dailyPracticeXpDate: today,
      dailyPracticeXpEarned: nextDailyPracticeEarned,
      weeklyChallenge: baseWeeklyChallenge,
      lastCheckinMessage: null,
      sessionHistory: pushHistory(progress.sessionHistory ?? [], xpEarned),
    };
    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: false,
      stepsBack: 0,
      message: `Almost there! Reach ${Math.round((node.passThreshold ?? 0.8) * 100)}% accuracy to complete "${node.title}".`,
      newlyEarnedBadgeIds,
      streakJustLit,
      newStreakDays: nextStreak,
      xpEarned,
      isNewPersonalBest,
      isPerfectScore,
    };
  }

  // Mid-unit or End-of-unit Check-In
  const checkOutcome = resolveCheckinOutcome(progress, node.id, safeCorrect, safeTotal);

  if (checkOutcome.passed && !wasAlreadyCompleted) {
    baseWeeklyChallenge.lessonsCompleted += 1;
  }
  if (checkOutcome.passed && isPerfectScore && !wasAlreadyCompleted) {
    baseWeeklyChallenge.perfectLessons += 1;
  }

  const unit = getUnitById(node.unitId);
  const unitJustCompleted =
    checkOutcome.passed && node.kind === 'end_checkin' && !wasAlreadyCompleted ? unit : undefined;

  const nextIdx = ALL_NODES.findIndex((n) => n.id === node.id) + 1;
  const unlockedNodeTitle =
    checkOutcome.passed && !wasAlreadyCompleted && ALL_NODES[nextIdx]
      ? ALL_NODES[nextIdx].title
      : undefined;

  const updated: LearnerProgress = {
    ...progress,
    ...updatedTotals,
    xp: progress.xp + xpEarned,
    streakDays: nextStreak,
    lastActiveDate: nextLastActive,
    weeklyXp: nextWeeklyXp,
    completedNodeIds: checkOutcome.completedNodeIds,
    activeNodeId: checkOutcome.nextActiveNodeId,
    bestAccuracyByNode: nextBestMap,
    perfectNodeIds: nextPerfectIds,
    dailyPracticeXpDate: today,
    dailyPracticeXpEarned: nextDailyPracticeEarned,
    weeklyChallenge: baseWeeklyChallenge,
    lastCheckinMessage: {
      type: checkOutcome.passed ? 'passed' : 'review_sent_back',
      message: checkOutcome.message,
      movedToNodeId: checkOutcome.nextActiveNodeId,
    },
    sessionHistory: pushHistory(progress.sessionHistory ?? [], xpEarned),
  };

  const challenged = applyWeeklyChallengeClaims(updated, today);
  const badges = evaluateBadges(challenged.nextProgress);
  const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

  return {
    nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
    passed: checkOutcome.passed,
    stepsBack: checkOutcome.stepsBack,
    message: checkOutcome.message,
    newlyEarnedBadgeIds,
    streakJustLit,
    newStreakDays: nextStreak,
    xpEarned,
    unlockedNodeTitle,
    unitJustCompletedNumber: unitJustCompleted?.number,
    unitJustCompletedTitle: unitJustCompleted?.title,
    isNewPersonalBest,
    isPerfectScore,
  };
}

// =========================================================================
// LISTENING QUIZ & INTERACTIVE CHALLENGE RECORDERS (WITH ANTI-EXPLOIT)
// =========================================================================

export function recordListeningQuizCompletion(
  progress: LearnerProgress,
  input: {
    correctCount: number;
    totalCount: number;
    category?: 'notes' | 'intervals' | 'chords';
    sessionId?: string;
    durationSeconds?: number;
    today?: string;
    yesterday?: string;
  }
): { nextProgress: LearnerProgress; xpEarned: number; passed: boolean; streakJustLit: boolean } {
  const today = input.today ?? getTodayKey();
  const yesterday = input.yesterday ?? shiftDateKey(today, -1);

  if (input.sessionId && progress.completedSessionIds?.includes(input.sessionId)) {
    return { nextProgress: progress, xpEarned: 0, passed: false, streakJustLit: false };
  }

  const safeTotal = Math.max(0, input.totalCount);
  const safeCorrect = safeTotal > 0 ? Math.max(0, Math.min(safeTotal, input.correctCount)) : 0;
  const accuracy = safeTotal > 0 ? safeCorrect / safeTotal : 0;
  const passed = safeTotal > 0 && accuracy >= 0.6; // Minimum 60% accuracy (e.g. 3/5)

  const rawXp = passed ? Math.min(20, Math.round(accuracy * 20)) : 0;
  const budget = getRemainingDailyBudget(
    progress.dailyPracticeXpDate,
    progress.dailyPracticeXpEarned,
    today,
    DAILY_PRACTICE_XP_CAP
  );
  const xpEarned = Math.min(rawXp, budget.remaining);

  const weekKey = getWeekKeyFromDateKey(today);
  const wc: WeeklyChallengeProgress =
    progress.weeklyChallenge?.weekKey === weekKey
      ? { ...progress.weeklyChallenge }
      : createEmptyWeeklyChallenge(weekKey);
  if (passed) {
    wc.listeningQuizzesCompleted += 1;
  }

  const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
    progress,
    xpEarned,
    today,
    yesterday
  );

  // Update ear_training & secondary concept mastery across round results
  let nextMastery = progress.conceptMastery ?? createEmptyConceptMasteryMap();
  const secondaryConcept: MasteryConceptId =
    input.category === 'intervals'
      ? 'intervals'
      : input.category === 'chords'
      ? 'chord_id'
      : 'note_id';

  for (let i = 0; i < safeTotal; i++) {
    const win = i < safeCorrect;
    nextMastery = applyConceptAttempt(nextMastery, 'ear_training', win, today);
  }
  nextMastery = bumpConceptsSessionCount(
    nextMastery,
    ['ear_training', secondaryConcept],
    today
  );

  const nextCompletedIds = input.sessionId
    ? [...(progress.completedSessionIds ?? []), input.sessionId].slice(-120)
    : progress.completedSessionIds ?? [];

  const updated: LearnerProgress = {
    ...progress,
    xp: progress.xp + xpEarned,
    streakDays: nextStreak,
    lastActiveDate: nextLastActive,
    weeklyXp: nextWeeklyXp,
    totalCorrectAnswers: (progress.totalCorrectAnswers ?? 0) + safeCorrect,
    totalAnswered: (progress.totalAnswered ?? 0) + safeTotal,
    listeningQuizzesCompleted: (progress.listeningQuizzesCompleted ?? 0) + (passed ? 1 : 0),
    notesIdentifiedCount: (progress.notesIdentifiedCount ?? 0) + safeCorrect,
    dailyPracticeXpDate: today,
    dailyPracticeXpEarned: budget.currentEarned + xpEarned,
    completedSessionIds: nextCompletedIds,
    conceptMastery: nextMastery,
    sessionHistory: [
      ...(progress.sessionHistory ?? []).slice(-149),
      {
        id: input.sessionId ?? `listening-${Date.now()}`,
        dateKey: today,
        timestamp: Date.now(),
        mode: 'listening_quiz',
        durationSeconds: Math.max(20, Math.round(input.durationSeconds ?? safeTotal * 18)),
        correctCount: safeCorrect,
        totalCount: safeTotal,
        xpEarned,
        conceptIds: ['ear_training', secondaryConcept],
      },
    ],
    weeklyChallenge: wc,
  };

  const challenged = applyWeeklyChallengeClaims(updated, today);
  const badges = evaluateBadges(challenged.nextProgress);
  return {
    nextProgress: {
      ...challenged.nextProgress,
      earnedBadgeIds: badges,
    },
    xpEarned,
    passed,
    streakJustLit,
  };
}

export function recordChallengeCompletion(
  progress: LearnerProgress,
  input: {
    challengeKey: string;
    correctCount: number;
    totalCount: number;
    baseXpReward: number;
    conceptIds: MasteryConceptId[];
    sessionId: string;
    durationSeconds?: number;
    today?: string;
    yesterday?: string;
  }
): { nextProgress: LearnerProgress; xpEarned: number; passed: boolean; streakJustLit: boolean } {
  const today = input.today ?? getTodayKey();
  const yesterday = input.yesterday ?? shiftDateKey(today, -1);

  if (progress.completedSessionIds?.includes(input.sessionId)) {
    return { nextProgress: progress, xpEarned: 0, passed: false, streakJustLit: false };
  }

  const safeTotal = Math.max(0, input.totalCount);
  const safeCorrect = safeTotal > 0 ? Math.max(0, Math.min(safeTotal, input.correctCount)) : 0;
  const accuracy = safeTotal > 0 ? safeCorrect / safeTotal : 0;
  const passed = safeTotal > 0 && accuracy >= 0.7;

  const prevRecord = progress.challengeBestByKey?.[input.challengeKey];
  const alreadyCompletedToday = prevRecord?.lastDateKey === today;
  const budget = getRemainingDailyBudget(
    progress.dailyChallengeXpDate,
    progress.dailyChallengeXpEarned,
    today,
    DAILY_CHALLENGE_XP_CAP
  );

  // First daily clear gets full base reward; same-day replays earn a smaller practice reward (or 0 if capped)
  const rawReward = passed
    ? alreadyCompletedToday
      ? Math.min(5, Math.round(input.baseXpReward * 0.25))
      : Math.round(input.baseXpReward * accuracy)
    : 0;
  const xpEarned = Math.min(rawReward, budget.remaining);

  const { nextStreak, nextLastActive, streakJustLit, nextWeeklyXp } = advanceStreak(
    progress,
    xpEarned,
    today,
    yesterday
  );

  let nextMastery = progress.conceptMastery ?? createEmptyConceptMasteryMap();
  for (const cid of input.conceptIds) {
    for (let i = 0; i < safeTotal; i++) {
      nextMastery = applyConceptAttempt(nextMastery, cid, i < safeCorrect, today);
    }
  }
  nextMastery = bumpConceptsSessionCount(nextMastery, input.conceptIds, today);

  const nextBestRecord = {
    bestScore: Math.max(prevRecord?.bestScore ?? 0, safeCorrect),
    total: safeTotal,
    lastDateKey: today,
    completions: (prevRecord?.completions ?? 0) + (passed ? 1 : 0),
  };

  const updated: LearnerProgress = {
    ...progress,
    xp: progress.xp + xpEarned,
    streakDays: nextStreak,
    lastActiveDate: nextLastActive,
    weeklyXp: nextWeeklyXp,
    totalCorrectAnswers: (progress.totalCorrectAnswers ?? 0) + safeCorrect,
    totalAnswered: (progress.totalAnswered ?? 0) + safeTotal,
    notesIdentifiedCount: (progress.notesIdentifiedCount ?? 0) + safeCorrect,
    dailyChallengeXpDate: today,
    dailyChallengeXpEarned: budget.currentEarned + xpEarned,
    completedSessionIds: [...(progress.completedSessionIds ?? []), input.sessionId].slice(-120),
    challengeBestByKey: {
      ...(progress.challengeBestByKey ?? {}),
      [input.challengeKey]: nextBestRecord,
    },
    conceptMastery: nextMastery,
    sessionHistory: [
      ...(progress.sessionHistory ?? []).slice(-149),
      {
        id: input.sessionId,
        dateKey: today,
        timestamp: Date.now(),
        mode: 'challenge',
        durationSeconds: Math.max(15, Math.round(input.durationSeconds ?? safeTotal * 14)),
        correctCount: safeCorrect,
        totalCount: safeTotal,
        xpEarned,
        conceptIds: input.conceptIds,
      },
    ],
  };

  const challenged = applyWeeklyChallengeClaims(updated, today);
  const badges = evaluateBadges(challenged.nextProgress);
  return {
    nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
    xpEarned,
    passed,
    streakJustLit,
  };
}

// =========================================================================
// WEEKLY LEARNING RECAP CALCULATOR
// =========================================================================

export interface WeeklyRecapSummary {
  sessionsCount: number;
  activeMinutes: number;
  accuracyPct: number | null;
  accuracyDeltaPct: number | null;
  xpEarnedThisWeek: number;
  masteredCount: number;
  strongestConcepts: ConceptMasteryRecord[];
  challengingConcepts: ConceptMasteryRecord[];
  nextWeekFocus: string;
}

export function computeWeeklyRecap(
  progress: LearnerProgress,
  todayKey: string = getTodayKey()
): WeeklyRecapSummary {
  const refDate = parseDateKeyLocal(todayKey);
  const thisWeekKeys = new Set(getLast7DateKeys(refDate).map((d) => d.dateKey));
  const prevWeekStart = new Date(refDate);
  prevWeekStart.setDate(refDate.getDate() - 7);
  const prevWeekKeys = new Set(getLast7DateKeys(prevWeekStart).map((d) => d.dateKey));

  const history = progress.sessionHistory ?? [];
  const thisWeekSessions = history.filter((s) => thisWeekKeys.has(s.dateKey));
  const prevWeekSessions = history.filter((s) => prevWeekKeys.has(s.dateKey));

  const sessionsCount = thisWeekSessions.length;
  const totalSec = thisWeekSessions.reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0);
  const activeMinutes = totalSec > 0 ? Math.max(1, Math.round(totalSec / 60)) : 0;

  const thisCorrect = thisWeekSessions.reduce((s, r) => s + r.correctCount, 0);
  const thisTotal = thisWeekSessions.reduce((s, r) => s + r.totalCount, 0);
  const accuracyPct = thisTotal > 0 ? Math.round((thisCorrect / thisTotal) * 100) : null;

  const prevCorrect = prevWeekSessions.reduce((s, r) => s + r.correctCount, 0);
  const prevTotal = prevWeekSessions.reduce((s, r) => s + r.totalCount, 0);
  const prevAccPct = prevTotal > 0 ? Math.round((prevCorrect / prevTotal) * 100) : null;
  const accuracyDeltaPct =
    accuracyPct !== null && prevAccPct !== null ? accuracyPct - prevAccPct : null;

  const xpEarnedThisWeek = Array.from(thisWeekKeys).reduce(
    (sum, dk) => sum + (progress.weeklyXp[dk] ?? 0),
    0
  );

  const masteryRecords = Object.values(
    progress.conceptMastery ?? createEmptyConceptMasteryMap()
  );
  const masteredCount = masteryRecords.filter((c) => c.level === 'mastered').length;

  const practiced = masteryRecords.filter((c) => c.attempts > 0);
  const strongestConcepts = [...practiced]
    .sort((a, b) => getRollingAccuracy(b) - getRollingAccuracy(a))
    .slice(0, 3);
  const challengingConcepts = [...practiced]
    .filter((c) => getRollingAccuracy(c) < 0.85 || c.level === 'learning')
    .sort((a, b) => getRollingAccuracy(a) - getRollingAccuracy(b))
    .slice(0, 3);

  let nextWeekFocus = 'Complete your next curriculum lesson and a 5-minute Daily Mix.';
  if (challengingConcepts.length > 0) {
    const names = challengingConcepts
      .slice(0, 2)
      .map((c) => getMasteryDefinition(c.conceptId).title);
    nextWeekFocus = `Focus your Daily Mix on ${names.join(' and ')} to raise recall accuracy.`;
  } else if (masteredCount > 0) {
    const nextNotStarted = masteryRecords.find((c) => c.level === 'not_started');
    if (nextNotStarted) {
      nextWeekFocus = `Explore ${getMasteryDefinition(nextNotStarted.conceptId).title} next while keeping your ${progress.streakDays}-day rhythm.`;
    }
  }

  return {
    sessionsCount,
    activeMinutes,
    accuracyPct,
    accuracyDeltaPct,
    xpEarnedThisWeek,
    masteredCount,
    strongestConcepts,
    challengingConcepts,
    nextWeekFocus,
  };
}
