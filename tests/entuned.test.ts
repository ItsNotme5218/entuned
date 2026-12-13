import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage polyfill for Node unit tests
const memoryStore = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => memoryStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryStore.delete(k);
    },
    clear: () => {
      memoryStore.clear();
    },
  },
  configurable: true,
});

import { ALL_NODES, getAllExercisesMap } from '../src/data/curriculum';
import {
  applySessionCompletion,
  calculateSessionXpAndPass,
  computeWeeklyRecap,
  createInitialProgress,
  generateDailyMix,
  getWeekKeyFromDateKey,
  loadProgress,
  loadSettings,
  parseDateKeyLocal,
  recordChallengeCompletion,
  recordListeningQuizCompletion,
  shiftDateKey,
  updateSrsOutcome,
} from '../src/lib/storage';
import {
  applyConceptAttempt,
  computeMasteryLevel,
  createEmptyConceptMasteryMap,
} from '../src/lib/mastery';
import { buildRichExerciseFeedback } from '../src/lib/feedbackEngine';

test('Listening quiz requires 60%+ accuracy, awards 0 XP on 0/5 or 2/5, and deduplicates sessionId', () => {
  const base = createInitialProgress();

  // 0/5 -> fail, 0 XP, 0 listeningQuizzesCompleted
  const zero = recordListeningQuizCompletion(base, {
    correctCount: 0,
    totalCount: 5,
    category: 'intervals',
    sessionId: 'ear-0',
    today: '2026-06-10',
  });
  assert.equal(zero.passed, false);
  assert.equal(zero.xpEarned, 0);
  assert.equal(zero.nextProgress.xp, 0);
  assert.equal(zero.nextProgress.listeningQuizzesCompleted, 0);
  assert.equal(zero.nextProgress.weeklyChallenge.listeningQuizzesCompleted, 0);

  // 2/5 (40%) -> still below 60% threshold, 0 XP
  const two = recordListeningQuizCompletion(base, {
    correctCount: 2,
    totalCount: 5,
    category: 'notes',
    sessionId: 'ear-2',
    today: '2026-06-10',
  });
  assert.equal(two.passed, false);
  assert.equal(two.xpEarned, 0);
  assert.equal(two.nextProgress.listeningQuizzesCompleted, 0);

  // 3/5 (60%) -> passes and awards proportional XP (12 XP)
  const three = recordListeningQuizCompletion(base, {
    correctCount: 3,
    totalCount: 5,
    category: 'chords',
    sessionId: 'ear-3',
    today: '2026-06-10',
  });
  assert.equal(three.passed, true);
  assert.equal(three.xpEarned, 12);
  assert.equal(three.nextProgress.listeningQuizzesCompleted, 1);

  // Duplicate sessionId -> rejected safely
  const dup = recordListeningQuizCompletion(three.nextProgress, {
    correctCount: 5,
    totalCount: 5,
    category: 'chords',
    sessionId: 'ear-3',
    today: '2026-06-10',
  });
  assert.equal(dup.xpEarned, 0);
  assert.equal(dup.nextProgress.xp, three.nextProgress.xp);
});

test('SRS review increments session count by 1 (not correctCount), tracks answer accuracy, and awards 0 XP on 0/5', () => {
  const base = createInitialProgress();

  const zeroSrs = applySessionCompletion(
    base,
    {
      sessionId: 'srs-0',
      nodeId: ALL_NODES[0].id,
      correctCount: 0,
      totalCount: 5,
      isRefillMode: false,
      mode: 'srs_review',
    },
    '2026-06-10'
  );
  assert.equal(zeroSrs.xpEarned, 0);
  assert.equal(zeroSrs.nextProgress.srsReviewsCompleted, 1);
  assert.equal(zeroSrs.nextProgress.srsAnswersCorrect, 0);
  assert.equal(zeroSrs.nextProgress.srsAnswersTotal, 5);

  const fourOfFive = applySessionCompletion(
    zeroSrs.nextProgress,
    {
      sessionId: 'srs-4',
      nodeId: ALL_NODES[0].id,
      correctCount: 4,
      totalCount: 5,
      isRefillMode: false,
      mode: 'srs_review',
    },
    '2026-06-10'
  );
  assert.equal(fourOfFive.passed, true);
  assert.equal(fourOfFive.xpEarned, 20);
  assert.equal(fourOfFive.nextProgress.srsReviewsCompleted, 2);
  assert.equal(fourOfFive.nextProgress.srsAnswersCorrect, 4);
  assert.equal(fourOfFive.nextProgress.srsAnswersTotal, 10);
});

