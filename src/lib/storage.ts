import { ALL_NODES, UNITS, getAllExercisesMap, getNodeById, getUnitById } from '../data/curriculum';
import {
  AppSettings,
  DailyMixItem,
  DailyMixState,
  ExperienceLevel,
  InstrumentFocus,
  LearnerProgress,
  LessonNode,
  SessionMode,
  SrsItem,
  ThemePreference,
  WeeklyChallengeDefinition,
  WeeklyChallengeProgress,
} from '../types/theory';

const PROGRESS_KEY = 'entuned_progress_v1';
const SETTINGS_KEY = 'entuned_settings_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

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
    description: 'Complete 3 Listening Studio ear-training quizzes this week.',
    target: 3,
    xpReward: 25,
    metric: 'listeningQuizzesCompleted',
  },
];

export function getTodayKey(referenceDate: Date = new Date()): string {
  const yyyy = referenceDate.getFullYear();
  const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const dd = String(referenceDate.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getWeekKey(referenceDate: Date = new Date()): string {
  const d = new Date(referenceDate);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMonday);
  return getTodayKey(d);
}

export function getLast7DateKeys(): { dateKey: string; label: string }[] {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const result: { dateKey: string; label: string }[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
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
  return {
    xp: 0,
    streakDays: 0,
    lastActiveDate: '',
    weeklyXp: { [getTodayKey()]: 0 },
    hearts: 5,
    completedNodeIds: [],
    activeNodeId: ALL_NODES[0].id,
    missedExercises: [],
    srsItems: {},
    dailyMix: null,
    perfectNodeIds: [],
    bestAccuracyByNode: {},
    totalCorrectAnswers: 0,
    totalAnswered: 0,
    srsReviewsCompleted: 0,
    dailyMixesCompleted: 0,
    listeningQuizzesCompleted: 0,
    weeklyChallenge: createEmptyWeeklyChallenge(),
    earnedBadgeIds: [],
    onboardingCompleted: false,
    experienceLevel: 'brand_new',
    instrumentFocus: 'piano',
    lastCheckinMessage: null,
  };
}

export function loadProgress(): LearnerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<LearnerProgress>;
    const base = createInitialProgress();
    const missed = parsed.missedExercises ?? [];
    const currentWeekKey = getWeekKey();

    // Hydrate SRS items from legacy missedExercises if srsItems is missing
    const migratedSrs: Record<string, SrsItem> = { ...(parsed.srsItems ?? {}) };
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
      parsedWeekly && parsedWeekly.weekKey === currentWeekKey
        ? {
            weekKey: currentWeekKey,
            lessonsCompleted: parsedWeekly.lessonsCompleted ?? 0,
            perfectLessons: parsedWeekly.perfectLessons ?? 0,
            reviewsOrMixCompleted: parsedWeekly.reviewsOrMixCompleted ?? 0,
            listeningQuizzesCompleted: parsedWeekly.listeningQuizzesCompleted ?? 0,
            claimedChallengeIds: parsedWeekly.claimedChallengeIds ?? [],
          }
        : createEmptyWeeklyChallenge(currentWeekKey);

    return {
      ...base,
      ...parsed,
      weeklyXp: parsed.weeklyXp ?? { [getTodayKey()]: 0 },
      completedNodeIds: parsed.completedNodeIds ?? [],
      missedExercises: missed,
      srsItems: migratedSrs,
      dailyMix: parsed.dailyMix ?? null,
      perfectNodeIds: parsed.perfectNodeIds ?? [],
      bestAccuracyByNode: parsed.bestAccuracyByNode ?? {},
      totalCorrectAnswers: parsed.totalCorrectAnswers ?? 0,
      totalAnswered: parsed.totalAnswered ?? 0,
      srsReviewsCompleted: parsed.srsReviewsCompleted ?? 0,
      dailyMixesCompleted: parsed.dailyMixesCompleted ?? 0,
      listeningQuizzesCompleted: parsed.listeningQuizzesCompleted ?? 0,
      weeklyChallenge,
      earnedBadgeIds: parsed.earnedBadgeIds ?? [],
      hearts: typeof parsed.hearts === 'number' ? Math.max(0, Math.min(5, parsed.hearts)) : 5,
    };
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
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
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

export function computeLevelFromXp(xp: number): { level: number; currentLevelXp: number; nextLevelXp: number } {
  let level = 1;
  let remaining = xp;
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
    dailyMix: null, // Re-generate mix for new unlocked range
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
  now: number = Date.now()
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

    // After 2 consecutive correct answers, clear from active missedExercises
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
      nextReviewAt: now, // Due immediately for spaced review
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

  return {
    ...progress,
    missedExercises: nextMissed,
    srsItems: {
      ...progress.srsItems,
      [input.exerciseId]: nextItem,
    },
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
// DAILY MIX GENERATOR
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

  // All curriculum nodes completed: rotate a deterministic unlocked lesson for daily mastery
  const unlockedLessons = ALL_NODES.filter((n) => n.kind === 'lesson' && isNodeUnlocked(n.id, progress));
  const dayHash = todayKey.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  if (unlockedLessons.length > 0) {
    return unlockedLessons[dayHash % unlockedLessons.length];
  }
  return ALL_NODES[0];
}

export function generateDailyMix(
  progress: LearnerProgress,
  todayKey: string = getTodayKey(),
  now: number = Date.now()
): DailyMixState {
  // Reuse saved Daily Mix if already generated for today and valid
  if (
    progress.dailyMix &&
    progress.dailyMix.dateKey === todayKey &&
    progress.dailyMix.items.length > 0 &&
    isNodeUnlocked(progress.dailyMix.recommendedNodeId, progress)
  ) {
    return progress.dailyMix;
  }

  const recommendedNode = getRecommendedUnlockedNode(progress, todayKey);
  const unlockedNodes = ALL_NODES.filter((n) => isNodeUnlocked(n.id, progress));
  const unlockedExercises = unlockedNodes.flatMap((n) => n.exercises);
  const usedIds = new Set<string>();

  // 1. One recommended curriculum activity (from unlocked recommended node)
  let recommendedItem: DailyMixItem | null = null;
  const recExercise =
    recommendedNode.exercises.find((e) => !usedIds.has(e.id)) ?? unlockedExercises[0];
  if (recExercise) {
    usedIds.add(recExercise.id);
    recommendedItem = {
      exerciseId: recExercise.id,
      stage: 'recommended',
      stageLabel: 'Recommended Activity',
      xpValue: 10,
    };
  }

  // 2. Reserve up to 2 genuine missed / due SRS items first
  const dueSrs = getDueSrsItems(progress, now);
  const fallbackSrs = getAllTrackedSrsItems(progress);
  const weaknessCandidates = [
    ...dueSrs.map((s) => s.exerciseId),
    ...progress.missedExercises.map((m) => m.exerciseId),
    ...fallbackSrs.map((s) => s.exerciseId),
  ];

  const exMap = getAllExercisesMap();
  const weaknessItems: DailyMixItem[] = [];
  for (const exId of weaknessCandidates) {
    if (weaknessItems.length >= 2) break;
    if (usedIds.has(exId)) continue;
    if (!exMap[exId]) continue;
    usedIds.add(exId);
    weaknessItems.push({
      exerciseId: exId,
      stage: 'weakness',
      stageLabel: 'Missed Concept Review',
      xpValue: 10,
    });
  }

  // 3. One interactive piano exercise (from unlocked nodes)
  let pianoItem: DailyMixItem | null = null;
  const pianoCandidate =
    unlockedExercises.find(
      (ex) => !usedIds.has(ex.id) && (ex.type === 'piano_key' || ex.type === 'chord_build')
    ) ?? unlockedExercises.find((ex) => !usedIds.has(ex.id));
  if (pianoCandidate) {
    usedIds.add(pianoCandidate.id);
    pianoItem = {
      exerciseId: pianoCandidate.id,
      stage: 'piano',
      stageLabel: 'Interactive Piano Drill',
      xpValue: 10,
    };
  }

  // 4. One short review quiz (staff, interval, rhythm, or multiple choice from unlocked nodes)
  let quizItem: DailyMixItem | null = null;
  const quizCandidate =
    unlockedExercises.find(
      (ex) =>
        !usedIds.has(ex.id) &&
        (ex.type === 'staff_note' ||
          ex.type === 'interval_match' ||
          ex.type === 'rhythm_count' ||
          ex.type === 'multiple_choice')
    ) ?? unlockedExercises.find((ex) => !usedIds.has(ex.id));
  if (quizCandidate) {
    usedIds.add(quizCandidate.id);
    quizItem = {
      exerciseId: quizCandidate.id,
      stage: 'quiz',
      stageLabel: 'Quick Review Quiz',
      xpValue: 10,
    };
  }

  // 5. Fill remaining weakness slots up to 2 from unused unlocked exercises when user has <2 missed items
  for (const ex of unlockedExercises) {
    if (weaknessItems.length >= 2) break;
    if (usedIds.has(ex.id)) continue;
    usedIds.add(ex.id);
    weaknessItems.push({
      exerciseId: ex.id,
      stage: 'weakness',
      stageLabel: 'Unlocked Concept Review',
      xpValue: 10,
    });
  }

  const items: DailyMixItem[] = [
    ...(recommendedItem ? [recommendedItem] : []),
    ...weaknessItems,
    ...(pianoItem ? [pianoItem] : []),
    ...(quizItem ? [quizItem] : []),
  ];

  return {
    dateKey: todayKey,
    recommendedNodeId: recommendedNode.id,
    items,
    completedExerciseIds: [],
    claimedExerciseIds: [],
    completed: false,
    estimatedMinutes: Math.max(5, Math.min(10, items.length + 1)),
  };
}

// =========================================================================
// WEEKLY CHALLENGES HELPER
// =========================================================================

function applyWeeklyChallengeClaims(
  progress: LearnerProgress,
  today: string
): { nextProgress: LearnerProgress; challengeXpAwarded: number } {
  const weekKey = getWeekKey();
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

// =========================================================================
// CHECK-IN & SESSION COMPLETION
// =========================================================================

export function resolveCheckinOutcome(
  progress: LearnerProgress,
  nodeId: string,
  correctCount: number,
  totalCount: number
): { passed: boolean; stepsBack: number; nextActiveNodeId: string; completedNodeIds: string[]; message: string } {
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

  const ratio = totalCount > 0 ? correctCount / totalCount : 1;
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
  mode: SessionMode = isRefillMode ? 'refill' : 'curriculum'
): {
  accuracy: number;
  accuracyPct: number;
  passed: boolean;
  xpEarned: number;
} {
  const safeCorrect = Math.max(0, correctCount);
  const accuracy =
    totalCount > 0 ? Math.max(0, Math.min(1, safeCorrect / totalCount)) : 0;
  const accuracyPct = Math.round(accuracy * 100);

  if (mode === 'refill') {
    return {
      accuracy,
      accuracyPct,
      passed: true,
      xpEarned: 15,
    };
  }

  if (mode === 'srs_review') {
    const rawXp = Math.round(25 * accuracy);
    return {
      accuracy,
      accuracyPct,
      passed: accuracy >= 0.5,
      xpEarned: Math.max(5, Math.min(25, rawXp)),
    };
  }

  if (mode === 'daily_mix') {
    // Base per-activity XP is enforced against dailyMix.claimedExerciseIds inside applySessionCompletion
    const maxMixXp = Math.max(10, totalCount * 10);
    return {
      accuracy,
      accuracyPct,
      passed: true,
      xpEarned: Math.min(maxMixXp, safeCorrect * 10 + Math.max(0, totalCount - safeCorrect) * 4),
    };
  }

  const threshold = node.passThreshold ?? 0.8;

  if (node.kind === 'lesson') {
    const passed = totalCount > 0 && accuracy >= threshold;
    const rawXp = passed
      ? node.xpReward
      : Math.round(node.xpReward * accuracy);
    const xpEarned = Math.min(node.xpReward, Math.max(0, rawXp));
    return {
      accuracy,
      accuracyPct,
      passed,
      xpEarned,
    };
  }

  const passed = totalCount > 0 ? accuracy >= threshold : true;
  return {
    accuracy,
    accuracyPct,
    passed,
    xpEarned: passed ? node.xpReward : 15,
  };
}

export function getYesterdayKey(referenceDate: Date = new Date()): string {
  const yesterdayDate = new Date(referenceDate);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  return getTodayKey(yesterdayDate);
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

export interface SessionCompletionOutcome {
  nextProgress: LearnerProgress;
  passed: boolean;
  stepsBack: number;
  message: string;
  newlyEarnedBadgeIds: string[];
  streakJustLit: boolean;
  newStreakDays: number;
  xpEarned: number;
  unlockedNodeTitle?: string;
  unitJustCompletedNumber?: number;
  unitJustCompletedTitle?: string;
  isNewPersonalBest?: boolean;
  isPerfectScore?: boolean;
}

export function applySessionCompletion(
  progress: LearnerProgress,
  result: {
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned?: number;
    isRefillMode: boolean;
    mode?: SessionMode;
    completedExerciseIds?: string[];
  },
  today: string = getTodayKey(),
  yesterday: string = getYesterdayKey()
): SessionCompletionOutcome {
  const mode: SessionMode = result.mode ?? (result.isRefillMode ? 'refill' : 'curriculum');
  const weekKey = getWeekKey();
  const baseWeeklyChallenge: WeeklyChallengeProgress =
    progress.weeklyChallenge?.weekKey === weekKey
      ? { ...progress.weeklyChallenge }
      : createEmptyWeeklyChallenge(weekKey);

  const accuracyPct =
    result.totalCount > 0
      ? Math.round((Math.max(0, result.correctCount) / result.totalCount) * 100)
      : 0;
  const isPerfectScore = result.totalCount > 0 && result.correctCount === result.totalCount;

  const updatedTotals = {
    totalCorrectAnswers: (progress.totalCorrectAnswers ?? 0) + Math.max(0, result.correctCount),
    totalAnswered: (progress.totalAnswered ?? 0) + Math.max(0, result.totalCount),
  };

  // 1. HEART REFILL MODE
  if (mode === 'refill') {
    const xpEarned = 15;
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
      hearts: Math.min(5, progress.hearts + 2),
      weeklyChallenge: baseWeeklyChallenge,
    };
    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: true,
      stepsBack: 0,
      message: 'Hearts refilled.',
      newlyEarnedBadgeIds,
      streakJustLit,
      newStreakDays: nextStreak,
      xpEarned,
    };
  }

  // 2. DAILY MIX MODE (Never duplicates lesson rewards or double-awards XP for claimed items)
  if (mode === 'daily_mix') {
    const mix = generateDailyMix(progress, today);
    const completedSet = new Set(mix.completedExerciseIds);
    const claimedSet = new Set(mix.claimedExerciseIds);

    let mixXpEarned = 0;
    const sessionIds = result.completedExerciseIds ?? mix.items.map((i) => i.exerciseId);

    for (const item of mix.items) {
      if (sessionIds.includes(item.exerciseId)) {
        completedSet.add(item.exerciseId);
        if (!claimedSet.has(item.exerciseId)) {
          claimedSet.add(item.exerciseId);
          mixXpEarned += item.xpValue;
        }
      }
    }

    const allMixDone = mix.items.every((item) => completedSet.has(item.exerciseId));
    const wasAlreadyCompletedToday = mix.completed;
    const newlyCompletedMix = allMixDone && !wasAlreadyCompletedToday;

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
    };

    const challenged = applyWeeklyChallengeClaims(updated, today);
    const badges = evaluateBadges(challenged.nextProgress);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

    return {
      nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
      passed: true,
      stepsBack: 0,
      message:
        mixXpEarned > 0
          ? 'Daily Mix completed! Every stage added fresh recall.'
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
      result.correctCount,
      result.totalCount,
      false,
      'srs_review'
    );
    const xpEarned = calc.xpEarned;
    baseWeeklyChallenge.reviewsOrMixCompleted += 1;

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
      srsReviewsCompleted: (progress.srsReviewsCompleted ?? 0) + Math.max(1, result.correctCount),
      weeklyChallenge: baseWeeklyChallenge,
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

  const calc = calculateSessionXpAndPass(
    node,
    result.correctCount,
    result.totalCount,
    false,
    'curriculum'
  );
  const xpEarned =
    typeof result.xpEarned === 'number'
      ? Math.min(node.xpReward, Math.max(0, calc.xpEarned))
      : calc.xpEarned;

  const prevBest = progress.bestAccuracyByNode?.[node.id] ?? -1;
  const isNewPersonalBest = result.totalCount > 0 && accuracyPct > prevBest;
  const nextBestMap = {
    ...(progress.bestAccuracyByNode ?? {}),
    [node.id]: Math.max(prevBest, accuracyPct),
  };
  const nextPerfectIds = isPerfectScore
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
      const wasAlreadyCompleted = progress.completedNodeIds.includes(node.id);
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
      if (isPerfectScore) {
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
        weeklyChallenge: baseWeeklyChallenge,
        lastCheckinMessage: null,
      };

      const challenged = applyWeeklyChallengeClaims(updated, today);
      const badges = evaluateBadges(challenged.nextProgress);
      const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));

      return {
        nextProgress: { ...challenged.nextProgress, earnedBadgeIds: badges },
        passed: true,
        stepsBack: 0,
        message: 'Lesson completed!',
        newlyEarnedBadgeIds,
        streakJustLit,
        newStreakDays: nextStreak,
        xpEarned,
        unlockedNodeTitle,
        isNewPersonalBest,
        isPerfectScore,
      };
    }

    // Failed lesson: do NOT mark completed, do NOT advance activeNodeId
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
      weeklyChallenge: baseWeeklyChallenge,
      lastCheckinMessage: null,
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

  // Mid-unit or End-of-unit Check-In evaluation
  const checkOutcome = resolveCheckinOutcome(
    progress,
    node.id,
    result.correctCount,
    result.totalCount
  );

  const wasAlreadyCompleted = progress.completedNodeIds.includes(node.id);
  if (checkOutcome.passed && !wasAlreadyCompleted) {
    baseWeeklyChallenge.lessonsCompleted += 1;
  }
  if (checkOutcome.passed && isPerfectScore) {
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
    weeklyChallenge: baseWeeklyChallenge,
    lastCheckinMessage: {
      type: checkOutcome.passed ? 'passed' : 'review_sent_back',
      message: checkOutcome.message,
      movedToNodeId: checkOutcome.nextActiveNodeId,
    },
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

export function recordListeningQuizCompletion(
  progress: LearnerProgress,
  correctCount: number,
  totalCount: number,
  today: string = getTodayKey(),
  yesterday: string = getYesterdayKey()
): LearnerProgress {
  const xpEarned = Math.max(5, Math.min(20, correctCount * 4));
  const weekKey = getWeekKey();
  const wc: WeeklyChallengeProgress =
    progress.weeklyChallenge?.weekKey === weekKey
      ? { ...progress.weeklyChallenge }
      : createEmptyWeeklyChallenge(weekKey);
  wc.listeningQuizzesCompleted += 1;

  const { nextStreak, nextLastActive, nextWeeklyXp } = advanceStreak(
    progress,
    xpEarned,
    today,
    yesterday
  );

  const updated: LearnerProgress = {
    ...progress,
    xp: progress.xp + xpEarned,
    streakDays: nextStreak,
    lastActiveDate: nextLastActive,
    weeklyXp: nextWeeklyXp,
    totalCorrectAnswers: (progress.totalCorrectAnswers ?? 0) + Math.max(0, correctCount),
    totalAnswered: (progress.totalAnswered ?? 0) + Math.max(0, totalCount),
    listeningQuizzesCompleted: (progress.listeningQuizzesCompleted ?? 0) + 1,
    weeklyChallenge: wc,
  };

  const challenged = applyWeeklyChallengeClaims(updated, today);
  const badges = evaluateBadges(challenged.nextProgress);
  return {
    ...challenged.nextProgress,
    earnedBadgeIds: badges,
  };
}
