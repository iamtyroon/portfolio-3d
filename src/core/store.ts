import { create } from 'zustand';
import defaultPortfolioConfig from '../config/portfolio.config';
import {
  CameraShot,
  HotspotId,
  PortfolioConfig,
  PortfolioConfigSchema,
  Vec3,
} from '../config/schema';
import type { WallpaperId } from '../cards/phone/phoneHome';
import { flattenSkills, initiallyCollapsed, isUntouchedStack } from './skillData';
import { soundEngine } from './soundEngine';

const DRAFT_STORAGE_KEY = 'portfolio_config_draft_v1';

/**
 * Poses, cameras and the throne fit each other, so a draft only keeps its own while the site's
 * defaults are the ones it was edited from. Otherwise his old pose would clip the new scene.
 */
const SCENE_KEYS = ['poses', 'hotspots', 'homeCamera', 'openingCinematic', 'character'] as const;
const pickScene = (config: PortfolioConfig) =>
  Object.fromEntries(SCENE_KEYS.map((key) => [key, config[key]])) as Pick<PortfolioConfig, (typeof SCENE_KEYS)[number]>;

/** Fingerprint of the default scene, stored with each draft. */
const SCENE_STAMP = (() => {
  let hash = 0;
  for (const ch of JSON.stringify(pickScene(defaultPortfolioConfig))) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) | 0;
  return hash;
})();

/** The config to show for a saved draft, or null if the draft is not valid. */
export function restoreDraft(raw: string): PortfolioConfig | null {
  const draft: unknown = JSON.parse(raw);
  const parsed = PortfolioConfigSchema.safeParse(draft);
  if (!parsed.success) return null;
  const isCurrent = (draft as { sceneStamp?: number }).sceneStamp === SCENE_STAMP;
  const scene = isCurrent ? {} : structuredClone(pickScene(defaultPortfolioConfig));
  // Questions from before the interview, recognised by a field only they had
  const isOldDialogue = (draft as { dialogue: object[] }).dialogue.some((entry) => Object.hasOwn(entry, 'shortTopic'));
  const dialogue = isOldDialogue ? structuredClone(defaultPortfolioConfig.dialogue) : parsed.data.dialogue;
  const config = { ...parsed.data, ...scene, dialogue };
  // A draft from before the skill graph: keep an edited tech stack, else show the new default one
  const isLegacy = !Object.hasOwn(draft as object, 'skills');
  if (!isLegacy || !isUntouchedStack(config.skills, defaultPortfolioConfig.skills)) return config;
  return { ...config, skills: structuredClone(defaultPortfolioConfig.skills) };
}

export const serializeDraft = (config: PortfolioConfig): string =>
  JSON.stringify({ ...config, sceneStamp: SCENE_STAMP });

function loadInitialConfig(): PortfolioConfig {
  if (typeof window === 'undefined') return defaultPortfolioConfig;
  try {
    // Drop drafts saved under any older key so stale content never loads.
    Object.keys(window.localStorage)
      .filter((k) => k.includes('portfolio_config_draft') && k !== DRAFT_STORAGE_KEY)
      .forEach((k) => window.localStorage.removeItem(k));
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const draft = restoreDraft(raw);
      if (draft) return draft;
    }
  } catch {
    // Fallback to default config
  }
  return defaultPortfolioConfig;
}

export type SkillsView = 'graph' | 'tree' | 'bars';

export interface PortfolioState {
  config: PortfolioConfig;
  isLoaded: boolean;
  loadProgress: number;
  webglLost: boolean;

  // Navigation & cinematic state
  introPlaying: boolean;
  activeHotspot: HotspotId | null;
  hoveredHotspot: HotspotId | null;
  transitionState: 'idle' | 'forward' | 'reverse';

  // Hand -> Projects 3D playing-card fan state
  activeProjectIndex: number;
  hoveredProjectIndex: number | null;
  /** The active project's card has flown out of the card orbit and its detail screen is up. */
  projectDetailOpen: boolean;
  /** Set by the scene once that card has finished flipping: the detail screen shows only then. */
  projectCardLanded: boolean;

  /** Hotspot 1: the question he is answering, null while the visitor picks one. */
  interviewQuestion: number | null;

  // Phone -> interactive screen lifted off the held 3D phone
  phoneOpen: boolean;
  phoneWallpaper: WallpaperId;

  // Journey -> the line of earlier selves behind him (index 0 is today)
  /** The way in is over: the figures can be explored. Set by the scene. */
  journeyReady: boolean;
  /** The figure the camera is on, with its card pinned. */
  journeyFocus: number | null;
  journeyHover: number | null;

