import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { ProjectItem } from '../../config/schema';
import { flattenSkills, isFoldedAway, laidOutSkills, linkedProjects, usesSkill, withAncestors } from '../../core/skillData';
import { boundsOf, radialLayout, ROOT_RADIUS, treeLayout, type Box, type PlacedSkill } from '../../core/skillLayout';
import { fitView, skillMap, type MapView, type Viewport } from '../../core/skillMap';
import { usePortfolioStore, type SkillsView } from '../../core/store';
import { SkillBars } from './SkillBars';
import { SkillGraph } from './SkillGraph';
import { SkillPanel } from './SkillPanel';
import { FAST, FOCUS, LABEL, Rating, ratingText } from './SkillParts';
import { useMapSteering } from './useMapSteering';

const VIEWS: { id: SkillsView; label: string }[] = [
  { id: 'graph', label: 'Graph' },
  { id: 'tree', label: 'Tree' },
  { id: 'bars', label: 'Bars' },
];

const MARGIN = 24;
/** Room for the open panel. */
const PANEL = 336;
/** On a screen closer to square than this the controls would cover the graph, so it moves up to clear them. */
const WIDE = 1.2;
const CONTROLS = 130;
const CLOSEST_BRANCH = 1.75;
const CLOSEST_OVERVIEW = 1.1;

const throneBox: Box = { left: -ROOT_RADIUS, right: ROOT_RADIUS, top: -ROOT_RADIUS, bottom: ROOT_RADIUS };

/** Where the lens should look for what is chosen. `nodes` are the ones in sight. */
function viewFor(nodes: PlacedSkill[], view: SkillsView, focus: string | null, hasPanel: boolean, viewport: Viewport): MapView {
  const insets: Box = {
    left: MARGIN,
    top: MARGIN,
    right: MARGIN + (hasPanel ? PANEL : 0),
    bottom: MARGIN + (viewport.width < viewport.height * WIDE ? CONTROLS : 0),
  };
  // Beside the bars the throne keeps the left of the screen to itself
  if (view === 'bars') return fitView(throneBox, viewport, { ...insets, right: viewport.width * 0.56 }, 0.95);
  if (!nodes.length) return fitView(throneBox, viewport, insets, 1);

  const branch = nodes.filter((n) => focus && n.path.includes(focus));
  // A folded branch is only one hexagon: the whole graph says more
  if (branch.length > 1) {
    const parent = nodes.filter((n) => n.id === branch[0].parentId);
    const room = { left: insets.left + 60, right: insets.right + 60, top: insets.top + 46, bottom: insets.bottom + 46 };
    return fitView(boundsOf([...branch, ...parent]), viewport, room, CLOSEST_BRANCH);
  }
  const box = boundsOf(nodes);
  if (view === 'tree') return fitView({ ...box, left: -ROOT_RADIUS }, viewport, insets, CLOSEST_OVERVIEW);
  // The throne stays in the middle, whatever shape the graph has
  const w = Math.max(-box.left, box.right, ROOT_RADIUS);
  const h = Math.max(-box.top, box.bottom, ROOT_RADIUS);
  return fitView({ left: -w, right: w, top: -h, bottom: h }, viewport, insets, CLOSEST_OVERVIEW);
}

