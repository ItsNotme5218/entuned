import React, { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Award,
  Compass,
  Heart,
  Music,
  Settings as SettingsIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ALL_NODES, getNodeById } from './data/curriculum';
import { audioEngine } from './lib/audioEngine';
import {
  applyOnboardingSelection,
  createInitialProgress,
  evaluateBadges,
  getTodayKey,
  loadProgress,
  loadSettings,
  resolveCheckinOutcome,
  saveProgress,
  saveSettings,
} from './lib/storage';
import {
  AppSettings,
  AppTab,
  Exercise,
  ExperienceLevel,
  InstrumentFocus,
  LearnerProgress,
} from './types/theory';
import { EntunedLogo } from './components/EntunedLogo';
import { OnboardingModal } from './components/OnboardingModal';
import { DashboardRoadmap } from './components/DashboardRoadmap';
import { LessonRunner } from './components/LessonRunner';
import { PracticeSandbox } from './components/PracticeSandbox';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';

export function App() {
  const [progress, setProgress] = useState<LearnerProgress>(() => loadProgress());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<AppTab>('learn');
  const [runningSession, setRunningSession] = useState<{
    nodeId: string;
    isRefillMode: boolean;
  } | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    () => !loadProgress().onboardingCompleted
  );
  const [streakJustLit, setStreakJustLit] = useState(false);

  // Persist progress & sync audio engine
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  useEffect(() => {
    saveSettings(settings);
    audioEngine.configure({
      pianoAudioEnabled: settings.pianoAudioEnabled,
      sfxEnabled: settings.sfxEnabled,
    });
  }, [settings]);

  const handleOnboardingComplete = (level: ExperienceLevel, focus: InstrumentFocus) => {
    setProgress((prev) => applyOnboardingSelection(prev, level, focus));
    setShowOnboarding(false);
  };

  const handleOnboardingSkip = () => {
    setProgress((prev) => ({ ...prev, onboardingCompleted: true }));
    setShowOnboarding(false);
  };

  const handleStartNode = (nodeId: string) => {
    if (progress.hearts === 0) {
      setRunningSession({ nodeId, isRefillMode: true });
      return;
    }
    setRunningSession({ nodeId, isRefillMode: false });
  };

  const handleStartRefillDrill = () => {
    setRunningSession({
      nodeId: progress.activeNodeId || ALL_NODES[0].id,
      isRefillMode: true,
    });
  };

  const handleRecordMistake = (exercise: Exercise) => {
    setProgress((prev) => {
      const exists = prev.missedExercises.some((m) => m.exerciseId === exercise.id);
      if (exists) return prev;
      const node = runningSession ? getNodeById(runningSession.nodeId) : undefined;
      return {
        ...prev,
        missedExercises: [
          {
            exerciseId: exercise.id,
            unitId: node?.unitId ?? 'unit-1',
            conceptTag: exercise.conceptTag,
            missedAt: Date.now(),
          },
          ...prev.missedExercises,
        ].slice(0, 30),
      };
    });
  };

  const handleLoseHeart = (): number => {
    const nextHearts = Math.max(0, progress.hearts - 1);
    setProgress((prev) => ({
      ...prev,
      hearts: Math.max(0, prev.hearts - 1),
    }));
    return nextHearts;
  };

  const handleCompleteSession = (result: {
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    isRefillMode: boolean;
  }) => {
    const today = getTodayKey();
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yKey = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

    const wasLitToday = (progress.weeklyXp[today] ?? 0) > 0 && progress.streakDays > 0;
    let nextStreak = progress.streakDays;
    if (progress.streakDays === 0 || !progress.lastActiveDate) {
      nextStreak = 1;
    } else if (progress.lastActiveDate !== today) {
      nextStreak = progress.lastActiveDate === yKey ? progress.streakDays + 1 : 1;
    }
    const streakLitNow = !wasLitToday && result.xpEarned > 0;
    if (streakLitNow) {
      setStreakJustLit(true);
    }

    const nextWeeklyXp = {
      ...progress.weeklyXp,
      [today]: (progress.weeklyXp[today] ?? 0) + result.xpEarned,
    };

    if (result.isRefillMode) {
      const updated: LearnerProgress = {
        ...progress,
        xp: progress.xp + result.xpEarned,
        streakDays: nextStreak,
        lastActiveDate: today,
        weeklyXp: nextWeeklyXp,
        hearts: Math.min(5, progress.hearts + 2),
      };
      const badges = evaluateBadges(updated);
      const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));
      setProgress({ ...updated, earnedBadgeIds: badges });
      return {
        passed: true,
        stepsBack: 0,
        message: 'Hearts refilled.',
        newlyEarnedBadgeIds,
        streakJustLit: streakLitNow,
        newStreakDays: nextStreak,
      };
    }

    const node = getNodeById(result.nodeId);
    if (!node) {
      return {
        passed: true,
        stepsBack: 0,
        message: 'Session complete.',
        newlyEarnedBadgeIds: [],
        streakJustLit: streakLitNow,
        newStreakDays: nextStreak,
      };
    }

    if (node.kind === 'lesson') {
      const updatedCompleted = Array.from(new Set([...progress.completedNodeIds, node.id]));
      const idx = ALL_NODES.findIndex((n) => n.id === node.id);
      const nextNode = ALL_NODES[idx + 1] ?? node;
      const nextActive =
        progress.activeNodeId === node.id || !progress.completedNodeIds.includes(progress.activeNodeId)
          ? nextNode.id
          : progress.activeNodeId;

      const updated: LearnerProgress = {
        ...progress,
        xp: progress.xp + result.xpEarned,
        streakDays: nextStreak,
        lastActiveDate: today,
        weeklyXp: nextWeeklyXp,
        completedNodeIds: updatedCompleted,
        activeNodeId: nextActive,
        lastCheckinMessage: null,
      };
      const badges = evaluateBadges(updated);
      const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));
      setProgress({ ...updated, earnedBadgeIds: badges });
      return {
        passed: true,
        stepsBack: 0,
        message: 'Lesson complete.',
        newlyEarnedBadgeIds,
        streakJustLit: streakLitNow,
        newStreakDays: nextStreak,
      };
    }

    const checkOutcome = resolveCheckinOutcome(
      progress,
      node.id,
      result.correctCount,
      result.totalCount
    );
    const updated: LearnerProgress = {
      ...progress,
      xp: progress.xp + result.xpEarned,
      streakDays: nextStreak,
      lastActiveDate: today,
      weeklyXp: nextWeeklyXp,
      completedNodeIds: checkOutcome.completedNodeIds,
      activeNodeId: checkOutcome.nextActiveNodeId,
      lastCheckinMessage: {
        type: checkOutcome.passed ? 'passed' : 'review_sent_back',
        message: checkOutcome.message,
        movedToNodeId: checkOutcome.nextActiveNodeId,
      },
    };
    const badges = evaluateBadges(updated);
    const newlyEarnedBadgeIds = badges.filter((b) => !progress.earnedBadgeIds.includes(b));
    setProgress({ ...updated, earnedBadgeIds: badges });

    return {
      passed: checkOutcome.passed,
      stepsBack: checkOutcome.stepsBack,
      message: checkOutcome.message,
      newlyEarnedBadgeIds,
      streakJustLit: streakLitNow,
      newStreakDays: nextStreak,
    };
  };

  const navItems: { id: AppTab; label: string; icon: React.ReactNode }[] = [
    { id: 'learn', label: 'Learn', icon: <Compass className="h-5 w-5" aria-hidden="true" /> },
    { id: 'practice', label: 'Practice', icon: <Music className="h-5 w-5" aria-hidden="true" /> },
    { id: 'progress', label: 'Progress', icon: <Award className="h-5 w-5" aria-hidden="true" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="h-5 w-5" aria-hidden="true" /> },
  ];

  const activeSessionNode = runningSession
    ? getNodeById(runningSession.nodeId) ?? ALL_NODES[0]
    : null;

  return (
    <MotionConfig reducedMotion={settings.reducedMotion ? 'always' : 'user'}>
      <div
        className={`min-h-screen bg-[#0A1120] text-[#FAF6EE] flex ${
          settings.reducedMotion ? 'reduced-motion' : ''
        }`}
      >
        {/* Desktop Left Navigation Rail (hidden on mobile) */}
        {!runningSession && (
          <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-[#FAF6EE]/10 bg-[#0D162B] px-4 py-6 justify-between z-30">
            <div className="space-y-8">
              <div className="px-2">
                <EntunedLogo />
              </div>

              <nav className="space-y-1.5" aria-label="Primary navigation">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`relative tactile-btn w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[#22D3EE]'
                          : 'text-[#C5D1E4] hover:bg-[#111B33] hover:text-[#FAF6EE]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[#172544] border border-[#22D3EE]/35 -z-10"
                        />
                      )}
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

          {/* Quick Audio & Hearts Status in Side Rail */}
          <div className="space-y-3 border-t border-[#FAF6EE]/10 pt-4">
            <div className="flex items-center justify-between px-2 text-xs text-[#C5D1E4]">
              <span className="flex items-center gap-1.5">
                <Heart className="h-4 w-4 text-[#FB7185] fill-[#FB7185]" aria-hidden="true" />
                <span>Hearts</span>
              </span>
              <span className="font-mono-num font-bold text-[#FAF6EE]">
                {progress.hearts}/5
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({
                  ...s,
                  pianoAudioEnabled: !s.pianoAudioEnabled,
                  sfxEnabled: !s.pianoAudioEnabled,
                }))
              }
              className="tactile-btn w-full flex items-center justify-between rounded-xl border border-[#FAF6EE]/10 bg-[#111B33] px-3 py-2 text-xs font-medium text-[#C5D1E4] hover:text-[#FAF6EE]"
            >
              <span className="flex items-center gap-2">
                {settings.pianoAudioEnabled ? (
                  <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[#8FA3C4]" aria-hidden="true" />
                )}
                <span>{settings.pianoAudioEnabled ? 'Audio on' : 'Audio muted'}</span>
              </span>
              <span className="text-[11px] text-[#8FA3C4]">Toggle</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 ${
          !runningSession ? 'md:pl-60 pb-20 md:pb-10' : ''
        }`}
      >
        {/* Mobile Top Header (compact, stays well below 15% cap combined with bottom bar) */}
        {!runningSession && (
          <header className="md:hidden sticky top-0 z-30 flex h-13 items-center justify-between border-b border-[#FAF6EE]/10 bg-[#0A1120]/95 backdrop-blur-md px-4">
            <EntunedLogo />

            <div className="flex items-center gap-3 shrink-0">
              <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-[#FAF6EE]">
                <Heart className="h-3.5 w-3.5 text-[#FB7185] fill-[#FB7185]" aria-hidden="true" />
                {progress.hearts}
              </span>
              <button
                type="button"
                aria-label={settings.pianoAudioEnabled ? 'Mute audio' : 'Enable audio'}
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    pianoAudioEnabled: !s.pianoAudioEnabled,
                    sfxEnabled: !s.pianoAudioEnabled,
                  }))
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#FAF6EE]/10 bg-[#111B33] text-[#FAF6EE]"
              >
                {settings.pianoAudioEnabled ? (
                  <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-4 w-4 text-[#8FA3C4]" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>
        )}

        <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
          <AnimatePresence mode="wait">
            {runningSession && activeSessionNode ? (
              <motion.div
                key={`session-${activeSessionNode.id}-${runningSession.isRefillMode}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                <LessonRunner
                  node={activeSessionNode}
                  progress={progress}
                  settings={settings}
                  isRefillMode={runningSession.isRefillMode}
                  onRecordMistake={handleRecordMistake}
                  onLoseHeart={handleLoseHeart}
                  onStartRefillFromOutOfHearts={() =>
                    setRunningSession({ nodeId: activeSessionNode.id, isRefillMode: true })
                  }
                  onCompleteSession={handleCompleteSession}
                  onExit={() => setRunningSession(null)}
                />
              </motion.div>
            ) : (
              <motion.div
                key={`tab-${activeTab}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'learn' ? (
                  <DashboardRoadmap
                    progress={progress}
                    settings={settings}
                    streakJustLit={streakJustLit}
                    onStartNode={(nodeId) => {
                      setStreakJustLit(false);
                      handleStartNode(nodeId);
                    }}
                    onOpenPracticeRefill={() => {
                      setStreakJustLit(false);
                      handleStartRefillDrill();
                    }}
                    onDismissCheckinMessage={() =>
                      setProgress((prev) => ({ ...prev, lastCheckinMessage: null }))
                    }
                  />
                ) : activeTab === 'practice' ? (
                  <PracticeSandbox
                    progress={progress}
                    settings={settings}
                    onStartRefillDrill={handleStartRefillDrill}
                    onClearMissedExercise={(exId) =>
                      setProgress((prev) => ({
                        ...prev,
                        missedExercises: prev.missedExercises.filter((m) => m.exerciseId !== exId),
                      }))
                    }
                  />
                ) : activeTab === 'progress' ? (
                  <ProgressView progress={progress} settings={settings} />
                ) : (
                  <SettingsView
                    settings={settings}
                    onUpdateSettings={setSettings}
                    onReplayOnboarding={() => setShowOnboarding(true)}
                    onResetProgress={() => {
                      const fresh = createInitialProgress();
                      setProgress(fresh);
                      setShowOnboarding(true);
                      setActiveTab('learn');
                    }}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!runningSession && (
        <nav
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-[#FAF6EE]/10 bg-[#0D162B]/95 backdrop-blur-md grid grid-cols-4 items-center px-2"
          aria-label="Mobile navigation"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] rounded-lg transition-colors ${
                  active ? 'text-[#22D3EE]' : 'text-[#8FA3C4] hover:text-[#FAF6EE]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-[#22D3EE]"
                  />
                )}
                {item.icon}
                <span className="mt-0.5 text-[10px] font-semibold tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* First-Run Onboarding Modal */}
      <AnimatePresence>
        {showOnboarding && (
          <OnboardingModal
            initialLevel={progress.experienceLevel}
            initialFocus={progress.instrumentFocus}
            onComplete={handleOnboardingComplete}
            onSkip={handleOnboardingSkip}
          />
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

export default App;
