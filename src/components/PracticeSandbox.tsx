import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Heart,
  Keyboard,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  CHORD_DEFINITIONS,
  ROOT_OPTIONS,
  SCALE_DEFINITIONS,
  detectChordName,
  midiToNoteName,
  midiToPitchClass,
} from '../lib/musicTheory';
import { audioEngine } from '../lib/audioEngine';
import { getAllExercisesMap } from '../data/curriculum';
import { AppSettings, LearnerProgress, StaffNoteSpec } from '../types/theory';
import { InteractivePiano } from './InteractivePiano';
import { MusicStaffSVG } from './MusicStaffSVG';
import { CircleOfFifthsSVG } from './CircleOfFifthsSVG';

interface PracticeSandboxProps {
  progress: LearnerProgress;
  settings: AppSettings;
  onStartRefillDrill: () => void;
  onClearMissedExercise: (exerciseId: string) => void;
}

type SandboxTab = 'review' | 'piano' | 'explorer';

export const PracticeSandbox: React.FC<PracticeSandboxProps> = ({
  progress,
  settings,
  onStartRefillDrill,
  onClearMissedExercise,
}) => {
  const [subTab, setSubTab] = useState<SandboxTab>('review');

  // Free-play piano state
  const [holdMode, setHoldMode] = useState(false);
  const [heldMidis, setHeldMidis] = useState<number[]>([]);
  const [lastPlayedMidi, setLastPlayedMidi] = useState<number | null>(null);
  const [showLabels, setShowLabels] = useState(settings.showPianoLabels);
  const [showShortcuts, setShowShortcuts] = useState(true);

  // Chord & Scale Explorer state
  const [explorerMode, setExplorerMode] = useState<'scale' | 'chord'>('chord');
  const [rootIndex, setRootIndex] = useState(0); // C
  const [selectedScaleId, setSelectedScaleId] = useState(SCALE_DEFINITIONS[0].id);
  const [selectedChordId, setSelectedChordId] = useState(CHORD_DEFINITIONS[0].id);

  const selectedRoot = ROOT_OPTIONS[rootIndex] ?? ROOT_OPTIONS[0];
  const selectedScale =
    SCALE_DEFINITIONS.find((s) => s.id === selectedScaleId) ?? SCALE_DEFINITIONS[0];
  const selectedChord =
    CHORD_DEFINITIONS.find((c) => c.id === selectedChordId) ?? CHORD_DEFINITIONS[0];

  const explorerMidis = useMemo(() => {
    const intervals = explorerMode === 'scale' ? selectedScale.intervals : selectedChord.intervals;
    return intervals.map((iv) => selectedRoot.midiBase + iv).filter((m) => m <= 72);
  }, [explorerMode, selectedScale, selectedChord, selectedRoot]);

  const explorerStaffNotes: StaffNoteSpec[] = useMemo(() => {
    return explorerMidis.map((m) => ({
      midi: m,
      duration: explorerMode === 'scale' ? 'quarter' : 'half',
      preferFlat: selectedRoot.preferFlat,
    }));
  }, [explorerMidis, explorerMode, selectedRoot]);

  const exerciseLookup = useMemo(() => getAllExercisesMap(), []);

  const detectedHeldChord = useMemo(() => detectChordName(heldMidis), [heldMidis]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF6EE]">
            Practice Studio
          </h1>
          <p className="mt-1 text-sm text-[#8FA3C4]">
            Drill missed concepts, play the two-octave electric piano, or explore chords and scales.
          </p>
        </div>

        {/* Sub-navigation segmented buttons */}
        <div
          className="inline-flex rounded-xl border border-[#FAF6EE]/10 bg-[#111B33] p-1 gap-1"
          role="tablist"
          aria-label="Practice studio tools"
        >
          {(
            [
              { id: 'review', label: 'Review Drills' },
              { id: 'piano', label: 'Free-Play Piano' },
              { id: 'explorer', label: 'Chord & Scale Explorer' },
            ] as { id: SandboxTab; label: string }[]
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 z-10 ${
                  active
                    ? 'text-[#082F49]'
                    : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sandbox-tab-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-[#22D3EE] -z-10"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={subTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >

      {/* TAB 1: REVIEW DRILLS */}
      {subTab === 'review' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-[#8FA3C4] font-mono-num">
                <span>Hearts: {progress.hearts}/5</span>
                <span aria-hidden="true">·</span>
                <span>{progress.missedExercises.length} queued items</span>
              </div>
              <h2 className="font-display text-xl font-bold text-[#FAF6EE]">
                Targeted Review & Heart Refill
              </h2>
              <p className="text-sm text-[#C5D1E4] max-w-xl">
                Run a quick 3-question review session drawn from missed exercises to sharpen weak spots and restore +2 hearts.
              </p>
            </div>

            <button
              type="button"
              onClick={onStartRefillDrill}
              className="tactile-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-5 py-3 text-sm font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              <span>Start 3-question drill</span>
            </button>
          </div>

          {/* Missed Concepts Queue */}
          <div className="rounded-2xl border border-[#FAF6EE]/10 bg-[#111B33] p-6">
            <h3 className="font-display text-base font-bold text-[#FAF6EE] mb-4">
              Missed Concepts Queue
            </h3>

            {progress.missedExercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#FAF6EE]/12 bg-[#0D162B] p-6 text-center space-y-2">
                <CheckCircle2 className="h-7 w-7 text-[#34D399] mx-auto" aria-hidden="true" />
                <p className="font-display text-sm font-semibold text-[#FAF6EE]">
                  Your review queue is clear
                </p>
                <p className="text-xs text-[#8FA3C4]">
                  Any question missed during a lesson or check-in quiz will automatically appear here for targeted practice.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#FAF6EE]/8">
                {progress.missedExercises.map((item) => {
                  const found = exerciseLookup[item.exerciseId];
                  if (!found) return null;
                  return (
                    <div
                      key={item.exerciseId}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-[#A78BFA]">
                          {item.conceptTag}
                        </p>
                        <p className="text-sm font-medium text-[#FAF6EE]">
                          {found.exercise.prompt}
                        </p>
                        <p className="text-xs text-[#8FA3C4]">{found.exercise.explanation}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onClearMissedExercise(item.exerciseId)}
                        aria-label={`Mark ${item.conceptTag} reviewed`}
                        className="rounded-lg p-2 text-[#8FA3C4] hover:bg-[#FAF6EE]/10 hover:text-[#FAF6EE] shrink-0"
                        title="Mark as reviewed"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FREE-PLAY PIANO */}
      {subTab === 'piano' && (
        <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#FAF6EE]">
                Two-Octave Electric Piano
              </h2>
              <p className="text-xs text-[#8FA3C4]">
                Tap keys directly or use your computer keyboard (Z–M lower octave, Q–I upper octave).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setHoldMode((v) => !v);
                  setHeldMidis([]);
                }}
                className={`tactile-btn rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  holdMode
                    ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                    : 'border-[#FAF6EE]/12 bg-[#0D162B] text-[#C5D1E4]'
                }`}
              >
                {holdMode ? 'Chord Hold: On' : 'Chord Hold: Off'}
              </button>

              <button
                type="button"
                onClick={() => setShowLabels((v) => !v)}
                className="tactile-btn rounded-lg border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-1.5 text-xs font-medium text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap"
              >
                {showLabels ? 'Hide note names' : 'Show note names'}
              </button>

              <button
                type="button"
                onClick={() => setShowShortcuts((v) => !v)}
                className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#FAF6EE]/12 bg-[#0D162B] px-3 py-1.5 text-xs font-medium text-[#C5D1E4] hover:text-[#FAF6EE] whitespace-nowrap"
              >
                <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{showShortcuts ? 'Hide keys' : 'Show keys'}</span>
              </button>
            </div>
          </div>

          <InteractivePiano
            showLabels={showLabels}
            showShortcuts={showShortcuts}
            enableKeyboardInput
            selectedMidis={holdMode ? heldMidis : []}
            onKeyPress={(key) => {
              setLastPlayedMidi(key.midi);
              if (holdMode) {
                setHeldMidis((prev) =>
                  prev.includes(key.midi)
                    ? prev.filter((m) => m !== key.midi)
                    : [...prev, key.midi].sort((a, b) => a - b)
                );
              }
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] px-4 py-3">
            <div className="text-sm text-[#C5D1E4]">
              {holdMode ? (
                <>
                  <span className="text-[#8FA3C4]">Held notes: </span>
                  <span className="font-mono-num font-semibold text-[#FAF6EE]">
                    {heldMidis.length > 0
                      ? heldMidis.map((m) => midiToNoteName(m)).join(' · ')
                      : 'Tap multiple keys to build a chord'}
                  </span>
                  {detectedHeldChord && (
                    <span className="ml-3 font-display font-semibold text-[#22D3EE]">
                      {detectedHeldChord}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="text-[#8FA3C4]">Last played: </span>
                  <span className="font-mono-num font-semibold text-[#FAF6EE]">
                    {lastPlayedMidi !== null ? midiToNoteName(lastPlayedMidi) : 'Ready to play'}
                  </span>
                </>
              )}
            </div>

            {holdMode && heldMidis.length > 0 && (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => audioEngine.playChord(heldMidis, 1.3, 35)}
                  className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-[#22D3EE] px-3 py-1.5 text-xs font-bold text-[#082F49]"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Play chord</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHeldMidis([])}
                  className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-[#FAF6EE]/12 bg-[#172544] px-3 py-1.5 text-xs font-medium text-[#C5D1E4]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CHORD & SCALE EXPLORER */}
      {subTab === 'explorer' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#FAF6EE]/12 bg-[#111B33] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-1">
                <button
                  type="button"
                  onClick={() => setExplorerMode('chord')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    explorerMode === 'chord'
                      ? 'bg-[#22D3EE] text-[#082F49]'
                      : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                  }`}
                >
                  Chords
                </button>
                <button
                  type="button"
                  onClick={() => setExplorerMode('scale')}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    explorerMode === 'scale'
                      ? 'bg-[#22D3EE] text-[#082F49]'
                      : 'text-[#C5D1E4] hover:text-[#FAF6EE]'
                  }`}
                >
                  Scales & Modes
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (explorerMode === 'chord') {
                    audioEngine.playChord(explorerMidis, 1.3, 45);
                  } else {
                    audioEngine.playSequence(explorerMidis, 280, 0.55);
                  }
                }}
                className="tactile-btn inline-flex items-center gap-2 rounded-xl bg-[#22D3EE] border-b-2 border-[#0891B2] px-4 py-2 text-xs font-bold text-[#082F49] hover:bg-[#38E2FB] whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{explorerMode === 'chord' ? 'Hear chord' : 'Hear scale'}</span>
              </button>
            </div>

            {/* Root selector */}
            <div>
              <p className="text-xs font-medium text-[#8FA3C4] mb-2">Root Note</p>
              <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
                {ROOT_OPTIONS.map((r, idx) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => setRootIndex(idx)}
                    className={`tactile-btn rounded-lg border py-2 px-1 text-xs font-semibold font-mono-num transition-colors ${
                      rootIndex === idx
                        ? 'border-[#22D3EE] bg-[#172544] text-[#22D3EE]'
                        : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                    }`}
                  >
                    {r.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Quality selector */}
            <div>
              <p className="text-xs font-medium text-[#8FA3C4] mb-2">
                {explorerMode === 'chord' ? 'Chord Quality' : 'Scale / Mode'}
              </p>
              <div className="flex flex-wrap gap-2">
                {explorerMode === 'chord'
                  ? CHORD_DEFINITIONS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedChordId(c.id);
                          const midis = c.intervals
                            .map((iv) => selectedRoot.midiBase + iv)
                            .filter((m) => m <= 72);
                          audioEngine.playChord(midis, 1.1, 40);
                        }}
                        className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          selectedChordId === c.id
                            ? 'border-[#22D3EE] bg-[#172544] text-[#FAF6EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))
                  : SCALE_DEFINITIONS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedScaleId(s.id);
                          const midis = s.intervals
                            .map((iv) => selectedRoot.midiBase + iv)
                            .filter((m) => m <= 72);
                          audioEngine.playSequence(midis, 240, 0.45);
                        }}
                        className={`tactile-btn rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          selectedScaleId === s.id
                            ? 'border-[#22D3EE] bg-[#172544] text-[#FAF6EE]'
                            : 'border-[#FAF6EE]/10 bg-[#0D162B] text-[#C5D1E4] hover:border-[#FAF6EE]/25'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
              </div>
            </div>

            {/* Live description */}
            <div className="rounded-xl border border-[#FAF6EE]/10 bg-[#0D162B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#FAF6EE]">
                  {selectedRoot.label.split(' ')[0]}{' '}
                  {explorerMode === 'chord' ? selectedChord.name : selectedScale.name}
                </h3>
                <p className="text-xs text-[#C5D1E4] mt-0.5">
                  {explorerMode === 'chord'
                    ? selectedChord.description
                    : `${selectedScale.description} Formula: ${selectedScale.formula}`}
                </p>
              </div>
              <p className="font-mono-num text-xs font-semibold text-[#22D3EE] shrink-0">
                {explorerMidis.map((m) => midiToPitchClass(m, selectedRoot.preferFlat)).join(' · ')}
              </p>
            </div>

            <InteractivePiano
              highlightedMidis={explorerMidis}
              showLabels={settings.showPianoLabels}
              compact
            />

            <MusicStaffSVG
              clef="treble"
              notes={explorerStaffNotes}
              showNoteNames
              onPlayNotes={() => {
                if (explorerMode === 'chord') {
                  audioEngine.playChord(explorerMidis, 1.3, 45);
                } else {
                  audioEngine.playSequence(explorerMidis, 280, 0.55);
                }
              }}
            />
          </div>

          <CircleOfFifthsSVG />
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
