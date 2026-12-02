import { ALL_NODES, UNITS, getNodeById, getUnitById } from '../data/curriculum';
import { AppSettings, ExperienceLevel, InstrumentFocus, LearnerProgress } from '../types/theory';

const PROGRESS_KEY = 'entuned_progress_v1';
const SETTINGS_KEY = 'entuned_settings_v1';

export function getTodayKey(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getLast7DateKeys(): { dateKey: string; label: string }[] {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const result: { dateKey: string; label: string }[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    result.push({
      dateKey: `${yyyy}-${mm}-${dd}`,
      label: days[d.getDay()],
    });
  }
  return result;
}

export const DEFAULT_SETTINGS: AppSettings = {
  pianoAudioEnabled: true,
  sfxEnabled: true,
  reducedMotion: false,
  showPianoLabels: true,
  dailyGoalXp: 50,
};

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
    return {
      ...createInitialProgress(),
      ...parsed,
      weeklyXp: parsed.weeklyXp ?? { [getTodayKey()]: 0 },
      completedNodeIds: parsed.completedNodeIds ?? [],
      missedExercises: parsed.missedExercises ?? [],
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

export function computeLevelFromXp(xp: number): { level: number; currentLevelXp: number; nextLevelXp: number } {
  // Progressive curve: 100 XP per level early, smoothly scaling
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
  };
}

export function evaluateBadges(progress: LearnerProgress): string[] {
  const badges = new Set(progress.earnedBadgeIds);
  const completedSet = new Set(progress.completedNodeIds);

  if (completedSet.size >= 1) badges.add('first-lesson');
  if (completedSet.has('u1-end')) badges.add('unit-1-clear');
  if (completedSet.has('u2-end')) badges.add('unit-2-clear');
  if (completedSet.has('u6-end')) badges.add('chord-architect');
  if (completedSet.has('u8-end')) badges.add('theory-graduate');
  if (progress.streakDays >= 3) badges.add('streak-3');
  if (progress.xp >= 250) badges.add('xp-250');

  return Array.from(badges);
}

/**
 * Calculates how many lessons to send the learner back if they miss a mid-unit or end-of-unit check-in.
 * - 60%–79% -> back 1 lesson
 * - 40%–59% -> back 2 lessons
 * - < 40%    -> back 3 lessons
 */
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

  // Failed check-in: step back 1-3 lessons depending on score
  let stepsBack = 1;
  if (ratio < 0.4) {
    stepsBack = 3;
  } else if (ratio < 0.6) {
    stepsBack = 2;
  }

  const lessonsBeforeCheckin = unit.nodes.filter(
    (n) => n.kind === 'lesson' && n.orderInUnit < node.orderInUnit
  );

  // Also allow stepping into previous unit's tail lessons if mid-unit only has 2 lessons and stepsBack = 3
  const allLessonsUpToHere = ALL_NODES.filter(
    (n) =>
      n.kind === 'lesson' &&
      ALL_NODES.findIndex((x) => x.id === n.id) < ALL_NODES.findIndex((x) => x.id === node.id)
  );

  const pool = allLessonsUpToHere.length >= stepsBack ? allLessonsUpToHere : lessonsBeforeCheckin;
  const targetIndex = Math.max(0, pool.length - stepsBack);
  const targetLesson = pool[targetIndex] ?? unit.nodes[0];

  // Unmark those lessons & this check-in so the user visibly re-runs them on the roadmap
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

export function isNodeUnlocked(nodeId: string, progress: LearnerProgress): boolean {
  if (progress.completedNodeIds.includes(nodeId)) return true;
  if (progress.activeNodeId === nodeId) return true;
  const idx = ALL_NODES.findIndex((n) => n.id === nodeId);
  if (idx <= 0) return true;
  const prev = ALL_NODES[idx - 1];
  return progress.completedNodeIds.includes(prev.id);
}
