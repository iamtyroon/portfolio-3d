import type { FlatSkill } from './skillData.ts';

/**
 * Where every hexagon goes, in map pixels: 100 to a metre of floor, the throne at 0,0, y toward the
 * viewer.
 */
export const MAP_PX = 100;
/** The crimson ring round the throne's platform, where all lines start. */
export const ROOT_RADIUS = 123;
/** Type size of a skill's label. */
export const LABEL_SIZE = 15;
/** Average width of a letter in the condensed label face, in ems. */
const LETTER = 0.5;
/** The same for a discipline's name, which is heavier and in capitals. */
const CAPITAL = 0.56;
/** Line height of a label, in ems. */
export const LABEL_LINE = 1.08;

/**
 * A number from 0 to 1 that always is the same for the same words. The page is cut paper and spilled
 * ink, so nothing here is evenly spaced; seeding it with the IDs keeps every visit identical.
 */
export function noise(...seed: (string | number)[]): number {
  let hash = 2166136261;
  for (const ch of seed.join('/')) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}
/** The same around zero, from -reach to reach. */
export const drift = (reach: number, ...seed: (string | number)[]): number => (noise(...seed) * 2 - 1) * reach;

export type LabelSide = 'inside' | 'right' | 'left' | 'top' | 'bottom';

export interface PlacedSkill extends FlatSkill {
  x: number;
  y: number;
  /** Centre to corner. */
  size: number;
  side: LabelSide;
  lines: string[];
  fontSize: number;
}

export type Point = [x: number, y: number];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SkillLayout {
  nodes: PlacedSkill[];
  /** One connector per node, from its parent (or the throne) to it, corner by corner. */
  edges: { id: string; points: Point[] }[];
}

const GROUP_SIZES = [60, 44, 34, 28];
const SKILL_SIZES = [40, 23, 19, 16];
const byDepth = (sizes: number[], depth: number) => sizes[Math.min(depth, sizes.length) - 1];

/** A group's name goes inside its hexagon, which grows a little for a long word. */
function shape(skill: FlatSkill, scale: number): Pick<PlacedSkill, 'size' | 'lines' | 'fontSize'> {
  if (!skill.isGroup) return { size: byDepth(SKILL_SIZES, skill.depth) * (1 + drift(0.1, skill.id, 'size')), lines: [skill.node.label], fontSize: LABEL_SIZE };
  const lines = skill.node.label.split(/\s+/);
  const isDiscipline = skill.depth === 1;
  const ems = Math.max(...lines.map((w) => w.length)) * (isDiscipline ? CAPITAL : LETTER);
  const base = byDepth(GROUP_SIZES, skill.depth) * scale;
  const size = Math.min(base * 1.35, Math.max(base, (ems * 12) / 1.5));
  return { size, lines, fontSize: Math.min(isDiscipline ? 17 : 16, (size * 1.5) / ems) };
}

const textWidth = (lines: string[], fontSize: number) => Math.max(...lines.map((l) => l.length)) * fontSize * LETTER;

/** The space a node takes with its label. */
export function nodeBoxes({ x, y, size, side, lines, fontSize }: PlacedSkill): Box[] {
  const hexagon = { left: x - size * 0.92, right: x + size * 0.92, top: y - size, bottom: y + size };
  if (side === 'inside') return [hexagon];
  const w = textWidth(lines, fontSize);
  const h = lines.length * fontSize * LABEL_LINE;
  const gap = 6;
  const label = {
    right: { left: hexagon.right + gap, right: hexagon.right + gap + w, top: y - h / 2, bottom: y + h / 2 },
    left: { left: hexagon.left - gap - w, right: hexagon.left - gap, top: y - h / 2, bottom: y + h / 2 },
    top: { left: x - w / 2, right: x + w / 2, top: hexagon.top - gap - h, bottom: hexagon.top - gap },
    bottom: { left: x - w / 2, right: x + w / 2, top: hexagon.bottom + gap, bottom: hexagon.bottom + gap + h },
  }[side];
  return [hexagon, label];
}