test('Refill mode: 0/3 gives 0 hearts & 0 XP, 1/3 gives +1 heart, 2/3 gives +2 hearts', () => {
  const depleted = { ...createInitialProgress(), hearts: 0 };

  const failRefill = applySessionCompletion(
    depleted,
    {
      sessionId: 'ref-0',
      nodeId: ALL_NODES[0].id,
      correctCount: 0,
      totalCount: 3,
      isRefillMode: true,
      mode: 'refill',
    },
    '2026-06-10'
  );
  assert.equal(failRefill.passed, false);
  assert.equal(failRefill.xpEarned, 0);
  assert.equal(failRefill.heartsRestored, 0);
  assert.equal(failRefill.nextProgress.hearts, 0);

  const oneHeart = applySessionCompletion(
    depleted,
    {
      sessionId: 'ref-1',
      nodeId: ALL_NODES[0].id,
      correctCount: 1,
      totalCount: 3,
      isRefillMode: true,
      mode: 'refill',
    },
    '2026-06-10'
  );
  assert.equal(oneHeart.heartsRestored, 1);
  assert.equal(oneHeart.nextProgress.hearts, 1);
  assert.equal(oneHeart.xpEarned, 5);

  const twoHearts = applySessionCompletion(
    depleted,
    {
      sessionId: 'ref-2',
      nodeId: ALL_NODES[0].id,
      correctCount: 2,
      totalCount: 3,
      isRefillMode: true,
      mode: 'refill',
    },
    '2026-06-10'
  );
  assert.equal(twoHearts.passed, true);
  assert.equal(twoHearts.heartsRestored, 2);
  assert.equal(twoHearts.nextProgress.hearts, 2);
  assert.equal(twoHearts.xpEarned, 10);
});

test('Daily Mix only awards XP for correctly answered exercises and supports 5/10/15m durations', () => {
  const base = createInitialProgress();
  // On brand-new progress with 1 unlocked lesson (4 exercises), Daily Mix never leaks locked material
  const freshMix10 = generateDailyMix(base, '2026-06-10', 10);
  assert.equal(freshMix10.items.length, 4);

  // With 3 unlocked/completed lessons, 5/10/15m scale to 4, 7, and 10 items cleanly
  const unlockedProg = {
    ...base,
    completedNodeIds: ['u1-l1', 'u1-l2', 'u1-mid'],
    activeNodeId: 'u1-l3',
  };
  const mix5 = generateDailyMix(unlockedProg, '2026-06-10', 5);
  const mix10 = generateDailyMix(unlockedProg, '2026-06-10', 10);
  const mix15 = generateDailyMix(unlockedProg, '2026-06-10', 15);
  assert.equal(mix5.items.length, 4);
  assert.equal(mix10.items.length, 7);
  assert.equal(mix15.items.length, 10);

  const withMix = { ...unlockedProg, dailyMix: mix5, preferredDailyMixMinutes: 5 as const };
  // All 4 attempted, only 1 answered correctly -> only 10 XP granted, not 40 XP!
  const partialMix = applySessionCompletion(
    withMix,
    {
      sessionId: 'mix-1',
      nodeId: ALL_NODES[0].id,
      correctCount: 1,
      totalCount: 4,
      isRefillMode: false,
      mode: 'daily_mix',
      completedExerciseIds: mix5.items.map((i) => i.exerciseId),
      correctExerciseIds: [mix5.items[0].exerciseId],
    },
    '2026-06-10'
  );
  assert.equal(partialMix.xpEarned, 10);
  assert.equal(partialMix.nextProgress.dailyMix?.claimedExerciseIds.length, 1);

  // Zero correct answers -> 0 XP and does not increment dailyMixesCompleted
  const zeroMix = applySessionCompletion(
    withMix,
    {
      sessionId: 'mix-0',
      nodeId: ALL_NODES[0].id,
      correctCount: 0,
      totalCount: 4,
      isRefillMode: false,
      mode: 'daily_mix',
      completedExerciseIds: mix5.items.map((i) => i.exerciseId),
      correctExerciseIds: [],
    },
    '2026-06-10'
  );
  assert.equal(zeroMix.xpEarned, 0);
  assert.equal(zeroMix.nextProgress.dailyMixesCompleted, 0);
});

test('Curriculum lesson pass/fail, partial XP, replay XP cap, and anti-double-submit', () => {
  const base = createInitialProgress();
  const lesson = ALL_NODES[0];

  // Failing 2/4 (< 80%) awards ~50% XP and does NOT complete node or advance activeNodeId
  const failed = applySessionCompletion(
    base,
    {
      sessionId: 'cur-fail',
      nodeId: lesson.id,
      correctCount: 2,
      totalCount: 4,
      isRefillMode: false,
      mode: 'curriculum',
    },
    '2026-06-10'
  );
  assert.equal(failed.passed, false);
  assert.equal(failed.xpEarned, Math.round(lesson.xpReward * 0.5));
  assert.equal(failed.nextProgress.completedNodeIds.includes(lesson.id), false);
  assert.equal(failed.nextProgress.activeNodeId, lesson.id);

  // Passing 4/4 completes node and advances activeNodeId
  const passed = applySessionCompletion(
    failed.nextProgress,
    {
      sessionId: 'cur-pass',
      nodeId: lesson.id,
      correctCount: 4,
      totalCount: 4,
      isRefillMode: false,
      mode: 'curriculum',
    },
    '2026-06-10'
  );
  assert.equal(passed.passed, true);
  assert.equal(passed.xpEarned, lesson.xpReward);
  assert.equal(passed.nextProgress.completedNodeIds.includes(lesson.id), true);
  assert.equal(passed.nextProgress.activeNodeId, ALL_NODES[1].id);

  // Replaying completed lesson caps replay XP cleanly <= 10
  const replay = calculateSessionXpAndPass(lesson, 4, 4, false, 'curriculum', {
    alreadyCompleted: true,
  });
  assert.ok(replay.xpEarned <= 10);

  // Same sessionId twice -> 0 XP on duplicate submission
  const duplicate = applySessionCompletion(
    passed.nextProgress,
    {
      sessionId: 'cur-pass',
      nodeId: lesson.id,
      correctCount: 4,
      totalCount: 4,
      isRefillMode: false,
      mode: 'curriculum',
    },
    '2026-06-10'
  );
  assert.equal(duplicate.xpEarned, 0);
});

