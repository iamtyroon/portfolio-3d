import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePortfolioStore } from '../../core/store';
import { flattenSkills, skillInitials, type FlatSkill } from '../../core/skillData';
import { blob, constellation, inkLine, inkStamp, splash, waveRing } from '../../core/skillInk';
import { boundsOf, drift, LABEL_LINE, ROOT_RADIUS, type PlacedSkill, type SkillLayout } from '../../core/skillLayout';
import { SKILL_MAP_HALF } from '../../core/skillMap';
import { hexagon, ratingText } from './SkillParts';

interface SkillGraphProps {
  layout: SkillLayout;
  /** Skills to light up for the chosen project, with their groups. Null without a project. */
  used: Set<string> | null;
  isTree: boolean;
  onReset: () => void;
  /** A node reached by keyboard may be off screen. */
  onReach: (skill: PlacedSkill) => void;
}

const isImage = (icon: string) => /[/.]/.test(icon);
const level = (n: number) => ({ '--level': n }) as React.CSSProperties;

const SPLASH = splash();
const WAVE = waveRing();
/** How long the burst takes to reach the last skill. Until then everything waits for its turn. */
const BURST_MS = 2200;

/** Where a label's first line starts, from the middle of the hexagon. */
function labelStart({ side, size, lines, fontSize }: PlacedSkill): { x: number; y: number } {
  const step = fontSize * LABEL_LINE;
  if (side === 'top') return { x: 0, y: -size - 9 - (lines.length - 1) * step };
  if (side === 'bottom') return { x: 0, y: size + 5 + fontSize };
  const y = fontSize * 0.35 - ((lines.length - 1) * step) / 2;
  if (side === 'inside') return { x: 0, y };
  return { x: (size * 0.92 + 6) * (side === 'right' ? 1 : -1), y };
}

/**
 * The map itself: one flat drawing that the scene lays on the floor every frame (see floorTransform).
 * Opening, folding, drawing and retracting are CSS transitions, so any of them can be interrupted.
 */
