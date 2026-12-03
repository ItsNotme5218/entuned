import React from 'react';
import { motion } from 'motion/react';
import { Award, CheckCircle2, Flame, Lock, Target, Trophy } from 'lucide-react';
import { BADGES, UNITS } from '../data/curriculum';
import { AppSettings, LearnerProgress } from '../types/theory';
import {
  WEEKLY_CHALLENGES,
  computeLevelFromXp,
  getLast7DateKeys,
  getTodayKey,
  getWeekKey,
} from '../lib/storage';
import { AnimatedProgressBar } from './AnimatedProgressBar';
import { StreakFlame } from './StreakFlame';

interface ProgressViewProps {
  progress: LearnerProgress;
  settings: AppSettings;
}

export const ProgressView: React.FC<ProgressViewProps> = ({ progress, settings }) => {
  const { level, currentLevelXp, nextLevelXp } = computeLevelFromXp(progress.xp);
  const levelPct = Math.min(100, Math.round((currentLevelXp / nextLevelXp) * 100));
  const todayKey = getTodayKey();
  const todayXp = progress.weeklyXp[todayKey] ?? 0;

  const weekDays = getLast7DateKeys();
  const maxWeekXp = Math.max(
    settings.dailyGoalXp,
    ...weekDays.map((d) => progress.weeklyXp[d.dateKey] ?? 0)
  );

  const overallAccuracyPct =
    progress.totalAnswered > 0
      ? Math.round((progress.totalCorrectAnswers / progress.totalAnswered) * 100)
      : null;

  const currentWeekKey = getWeekKey();
  const weeklyChallenge =
    progress.weeklyChallenge?.weekKey === currentWeekKey
      ? progress.weeklyChallenge
      : {
          weekKey: currentWeekKey,
          lessonsCompleted: 0,
          perfectLessons: 0,
          reviewsOrMixCompleted: 0,
          listeningQuizzesCompleted: 0,
          claimedChallengeIds: [],
        };

  return (
    <div className="space-y-7">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
          Progress & Achievements
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Track your theory mastery, 7-day activity, personal best accuracy records, and unlocked trophies.
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="theme-surface rounded-2xl border p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Current Level</span>
            <Award className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            Level {level}
          </p>
          <div>
            <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-muted)] mb-1">
              <span>{currentLevelXp} XP</span>
              <span>{nextLevelXp} XP</span>
            </div>
            <AnimatedProgressBar
              percent={levelPct}
              colorClass="bg-[var(--accent-secondary)]"
              trackClass="bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
              heightClass="h-2"
            />
          </div>
        </div>

        <div className="theme-surface rounded-2xl border p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Active Streak</span>
            <StreakFlame lit={todayXp > 0 && progress.streakDays > 0} size="sm" />
          </div>
          <p
            className={`font-mono-num text-2xl font-bold ${
              todayXp > 0 && progress.streakDays > 0
                ? 'text-[var(--semantic-warn)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {progress.streakDays} {progress.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Total XP earned:{' '}
            <span className="font-mono-num font-semibold text-[var(--accent-primary)]">
              {progress.xp}
            </span>
          </p>
        </div>

        <div className="theme-surface rounded-2xl border p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--text-muted)]">Today's Goal</span>
            <Target className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-[var(--text-primary)]">
            {todayXp} / {settings.dailyGoalXp} XP
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {todayXp >= settings.dailyGoalXp
              ? 'Daily target met.'
              : 'Keep going to hit your daily target.'}
          </p>
        </div>
      </div>

      {/* 7-Day Activity Chart (relocated from Home for cleaner dashboard) */}
      <div className="theme-surface rounded-2xl border p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              7-Day Activity
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Daily XP earned over the past week against your {settings.dailyGoalXp} XP goal.
            </p>
          </div>
          <span className="font-mono-num text-xs text-[var(--accent-primary)]">
            {weekDays.reduce((s, d) => s + (progress.weeklyXp[d.dateKey] ?? 0), 0)} XP this week
          </span>
        </div>

        <div className="grid grid-cols-7 gap-3 items-end h-28 pt-2">
          {weekDays.map((day, idx) => {
            const dayXp = progress.weeklyXp[day.dateKey] ?? 0;
            const heightPct = dayXp > 0 ? Math.max(14, Math.round((dayXp / maxWeekXp) * 100)) : 8;
            const isToday = day.dateKey === todayKey;
            return (
              <div key={day.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                  {dayXp > 0 ? dayXp : ''}
                </span>
                <div className="w-full flex items-end justify-center h-16">
                  <motion.div
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={{
                      duration: 0.35,
                      delay: idx * 0.03,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`w-full max-w-[28px] rounded-t-md origin-bottom ${
                      dayXp > 0
                        ? isToday
                          ? 'bg-[var(--accent-primary)]'
                          : 'bg-[var(--accent-primary)]/55'
                        : 'bg-[var(--bg-subtle)] border border-[var(--border-hairline)]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.label}: ${dayXp} XP`}
                  />
                </div>
                <span
                  className={`font-mono-num text-[11px] ${
                    isToday
                      ? 'text-[var(--text-primary)] font-semibold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Learner Statistics */}
      <div className="theme-surface rounded-2xl border p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Learner Statistics
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="theme-subtle rounded-xl border p-4">
            <p className="text-xs text-[var(--text-muted)]">Overall Accuracy</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[var(--semantic-success)]">
              {overallAccuracyPct !== null ? `${overallAccuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-[var(--text-muted)]">
              {progress.totalCorrectAnswers}/{progress.totalAnswered} answered
            </p>
          </div>
          <div className="theme-subtle rounded-xl border p-4">
            <p className="text-xs text-[var(--text-muted)]">Perfect Lessons</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[var(--accent-primary)]">
              {progress.perfectNodeIds?.length ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">100% accuracy runs</p>
          </div>
          <div className="theme-subtle rounded-xl border p-4">
            <p className="text-xs text-[var(--text-muted)]">Daily Mixes & SRS</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[var(--accent-secondary)]">
              {(progress.dailyMixesCompleted ?? 0) + (progress.srsReviewsCompleted ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {progress.dailyMixesCompleted ?? 0} mixes · {progress.srsReviewsCompleted ?? 0} reviews
            </p>
          </div>
          <div className="theme-subtle rounded-xl border p-4">
            <p className="text-xs text-[var(--text-muted)]">Listening Quizzes</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[var(--semantic-warn)]">
              {progress.listeningQuizzesCompleted ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Ear-training rounds</p>
          </div>
        </div>
      </div>

      {/* Weekly Challenges */}
      <div className="theme-surface rounded-2xl border p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Weekly Challenges
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Complete goals before Sunday night to automatically earn bonus XP.
            </p>
          </div>
          <span className="font-mono-num text-xs font-semibold text-[var(--accent-primary)]">
            {weeklyChallenge.claimedChallengeIds.length} / {WEEKLY_CHALLENGES.length} complete
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {WEEKLY_CHALLENGES.map((ch) => {
            const currentVal = Math.min(ch.target, weeklyChallenge[ch.metric] ?? 0);
            const pct = Math.round((currentVal / ch.target) * 100);
            const claimed = weeklyChallenge.claimedChallengeIds.includes(ch.id);

            return (
              <div
                key={ch.id}
                className={`rounded-xl border p-4 space-y-2.5 ${
                  claimed
                    ? 'border-[var(--semantic-success)]/40 bg-[var(--semantic-success-soft)]'
                    : 'theme-subtle'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <span>{ch.title}</span>
                      {claimed && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--semantic-success)]" aria-hidden="true" />
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{ch.description}</p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[var(--accent-primary)] shrink-0">
                    {claimed ? 'Claimed' : `+${ch.xpReward} XP`}
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-mono-num text-[var(--text-muted)] mb-1">
                    <span>Progress</span>
                    <span>
                      {currentVal} / {ch.target}
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={pct}
                    colorClass={claimed ? 'bg-[var(--semantic-success)]' : 'bg-[var(--accent-primary)]'}
                    trackClass="bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                    heightClass="h-1.5"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unit Completion & Personal Best Accuracy */}
      <div className="theme-surface rounded-2xl border p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          Unit Mastery & Personal Bests
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {UNITS.map((unit) => {
            const done = unit.nodes.filter((n) => progress.completedNodeIds.includes(n.id)).length;
            const pct = Math.round((done / unit.nodes.length) * 100);
            const unitBests = unit.nodes
              .map((n) => progress.bestAccuracyByNode?.[n.id])
              .filter((v): v is number => typeof v === 'number');
            const avgBest =
              unitBests.length > 0
                ? Math.round(unitBests.reduce((a, b) => a + b, 0) / unitBests.length)
                : null;

            return (
              <div key={unit.id} className="theme-subtle rounded-xl border p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {String(unit.number).padStart(2, '0')}. {unit.title}
                  </span>
                  <div className="flex items-center gap-2 font-mono-num text-xs">
                    {avgBest !== null && (
                      <span className="text-[var(--accent-primary)]">{avgBest}% avg best</span>
                    )}
                    <span className="text-[var(--text-muted)]">
                      {done}/{unit.nodes.length}
                    </span>
                  </div>
                </div>
                <AnimatedProgressBar
                  percent={pct}
                  colorClass={pct === 100 ? 'bg-[var(--semantic-success)]' : 'bg-[var(--accent-primary)]'}
                  trackClass="bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                  heightClass="h-2"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Badges & Unit Trophies */}
      <div className="theme-surface rounded-2xl border p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Milestones & Trophies
          </h2>
          <span className="font-mono-num text-xs text-[var(--text-muted)]">
            {progress.earnedBadgeIds.length} / {BADGES.length} earned
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BADGES.map((badge) => {
            const earned = progress.earnedBadgeIds.includes(badge.id);
            const Icon =
              badge.category === 'unit'
                ? Trophy
                : badge.category === 'streak'
                ? Flame
                : Award;

            return (
              <div
                key={badge.id}
                className={`rounded-xl border p-4 flex items-start gap-3 ${
                  earned
                    ? 'border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 opacity-75'
                }`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ${
                    earned
                      ? badge.category === 'unit' || badge.category === 'streak'
                        ? 'bg-[var(--semantic-warn-soft)] text-[var(--semantic-warn)]'
                        : 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {earned ? (
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {badge.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{badge.description}</p>
                  <p className="mt-1.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                    {earned ? 'Unlocked' : badge.criteriaLabel}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
