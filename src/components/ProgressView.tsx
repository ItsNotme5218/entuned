import React from 'react';
import { Award, CheckCircle2, Flame, Lock, Target, Trophy } from 'lucide-react';
import { BADGES, UNITS } from '../data/curriculum';
import { AppSettings, LearnerProgress } from '../types/theory';
import {
  WEEKLY_CHALLENGES,
  computeLevelFromXp,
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
  const todayXp = progress.weeklyXp[getTodayKey()] ?? 0;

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
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE]">
          Progress & Achievements
        </h1>
        <p className="mt-1 text-sm text-[#8FA3C4]">
          Track your theory mastery, personal best accuracy records, weekly challenges, and unlocked trophies.
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8FA3C4]">Current Level</span>
            <Award className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-[#FAF6EE]">Level {level}</p>
          <div>
            <div className="flex justify-between text-[11px] font-mono-num text-[#8FA3C4] mb-1">
              <span>{currentLevelXp} XP</span>
              <span>{nextLevelXp} XP</span>
            </div>
            <AnimatedProgressBar
              percent={levelPct}
              colorClass="bg-[#A78BFA]"
              trackClass="bg-[#0A1120]"
              heightClass="h-2"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8FA3C4]">Active Streak</span>
            <StreakFlame lit={todayXp > 0 && progress.streakDays > 0} size="sm" />
          </div>
          <p
            className={`font-mono-num text-2xl font-bold ${
              todayXp > 0 && progress.streakDays > 0 ? 'text-[#FBBF24]' : 'text-[#FAF6EE]'
            }`}
          >
            {progress.streakDays} {progress.streakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="text-xs text-[#8FA3C4]">
            Total XP earned: <span className="font-mono-num text-[#22D3EE]">{progress.xp}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#8FA3C4]">Today's Goal</span>
            <Target className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <p className="font-mono-num text-2xl font-bold text-[#FAF6EE]">
            {todayXp} / {settings.dailyGoalXp} XP
          </p>
          <p className="text-xs text-[#8FA3C4]">
            {todayXp >= settings.dailyGoalXp ? 'Daily target met.' : 'Keep going to hit your daily target.'}
          </p>
        </div>
      </div>

      {/* Detailed Learner Statistics */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#FAF6EE]">Learner Statistics</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-[#FAF6EE]/8 bg-[#0D162B] p-4">
            <p className="text-xs text-[#8FA3C4]">Overall Accuracy</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[#34D399]">
              {overallAccuracyPct !== null ? `${overallAccuracyPct}%` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] font-mono-num text-[#8FA3C4]">
              {progress.totalCorrectAnswers}/{progress.totalAnswered} answered
            </p>
          </div>
          <div className="rounded-xl border border-[#FAF6EE]/8 bg-[#0D162B] p-4">
            <p className="text-xs text-[#8FA3C4]">Perfect Lessons</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[#22D3EE]">
              {progress.perfectNodeIds?.length ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8FA3C4]">100% accuracy runs</p>
          </div>
          <div className="rounded-xl border border-[#FAF6EE]/8 bg-[#0D162B] p-4">
            <p className="text-xs text-[#8FA3C4]">Daily Mixes & SRS</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[#A78BFA]">
              {(progress.dailyMixesCompleted ?? 0) + (progress.srsReviewsCompleted ?? 0)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8FA3C4]">
              {progress.dailyMixesCompleted ?? 0} mixes · {progress.srsReviewsCompleted ?? 0} reviews
            </p>
          </div>
          <div className="rounded-xl border border-[#FAF6EE]/8 bg-[#0D162B] p-4">
            <p className="text-xs text-[#8FA3C4]">Listening Quizzes</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-[#FBBF24]">
              {progress.listeningQuizzesCompleted ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-[#8FA3C4]">Ear-training rounds</p>
          </div>
        </div>
      </div>

      {/* Weekly Challenges */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#FAF6EE]">Weekly Challenges</h2>
            <p className="text-xs text-[#8FA3C4]">
              Complete goals before Sunday night to automatically earn bonus XP.
            </p>
          </div>
          <span className="font-mono-num text-xs text-[#22D3EE]">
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
                    ? 'border-[#34D399]/35 bg-[#0F222D]'
                    : 'border-[#FAF6EE]/8 bg-[#0D162B]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-semibold text-[#FAF6EE] flex items-center gap-1.5">
                      <span>{ch.title}</span>
                      {claimed && <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />}
                    </p>
                    <p className="text-xs text-[#8FA3C4] mt-0.5">{ch.description}</p>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[#22D3EE] shrink-0">
                    {claimed ? 'Claimed' : `+${ch.xpReward} XP`}
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-mono-num text-[#8FA3C4] mb-1">
                    <span>Progress</span>
                    <span>
                      {currentVal} / {ch.target}
                    </span>
                  </div>
                  <AnimatedProgressBar
                    percent={pct}
                    colorClass={claimed ? 'bg-[#34D399]' : 'bg-[#22D3EE]'}
                    trackClass="bg-[#111B33]"
                    heightClass="h-1.5"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unit Completion & Personal Best Accuracy */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#FAF6EE]">Unit Mastery & Personal Bests</h2>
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
              <div
                key={unit.id}
                className="rounded-xl border border-[#FAF6EE]/8 bg-[#0D162B] p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-[#FAF6EE]">
                    {String(unit.number).padStart(2, '0')}. {unit.title}
                  </span>
                  <div className="flex items-center gap-2 font-mono-num text-xs">
                    {avgBest !== null && (
                      <span className="text-[#22D3EE]">{avgBest}% avg best</span>
                    )}
                    <span className="text-[#8FA3C4]">
                      {done}/{unit.nodes.length}
                    </span>
                  </div>
                </div>
                <AnimatedProgressBar
                  percent={pct}
                  colorClass={pct === 100 ? 'bg-[#34D399]' : 'bg-[#22D3EE]'}
                  trackClass="bg-[#111B33]"
                  heightClass="h-2"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Badges & Unit Trophies */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#FAF6EE]">Milestones & Trophies</h2>
          <span className="font-mono-num text-xs text-[#8FA3C4]">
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
                    ? 'border-[#22D3EE]/40 bg-[#172544]'
                    : 'border-[#FAF6EE]/8 bg-[#0D162B]/70 opacity-75'
                }`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ${
                    earned
                      ? badge.category === 'unit'
                        ? 'bg-[#FBBF24]/15 text-[#FBBF24]'
                        : badge.category === 'streak'
                        ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                        : 'bg-[#22D3EE]/15 text-[#22D3EE]'
                      : 'bg-[#111B33] text-[#8FA3C4]'
                  }`}
                >
                  {earned ? (
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <p className="font-display text-sm font-semibold text-[#FAF6EE]">
                    {badge.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#C5D1E4]">{badge.description}</p>
                  <p className="mt-1.5 font-mono-num text-[11px] text-[#8FA3C4]">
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