export function SkillGraph({ layout, used, isTree, onReset, onReach }: SkillGraphProps) {
  const phase = usePortfolioStore((s) => s.skillsPhase);
  const view = usePortfolioStore((s) => s.skillsView);
  const focus = usePortfolioStore((s) => s.skillFocus);
  const selected = usePortfolioStore((s) => s.skillSelected);
  const hover = usePortfolioStore((s) => s.skillHover);
  const collapsed = usePortfolioStore((s) => s.skillsCollapsed);
  const activateSkill = usePortfolioStore((s) => s.activateSkill);
  const setSkillHover = usePortfolioStore((s) => s.setSkillHover);

  const svg = useRef<SVGSVGElement>(null);
  const [lastReached, setLastReached] = useState<string | null>(null);

  const isUp = phase !== 'hidden';
  const [hasSettled, setHasSettled] = useState(false);
  useEffect(() => {
    if (!isUp) return;
    const timer = window.setTimeout(() => setHasSettled(true), BURST_MS);
    return () => {
      window.clearTimeout(timer);
      setHasSettled(false);
    };
  }, [isUp]);
  const isBursting = isUp && !hasSettled;

  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const ink = useMemo(() => new Map(layout.edges.map((e) => [e.id, inkLine(e.points, e.id)])), [layout]);
  const stamps = useMemo(() => new Map(layout.nodes.map((n) => [n.id, inkStamp(n.size, n.id)])), [layout]);
  const isDrawn = isUp && view !== 'bars';
  const foldedInto = (skill: FlatSkill) => skill.path.slice(0, -1).find((id) => collapsed.includes(id));
  const visible = layout.nodes.filter((n) => !foldedInto(n));
  /** One stop for Tab, the arrow keys do the rest. */
  const tabStop = visible.some((n) => n.id === lastReached) ? lastReached : visible[0]?.id;

  /** The chosen project's own shape, through the skills in sight. */
  const ties = useMemo(
    () => constellation(layout.nodes.filter((n) => !n.isGroup && used?.has(n.id) && !n.path.slice(0, -1).some((id) => collapsed.includes(id))), isTree),
    [layout, used, collapsed, isTree]
  );

  const lit = byId.get(hover ?? selected ?? focus ?? '')?.path ?? [];
  const focusPath = byId.get(focus ?? '')?.path;
  const isRelated = (skill: FlatSkill) => {
    if (lit.includes(skill.id)) return true;
    if (used && !used.has(skill.id)) return false;
    return !focusPath || skill.path.includes(focus!) || focusPath.includes(skill.id);
  };

  const moveTo = (skill: PlacedSkill | undefined) => {
    if (!skill) return;
    setLastReached(skill.id);
    svg.current?.querySelector<SVGGElement>(`[data-skill="${CSS.escape(skill.id)}"]`)?.focus({ preventScroll: true });
    onReach(skill);
  };

  /** The keys of a tree list: up and down along what is open, right into a branch, left out of it. */
  const onKeyDown = (e: React.KeyboardEvent, skill: PlacedSkill) => {
    const at = visible.indexOf(skill);
    const isFolded = collapsed.includes(skill.id);
    const actions: Record<string, () => void> = {
      Enter: () => activateSkill(skill.id),
      ' ': () => activateSkill(skill.id),
      ArrowDown: () => moveTo(visible[at + 1]),
      ArrowUp: () => moveTo(visible[at - 1]),
      Home: () => moveTo(visible[0]),
      End: () => moveTo(visible[visible.length - 1]),
      ArrowRight: () => {
        if (!skill.isGroup) return;
        if (isFolded) activateSkill(skill.id);
        else moveTo(visible[at + 1]);
      },
      ArrowLeft: () => moveTo(byId.get(skill.parentId ?? '')),
    };
    if (!actions[e.key]) return;
    e.preventDefault();
    actions[e.key]();
  };

  const renderNode = (skill: PlacedSkill) => {
    const { id, node, x, y, size, side, lines, fontSize, isGroup, depth } = skill;
    const isFolded = isGroup && collapsed.includes(id);
    const fold = foldedInto(skill);
    const isHidden = !isDrawn || !!fold;
    // It comes out of its parent, a discipline out of the throne's rim, and goes back in there
    const origin = byId.get(fold ?? skill.parentId ?? '');
    const rim = ROOT_RADIUS / Math.hypot(x, y);
    const home = origin ?? (isTree ? { x: ROOT_RADIUS, y: 0 } : { x: x * rim, y: y * rim });
    const at = isHidden ? home : { x, y };
    const icon = node.icon ?? skillInitials(node.label);
    const label = labelStart(skill);
    const hit = boundsOf([skill]);
    const rating = ratingText(node);
    const stamp = stamps.get(id)!;
    const classes = [
      'skill-node',
      isGroup && 'is-group',
      depth === 1 && isGroup && 'is-discipline',
      isHidden && 'is-hidden',
      !isRelated(skill) && 'is-dim',
      (lit.includes(id) || (!isGroup && used?.has(id))) && 'is-lit',
      selected === id && 'is-selected',
    ];
    return (
      <g
        key={id}
        data-skill={id}
        role="treeitem"
        aria-level={depth}
        aria-expanded={isGroup ? !isFolded : undefined}
        aria-selected={selected === id || focus === id}
        aria-hidden={isHidden || undefined}
        aria-label={[node.label, rating && `rated ${rating}`].filter(Boolean).join(', ')}
        tabIndex={!isHidden && id === tabStop ? 0 : -1}
        className={classes.filter(Boolean).join(' ')}
        style={{ ...level(depth - 1), transform: `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) scale(${isHidden ? 0 : 1})` }}
        onClick={() => {
          setLastReached(id);
          activateSkill(id);
        }}
        onPointerEnter={(e) => e.pointerType !== 'touch' && setSkillHover(id)}
        onPointerLeave={() => setSkillHover(null)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setSkillHover(id)}
        onBlur={() => setSkillHover(null)}
        onKeyDown={(e) => onKeyDown(e, skill)}
      >
        {/* Hexagon, name and the gap between them are one target */}
        <rect x={hit.left - x} y={hit.top - y} width={hit.right - hit.left} height={hit.bottom - hit.top} fill="transparent" />
        <g className="skill-stamp">
          {depth === 1 && <path d={stamp.stain} className="skill-stain" />}
          <path d={stamp.shape} className="skill-hex" />
          <path d={stamp.flecks} className="skill-flecks" />
          {node.proficiency !== undefined && (
            <polygon points={hexagon(size - 5.5)} pathLength={5} strokeDasharray={`${node.proficiency} 5`} className="skill-rating" />
          )}
          {!isGroup && isImage(icon) && <image href={icon} x={-size * 0.55} y={-size * 0.55} width={size * 1.1} height={size * 1.1} />}
          {!isGroup && !isImage(icon) && (
            <text className="skill-icon" y={size * 0.3} fontSize={size * (icon.length > 2 ? 0.62 : 0.82)}>
              {icon}
            </text>
          )}
          <text className={`skill-label side-${side}`} transform={isGroup ? `rotate(${drift(5, id, 'tilt').toFixed(1)})` : undefined} style={{ '--size': `${fontSize}px` } as React.CSSProperties}>
            {lines.map((line, i) => (
              <tspan key={i} x={label.x} y={label.y + i * fontSize * LABEL_LINE}>
                {line}
              </tspan>
            ))}
          </text>
          {isFolded && (
            <g transform={`translate(0 ${size})`} className="skill-count">
              <polygon points={hexagon(13)} />
              <text y={4}>{flattenSkills(node.children ?? []).filter((s) => !s.isGroup).length}</text>
            </g>
          )}
        </g>
      </g>
    );
  };

  return (
    <svg
      ref={svg}
      id="skill-map"
      width={SKILL_MAP_HALF * 2}
      height={SKILL_MAP_HALF * 2}
      viewBox={`${-SKILL_MAP_HALF} ${-SKILL_MAP_HALF} ${SKILL_MAP_HALF * 2} ${SKILL_MAP_HALF * 2}`}
      className={`skill-map ${isBursting ? 'is-bursting' : ''}`}
    >
      <g aria-hidden="true">
        {isBursting && (
          <>
            <path d={WAVE} className="skill-wave is-echo" />
            <path d={WAVE} className="skill-wave" />
          </>
        )}
        <path d={SPLASH} className={`skill-splash ${isUp ? 'is-shown' : ''}`} />
        {layout.edges.map(({ id }) => {
          const skill = byId.get(id)!;
          const isShown = isDrawn && !foldedInto(skill);
          const { strokes, drops } = ink.get(id)!;
          return (
            <g key={`${isTree}-${id}`} className={`skill-edge ${isShown ? 'is-shown' : ''} ${isRelated(skill) ? '' : 'is-dim'}`} style={level(skill.depth - 1)}>
              <path d={strokes[0]} pathLength={1} className="is-wash" />
              <path d={strokes[0]} pathLength={1} />
              <path d={strokes[1]} pathLength={1} className="is-stray" />
              <path d={drops} className="is-drops" />
            </g>
          );
        })}
        {isDrawn && ties.area && <path key={`area-${ties.area}`} d={ties.area} className="skill-ties-area" />}
        {isDrawn &&
          layout.edges
            .filter((e) => lit.includes(e.id))
            .map(({ id }, i) => <path key={`${isTree}-${id}`} d={ink.get(id)!.strokes[0]} pathLength={1} className="skill-edge-lit" style={level(i)} />)}
        {isDrawn &&
          ties.threads.map((points, i) => {
            const d = `M ${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L ')}`;
            return (
              <g key={d} className="skill-tie" style={level(i)}>
                <path d={d} pathLength={1} />
                {points.slice(1, -1).map((p, k) => (
                  <path key={k} d={blob(p, 3.4, `${i}/${k}`)} className="is-knot" />
                ))}
              </g>
            );
          })}
      </g>

      <circle
        r={ROOT_RADIUS - 8}
        role="button"
        tabIndex={isDrawn ? 0 : -1}
        aria-label="Throne: show the whole graph"
        className="skill-root"
        onClick={onReset}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          onReset();
        }}
      />

      <g role="tree" aria-label="Skills">
        {layout.nodes.map(renderNode)}
      </g>
    </svg>
  );
}
