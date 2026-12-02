import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronRight,
  Flag,
  Heart,
  Lock,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { UNITS, getNodeById, getUnitById } from '../data/curriculum';
import { AppSettings, LearnerProgress } from '../types/theory';
import {
  computeLevelFromXp,
  getLast7DateKeys,
  getTodayKey,
  isNodeUnlocked,
} from '../lib/storage';
import { StreakFlame } from './StreakFlame';
import { AnimatedProgressBar } from './AnimatedProgressBar';

interface DashboardRoadmapProps {
  progress: LearnerProgress;
  settings: AppSettings;
  streakJustLit?: boolean;
  onStartNode: (nodeId: string) => void;
  onOpenPracticeRefill: () => void;
  onDismissCheckinMessage: () => void;
}

export const DashboardRoadmap: React.FC<DashboardRoadmapProps> = ({
  progress,
  settings,
  streakJustLit = false,
  onStartNode,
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
  const weekDays = getLast7DateKeys();
  const maxWeekXp = Math.max(
    settings.dailyGoalXp,
    ...weekDays.map((d) => progress.weeklyXp[d.dateKey] ?? 0)
  );

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="space-y-8">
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
                ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#FAF6EE]'
                : 'border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FAF6EE]'
            }`}
          >
            <div className="space-y-1">
              <p className="font-display text-sm font-semibold">
                {progress.lastCheckinMessage.type === 'passed'
                  ? 'Check-in passed'
                  : 'Check-in review checkpoint'}
              </p>
              <p className="text-sm text-[#C5D1E4]">{progress.lastCheckinMessage.message}</p>
            </div>
            <button
              type="button"
              onClick={onDismissCheckinMessage}
              aria-label="Dismiss check-in note"
              className="rounded-lg p-1.5 text-[#8FA3C4] hover:bg-[#FAF6EE]/10 hover:text-[#FAF6EE]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Hero Row: Continue Learning Anchor + Compact Daily Snapshot */}
      <section className="grid gap-5 lg:grid-cols-12 items-stretch">
        {/* Dominant Focal Anchor: Continue Learning */}
        <div className="lg:col-span-7 rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#8FA3C4]">
              <span>{greeting}</span>
              <span aria-hidden="true">·</span>
              <span>
                Unit {activeUnit.number}: {activeUnit.title}
              </span>
            </div>

            <h1
              className="mt-2.5 font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE] leading-snug"
              style={{ textWrap: 'balance' }}
            >
              {activeNode.title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#C5D1E4] max-w-xl leading-relaxed">
              {activeNode.summary}
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-[#FAF6EE]/8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs text-[#8FA3C4] font-mono-num">
              <span>{activeNode.kind === 'lesson' ? 'Lesson' : 'Check-In Quiz'}</span>
              <span aria-hidden="true">·</span>
              <span>{activeNode.estimatedMinutes} min</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#22D3EE]">+{activeNode.xpReward} XP</span>
            </div>

            <div className="flex items-center gap-3">
              {progress.hearts === 0 ? (
                <button
                  type="button"
                  onClick={onOpenPracticeRefill}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#FB7185] border-b-2 border-[#E11D48] px-5 py-2.5 text-sm font-bold text-[#FAF6EE] hover:bg-[#FDA4AF] hover:text-[#4C0519] whitespace-nowrap shrink-0"
                >
                  <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Practice to refill hearts</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartNode(activeNode.id)}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-5 py-2.5 text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>
                    {progress.completedNodeIds.length === 0
                      ? 'Start a lesson'
                      : 'Continue learning'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Compact Daily & Weekly Progress Panel */}
        <div className="lg:col-span-5 rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6 flex flex-col justify-between gap-5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-xs text-[#8FA3C4]">Streak</p>
                {streakJustLit && (
                  <motion.span
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-[10px] font-semibold text-[#FBBF24]"
                  >
                    +1 day
                  </motion.span>
                )}
              </div>
              <div
                className={`mt-1 flex items-center gap-1 font-mono-num text-xl font-bold ${
                  isStreakLitToday ? 'text-[#FBBF24]' : 'text-[#FAF6EE]'
                }`}
              >
                <StreakFlame lit={isStreakLitToday} justLit={streakJustLit} size="sm" />
                <span>{progress.streakDays}d</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-[#8FA3C4]">Total XP</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[#22D3EE]">
                {progress.xp}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#8FA3C4]">Level</p>
              <p className="mt-1 font-mono-num text-xl font-bold text-[#A78BFA]">
                {level}
              </p>
            </div>
          </div>

          {/* Daily Goal Bar */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-[#C5D1E4] font-medium">Daily goal</span>
              <span className="font-mono-num text-[#8FA3C4]">
                {todayXp} / {settings.dailyGoalXp} XP
              </span>
            </div>
            <AnimatedProgressBar percent={dailyPct} />
          </div>

          {/* 7-day Activity */}
          <div>
            <p className="text-xs text-[#8FA3C4] mb-2">This week</p>
            <div className="grid grid-cols-7 gap-2 items-end h-14">
              {weekDays.map((day, idx) => {
                const dayXp = progress.weeklyXp[day.dateKey] ?? 0;
                const heightPct = dayXp > 0 ? Math.max(16, Math.round((dayXp / maxWeekXp) * 100)) : 8;
                const isToday = day.dateKey === todayKey;
                return (
                  <div key={day.dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                    <div className="w-full flex items-end justify-center h-9">
                      <motion.div
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{
                          duration: 0.38,
                          delay: idx * 0.03,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`w-full max-w-[20px] rounded-t-sm origin-bottom ${
                          dayXp > 0
                            ? isToday
                              ? 'bg-[#22D3EE]'
                              : 'bg-[#22D3EE]/60'
                            : 'bg-[#172544]'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${dayXp} XP`}
                      />
                    </div>
                    <span
                      className={`font-mono-num text-[10px] ${
                        isToday ? 'text-[#FAF6EE] font-semibold' : 'text-[#8FA3C4]'
                      }`}
                    >
                      {day.label.slice(0, 1)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Curriculum Roadmap */}
      <section aria-labelledby="roadmap-heading" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="roadmap-heading" className="font-display text-xl sm:text-2xl font-bold text-[#FAF6EE]">
              Theory Roadmap
            </h2>
            <p className="text-sm text-[#8FA3C4]">
              Eight progressive units with mid-unit and mastery check-ins along the way.
            </p>
          </div>
          <p className="font-mono-num text-xs text-[#8FA3C4]">
            {progress.completedNodeIds.length} / {UNITS.reduce((s, u) => s + u.nodes.length, 0)} completed
          </p>
        </div>

        <div className="space-y-4">
          {UNITS.map((unit) => {
            const completedInUnit = unit.nodes.filter((n) =>
              progress.completedNodeIds.includes(n.id)
            ).length;
            const unitUnlocked = unit.nodes.some((n) => isNodeUnlocked(n.id, progress));
            const unitComplete = completedInUnit === unit.nodes.length;

            return (
              <div
                key={unit.id}
                className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
                  unitUnlocked
                    ? 'border-[#FAF6EE]/12 bg-[#111B33]'
                    : 'border-[#FAF6EE]/6 bg-[#0D1528]/70'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#8FA3C4] font-mono-num">
                      <span>Unit {String(unit.number).padStart(2, '0')}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {completedInUnit}/{unit.nodes.length} steps
                      </span>
                      {unitComplete && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#34D399] font-medium">Completed</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-lg font-bold text-[#FAF6EE]">
                      {unit.title}
                    </h3>
                    <p className="mt-0.5 text-sm text-[#8FA3C4]">{unit.subtitle}</p>
                  </div>
                </div>

                {/* Unit Node Path */}
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {unit.nodes.map((node) => {
                    const completed = progress.completedNodeIds.includes(node.id);
                    const unlocked = isNodeUnlocked(node.id, progress);
                    const isActive = progress.activeNodeId === node.id;
                    const isCheckin = node.kind !== 'lesson';

                    let cardStyle =
                      'border-[#FAF6EE]/8 bg-[#0A1120]/60 text-[#8FA3C4] cursor-not-allowed';
                    if (isActive) {
                      cardStyle =
                        'border-[#22D3EE] bg-[#172544] text-[#FAF6EE] hover:bg-[#1D2E54]';
                    } else if (completed) {
                      cardStyle =
                        'border-[#34D399]/30 bg-[#0F222D] text-[#FAF6EE] hover:border-[#34D399]/60';
                    } else if (unlocked) {
                      cardStyle =
                        'border-[#FAF6EE]/14 bg-[#14203B] text-[#FAF6EE] hover:border-[#22D3EE]/50';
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
                          <span className="text-[11px] font-medium text-[#8FA3C4]">
                            {node.kind === 'mid_checkin'
                              ? 'Mid Check-In'
                              : node.kind === 'end_checkin'
                              ? 'Unit Mastery'
                              : `Lesson ${node.orderInUnit < 2 ? node.orderInUnit + 1 : node.orderInUnit}`}
                          </span>

                          {completed ? (
                            <Check className="h-4 w-4 text-[#34D399] shrink-0" aria-hidden="true" />
                          ) : isActive ? (
                            <Sparkles className="h-4 w-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
                          ) : !unlocked ? (
                            <Lock className="h-3.5 w-3.5 text-[#8FA3C4]/60 shrink-0" aria-hidden="true" />
                          ) : isCheckin ? (
                            <Flag className="h-3.5 w-3.5 text-[#A78BFA] shrink-0" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-[#8FA3C4] shrink-0" aria-hidden="true" />
                          )}
                        </div>

                        <div className="mt-2">
                          <p className="font-display text-sm font-semibold leading-snug line-clamp-2">
                            {node.title}
                          </p>
                          <p className="mt-1 font-mono-num text-[11px] text-[#8FA3C4]">
                            +{node.xpReward} XP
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