function useViewport(): Viewport {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    const onResize = () => setViewport(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return viewport;
}

/** Bottom left: which project to light up, which view, and the zoom. */
function SkillControls({ projects }: { projects: ProjectItem[] }) {
  const view = usePortfolioStore((s) => s.skillsView);
  const project = usePortfolioStore((s) => s.skillProject);
  const setSkillsView = usePortfolioStore((s) => s.setSkillsView);
  const setSkillProject = usePortfolioStore((s) => s.setSkillProject);
  const filters = [{ id: null, title: 'All projects' }, ...projects];
  const zooms = [
    { name: 'Zoom out', factor: 0.75, Icon: Minus },
    { name: 'Zoom in', factor: 1.33, Icon: Plus },
  ];

  return (
    <div className="skill-controls fixed left-6 bottom-6 flex flex-col items-start gap-4 pointer-events-auto">
      {projects.length > 0 && (
        <div role="group" aria-label="Show what one project used" className="flex flex-col items-start gap-1 max-h-[40vh] overflow-y-auto">
          <span className="font-sans text-sm font-semibold text-ink">Used in</span>
          {filters.map(({ id, title }) => (
            <button
              key={id ?? 'all'}
              type="button"
              aria-pressed={project === id}
              onClick={() => setSkillProject(id)}
              className={`p5-tag-slash px-3.5 py-1.5 cursor-pointer ${LABEL} ${FAST} ${FOCUS} ${
                project === id ? 'bg-accent text-paper' : 'bg-paper/80 text-ink hover:bg-ink hover:text-paper'
              }`}
            >
              {title}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <div role="group" aria-label="View" className="p5-hud-drop">
          <div className="flex bg-surface border-2 border-paper p5-jagged-inner px-2 py-1.5">
            {VIEWS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setSkillsView(id)}
                className={`p5-tag-slash px-3.5 py-1.5 cursor-pointer ${LABEL} ${FAST} ${FOCUS} ${view === id ? 'bg-paper text-ink' : 'text-zinc-300 hover:text-paper'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {view !== 'bars' && (
          <div role="group" aria-label="Zoom" className="flex">
            {zooms.map(({ name, factor, Icon }) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                onClick={() => skillMap.zoomBy(factor)}
                className={`p-2.5 text-ink hover:bg-ink hover:text-paper cursor-pointer ${FAST} ${FOCUS}`}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Keeps the tooltip at its node, on the side away from the throne so the lit path stays in sight. */
function placeTooltip(tip: HTMLElement, node: PlacedSkill, { x, y, zoom }: MapView, width: number, height: number) {
  const atX = width / 2 + (node.x - x) * zoom;
  const atY = height / 2 + (node.y - y) * zoom;
  const labelHeight = (side: 'top' | 'bottom') => (node.side === side ? node.lines.length * 17 * zoom : 0);
  const above = atY - node.size * zoom - labelHeight('top') - 12 - tip.offsetHeight;
  const below = atY + node.size * zoom + labelHeight('bottom') + 12;
  const left = Math.min(width - tip.offsetWidth - 12, Math.max(12, atX - tip.offsetWidth / 2));
  const isAbove = node.y < 0 ? above > 12 : below + tip.offsetHeight > height - 12;
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(isAbove ? above : below)}px)`;
}

/** Below this zoom not every name fits, so only the highlighted ones show. */
const FAR = 0.55;

/**
 * Hotspot 5: the skill graph on the floor round the throne, and everything to steer it. All three
 * views read the same config; this component decides where the scene's lens looks (see SkillMap).
 */
export function SkillsOverlay() {
  const config = usePortfolioStore((s) => s.config);
  const phase = usePortfolioStore((s) => s.skillsPhase);
  const view = usePortfolioStore((s) => s.skillsView);
  const focus = usePortfolioStore((s) => s.skillFocus);
  const selected = usePortfolioStore((s) => s.skillSelected);
  const hover = usePortfolioStore((s) => s.skillHover);
  const project = usePortfolioStore((s) => s.skillProject);
  const collapsed = usePortfolioStore((s) => s.skillsCollapsed);
  const reducedMotion = usePortfolioStore((s) => s.reducedMotion);
  const resetSkills = usePortfolioStore((s) => s.resetSkills);
  const stepBackSkills = usePortfolioStore((s) => s.stepBackSkills);

  const skills = useMemo(() => flattenSkills(config.skills), [config.skills]);
  const projects = useMemo(() => linkedProjects(config), [config]);
  const layout = useMemo(() => {
    const placed = laidOutSkills(skills, collapsed);
    return view === 'tree' ? treeLayout(placed) : radialLayout(placed);
  }, [skills, collapsed, view]);
  const used = useMemo(() => (project ? withAncestors(skills.filter((s) => usesSkill(s, project))) : null), [skills, project]);

  const viewport = useViewport();
  const isReady = phase === 'ready';
  const isShown = phase !== 'hidden';
  const canSteer = isReady && view !== 'bars';
  const surface = useRef<HTMLDivElement>(null);
  const isDragging = useMapSteering(surface, canSteer);

  const hasPanel = selected !== null;
  const goal = useMemo(
    () => viewFor(layout.nodes.filter((n) => !isFoldedAway(n, collapsed)), view, focus, hasPanel, viewport),
    [layout, collapsed, view, focus, hasPanel, viewport]
  );
  useEffect(() => {
    // On the way out the lens leaves from wherever it is
    if (usePortfolioStore.getState().transitionState === 'reverse') return;
    if (isShown && !reducedMotion) skillMap.travelTo(goal);
    else skillMap.jumpTo(goal);
  }, [goal, isShown, reducedMotion]);

  useEffect(() => {
    skillMap.limits = boundsOf(layout.nodes);
  }, [layout]);

  const reset = () => {
    resetSkills();
    // Dragging and zooming leave the store as it is, so nothing else would bring the view back
    if (!focus && !selected) skillMap.travelTo(goal);
  };

  const watched = layout.nodes.find((n) => n.id === (hover ?? selected ?? focus));
  useEffect(() => {
    skillMap.gaze = isReady && view !== 'bars' && watched ? { x: watched.x, y: watched.y } : null;
    return () => {
      skillMap.gaze = null;
    };
  }, [isReady, view, watched]);

  const hovered = isReady && hover !== selected ? layout.nodes.find((n) => n.id === hover) : undefined;
  const tooltip = useRef<HTMLDivElement>(null);
  // The scene calls this after every frame, so type, lines and tooltip stay with the map
  useEffect(() => {
    skillMap.onFrame = (width, height) => {
      const map = document.getElementById('skill-map');
      map?.style.setProperty('--zoom', skillMap.now.zoom.toFixed(3));
      map?.classList.toggle('is-far', skillMap.now.zoom < FAR);
      const tip = tooltip.current;
      if (!tip || !hovered) return;
      placeTooltip(tip, hovered, skillMap.now, width, height);
      tip.style.visibility = isDragging.current ? 'hidden' : 'visible';
    };
    return () => {
      skillMap.onFrame = null;
    };
  }, [hovered, isDragging]);

  useEffect(() => {
    if (!canSteer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, select, textarea')) return;
      if (e.key === '+' || e.key === '=') skillMap.zoomBy(1.25);
      else if (e.key === '-') skillMap.zoomBy(0.8);
      else if (e.key === '0') reset();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  /** Brings a node reached by keyboard into the open part of the screen. */
  const reach = ({ x, y }: PlacedSkill) => {
    const { now } = skillMap;
    const px = (x - now.x) * now.zoom + viewport.width / 2;
    const py = (y - now.y) * now.zoom + viewport.height / 2;
    const right = viewport.width - 110 - (selected ? PANEL : 0);
    if (px < 110 || px > right || py < 80 || py > viewport.height - 80) skillMap.travelTo({ ...now, x, y });
  };

  const chosen = skills.find((s) => s.id === selected);
  const nameOf = (id: string) => skills.find((s) => s.id === id)?.node.label ?? id;

  return (
    <main className="fixed inset-0 z-30 pointer-events-none">
      <div ref={surface} inert={!canSteer} className={`skill-surface absolute inset-0 ${canSteer ? 'pointer-events-auto' : ''}`}>
        <SkillGraph layout={layout} used={used} isTree={view === 'tree'} onReset={reset} onReach={reach} />
      </div>

      {isReady && view === 'bars' && <SkillBars skills={skills} projects={projects} />}

      {hovered && (
        <div ref={tooltip} role="tooltip" className="fixed top-0 left-0 max-w-[230px]" style={{ visibility: 'hidden' }}>
          <div className="bg-ink text-paper border-2 border-paper px-3 py-2 font-sans text-sm leading-snug">
            <strong className="block">{hovered.node.label}</strong>
            {hovered.node.description && <span className="block text-zinc-200">{hovered.node.description}</span>}
            {ratingText(hovered.node) && (
              <span className="block mt-1">
                <Rating node={hovered.node} />
              </span>
            )}
          </div>
        </div>
      )}

      {isReady && <SkillControls projects={projects} />}

      {isReady && chosen && (
        <SkillPanel key={chosen.id} skill={chosen} groups={chosen.path.slice(0, -1).map(nameOf)} projects={projects} onClose={stepBackSkills} />
      )}
    </main>
  );
}