export function boundsOf(nodes: PlacedSkill[]): Box {
  if (!nodes.length) return { left: 0, top: 0, right: 0, bottom: 0 };
  const boxes = nodes.flatMap(nodeBoxes);
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

const overlap = (a: Box, b: Box, room: number) =>
  a.left < b.right + room && b.left < a.right + room && a.top < b.bottom + room && b.top < a.bottom + room;

const childrenOf = (skills: FlatSkill[]) => {
  const map = new Map<string | null, FlatSkill[]>();
  for (const s of skills) map.set(s.parentId, [...(map.get(s.parentId) ?? []), s]);
  return (id: string | null) => map.get(id) ?? [];
};

export const polar = (angle: number, r: number): Point => [Math.cos(angle) * r, Math.sin(angle) * r];

/** Skills in a branch, which decides its share of the space. */
const weigher = (kids: (id: string) => FlatSkill[]) => {
  const weight = (s: FlatSkill): number => Math.max(1, kids(s.id).reduce((sum, k) => sum + weight(k), 0));
  return weight;
};
/** The more a discipline holds, the bigger its hexagon. */
const presence = (share: number) => 0.92 + 0.2 * Math.sqrt(share);

/**
 * How far out a node sits among its siblings, 0 to 1. Chance alone can put a whole row at one distance;
 * steps of the golden ratio keep neighbours apart however many there are.
 */
const reachOf = (s: FlatSkill, index: number) => (index * 0.618 + noise(s.id, 'reach') * 0.25) % 1;

/** Empty share of a turn left beside each discipline, in skills. */
const DISCIPLINE_GAP = 0.45;
/** Where the first discipline starts: off the vertical. */
const FIRST_ANGLE = -2.15;
const RING_GAP = 36;
/** How much further out than its neighbours a branch, and a single skill, may sit. */
const BRANCH_REACH = 58;
const SKILL_REACH = 26;
/** A line round the throne is cut into straight pieces of this many radians. */
const FACET = 0.42;
const MAX_PASSES = 200;

/**
 * Branches round the throne. Each gets a slice of the turn in proportion to the skills in it, and its
 * own branches share that slice. How far out a node sits is its own affair, so no two branches match;
 * a group that is too tight for its labels moves out.
 */
export function radialLayout(skills: FlatSkill[]): SkillLayout {
  const kids = childrenOf(skills);
  const top = kids(null);
  if (!top.length) return { nodes: [], edges: [] };
  const weight = weigher(kids);

  const angles = new Map<string, number>();
  const spread = (siblings: FlatSkill[], start: number, turn: number, gap: number) => {
    const shares = siblings.map((s) => weight(s) * (1 + drift(0.2, s.id, 'slice')));
    const total = shares.reduce((sum, share) => sum + share + gap, 0);
    let at = start;
    siblings.forEach((s, i) => {
      const slice = (turn * (shares[i] + gap)) / total;
      const inner = (turn * shares[i]) / total;
      angles.set(s.id, at + slice / 2);
      spread(kids(s.id), at + (slice - inner) / 2, inner, 0);
      at += slice;
    });
  };
  spread(top, FIRST_ANGLE, Math.PI * 2, DISCIPLINE_GAP);

  const heaviest = Math.max(...top.map(weight));
  const shapes = new Map(skills.map((s) => [s.id, shape(s, s.depth === 1 ? presence(weight(s) / heaviest) : 1)]));
  /** Extra distance for all children of a node, by its ID. */
  const pushed = new Map<string | null, number>();

  const place = (): PlacedSkill[] => {
    const nodes: PlacedSkill[] = [];
    const put = (s: FlatSkill, index: number, edge: number) => {
      const form = shapes.get(s.id)!;
      const angle = angles.get(s.id)!;
      const reach = reachOf(s, index) * (s.isGroup ? BRANCH_REACH : SKILL_REACH);
      const r = edge + RING_GAP + form.size + reach + (pushed.get(s.parentId) ?? 0);
      const lean = Math.cos(angle);
      const side: LabelSide = s.isGroup ? 'inside' : lean > 0.3 ? 'right' : lean < -0.3 ? 'left' : Math.sin(angle) < 0 ? 'top' : 'bottom';
      const isStacked = side === 'top' || side === 'bottom';
      const lines = isStacked && s.node.label.length > 9 ? s.node.label.split(/\s+/) : form.lines;
      nodes.push({ ...s, ...form, lines, side, x: Math.cos(angle) * r, y: Math.sin(angle) * r });
      kids(s.id).forEach((kid, i) => put(kid, i, r + form.size));
    };
    top.forEach((s, i) => put(s, i, ROOT_RADIUS));
    return nodes;
  };

  let nodes = place();
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const boxes = nodes.map(nodeBoxes);
    const tight = new Set<string | null>();
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        if (!boxes[i].some((a) => boxes[j].some((b) => overlap(a, b, 4)))) continue;
        if (nodes[i].depth >= nodes[j].depth) tight.add(nodes[i].parentId);
        if (nodes[j].depth >= nodes[i].depth) tight.add(nodes[j].parentId);
      }
    if (!tight.size) break;
    // Proportional, so a huge graph gets there in few passes
    for (const id of tight) pushed.set(id, ((pushed.get(id) ?? 0) + 8) * 1.06);
    nodes = place();
  }

  const placed = new Map(nodes.map((n) => [n.id, n]));
  const radius = (n: PlacedSkill) => Math.hypot(n.x, n.y);

  /**
   * The line a parent's children branch off: straight cuts through the empty band between it and them.
   * Returns its distance from the throne at any angle, exactly on the cut.
   */
  const bus = (parent: PlacedSkill) => {
    const inner = radius(parent) + parent.size;
    const outer = Math.min(...kids(parent.id).map((k) => radius(placed.get(k.id)!) - placed.get(k.id)!.size));
    const corner = (i: number) => (inner + outer) / 2 + drift((outer - inner) * 0.2, parent.id, i);
    return {
      corner,
      at: (angle: number) => {
        const i = Math.floor(angle / FACET);
        const [r1, r2] = [corner(i), corner(i + 1)];
        const along = angle - i * FACET;
        return (r1 * r2 * Math.sin(FACET)) / (r1 * Math.sin(along) + r2 * Math.sin(FACET - along));
      },
    };
  };

  const edges = nodes.map((n) => {
    const angle = angles.get(n.id)!;
    const end = polar(angle, radius(n) - n.size * 0.82);
    const parent = n.parentId ? placed.get(n.parentId)! : null;
    if (!parent) return { id: n.id, points: [polar(angle, ROOT_RADIUS), end] };
    const from = angles.get(parent.id)!;
    const { corner, at } = bus(parent);
    const [low, high] = [Math.min(from, angle), Math.max(from, angle)];
    const corners: Point[] = [];
    for (let i = Math.floor(low / FACET) + 1; i * FACET < high; i++) corners.push(polar(i * FACET, corner(i)));
    if (from > angle) corners.reverse();
    const points: Point[] = [polar(from, radius(parent) + parent.size * 0.82), polar(from, at(from)), ...corners, polar(angle, at(angle)), end];
    return { id: n.id, points };
  });
  return { nodes, edges };
}

