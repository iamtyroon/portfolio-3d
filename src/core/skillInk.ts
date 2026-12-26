import { drift, noise, polar, ROOT_RADIUS, type PlacedSkill, type Point } from './skillLayout.ts';

/**
 * Makes the skill map look inked instead of drawn by a machine. Everything is plain geometry worked
 * out once from the IDs: filters would do it too, but they are redrawn on every frame of a zoom.
 */
const fixed = (n: number) => Number(n.toFixed(1));
const path = (points: Point[], isClosed = false) => `M ${points.map(([x, y]) => `${fixed(x)} ${fixed(y)}`).join(' L ')}${isClosed ? ' Z' : ''}`;

/** Map pixels between two wobbles of a line. */
const GRAIN = 8;

/** Cuts a line into short pieces and lets each joint slip sideways. The ends and corners hold. */
function roughen(points: Point[], slip: number, seed: string): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.round(length / GRAIN));
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const off = drift(slip, seed, i, k);
      out.push([ax + (bx - ax) * t - ((by - ay) / length) * off, ay + (by - ay) * t + ((bx - ax) / length) * off]);
    }
    out.push([bx, by]);
  }
  return out;
}

/** A closed line without corners: it bends at each point and passes between them. */
function smooth(points: Point[]): string {
  const between = ([ax, ay]: Point, [bx, by]: Point) => `${fixed((ax + bx) / 2)} ${fixed((ay + by) / 2)}`;
  const bends = points.map((p, i) => `Q ${fixed(p[0])} ${fixed(p[1])} ${between(p, points[(i + 1) % points.length])}`);
  return `M ${between(points[points.length - 1], points[0])} ${bends.join(' ')} Z`;
}

/** An uneven drop. Stretched along `angle`, as if it was flung that way. */
export function blob([x, y]: Point, radius: number, seed: string, stretch = 1, angle = 0): string {
  const corners = Array.from({ length: 9 }, (_, i): Point => {
    const turn = (i / 9) * Math.PI * 2;
    const r = radius * (0.8 + noise(seed, 'blob', i) * 0.45);
    const [along, across] = [Math.cos(turn) * r * stretch, Math.sin(turn) * r];
    return [x + along * Math.cos(angle) - across * Math.sin(angle), y + along * Math.sin(angle) + across * Math.cos(angle)];
  });
  return smooth(corners);
}

/** A puddle that ran further on some sides than on others. */
function puddle(radius: number, seed: string): string {
  const count = 15;
  return smooth(
    Array.from({ length: count }, (_, i): Point => {
      const angle = ((i + drift(0.35, seed, 'at', i)) / count) * Math.PI * 2;
      const run = noise(seed, 'run', i);
      const r = radius * (0.86 + 0.75 * run * run * run + drift(0.07, seed, 'edge', i));
      return [Math.cos(angle) * r, Math.sin(angle) * r];
    })
  );
}

export interface InkLine {
  /** The stroke, and a thinner one that strays from it, so the line swells and thins. */
  strokes: [string, string];
  /** Drops where the brush turned or spat, in one path. */
  drops: string;
}

export function inkLine(points: Point[], id: string): InkLine {
  const drops = points.slice(1, -1).map((p, i) => blob(p, 2 + noise(id, 'pool', i) * 2.2, `${id}/pool${i}`));
  const [[ax, ay], [bx, by]] = [points[points.length - 2], points[points.length - 1]];
  const spits = Math.floor(noise(id, 'spits') * 3);
  for (let i = 0; i < spits; i++) {
    const t = noise(id, 'spit', i);
    const reach = 7 + noise(id, 'reach', i) * 9;
    const side = noise(id, 'side', i) < 0.5 ? 1 : -1;
    const length = Math.hypot(bx - ax, by - ay) || 1;
    const at: Point = [ax + (bx - ax) * t - ((by - ay) / length) * reach * side, ay + (by - ay) * t + ((bx - ax) / length) * reach * side];
    drops.push(blob(at, 0.9 + noise(id, 'size', i) * 1.3, `${id}/spit${i}`));
  }
  return { strokes: [path(roughen(points, 0.9, `${id}/a`)), path(roughen(points, 1.7, `${id}/b`))], drops: drops.join(' ') };
}

/** Corners of a hexagon standing on its point, cut by hand: no two are alike. */
const cutHexagon = (size: number, id: string): Point[] =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = ((i * 60 - 90 + drift(7, id, 'turn') + drift(6, id, 'angle', i)) * Math.PI) / 180;
    const r = size * (0.97 + drift(0.07, id, 'corner', i));
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });

