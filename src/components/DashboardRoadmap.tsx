import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Brain,
  Check,
  ChevronRight,
  Clock,
  Flag,
  Heart,
  Lock,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { ALL_NODES, UNITS, getNodeById, getUnitById } from '../data/curriculum';
import { AppSettings, DailyMixDuration, LearnerProgress, MasteryConceptId } from '../types/theory';
import {
  computeLevelFromXp,
  generateDailyMix,
  getDueSrsItems,
  getTodayKey,
  isNodeUnlocked,
} from '../lib/storage';
import {
  MASTERY_LEVEL_META,
  getMasteryDefinition,
  mapExerciseToMasteryConcept,
} from '../lib/mastery';
import { StreakFlame } from './StreakFlame';
import { AnimatedProgressBar } from './AnimatedProgressBar';

interface DashboardRoadmapProps {
  progress: LearnerProgress;
  settings: AppSettings;
  streakJustLit?: boolean;
  onStartNode: (nodeId: string) => void;
  onStartDailyMix: () => void;
  onChangeDailyMixDuration: (minutes: DailyMixDuration) => void;
  onStartSrsReview: () => void;
  onOpenPracticeRefill: () => void;
  onDismissCheckinMessage: () => void;
}

export const DashboardRoadmap: React.FC<DashboardRoadmapProps> = ({
  progress,
  settings,
  streakJustLit = false,
  onStartNode,
  onStartDailyMix,
  onChangeDailyMixDuration,
  onStartSrsReview,
  onOpenPracticeRefill,
  onDismissCheckinMessage,
}) => {
  const activeNode = getNodeById(progress.activeNodeId) ?? UNITS[0].nodes[0];
  const activeUnit = getUnitById(activeNode.unitId) ?? UNITS[0];
  const todayKey = getTodayKey();
  const todayXp = progress.weeklyXp[todayKey] ?? 0;
  const isStreakLitToday = todayXp > 0 && progress.streakDays > 0;
  const dailyPct = Math.min(100, Math.round((todayXp / settings.dailyGoalXp) * 100));
  const { level } = computeLevelFromXp(progress.xp);
  const totalCurriculumNodes = ALL_NODES.length;
  const completedNodesCount = progress.completedNodeIds.length;
  const curriculumPct = Math.round((completedNodesCount / Math.max(1, totalCurriculumNodes)) * 100);

  const selectedMixDuration: DailyMixDuration = progress.preferredDailyMixMinutes ?? 5;
  const dailyMix = useMemo(
    () => generateDailyMix(progress, todayKey, selectedMixDuration),
    [progress, todayKey, selectedMixDuration]
  );
  const mixCompletedCount = dailyMix.completedExerciseIds.length;
  const mixTotalCount = dailyMix.items.length;
  const mixPct = mixTotalCount > 0 ? Math.round((mixCompletedCount / mixTotalCount) * 100) : 0;
  const mixRecommendedNode = getNodeById(dailyMix.recommendedNodeId);
  const mixAvailableXp = dailyMix.items
    .filter((i) => !dailyMix.claimedExerciseIds.includes(i.exerciseId))
    .reduce((sum, i) => sum + i.xpValue, 0);

  const mixFocusPreview = useMemo(() => {
    const labels: string[] = [];
    for (const item of dailyMix.items) {
      if (item.conceptId) {
        const short = getMasteryDefinition(item.conceptId).shortLabel;
        if (!labels.includes(short)) labels.push(short);
      }
      if (labels.length >= 4) break;
    }
    return labels;
  }, [dailyMix.items]);

  const dueSrsItems = getDueSrsItems(progress);
  const topDueTags = Array.from(new Set(dueSrsItems.map((i) => i.conceptTag))).slice(0, 3);

  const unitMasteryStats = useMemo(() => {
    const map: Record<string, { masteredCount: number; topLabel: string | null }> = {};
    for (const unit of UNITS) {
      const cids = new Set<MasteryConceptId>();
      for (const n of unit.nodes) {
        for (const ex of n.exercises) {
          cids.add(mapExerciseToMasteryConcept(ex, unit.id));
        }
      }
      const records = Array.from(cids)
        .map((cid) => progress.conceptMastery?.[cid])
        .filter((r): r is NonNullable<typeof r> => Boolean(r));
      const practiced = records.filter((r) => r.attempts > 0);
      const masteredCount = records.filter((r) => r.level === 'mastered').length;
      if (practiced.length === 0) {
        map[unit.id] = { masteredCount: 0, topLabel: null };
      } else {
        const sorted = [...practiced].sort(
          (a, b) => MASTERY_LEVEL_META[b.level].rank - MASTERY_LEVEL_META[a.level].rank
        );
        const avgRank = Math.round(
          practiced.reduce((s, r) => s + MASTERY_LEVEL_META[r.level].rank, 0) / practiced.length
        );
        const levelKeys = Object.keys(MASTERY_LEVEL_META) as (keyof typeof MASTERY_LEVEL_META)[];
        const avgLevel =
          levelKeys.find((k) => MASTERY_LEVEL_META[k].rank === avgRank) ?? sorted[0].level;
        map[unit.id] = {
          masteredCount,
          topLabel: MASTERY_LEVEL_META[avgLevel].shortLabel,
        };
      }
    }
    return map;
  }, [progress.conceptMastery]);

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-6">
      {/* Dismissible adaptive check-in notification */}
      <AnimatePresence>
        {progress.lastCheckinMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`rounded-xl border p-4 flex items-start justify-between gap-4 ${
              progress.lastCheckinMessage.type === 'passed'
                ? 'border-[var(--semantic-success)]/40 bg-[var(--semantic-success-soft)] text-[var(--text-primary)]'
                : 'border-[var(--semantic-warn)]/40 bg-[var(--semantic-warn-soft)] text-[var(--text-primary)]'
            }`}
          >
            <div className="space-y-1">
              <p className="font-display text-sm font-semibold">
                {progress.lastCheckinMessage.type === 'passed'
                  ? 'Check-in passed'
                  : 'Check-in review checkpoint'}
              </p>
              <p className="text-sm text-[var(--text-secondary)]">
                {progress.lastCheckinMessage.message}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissCheckinMessage}
              aria-label="Dismiss check-in note"
              className="rounded-lg p-2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. Compact Welcome & Progress Overview Bar */}
      <section
        aria-label="Progress overview"
        className="theme-surface rounded-2xl border px-5 py-4 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="space-y-0.5">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
            {greeting}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            Unit {activeUnit.number}: {activeUnit.title} · {completedNodesCount} of {totalCurriculumNodes} steps complete ({curriculumPct}%)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-1.5">
            <StreakFlame lit={isStreakLitToday} justLit={streakJustLit} size="sm" />
            <div className="leading-tight">
              <div className="flex items-center gap-1">
                <span
                  className={`font-mono-num text-sm font-bold ${
                    isStreakLitToday ? 'text-[var(--semantic-warn)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {progress.streakDays}d
                </span>
                {streakJustLit && (
                  <motion.span
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-[10px] font-semibold text-[var(--semantic-warn)]"
                  >
                    +1
                  </motion.span>
                )}
              </div>
              <span className="block text-[11px] text-[var(--text-muted)]">Streak</span>
            </div>
          </div>

          <div className="h-6 w-px bg-[var(--border-hairline)] hidden sm:block" aria-hidden="true" />

          <div className="leading-tight">
            <span className="font-mono-num text-sm font-bold text-[var(--accent-primary)]">
              {progress.xp} XP
            </span>
            <span className="block text-[11px] text-[var(--text-muted)]">Level {level}</span>
          </div>

          <div className="h-6 w-px bg-[var(--border-hairline)] hidden sm:block" aria-hidden="true" />

          <div className="w-full sm:w-40 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[var(--text-muted)]">Daily goal</span>
              <span className="font-mono-num font-semibold text-[var(--text-secondary)]">
                {todayXp}/{settings.dailyGoalXp} XP
              </span>
            </div>
            <AnimatedProgressBar
              percent={dailyPct}
              colorClass="bg-[var(--accent-primary)]"
              trackClass="bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
              heightClass="h-1.5"
            />
          </div>
        </div>
      </section>

      {/* 2. Focal Action Row: Prominent Continue Learning + Adaptive Daily Mix */}
      <section className="grid gap-5 lg:grid-cols-12 items-stretch">
        {/* Prominent Continue Learning Anchor */}
        <div className="lg:col-span-7 theme-surface rounded-2xl border p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <p className="text-xs font-mono-num font-semibold text-[var(--accent-primary)]">
              Up next · Unit {activeUnit.number}
            </p>
            <h2
              className="mt-1.5 font-display text-2xl sm:text-[28px] font-bold text-[var(--text-primary)] leading-snug"
              style={{ textWrap: 'balance' }}
            >
              {activeNode.title}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-xl leading-relaxed">
              {activeNode.summary}
            </p>
          </div>

          <div className="mt-6 pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono-num">
              <span>{activeNode.kind === 'lesson' ? 'Lesson' : 'Check-In'}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNode.estimatedMinutes} min</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--accent-primary)] font-semibold">
                +{activeNode.xpReward} XP
              </span>
            </div>

            {progress.hearts === 0 ? (
              <button
                type="button"
                onClick={onOpenPracticeRefill}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[var(--semantic-danger)] px-5 py-2.5 min-h-[44px] text-sm font-bold text-white hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Practice to refill hearts</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStartNode(activeNode.id)}
                className="tactile-btn theme-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 min-h-[44px] text-sm font-bold whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>
                  {completedNodesCount === 0 ? 'Start first lesson' : 'Continue learning'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Adaptive Daily Mix Card with 5 / 10 / 15 min selector & focus preview */}
        <div className="lg:col-span-5 theme-surface rounded-2xl border p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-primary)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Daily Mix</span>
              </span>

              <div
                className="theme-subtle inline-flex items-center rounded-lg border p-0.5 gap-0.5"
                role="group"
                aria-label="Daily Mix length"
              >
                {([5, 10, 15] as DailyMixDuration[]).map((mins) => {
                  const selected = selectedMixDuration === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeDailyMixDuration(mins)}
                      aria-pressed={selected}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono-num font-semibold transition-colors whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Balanced {selectedMixDuration}-Minute Practice
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {mixRecommendedNode?.title ?? 'Next topic'}
                {mixFocusPreview.length > 0 ? ` · Focus: ${mixFocusPreview.join(' · ')}` : ''}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {mixTotalCount} exercises
                    {mixAvailableXp > 0 ? ` · +${mixAvailableXp} XP` : ' · Complete'}
                  </span>
                </span>
                <span className="font-mono-num font-medium text-[var(--text-primary)]">
                  {mixCompletedCount} / {mixTotalCount}
                </span>
              </div>
              <AnimatedProgressBar
                percent={mixPct}
                colorClass={dailyMix.completed ? 'bg-[var(--semantic-success)]' : 'bg-[var(--accent-primary)]'}
                trackClass="bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                heightClass="h-2"
              />
            </div>

            <button
              type="button"
              onClick={onStartDailyMix}
              className={`tactile-btn w-full inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 min-h-[44px] text-sm font-bold whitespace-nowrap ${
                dailyMix.completed
                  ? 'border-[var(--semantic-success)]/40 bg-[var(--semantic-success-soft)] text-[var(--text-primary)] hover:opacity-90'
                  : 'border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)] text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span>
                {dailyMix.completed
                  ? 'Replay Daily Mix'
                  : mixCompletedCount > 0
                  ? 'Resume Daily Mix'
                  : `Start ${selectedMixDuration}m Daily Mix`}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 3. Conditional Review Reminder — Rendered ONLY when concepts are due */}
      {dueSrsItems.length > 0 && (
        <section
          aria-label="Due concepts review reminder"
          className="rounded-2xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary-soft)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start sm:items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--accent-secondary)]/30 shrink-0">
              <Brain className="h-5 w-5 text-[var(--accent-secondary)]" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                {dueSrsItems.length}{' '}
                {dueSrsItems.length === 1 ? 'concept is' : 'concepts are'} due for review
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Focus: {topDueTags.join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onStartSrsReview}
            className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--accent-secondary)]/45 bg-[var(--bg-surface)] px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-bold text-[var(--accent-secondary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
          >
            <Brain className="h-4 w-4" aria-hidden="true" />
            <span>Review {Math.min(5, dueSrsItems.length)} items</span>
          </button>
        </section>
      )}

      {/* 4. Curriculum Roadmap */}
      <section aria-labelledby="roadmap-heading" className="space-y-4 pt-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="roadmap-heading" className="font-display text-xl font-bold text-[var(--text-primary)]">
              Theory Roadmap
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Eight progressive units from piano basics to chord progressions.
            </p>
          </div>
          <p className="font-mono-num text-xs text-[var(--text-muted)]">
            {completedNodesCount} / {totalCurriculumNodes} completed
          </p>
        </div>

        <div className="space-y-4">
          {UNITS.map((unit) => {
            const completedInUnit = unit.nodes.filter((n) =>
              progress.completedNodeIds.includes(n.id)
            ).length;
            const unitUnlocked = unit.nodes.some((n) => isNodeUnlocked(n.id, progress));
            const unitComplete = completedInUnit === unit.nodes.length;
            const unitMastery = unitMasteryStats[unit.id];

            return (
              <div
                key={unit.id}
                className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
                  unitUnlocked
                    ? 'theme-surface'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] font-mono-num">
                      <span>Unit {String(unit.number).padStart(2, '0')}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {completedInUnit}/{unit.nodes.length} steps
                      </span>
                      {unitMastery?.topLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--accent-secondary)]">
                            {unitMastery.topLabel}
                          </span>
                        </>
                      )}
                      {unitComplete && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--semantic-success)] font-medium">Completed</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-[var(--text-primary)]">
                      {unit.title}
                    </h3>
                    <p className="mt-0.5 text-sm text-[var(--text-muted)]">{unit.subtitle}</p>
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {unit.nodes.map((node) => {
                    const completed = progress.completedNodeIds.includes(node.id);
                    const unlocked = isNodeUnlocked(node.id, progress);
                    const isActive = progress.activeNodeId === node.id;
                    const isCheckin = node.kind !== 'lesson';
                    const bestAcc = progress.bestAccuracyByNode?.[node.id];

                    let cardStyle =
                      'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 text-[var(--text-muted)] opacity-75 cursor-not-allowed';
                    if (isActive) {
                      cardStyle =
                        'border-[var(--accent-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]';
                    } else if (completed) {
                      cardStyle =
                        'border-[var(--semantic-success)]/40 bg-[var(--semantic-success-soft)] text-[var(--text-primary)] hover:border-[var(--semantic-success)]';
                    } else if (unlocked) {
                      cardStyle =
                        'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]';
                    }

                    return (
                      <motion.button
                        key={node.id}
                        type="button"
                        disabled={!unlocked}
                        whileHover={unlocked ? { y: -2 } : undefined}
                        whileTap={unlocked ? { scale: 0.98 } : undefined}
                        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                        onClick={() => onStartNode(node.id)}
                        className={`tactile-btn text-left rounded-xl border p-3.5 flex flex-col justify-between min-h-[104px] transition-colors ${cardStyle}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[var(--text-muted)]">
                            {node.kind === 'mid_checkin'
                              ? 'Mid Check-In'
                              : node.kind === 'end_checkin'
                              ? 'Unit Mastery'
                              : `Lesson ${node.orderInUnit < 2 ? node.orderInUnit + 1 : node.orderInUnit}`}
                          </span>

                          {completed ? (
                            <Check className="h-4 w-4 text-[var(--semantic-success)] shrink-0" aria-hidden="true" />
                          ) : isActive ? (
                            <Sparkles className="h-4 w-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                          ) : !unlocked ? (
                            <Lock className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                          ) : isCheckin ? (
                            <Flag className="h-3.5 w-3.5 text-[var(--accent-secondary)] shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                          )}
                        </div>

                        <div className="mt-2">
                          <p className="font-display text-sm font-semibold leading-snug line-clamp-2">
                            {node.title}
                          </p>
                          <p className="mt-1 font-mono-num text-[11px] text-[var(--text-muted)]">
                            +{node.xpReward} XP
                            {typeof bestAcc === 'number' && bestAcc > 0 ? ` · ${bestAcc}% best` : ''}
                          </p>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
