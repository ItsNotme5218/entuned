import React, { useEffect, useMemo, useState } from 'react';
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
import { ALL_NODES, getAllExercisesMap, getNodeById } from './data/curriculum';
import { audioEngine } from './lib/audioEngine';
import {
  applyDocumentTheme,
  applyOnboardingSelection,
  applySessionCompletion,
  createInitialProgress,
  evaluateBadges,
  generateDailyMix,
  getDueSrsItems,
  getTodayKey,
  isPianoThemeUnlocked,
  loadProgress,
  loadSettings,
  recordChallengeCompletion,
  recordListeningQuizCompletion,
  saveProgress,
  saveSettings,
  updateSrsOutcome,
} from './lib/storage';
import {
  AppSettings,
  AppTab,
  DailyMixDuration,
  DailyMixItem,
  Exercise,
  ExperienceLevel,
  InstrumentFocus,
  LearnerProgress,
  MasteryConceptId,
  SessionMode,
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
    mode: SessionMode;
    customExercises?: Exercise[];
    dailyMixItems?: DailyMixItem[];
  } | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(
    () => !loadProgress().onboardingCompleted
  );
  const [streakJustLit, setStreakJustLit] = useState(false);

  const exerciseLookup = useMemo(() => getAllExercisesMap(), []);

  // Preload core grand piano samples unobtrusively on mount
  useEffect(() => {
    audioEngine.preloadCoreSamples();
  }, []);

  // Persist progress
  useEffect(() => {
    saveProgress(progress);
  }, [progress]);

  // Persist settings, sync audio engine, and reactively apply Light/Dark/System theme
  useEffect(() => {
    saveSettings(settings);
    audioEngine.configure({
      pianoAudioEnabled: settings.pianoAudioEnabled,
      sfxEnabled: settings.sfxEnabled,
      masterVolume: settings.masterVolume ?? 0.85,
    });

    const themePref = settings.theme ?? 'dark';
    applyDocumentTheme(themePref);

    if (themePref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const handleMediaChange = () => applyDocumentTheme('system');
      media.addEventListener('change', handleMediaChange);
      return () => media.removeEventListener('change', handleMediaChange);
    }
  }, [settings]);

  const handleSelectTab = (tab: AppTab) => {
    audioEngine.stopAll();
    setActiveTab(tab);
  };

  const handleOnboardingComplete = (level: ExperienceLevel, focus: InstrumentFocus) => {
    setProgress((prev) => applyOnboardingSelection(prev, level, focus));
    setShowOnboarding(false);
  };

  const handleOnboardingSkip = () => {
    setProgress((prev) => ({ ...prev, onboardingCompleted: true }));
    setShowOnboarding(false);
  };

  const handleStartNode = (nodeId: string) => {
    audioEngine.stopAll();
    if (progress.hearts === 0) {
      setRunningSession({ nodeId, isRefillMode: true, mode: 'refill' });
      return;
    }
    setRunningSession({ nodeId, isRefillMode: false, mode: 'curriculum' });
  };

  const handleStartRefillDrill = () => {
    audioEngine.stopAll();
    setRunningSession({
      nodeId: progress.activeNodeId || ALL_NODES[0].id,
      isRefillMode: true,
      mode: 'refill',
    });
  };

  const handleChangeDailyMixDuration = (minutes: DailyMixDuration) => {
    const todayKey = getTodayKey();
    setProgress((prev) => {
      const updated = { ...prev, preferredDailyMixMinutes: minutes };
      const mix = generateDailyMix(updated, todayKey, minutes);
      return { ...updated, dailyMix: mix };
    });
  };

  const handleStartDailyMix = () => {
    audioEngine.stopAll();
    const todayKey = getTodayKey();
    const mix = generateDailyMix(progress, todayKey, progress.preferredDailyMixMinutes ?? 5);
    const exercises = mix.items
      .map((item) => exerciseLookup[item.exerciseId]?.exercise)
      .filter((x): x is Exercise => Boolean(x));

    if (
      !progress.dailyMix ||
      progress.dailyMix.dateKey !== mix.dateKey ||
      progress.dailyMix.durationMinutes !== mix.durationMinutes
    ) {
      setProgress((prev) => ({ ...prev, dailyMix: mix }));
    }

    setRunningSession({
      nodeId: mix.recommendedNodeId,
      isRefillMode: false,
      mode: 'daily_mix',
      customExercises: exercises,
      dailyMixItems: mix.items,
    });
  };

  const handleStartSrsReview = () => {
    audioEngine.stopAll();
    const due = getDueSrsItems(progress).slice(0, 5);
    const exercises = due
      .map((item) => exerciseLookup[item.exerciseId]?.exercise)
      .filter((x): x is Exercise => Boolean(x));
    if (exercises.length === 0) {
      handleStartRefillDrill();
      return;
    }
    setRunningSession({
      nodeId: progress.activeNodeId || ALL_NODES[0].id,
      isRefillMode: false,
      mode: 'srs_review',
      customExercises: exercises,
    });
  };

  const handleRecordMistake = (exercise: Exercise) => {
    setProgress((prev) => {
      const exists = prev.missedExercises.some((m) => m.exerciseId === exercise.id);
      if (exists) return prev;
      const unitId = exerciseLookup[exercise.id]?.unitId ?? 'unit-1';
      return {
        ...prev,
        missedExercises: [
          {
            exerciseId: exercise.id,
            unitId,
            conceptTag: exercise.conceptTag,
            missedAt: Date.now(),
          },
          ...prev.missedExercises,
        ].slice(0, 35),
      };
    });
  };

  const handleAnswerEvaluated = (exercise: Exercise, unitId: string, isCorrect: boolean) => {
    setProgress((prev) =>
      updateSrsOutcome(prev, {
        exerciseId: exercise.id,
        unitId,
        conceptTag: exercise.conceptTag,
        isCorrect,
      })
    );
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
    sessionId: string;
    nodeId: string;
    correctCount: number;
    totalCount: number;
    xpEarned: number;
    isRefillMode: boolean;
    mode?: SessionMode;
    completedExerciseIds?: string[];
    correctExerciseIds?: string[];
    durationSeconds?: number;
    conceptIds?: MasteryConceptId[];
  }) => {
    const outcome = applySessionCompletion(progress, result);
    if (outcome.streakJustLit) {
      setStreakJustLit(true);
    }
    setProgress(outcome.nextProgress);

    return {
      passed: outcome.passed,
      stepsBack: outcome.stepsBack,
      message: outcome.message,
      newlyEarnedBadgeIds: outcome.newlyEarnedBadgeIds,
      streakJustLit: outcome.streakJustLit,
      newStreakDays: outcome.newStreakDays,
      xpEarned: outcome.xpEarned,
      heartsRestored: outcome.heartsRestored,
      unlockedNodeTitle: outcome.unlockedNodeTitle,
      unitJustCompletedNumber: outcome.unitJustCompletedNumber,
      unitJustCompletedTitle: outcome.unitJustCompletedTitle,
      isNewPersonalBest: outcome.isNewPersonalBest,
      isPerfectScore: outcome.isPerfectScore,
    };
  };

  const handleCompleteListeningQuiz = (payload: {
    correctCount: number;
    totalCount: number;
    category: 'notes' | 'intervals' | 'chords';
    sessionId: string;
    durationSeconds: number;
  }) => {
    const outcome = recordListeningQuizCompletion(progress, payload);
    if (outcome.streakJustLit) {
      setStreakJustLit(true);
    }
    setProgress(outcome.nextProgress);
    return { xpEarned: outcome.xpEarned, passed: outcome.passed };
  };

  const handleCompleteChallenge = (payload: {
    challengeKey: string;
    correctCount: number;
    totalCount: number;
    baseXpReward: number;
    conceptIds: MasteryConceptId[];
    sessionId: string;
    durationSeconds: number;
  }) => {
    const outcome = recordChallengeCompletion(progress, payload);
    if (outcome.streakJustLit) {
      setStreakJustLit(true);
    }
    setProgress(outcome.nextProgress);
    return { xpEarned: outcome.xpEarned, passed: outcome.passed };
  };

  const handleExploreProgression = () => {
    setProgress((prev) => {
      const updated: LearnerProgress = {
        ...prev,
        chordProgressionsExplored: (prev.chordProgressionsExplored ?? 0) + 1,
      };
      return {
        ...updated,
        earnedBadgeIds: evaluateBadges(updated),
      };
    });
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
        className={`min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex transition-colors duration-200 ${
          settings.reducedMotion ? 'reduced-motion' : ''
        }`}
      >
        {/* Desktop Left Navigation Rail (hidden on mobile) */}
        {!runningSession && (
          <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-rail)] px-4 py-6 justify-between z-30 transition-colors duration-200">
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
                      onClick={() => handleSelectTab(item.id)}
                      className={`relative tactile-btn w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 min-h-[44px] text-sm font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[var(--accent-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/70 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="desktop-nav-active"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[var(--bg-surface)] border border-[var(--accent-primary)]/35 -z-10 shadow-xs"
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
            <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
              <div className="flex items-center justify-between px-2 text-xs text-[var(--text-secondary)]">
                <span className="flex items-center gap-1.5">
                  <Heart className="h-4 w-4 text-[var(--semantic-danger)] fill-[var(--semantic-danger)]" aria-hidden="true" />
                  <span>Hearts</span>
                </span>
                <span className="font-mono-num font-bold text-[var(--text-primary)]">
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
                className="tactile-btn w-full flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 min-h-[44px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2">
                  {settings.pianoAudioEnabled ? (
                    <Volume2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                  <span>{settings.pianoAudioEnabled ? 'Audio on' : 'Audio muted'}</span>
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">Toggle</span>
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
          {/* Mobile Top Header */}
          {!runningSession && (
            <header className="md:hidden sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-md px-4">
              <EntunedLogo />

              <div className="flex items-center gap-3 shrink-0">
                <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-[var(--text-primary)]">
                  <Heart className="h-3.5 w-3.5 text-[var(--semantic-danger)] fill-[var(--semantic-danger)]" aria-hidden="true" />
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
                  className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                >
                  {settings.pianoAudioEnabled ? (
                    <Volume2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </header>
          )}

          <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
            <AnimatePresence mode="wait">
              {runningSession && activeSessionNode ? (
                <motion.div
                  key={`session-${activeSessionNode.id}-${runningSession.mode}`}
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
                    mode={runningSession.mode}
                    customExercises={runningSession.customExercises}
                    dailyMixItems={runningSession.dailyMixItems}
                    onRecordMistake={handleRecordMistake}
                    onAnswerEvaluated={handleAnswerEvaluated}
                    onLoseHeart={handleLoseHeart}
                    onStartRefillFromOutOfHearts={() =>
                      setRunningSession({
                        nodeId: activeSessionNode.id,
                        isRefillMode: true,
                        mode: 'refill',
                      })
                    }
                    onCompleteSession={handleCompleteSession}
                    onExit={() => {
                      audioEngine.stopAll();
                      setRunningSession(null);
                    }}
                    onOpenNextNode={
                      runningSession.mode === 'curriculum'
                        ? (() => {
                            const idx = ALL_NODES.findIndex((n) => n.id === activeSessionNode.id);
                            const nextNode = idx >= 0 ? ALL_NODES[idx + 1] : undefined;
                            if (!nextNode) return undefined;
                            return () => {
                              audioEngine.stopAll();
                              setStreakJustLit(false);
                              if (progress.hearts === 0) {
                                setRunningSession({
                                  nodeId: nextNode.id,
                                  isRefillMode: true,
                                  mode: 'refill',
                                });
                              } else {
                                setRunningSession({
                                  nodeId: nextNode.id,
                                  isRefillMode: false,
                                  mode: 'curriculum',
                                });
                              }
                            };
                          })()
                        : undefined
                    }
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
                      onStartDailyMix={() => {
                        setStreakJustLit(false);
                        handleStartDailyMix();
                      }}
                      onChangeDailyMixDuration={handleChangeDailyMixDuration}
                      onStartSrsReview={() => {
                        setStreakJustLit(false);
                        handleStartSrsReview();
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
                      onStartSrsReview={handleStartSrsReview}
                      onClearMissedExercise={(exId) =>
                        setProgress((prev) => ({
                          ...prev,
                          missedExercises: prev.missedExercises.filter((m) => m.exerciseId !== exId),
                        }))
                      }
                      onCompleteListeningQuiz={handleCompleteListeningQuiz}
                      onCompleteChallenge={handleCompleteChallenge}
                      onExploreProgression={handleExploreProgression}
                    />
                  ) : activeTab === 'progress' ? (
                    <ProgressView progress={progress} settings={settings} />
                  ) : (
                    <SettingsView
                      settings={settings}
                      progress={progress}
                      onUpdateSettings={setSettings}
                      onReplayOnboarding={() => setShowOnboarding(true)}
                      onResetProgress={() => {
                        const fresh = createInitialProgress();
                        setProgress(fresh);
                        if (!isPianoThemeUnlocked(settings.pianoTheme, fresh)) {
                          setSettings((s) => ({ ...s, pianoTheme: 'classic_slate' }));
                        }
                        setStreakJustLit(false);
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
            className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-[var(--border-hairline)] bg-[var(--bg-rail)]/95 backdrop-blur-md grid grid-cols-4 items-center px-2"
            aria-label="Mobile navigation"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`relative flex flex-col items-center justify-center min-h-[44px] rounded-lg transition-colors ${
                    active
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-indicator"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--accent-primary)]"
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