  // Skills -> the graph on the floor round the throne
  /** 'drawn' as soon as the camera is steep enough, 'ready' once it rests overhead. Set by the scene. */
  skillsPhase: 'hidden' | 'drawn' | 'ready';
  skillsView: SkillsView;
  /** The branch the view is on. */
  skillFocus: string | null;
  /** The skill whose panel is open. */
  skillSelected: string | null;
  skillHover: string | null;
  skillsCollapsed: string[];
  /** Only light up what this project used. */
  skillProject: string | null;
  /** Index of the project the visitor leaves the graph for, until its card has opened. */
  skillExit: number | null;

  /** Where his head is on screen during the interview. Set by the scene. */
  headPoint: { x: number; y: number } | null;

  // Audio
  soundMuted: boolean;
  reducedMotion: boolean;

  // Live In-Scene Studio Editor (Dev-only, stripped in prod build)
  editorOpen: boolean;
  editorTab: 'content' | 'camera' | 'poses' | 'theme' | 'skills' | 'io';
  selectedBoneForGizmo: string;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';

  // Actions
  setLoadProgress: (progress: number, isLoaded?: boolean) => void;
  setWebglLost: (lost: boolean) => void;
  endIntro: () => void;
  selectHotspot: (id: HotspotId | null) => void;
  setHoveredHotspot: (id: HotspotId | null) => void;
  returnHome: () => void;

  // Project card fan actions
  setActiveProjectIndex: (index: number) => void;
  nextProject: () => void;
  prevProject: () => void;
  setHoveredProjectIndex: (index: number | null) => void;
  openProject: (index: number) => void;
  closeProject: () => void;
  setProjectCardLanded: (landed: boolean) => void;

  // Phone actions
  setPhoneOpen: (open: boolean) => void;
  setPhoneWallpaper: (id: WallpaperId) => void;

  /** Past the last question it goes back to the list. */
  askQuestion: (index: number | null) => void;

  // Journey actions
  setJourneyReady: (ready: boolean) => void;
  focusJourney: (index: number | null) => void;
  /** Moves the focus along the line: +1 is one entry further back in time. */
  stepJourney: (step: 1 | -1) => void;
  setJourneyHover: (index: number | null) => void;

  // Skill graph actions
  setSkillsPhase: (phase: PortfolioState['skillsPhase']) => void;
  setSkillsView: (view: SkillsView) => void;
  /** A click on a node: a group is focused, then folds and unfolds; a skill opens its panel. */
  activateSkill: (id: string) => void;
  setSkillHover: (id: string | null) => void;
  setSkillProject: (id: string | null) => void;
  /** One step back: closes the panel, then leaves the branch, then the view. False at the overview. */
  stepBackSkills: () => boolean;
  /** Leaves the graph for a project: the scene drops into Hotspot 3 and opens its card. */
  leaveForProject: (projectId: string) => void;
  /** The whole graph again, as it was at the start. A chosen project stays chosen. */
  resetSkills: () => void;

  // Accessibility toggles
  toggleSound: () => void;

  // Editor actions
  toggleEditor: () => void;
  setEditorTab: (tab: PortfolioState['editorTab']) => void;
  setSelectedBoneForGizmo: (boneKey: string) => void;
  updateConfig: (updater: (draft: PortfolioConfig) => PortfolioConfig) => void;
  resetConfigToDefault: () => void;
  saveConfigToDisk: () => Promise<void>;
  captureCurrentCameraToHotspot: (hotspotId: HotspotId | 'home', shot: CameraShot) => void;
  updatePoseBoneEuler: (poseId: string, boneKey: string, euler: Vec3) => void;
  updateHotspotSocketOffset: (hotspotId: HotspotId, offset: Vec3) => void;
}