export interface InkStamp {
  /** The hexagon with a printed, slightly torn edge. */
  shape: string;
  /** Flecks the stamp missed, along its rim and clear of the name. */
  flecks: string;
  /** What soaked into the floor round it. */
  stain: string;
}

export function inkStamp(size: number, id: string): InkStamp {
  const corners = cutHexagon(size, id);
  const rim = roughen([...corners, corners[0]], size * 0.018 + 0.35, `${id}/rim`).slice(0, -1);
  const count = 4 + Math.floor(noise(id, 'flecks') * 5);
  const flecks = Array.from({ length: count }, (_, i) => {
    const [x, y] = rim[Math.floor(noise(id, 'fleck', i) * rim.length)];
    const depth = 0.8 + noise(id, 'depth', i) * 0.14;
    return blob([x * depth, y * depth], size * (0.012 + noise(id, 'fleck size', i) * 0.022), `${id}/fleck${i}`);
  });
  return { shape: path(rim, true), flecks: flecks.join(' '), stain: puddle(size * 1.34, `${id}/stain`) };
}

/** The splash his fist drives out of the ring: long drops near it, specks further out. */
export function splash(): string {
  return Array.from({ length: 46 }, (_, i) => {
    const angle = noise('splash', i) * Math.PI * 2;
    const far = noise('far', i) ** 2;
    const r = ROOT_RADIUS + 5 + far * 105;
    return blob([Math.cos(angle) * r, Math.sin(angle) * r], 1.1 + (1 - far) * noise('drop', i) * 3.4, `splash${i}`, 1.4 + (1 - far) * 2.4, angle);
  }).join(' ');
}

/** The ring of the shockwave, torn all the way round. */
export const waveRing = (): string =>
  path(
    Array.from({ length: 72 }, (_, i): Point => {
      const angle = (i / 72) * Math.PI * 2;
      const r = ROOT_RADIUS * (1 + drift(0.028, 'wave', i));
      return [Math.cos(angle) * r, Math.sin(angle) * r];
    }),
    true
  );

export interface Constellation {
  /** From skill to skill, each with the dent between them. */
  threads: Point[][];
  /** The star they enclose, with him left out of it. Null if they enclose nothing. */
  area: string | null;
}

/** Room the thread keeps from the throne's ring. */
const THREAD_ROOM = 30;
/** A gap of this many radians between two skills pulls the thread all the way in to him. */
const FULL_DENT = 1.05;

/** From one skill in toward the throne and out to the next, so the shape gets a spike at each skill. */
function thread(a: PlacedSkill, b: PlacedSkill): Point[] {
  const [from, ra] = [Math.atan2(a.y, a.x), Math.hypot(a.x, a.y)];
  const rb = Math.hypot(b.x, b.y);
  const ahead = Math.atan2(b.y, b.x) - from;
  const gap = ahead < 0 ? ahead + Math.PI * 2 : ahead;
  const clear = ROOT_RADIUS + THREAD_ROOM;
  const dents = Math.max(1, Math.round(gap / 0.75));
  const inward = Array.from({ length: dents }, (_, i): Point => {
    const t = (i + 0.5) / dents;
    const outer = ra + (rb - ra) * t;
    const depth = Math.min(1, gap / FULL_DENT) * (0.8 + noise(a.id, b.id, i) * 0.2);
    // Every other dent of a long gap stays a little further out: it is torn, not turned
    const r = Math.max(clear, outer + (clear - outer) * depth) + (i % 2) * 34;
    return polar(from + gap * t, r);
  });
  return [[a.x, a.y], ...inward, [b.x, b.y]];
}

const HOLE = Array.from({ length: 24 }, (_, i) => polar((-i / 24) * Math.PI * 2, ROOT_RADIUS + 1));

/**
 * One red thread through every skill of a project: a star round the throne in the graph, top to bottom
 * in the tree. Each project ties its own shape.
 */
export function constellation(nodes: PlacedSkill[], isTree: boolean): Constellation {
  if (nodes.length < 2) return { threads: [], area: null };
  if (isTree) {
    const order = [...nodes].sort((a, b) => a.y - b.y);
    return { threads: order.slice(1).map((n, i) => [[order[i].x, order[i].y], [n.x, n.y]]), area: null };
  }
  const order = [...nodes].sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
  const threads = order.map((n, i) => thread(n, order[(i + 1) % order.length]));
  return { threads, area: `${path(threads.flatMap((t) => t.slice(0, -1)), true)} ${path(HOLE, true)}` };
}
