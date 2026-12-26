import React, { useEffect, useState } from 'react';
import { Sliders, Volume2, VolumeX, RotateCcw, Compass } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { usePortfolioStore } from '../core/store';
import type { BlenderViewPreset } from '../scene/PortfolioCanvas';
import { ProjectDetailCard } from './HotspotCards';
import { HotspotIndex, HotspotMarkers } from './HotspotNav';
import { InterviewOverlay } from './InterviewOverlay';
import { JourneyOverlay } from './JourneyOverlay';
import { PhoneOS } from './phone/PhoneOS';
import { SkillsOverlay } from './skills/SkillsOverlay';

const LABEL = 'font-sans text-xs font-semibold uppercase tracking-wide [font-stretch:75%]';
const FAST = 'transition-colors duration-100';

export const StageOverlay: React.FC = () => {
  const {
    config,
    introPlaying,
    activeHotspot,
    transitionState,
    projectDetailOpen,
    projectCardLanded,
    phoneOpen,
    interviewQuestion,
    askQuestion,
    setPhoneOpen,
    soundMuted,
    editorOpen,
    selectHotspot,
    returnHome,
    toggleSound,
    toggleEditor,
    nextProject,
    prevProject,
    journeyReady,
    stepJourney,
    skillsPhase,
  } = usePortfolioStore(
    // Only what is used here: the scene writes to the store while the interview runs
    useShallow((s) => ({
      config: s.config,
      introPlaying: s.introPlaying,
      activeHotspot: s.activeHotspot,
      transitionState: s.transitionState,
      projectDetailOpen: s.projectDetailOpen,
      projectCardLanded: s.projectCardLanded,
      phoneOpen: s.phoneOpen,
      interviewQuestion: s.interviewQuestion,
      askQuestion: s.askQuestion,
      setPhoneOpen: s.setPhoneOpen,
      soundMuted: s.soundMuted,
      editorOpen: s.editorOpen,
      selectHotspot: s.selectHotspot,
      returnHome: s.returnHome,
      toggleSound: s.toggleSound,
      toggleEditor: s.toggleEditor,
      nextProject: s.nextProject,
      prevProject: s.prevProject,
      journeyReady: s.journeyReady,
      stepJourney: s.stepJourney,
      skillsPhase: s.skillsPhase,
    }))
  );

  const [cardVisible, setCardVisible] = useState(false);
  const [activePreset, setActivePreset] = useState<BlenderViewPreset>('home');

  // UI accent colours follow config.theme (index.css holds the defaults)
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--color-accent', config.theme.accentColor);
    root.setProperty('--color-accent-2', config.theme.secondaryAccent);
  }, [config.theme.accentColor, config.theme.secondaryAccent]);

  const triggerBlenderPreset = (preset: BlenderViewPreset) => {
    setActivePreset(preset === 'reset' ? 'home' : preset);
    window.__portfolioSceneBridge?.setBlenderViewPreset(preset);
  };

  const goHome = () => {
    setActivePreset('home');
    returnHome();
  };

  // Sync card visibility with the hotspot sequence
  useEffect(() => {
    if (!activeHotspot || transitionState === 'reverse') {
      setCardVisible(false);
      return;
    }
    const hs = config.hotspots.find((h) => h.id === activeHotspot);
    const delayMs = usePortfolioStore.getState().reducedMotion
      ? 60
      : Math.round((hs?.timing.cardStartTime ?? 1.75) * 1000 * 0.62);
    const timer = window.setTimeout(() => setCardVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [activeHotspot, transitionState, config.hotspots]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        const st = usePortfolioStore.getState();
        if (st.projectDetailOpen) {
          st.closeProject();
          return;
        }
        if (st.phoneOpen) {
          st.setPhoneOpen(false);
          return;
        }
        if (st.interviewQuestion !== null) {
          st.askQuestion(null);
          return;
        }
        if (st.journeyFocus !== null) {
          st.focusJourney(null);
          return;
        }
        if (st.activeHotspot === 'rocks' && st.skillsPhase === 'ready' && st.stepBackSkills()) return;
        setActivePreset('home');
        returnHome();
        return;
      }

      if (e.key === '1') selectHotspot('glasses');
      else if (e.key === '2') selectHotspot('phone');
      else if (e.key === '3') selectHotspot('hand');
      else if (e.key === '4') selectHotspot('shoes');
      else if (e.key === '5') selectHotspot('rocks');
      else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleSound();
      } else if (import.meta.env.DEV && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleEditor();
      } else if (activeHotspot === 'hand') {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          nextProject();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          prevProject();
        }
      } else if (activeHotspot === 'shoes') {
        // The past is on the left
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          stepJourney(1);
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          stepJourney(-1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeHotspot, returnHome, selectHotspot, toggleSound, toggleEditor, nextProject, prevProject, stepJourney]);

  const activeHotspotConfig = config.hotspots.find((h) => h.id === activeHotspot);

  // The Journey and the rise to the skill graph are filmed without any interface: it fades out, and
  // comes back once he sits in front of the camera again
  const isJourney = activeHotspot === 'shoes';
  const isSkills = activeHotspot === 'rocks';
  const isStaged = isJourney || isSkills;
  const canLeave = isJourney ? journeyReady : isSkills ? skillsPhase === 'ready' : true;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-10 overflow-hidden select-none"
      data-state={introPlaying ? 'cinematic' : activeHotspot ? `hotspot-${activeHotspot}` : 'home'}
    >
      {/* Edge vignette */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 46%, transparent 62%, rgba(28, 22, 24, 0.16) 100%)',
        }}
      />

      {/* 2. Header: return home + dev camera controls */}
      <header className="fixed top-4 left-5 right-5 flex items-start justify-end gap-4 pointer-events-none z-40">
        <div className="flex items-center gap-2 pointer-events-auto">
          {/* Dev-only camera presets, shown with the editor */}
          {editorOpen && (
            <div
              aria-label="Camera presets"
              className="relative p5-hud-drop bg-surface text-paper border-2 border-ink px-3 py-1.5 p5-tag-slash flex items-center gap-1.5"
            >
              <div className="flex items-center gap-1 pr-2 border-r border-zinc-700">
                <Compass className="w-4 h-4 text-accent mr-0.5" />
                {(
                  [
                    { id: 'right', label: 'X', title: 'Side view' },
                    { id: 'top', label: 'Y', title: 'Top view' },
                    { id: 'front', label: 'Z', title: 'Front view' },
                  ] as const
                ).map((axis) => (
                  <button
                    key={axis.id}
                    type="button"
                    onClick={() => triggerBlenderPreset(axis.id)}
                    title={axis.title}
                    className={`w-6 h-6 font-sans text-xs font-semibold [font-stretch:75%] flex items-center justify-center border border-ink cursor-pointer ${FAST} ${
                      activePreset === axis.id ? 'bg-accent text-paper' : 'bg-paper text-ink hover:bg-accent-2'
                    }`}
                  >
                    {axis.label}
                  </button>
                ))}
              </div>

              {(
                [
                  { id: 'iso', label: 'Iso' },
                  { id: 'back', label: 'Back' },
                  { id: 'reset', label: 'Reset' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => triggerBlenderPreset(p.id)}
                  className={`p5-jagged-btn px-2.5 py-0.5 cursor-pointer whitespace-nowrap ${LABEL} ${
                    activePreset === p.id ? 'bg-accent text-paper' : 'bg-surface text-zinc-200 hover:bg-paper hover:text-ink'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {activeHotspot && canLeave && (
            <button
              type="button"
              onClick={phoneOpen ? () => setPhoneOpen(false) : interviewQuestion !== null ? () => askQuestion(null) : goHome}
              className={`p5-jagged-btn p5-hud-drop px-3.5 py-2 text-ink bg-paper hover:bg-accent hover:text-paper border-2 border-ink inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${LABEL}`}
            >
              <RotateCcw className="w-4 h-4" />
              {phoneOpen ? 'Put phone back' : interviewQuestion !== null ? 'Questions [Esc]' : 'Home [Esc]'}
            </button>
          )}
        </div>
      </header>

      {/* 3. Home view: his name and the sections beside him, and the names of the spots on his body */}
      {activeHotspot === null && !introPlaying && !editorOpen && <HotspotIndex />}
      {activeHotspot === null && !introPlaying && <HotspotMarkers />}

      {/* 4. Active hotspot content */}
      {activeHotspotConfig && cardVisible && (
        <>
          {activeHotspot === 'glasses' && (
            <main className="fixed inset-0 z-30 pointer-events-none">
              <InterviewOverlay />
            </main>
          )}
          {activeHotspot === 'phone' && (
            <main className="fixed inset-0 z-30 pointer-events-none">
              <PhoneOS />
            </main>
          )}
          {activeHotspot === 'hand' && projectDetailOpen && projectCardLanded && (
            <main className="fixed inset-0 z-30 pointer-events-none">
              <ProjectDetailCard />
            </main>
          )}
        </>
      )}

      {isJourney && journeyReady && <JourneyOverlay />}
      {isSkills && <SkillsOverlay />}

      {/* 5. Bottom dock: sound + dev editor */}
      {activeHotspot !== 'phone' && activeHotspot !== 'glasses' && (
        <div
          inert={isStaged}
          className={`fixed bottom-4 z-30 pointer-events-auto transition-[left,opacity] duration-[400ms] -translate-x-1/2 ${
            isStaged ? 'opacity-0' : ''
          } ${
            editorOpen ? 'left-[62%]' : 'left-1/2'
          }`}
        >
          <div className="relative p5-hud-drop">
            <div aria-hidden="true" className="absolute -inset-1 bg-accent p5-jagged-outer" />
            <div className="relative bg-surface text-paper border-2 border-paper p5-jagged-inner px-4 py-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundMuted ? 'Unmute audio' : 'Mute audio'}
                className={`p5-jagged-btn px-2.5 py-1.5 text-zinc-200 bg-surface hover:bg-paper hover:text-ink border border-zinc-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${LABEL}`}
              >
                {soundMuted ? (
                  <VolumeX className="w-4 h-4 text-zinc-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-accent-2" />
                )}
                <span>{soundMuted ? 'Muted [M]' : 'Sound [M]'}</span>
              </button>

              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={toggleEditor}
                  aria-label="Toggle editor"
                  className={`p5-jagged-btn px-3 py-1.5 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${LABEL} ${
                    editorOpen
                      ? 'bg-accent-2 text-ink border-paper'
                      : 'bg-surface text-accent-2 border-zinc-700 hover:bg-zinc-800'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                  <span>Editor [E]</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