/** The graph as every visit to Hotspot 5 starts and ends. */
const skillsAtRest = (config: PortfolioConfig) => ({
  skillsPhase: 'hidden' as const,
  skillsView: 'graph' as const,
  skillFocus: null,
  skillSelected: null,
  skillHover: null,
  skillProject: null,
  skillExit: null,
  skillsCollapsed: initiallyCollapsed(flattenSkills(config.skills)),
});

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const usePortfolioStore = create<PortfolioState>((set, get) => ({
  config: loadInitialConfig(),
  isLoaded: false,
  loadProgress: 12,
  webglLost: false,

  introPlaying:
    typeof window !== 'undefined'
      ? !prefersReducedMotion && !new URLSearchParams(window.location.search).has('autostart')
      : true,
  activeHotspot: null,
  hoveredHotspot: null,
  transitionState: 'idle',

  activeProjectIndex: 0,
  hoveredProjectIndex: null,
  projectDetailOpen: false,
  projectCardLanded: false,

  interviewQuestion: null,

  phoneOpen: false,
  phoneWallpaper: 'ember',

  journeyReady: false,
  journeyFocus: null,
  journeyHover: null,

  ...skillsAtRest(defaultPortfolioConfig),

  headPoint: null,

  soundMuted: true,
  reducedMotion: prefersReducedMotion,

  editorOpen: false,
  editorTab: 'content',
  selectedBoneForGizmo: 'head',
  saveStatus: 'idle',

  setLoadProgress: (progress, isLoaded = false) =>
    set({ loadProgress: Math.min(100, Math.max(0, progress)), isLoaded }),

  setWebglLost: (webglLost) => set({ webglLost }),

  endIntro: () => {
    if (get().introPlaying) {
      set({ introPlaying: false });
    }
  },

  selectHotspot: (id) => {
    const state = get();
    if (id === null) {
      state.returnHome();
      return;
    }
    // During the Journey he is away from his throne, and above the skill graph the camera is away from
    // him, so the other sections wait until both are back
    const isStaged = state.activeHotspot === 'shoes' || state.activeHotspot === 'rocks';
    if (isStaged && (id !== state.activeHotspot || state.transitionState === 'forward')) return;
    soundEngine.play('click', 0.5);
    soundEngine.play('whoosh', 0.45);
    if (id === 'hand') {
      setTimeout(() => soundEngine.play('fan', 0.5), 450);
    }

    set({
      introPlaying: false,
      activeHotspot: id,
      transitionState: 'forward',
      projectDetailOpen: false,
      phoneOpen: false,
      interviewQuestion: null,
      skillExit: null,
      ...(id === 'rocks' ? skillsAtRest(state.config) : {}),
    });
  },

  setHoveredHotspot: (hoveredHotspot) => set({ hoveredHotspot }),

  returnHome: () => {
    const state = get();
    if (state.activeHotspot === null) return;
    const isStaged = state.activeHotspot === 'shoes' || state.activeHotspot === 'rocks';
    if (isStaged && state.transitionState === 'reverse') return;
    soundEngine.play('whoosh', 0.38);
    set({
      introPlaying: false,
      transitionState: 'reverse',
      projectDetailOpen: false,
      phoneOpen: false,
      interviewQuestion: null,
      journeyReady: false,
      journeyFocus: null,
      journeyHover: null,
      // The lines retract from the view they are in; the rest is reset on the next visit
      skillsPhase: 'hidden',
      skillFocus: null,
      skillSelected: null,
      skillHover: null,
      skillProject: null,
      skillExit: null,
    });
  },

  askQuestion: (index) => {
    const isAsked = index !== null && index >= 0 && index < get().config.dialogue.length;
    soundEngine.play('whoosh', 0.4);
    if (isAsked) soundEngine.play('slam', 0.3);
    set({ interviewQuestion: isAsked ? index : null });
  },

  setActiveProjectIndex: (index) => {
    const count = get().config.projects.length;
    if (count === 0) return;
    const wrapped = ((index % count) + count) % count;
    soundEngine.play('click', 0.4);
    set({ activeProjectIndex: wrapped });
  },

  nextProject: () => {
    const { activeProjectIndex, config } = get();
    const count = config.projects.length;
    if (count === 0) return;
    soundEngine.play('fan', 0.35);
    set({ activeProjectIndex: (activeProjectIndex + 1) % count });
  },

  prevProject: () => {
    const { activeProjectIndex, config } = get();
    const count = config.projects.length;
    if (count === 0) return;
    soundEngine.play('fan', 0.35);
    set({ activeProjectIndex: (activeProjectIndex - 1 + count) % count });
  },

  setHoveredProjectIndex: (hoveredProjectIndex) => set({ hoveredProjectIndex }),

  openProject: (index) => {
    get().setActiveProjectIndex(index);
    soundEngine.play('fan', 0.45);
    set({ projectDetailOpen: true, hoveredProjectIndex: null });
  },

  closeProject: () => set({ projectDetailOpen: false }),

  setProjectCardLanded: (projectCardLanded) => set({ projectCardLanded }),

  setPhoneOpen: (phoneOpen) => {
    soundEngine.play('whoosh', 0.3);
    set({ phoneOpen });
  },

  setPhoneWallpaper: (phoneWallpaper) => set({ phoneWallpaper }),

  setJourneyReady: (journeyReady) => set({ journeyReady }),

  focusJourney: (journeyFocus) => {
    if (!get().journeyReady || journeyFocus === get().journeyFocus) return;
    soundEngine.play(journeyFocus === null ? 'whoosh' : 'click', 0.35);
    set({ journeyFocus });
  },

  stepJourney: (step) => {
    const { journeyFocus, config, focusJourney } = get();
    // From the wide view either direction starts with today
    const next = journeyFocus === null ? 0 : journeyFocus + step;
    focusJourney(Math.min(config.timeline.length - 1, Math.max(0, next)));
  },

  setJourneyHover: (journeyHover) => {
    if (journeyHover !== get().journeyHover) set({ journeyHover });
  },

  setSkillsPhase: (skillsPhase) => {
    if (skillsPhase === get().skillsPhase) return;
    if (skillsPhase === 'drawn') soundEngine.play('fan', 0.4);
    set({ skillsPhase });
  },

  setSkillsView: (skillsView) => {
    if (skillsView === get().skillsView) return;
    soundEngine.play('fan', 0.35);
    set({ skillsView, skillFocus: null, skillSelected: null, skillHover: null });
  },

  activateSkill: (id) => {
    const { config, skillsPhase, skillFocus, skillsCollapsed } = get();
    const skill = flattenSkills(config.skills).find((s) => s.id === id);
    if (!skill || skillsPhase === 'hidden') return;
    soundEngine.play('click', 0.4);
    // Whatever is opened has to be in sight
    const opened = skillsCollapsed.filter((c) => c === id || !skill.path.includes(c));
    if (!skill.isGroup) return set({ skillSelected: id, skillsCollapsed: opened });
    const isOpen = !opened.includes(id);
    const shouldFold = skillFocus === id && isOpen;
    set({
      skillFocus: id,
      skillSelected: null,
      skillsCollapsed: shouldFold ? [...opened, id] : opened.filter((c) => c !== id),
    });
  },

  setSkillHover: (skillHover) => {
    if (skillHover !== get().skillHover) set({ skillHover });
  },

  setSkillProject: (skillProject) => {
    soundEngine.play('click', 0.4);
    set({ skillProject });
  },

  stepBackSkills: () => {
    const { skillSelected, skillFocus, skillsView, setSkillsView } = get();
    if (skillSelected !== null) set({ skillSelected: null });
    else if (skillFocus !== null) set({ skillFocus: null });
    else if (skillsView !== 'graph') setSkillsView('graph');
    else return false;
    return true;
  },

  leaveForProject: (projectId) => {
    const { config, skillsPhase, skillExit } = get();
    const index = config.projects.findIndex((p) => p.id === projectId);
    if (index < 0 || skillsPhase !== 'ready' || skillExit !== null) return;
    soundEngine.play('whoosh', 0.45);
    set({ skillExit: index, skillsPhase: 'hidden', skillFocus: null, skillSelected: null, skillHover: null, skillProject: null });
  },

  resetSkills: () => {
    soundEngine.play('click', 0.4);
    set({
      skillFocus: null,
      skillSelected: null,
      skillsCollapsed: initiallyCollapsed(flattenSkills(get().config.skills)),
    });
  },

  toggleSound: () =>
    set((s) => {
      const nextMuted = !s.soundMuted;
      soundEngine.setMuted(nextMuted);
      if (!nextMuted) soundEngine.play('click', 0.5);
      return { soundMuted: nextMuted };
    }),

  toggleEditor: () => set((s) => ({ editorOpen: !s.editorOpen })),

  setEditorTab: (editorTab) => set({ editorTab }),

  setSelectedBoneForGizmo: (selectedBoneForGizmo) => set({ selectedBoneForGizmo }),

  updateConfig: (updater) =>
    set((state) => {
      const next = updater(structuredClone(state.config));
      try {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraft(next));
      } catch {
        // Ignore storage quota errors
      }
      return { config: next, saveStatus: 'idle' };
    }),

  resetConfigToDefault: () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
    set({ config: structuredClone(defaultPortfolioConfig), saveStatus: 'idle' });
  },

  saveConfigToDisk: async () => {
    set({ saveStatus: 'saving' });
    try {
      const res = await fetch('/__editor/save-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(get().config),
      });
      if (!res.ok) throw new Error('Failed to save');
      set({ saveStatus: 'saved' });
      setTimeout(() => {
        if (get().saveStatus === 'saved') set({ saveStatus: 'idle' });
      }, 2500);
    } catch {
      set({ saveStatus: 'error' });
    }
  },

  captureCurrentCameraToHotspot: (hotspotId, shot) => {
    get().updateConfig((draft) => {
      if (hotspotId === 'home') {
        draft.homeCamera = shot;
      } else {
        const hs = draft.hotspots.find((h) => h.id === hotspotId);
        if (hs) hs.cameraShot = shot;
      }
      return draft;
    });
  },

  updatePoseBoneEuler: (poseId, boneKey, euler) => {
    get().updateConfig((draft) => {
      if (!draft.poses[poseId]) draft.poses[poseId] = {};
      draft.poses[poseId][boneKey] = euler;
      return draft;
    });
  },

  updateHotspotSocketOffset: (hotspotId, offset) => {
    get().updateConfig((draft) => {
      const hs = draft.hotspots.find((h) => h.id === hotspotId);
      if (hs) hs.socketOffset = offset;
      return draft;
    });
  },
}));

if (typeof window !== 'undefined') {
  (window as unknown as { __portfolioStore?: typeof usePortfolioStore }).__portfolioStore =
    usePortfolioStore;
}
