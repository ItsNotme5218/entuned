import React, { useState } from 'react';
import { Lock, Monitor, Moon, RotateCcw, Sun, Trash2, Volume2 } from 'lucide-react';
import { audioEngine } from '../lib/audioEngine';
import { PIANO_THEMES, isPianoThemeUnlocked } from '../lib/storage';
import { AppSettings, LearnerProgress, PianoThemeId, ThemePreference } from '../types/theory';

interface SettingsViewProps {
  settings: AppSettings;
  progress: LearnerProgress;
  onUpdateSettings: (next: AppSettings) => void;
  onReplayOnboarding: () => void;
  onResetProgress: () => void;
}

interface SettingToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const SettingToggleRow: React.FC<SettingToggleRowProps> = ({
  title,
  description,
  checked,
  onToggle,
}) => (
  <div className="p-5 flex items-center justify-between gap-4">
    <div className="space-y-0.5">
      <p className="font-display text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="text-xs text-[var(--text-muted)]">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-lg border transition-colors ${
        checked
          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 transform rounded-md transition-transform ${
          checked
            ? 'translate-x-7 bg-[var(--accent-primary-ink)]'
            : 'translate-x-1 bg-[var(--text-muted)]'
        }`}
      />
    </button>
  </div>
);

const PIANO_SWATCH: Record<PianoThemeId, { frame: string; key: string }> = {
  classic_slate: { frame: '#0F172A', key: '#FCFBF8' },
  concert_ebony: { frame: '#09090D', key: '#FFFEF9' },
  ivory_rosewood: { frame: '#2C1814', key: '#FBF6EB' },
  midnight_cyan: { frame: '#071628', key: '#22D3EE' },
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  progress,
  onUpdateSettings,
  onReplayOnboarding,
  onResetProgress,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const toggle = (
    key: keyof Pick<AppSettings, 'pianoAudioEnabled' | 'sfxEnabled' | 'reducedMotion' | 'showPianoLabels'>
  ) => {
    onUpdateSettings({
      ...settings,
      [key]: !settings[key],
    });
  };

  const volumePct = Math.round((settings.masterVolume ?? 0.85) * 100);
  const currentTheme: ThemePreference = settings.theme ?? 'dark';

  const themeOptions: {
    id: ThemePreference;
    label: string;
    detail: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'light',
      label: 'Light',
      detail: 'Soft daylight paper',
      icon: <Sun className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'dark',
      label: 'Dark',
      detail: 'Deep navy studio',
      icon: <Moon className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'system',
      label: 'System',
      detail: 'Match device',
      icon: <Monitor className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-7">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Customize appearance, piano finishes, grand piano audio, daily targets, and saved progress.
        </p>
      </div>

      {/* Section 1: Appearance */}
      <section aria-labelledby="settings-appearance-heading" className="space-y-2.5">
        <h2
          id="settings-appearance-heading"
          className="px-1 font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          Appearance
        </h2>
        <div className="theme-surface rounded-2xl border divide-y divide-[var(--border-hairline)]">
          <div className="p-5 space-y-3">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--text-primary)]">Theme</p>
              <p className="text-xs text-[var(--text-muted)]">
                Switch between Light, Dark, or automatically match your device appearance.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Color theme">
              {themeOptions.map((opt) => {
                const active = currentTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdateSettings({ ...settings, theme: opt.id })}
                    className={`tactile-btn rounded-xl border p-3 min-h-[58px] text-left transition-colors flex flex-col justify-between gap-1.5 ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {opt.icon}
                      <span
                        className={`h-2 w-2 rounded-full ${
                          active ? 'bg-[var(--accent-primary)]' : 'bg-transparent'
                        }`}
                        aria-hidden="true"
                      />
                    </div>
                    <div>
                      <span className="block font-display text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        {opt.label}
                      </span>
                      <span className="block text-[11px] text-[var(--text-muted)]">
                        {opt.detail}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 space-y-3">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Piano Keybed Finish
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Unlock additional piano styles by completing units, reaching mastery, or building streaks.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Piano keybed theme">
              {PIANO_THEMES.map((pt) => {
                const unlocked = isPianoThemeUnlocked(pt.id, progress);
                const active = (settings.pianoTheme ?? 'classic_slate') === pt.id;
                const swatch = PIANO_SWATCH[pt.id];
                return (
                  <button
                    key={pt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={!unlocked}
                    onClick={() => {
                      if (unlocked) {
                        onUpdateSettings({ ...settings, pianoTheme: pt.id });
                      }
                    }}
                    className={`tactile-btn rounded-xl border p-3 min-h-[64px] text-left transition-colors flex items-start gap-3 ${
                      !unlocked
                        ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/65 opacity-70 cursor-not-allowed'
                        : active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15"
                      style={{ backgroundColor: swatch.frame }}
                      aria-hidden="true"
                    >
                      <span
                        className="h-3 w-3 rounded-sm"
                        style={{ backgroundColor: swatch.key }}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                          {pt.name}
                        </span>
                        {!unlocked && (
                          <Lock className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                        {unlocked ? pt.description : pt.unlockRequirement}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <SettingToggleRow
            title="Reduced motion"
            description="Disable interface animations and transitions across all screens."
            checked={settings.reducedMotion}
            onToggle={() => toggle('reducedMotion')}
          />
        </div>
      </section>

      {/* Section 2: Audio & Keyboard */}
      <section aria-labelledby="settings-audio-heading" className="space-y-2.5">
        <h2
          id="settings-audio-heading"
          className="px-1 font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          Audio & Keyboard
        </h2>
        <div className="theme-surface rounded-2xl border divide-y divide-[var(--border-hairline)]">
          <SettingToggleRow
            title="Grand piano audio"
            description="Play acoustic grand piano samples when tapping keys, staves, and examples."
            checked={settings.pianoAudioEnabled}
            onToggle={() => toggle('pianoAudioEnabled')}
          />

          <SettingToggleRow
            title="Sound effects"
            description="Soft chimes for right answers, gentle cues for misses, and level-up flourishes."
            checked={settings.sfxEnabled}
            onToggle={() => toggle('sfxEnabled')}
          />

          <div className="p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Master audio volume
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Balance grand piano playback, metronome clicks, and chimes.
                </p>
              </div>
              <span className="font-mono-num text-xs font-bold text-[var(--accent-primary)]">
                {volumePct}%
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={100}
              value={volumePct}
              aria-label="Master audio volume"
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  masterVolume: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-[var(--accent-primary)] cursor-pointer"
            />
          </div>

          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Test grand piano output
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Play a Cmaj7 acoustic grand piano chord to verify speaker output.
              </p>
            </div>
            <button
              type="button"
              onClick={() => audioEngine.playChord([60, 64, 67, 71], 1.4, 45)}
              className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
            >
              <Volume2 className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Play test chord</span>
            </button>
          </div>

          <SettingToggleRow
            title="Show piano note labels"
            description="Display letter names on concept diagrams and the practice keyboard by default."
            checked={settings.showPianoLabels}
            onToggle={() => toggle('showPianoLabels')}
          />
        </div>
      </section>

      {/* Section 3: Learning & Local Data */}
      <section aria-labelledby="settings-learning-heading" className="space-y-2.5">
        <h2
          id="settings-learning-heading"
          className="px-1 font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          Learning & Data
        </h2>
        <div className="theme-surface rounded-2xl border divide-y divide-[var(--border-hairline)]">
          <div className="p-5 space-y-3">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Daily XP Goal
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Choose how much daily practice fills your target bar.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {([20, 50, 100] as const).map((goal) => {
                const active = settings.dailyGoalXp === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, dailyGoalXp: goal })}
                    className={`tactile-btn rounded-xl border py-2.5 px-3 min-h-[52px] text-center transition-colors ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span className="font-mono-num text-sm font-bold">{goal} XP</span>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      {goal === 20 ? 'Casual' : goal === 50 ? 'Steady' : 'Focused'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Curriculum & Local Storage
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Your progress and theme preferences are stored locally in this browser with no account required.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onReplayOnboarding}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Change starting level</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[var(--semantic-danger)]/40 bg-[var(--semantic-danger-soft)] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[var(--semantic-danger)] hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset local progress</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetProgress();
                      setConfirmReset(false);
                    }}
                    className="tactile-btn rounded-xl bg-[var(--semantic-danger)] px-4 py-2.5 min-h-[44px] text-xs font-bold text-white"
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="tactile-btn rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2.5 min-h-[44px] text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