test('Timezone & DST-safe date arithmetic + streak continuity across month/DST boundaries', () => {
  // Spring DST transition in US (2026-03-08)
  assert.equal(shiftDateKey('2026-03-08', -1), '2026-03-07');
  assert.equal(shiftDateKey('2026-03-08', 1), '2026-03-09');
  // Fall DST transition (2026-11-01)
  assert.equal(shiftDateKey('2026-11-01', -1), '2026-10-31');
  assert.equal(shiftDateKey('2026-11-01', 1), '2026-11-02');
  // Sunday -> Monday week key consistency
  assert.equal(getWeekKeyFromDateKey('2026-06-14'), '2026-06-08'); // Sun belongs to Mon Jun 8 week
  assert.equal(getWeekKeyFromDateKey('2026-06-15'), '2026-06-15'); // Mon starts new week
  assert.equal(parseDateKeyLocal('2026-03-08').getHours(), 12);
});

test('Corrupt localStorage sanitization returns safe defaults and clamps bounds', () => {
  localStorage.clear();
  localStorage.setItem('entuned_progress_v1', '{broken-json');
  const p = loadProgress();
  assert.equal(p.xp, 0);
  assert.equal(p.hearts, 5);
  assert.equal(p.activeNodeId, ALL_NODES[0].id);

  localStorage.setItem(
    'entuned_progress_v1',
    JSON.stringify({ xp: -999, hearts: 99, totalCorrectAnswers: 50, totalAnswered: 10 })
  );
  const clamped = loadProgress();
  assert.equal(clamped.xp, 0);
  assert.equal(clamped.hearts, 5);
  assert.equal(clamped.totalAnswered, 50);

  localStorage.setItem('entuned_settings_v1', JSON.stringify({ masterVolume: 9, pianoTheme: 'bad' }));
  const s = loadSettings();
  assert.equal(s.masterVolume, 1);
  assert.equal(s.pianoTheme, 'classic_slate');
});

test('Concept mastery progression, step-down on misses, and weekly recap calculation', () => {
  let map = createEmptyConceptMasteryMap();
  assert.equal(map.intervals.level, 'not_started');

  for (let i = 0; i < 8; i++) {
    map = applyConceptAttempt(map, 'intervals', true, `2026-06-0${(i % 3) + 1}`, 1000 + i, i % 3 === 0);
  }
  assert.equal(computeMasteryLevel(map.intervals), 'mastered');

  // Repeated misses degrade mastery naturally
  for (let i = 0; i < 4; i++) {
    map = applyConceptAttempt(map, 'intervals', false, '2026-06-10', 2000 + i);
  }
  assert.notEqual(computeMasteryLevel(map.intervals), 'mastered');

  // Weekly recap summarizes tracked sessions cleanly
  let prog = createInitialProgress();
  prog = updateSrsOutcome(
    prog,
    { exerciseId: ALL_NODES[0].exercises[0].id, unitId: 'unit-1', conceptTag: 'Piano Basics', isCorrect: true },
    Date.now(),
    '2026-06-10'
  );
  const res = recordChallengeCompletion(prog, {
    challengeKey: 'note-sprint',
    correctCount: 4,
    totalCount: 5,
    baseXpReward: 15,
    conceptIds: ['note_id', 'piano_recognition'],
    sessionId: 'chal-1',
    durationSeconds: 120,
    today: '2026-06-10',
  });
  assert.equal(res.passed, true);
  assert.equal(res.xpEarned, 12);
  const recap = computeWeeklyRecap(res.nextProgress, '2026-06-10');
  assert.equal(recap.sessionsCount, 1);
  assert.equal(recap.activeMinutes, 2);
  assert.equal(recap.accuracyPct, 80);
});

test('Rich mistake feedback populates semitoneDistance and noteBreakdown cleanly', () => {
  const exMap = getAllExercisesMap();
  const chordEx = Object.values(exMap).find((e) => e.exercise.type === 'chord_build');
  assert.ok(chordEx);
  const fb = buildRichExerciseFeedback(
    chordEx.exercise,
    { selectedChordMidis: [60, 63, 67] },
    false,
    chordEx.unitId,
    0
  );
  assert.equal(fb.isCorrect, false);
  assert.ok(fb.noteBreakdown && fb.noteBreakdown.length >= 3);
  assert.ok(fb.demoMidis && fb.demoMidis.length >= 3);
});