const TREE_SCALE = 0.78;
const ROW_GAP = 7;
const COLUMN_GAP = 56;
/** Sideways for every pixel down: the whole tree leans like the page's slashes. */
const LEAN = -0.13;
/** The throne sits this share down the tree, not at its middle. */
const ROOT_LEVEL = 0.4;

/** The same hierarchy as a tree growing to the right out of the throne's platform. */
export function treeLayout(skills: FlatSkill[]): SkillLayout {
  const kids = childrenOf(skills);
  const top = kids(null);
  if (!top.length) return { nodes: [], edges: [] };
  const weight = weigher(kids);
  const heaviest = Math.max(...top.map(weight));
  const shapes = new Map(skills.map((s) => [s.id, shape(s, TREE_SCALE * (s.depth === 1 ? presence(weight(s) / heaviest) : 1))]));
  const gap = (s: FlatSkill) => (s.depth === 1 ? 4 + noise(s.id, 'gap') * 26 : 0);
  const height = (s: FlatSkill): number =>
    gap(s) + Math.max(shapes.get(s.id)!.size * 2.1 + ROW_GAP, kids(s.id).reduce((sum, k) => sum + height(k), 0));

  const total = top.reduce((sum, s) => sum + height(s), 0);
  const lean = (y: number) => LEAN * y;
  // The lean must not bring the lowest branches back over the platform
  const start = ROOT_RADIUS + 30 - lean(total * (1 - ROOT_LEVEL));

  const nodes: PlacedSkill[] = [];
  /** Where the slanted line of each group of siblings starts, before leaning. */
  const bends = new Map<string | null, number>();
  const stack = (siblings: FlatSkill[], parentId: string | null, from: number, edge: number) => {
    bends.set(parentId, edge + COLUMN_GAP * 0.42);
    let y = from;
    siblings.forEach((s, i) => {
      const form = shapes.get(s.id)!;
      const middle = y + height(s) / 2 + (kids(s.id).length > 1 ? drift(height(s) * 0.12, s.id, 'row') : 0);
      const x = edge + COLUMN_GAP + form.size + reachOf(s, i) * (s.isGroup ? 46 : 16);
      nodes.push({ ...s, ...form, side: s.isGroup ? 'inside' : 'right', x: x + lean(middle), y: middle });
      stack(kids(s.id), s.id, y + gap(s) / 2, x + form.size);
      y += height(s);
    });
  };
  stack(top, null, -total * ROOT_LEVEL, start - COLUMN_GAP * 0.42);

  const placed = new Map(nodes.map((n) => [n.id, n]));
  const edges = nodes.map((n) => {
    const parent = n.parentId ? placed.get(n.parentId)! : null;
    const y = parent?.y ?? 0;
    const bend = bends.get(n.parentId)!;
    const points: Point[] = [
      [parent ? parent.x + parent.size * 0.75 : ROOT_RADIUS, y],
      [bend + lean(y), y],
      [bend + lean(n.y), n.y],
      [n.x - n.size * 0.75, n.y],
    ];
    return { id: n.id, points };
  });
  return { nodes, edges };
}
