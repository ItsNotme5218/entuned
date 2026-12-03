import React, { useState } from 'react';
import { RotateCcw, Trash2, Volume2 } from 'lucide-react';
import { audioEngine } from '../lib/audioEngine';
import { AppSettings } from '../types/theory';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onReplayOnboarding: () => void;
  onResetProgress: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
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

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#8FA3C4]">
          Configure audio synthesis, master volume, keyboard hints, motion, and your daily XP target.
        </p>
      </div>

      {/* Audio & Display Controls */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] divide-y divide-[#FAF6EE]/8">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-[#FAF6EE]">
              Electric piano audio
            </p>
            <p className="text-xs text-[#8FA3C4]">
              Play synthesized electric piano pitches when tapping keys, staves, and examples.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.pianoAudioEnabled}
            onClick={() => toggle('pianoAudioEnabled')}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-lg border transition-colors ${
              settings.pianoAudioEnabled
                ? 'border-[#22D3EE] bg-[#22D3EE]'
                : 'border-[#FAF6EE]/20 bg-[#0A1120]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-md transition-transform ${
                settings.pianoAudioEnabled
                  ? 'translate-x-7 bg-[#082F49]'
                  : 'translate-x-1 bg-[#8FA3C4]'
              }`}
            />
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-[#FAF6EE]">
              Sound effects
            </p>
            <p className="text-xs text-[#8FA3C4]">
              Soft chimes for right answers, low cues for misses, and level-up flourishes.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sfxEnabled}
            onClick={() => toggle('sfxEnabled')}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-lg border transition-colors ${
              settings.sfxEnabled
                ? 'border-[#22D3EE] bg-[#22D3EE]'
                : 'border-[#FAF6EE]/20 bg-[#0A1120]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-md transition-transform ${
                settings.sfxEnabled
                  ? 'translate-x-7 bg-[#082F49]'
                  : 'translate-x-1 bg-[#8FA3C4]'
              }`}
            />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-display text-sm font-semibold text-[#FAF6EE]">Master audio volume</p>
              <p className="text-xs text-[#8FA3C4]">
                Keep electric piano, metronome, and feedback chimes balanced.
              </p>
            </div>
            <span className="font-mono-num text-xs font-bold text-[#22D3EE]">{volumePct}%</span>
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
            className="w-full accent-[#22D3EE] cursor-pointer"
          />
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-[#FAF6EE]">
              Show piano note labels
            </p>
            <p className="text-xs text-[#8FA3C4]">
              Display letter names on concept diagrams and the practice keyboard by default.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.showPianoLabels}
            onClick={() => toggle('showPianoLabels')}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-lg border transition-colors ${
              settings.showPianoLabels
                ? 'border-[#22D3EE] bg-[#22D3EE]'
                : 'border-[#FAF6EE]/20 bg-[#0A1120]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-md transition-transform ${
                settings.showPianoLabels
                  ? 'translate-x-7 bg-[#082F49]'
                  : 'translate-x-1 bg-[#8FA3C4]'
              }`}
            />
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-[#FAF6EE]">
              Reduced motion
            </p>
            <p className="text-xs text-[#8FA3C4]">
              Disable interface animations and transitions across all screens.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reducedMotion}
            onClick={() => toggle('reducedMotion')}
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-lg border transition-colors ${
              settings.reducedMotion
                ? 'border-[#22D3EE] bg-[#22D3EE]'
                : 'border-[#FAF6EE]/20 bg-[#0A1120]'
            }`}
          >
            <span
              className={`inline-block h-6 w-6 transform rounded-md transition-transform ${
                settings.reducedMotion
                  ? 'translate-x-7 bg-[#082F49]'
                  : 'translate-x-1 bg-[#8FA3C4]'
              }`}
            />
          </button>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-sm font-semibold text-[#FAF6EE]">Test audio output</p>
            <p className="text-xs text-[#8FA3C4]">
              Hear a sample Cmaj7 electric piano chord to verify browser sound.
            </p>
          </div>
          <button
            type="button"
            onClick={() => audioEngine.playChord([60, 64, 67, 71], 1.2, 45)}
            className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#FAF6EE] hover:border-[#22D3EE]/50"
          >
            <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
            <span>Play test chord</span>
          </button>
        </div>
      </div>

      {/* Daily Goal */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-5 space-y-3">
        <div>
          <p className="font-display text-sm font-semibold text-[#FAF6EE]">Daily XP Goal</p>
          <p className="text-xs text-[#8FA3C4]">Choose how much practice fills your daily bar.</p>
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
                    ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                    : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                }`}
              >
                <span className="font-mono-num text-sm font-bold">{goal} XP</span>
                <span className="block text-[11px] text-[#8FA3C4]">
                  {goal === 20 ? 'Casual' : goal === 50 ? 'Steady' : 'Focused'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Local Data & Onboarding */}
      <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-5 space-y-4">
        <p className="font-display text-sm font-semibold text-[#FAF6EE]">
          Curriculum & Local Data
        </p>
        <p className="text-xs text-[#8FA3C4]">
          Progress is saved locally in your browser without requiring an account.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onReplayOnboarding}
            className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FAF6EE]/12 bg-[#172544] px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#FAF6EE] hover:border-[#22D3EE]/50"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
            <span>Change starting level</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="tactile-btn inline-flex items-center gap-2 rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#FB7185] hover:bg-[#FB7185]/20"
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
                className="tactile-btn rounded-xl bg-[#FB7185] px-4 py-2.5 min-h-[44px] text-xs font-bold text-[#4C0519]"
              >
                Confirm reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="tactile-btn rounded-xl border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-2.5 min-h-[44px] text-xs font-medium text-[#C5D1E4]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
