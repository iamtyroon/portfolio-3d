import type { BoneRotations, CameraShot, InterviewMood, Vec3 } from '../config/schema.ts';

/** Hotspot 1: how fast his answer is written out. He gestures for as long as it takes. */
export const TALK_CHARS_PER_SECOND = 52;
/** One question to the next: a whip, not a flight. */
export const INTERVIEW_CUT = { poseDuration: 0.5, cameraDelay: 0.05, cameraDuration: 0.65 };

interface Mood {
  shot: CameraShot;
  /** Turns added to the 'glasses' pose. Only torso, head and shoulders: his hands hold the props. */
  bones: BoneRotations;
  /** How much of the reaction is left once the first beat is over. */
  hold: number;
}

const shot = (position: Vec3, target: Vec3, fov: number, rollDeg: number): CameraShot => ({
  position,
  target,
  fov,
  rollDeg,
  dofFocusDistance: 1.4,
  dofBokehScale: 2.4,
});

export const INTERVIEW_MOODS: Record<InterviewMood, Mood> = {
  // Chin up, filmed from below
  confident: {
    shot: shot([-0.42, 0.72, 1.62], [0, 1.1, 0.2], 36, 7),
    bones: { spine3: [-0.05, 0, 0], neck: [-0.06, 0, 0.03], head: [-0.16, 0, 0.07] },
    hold: 0.8,
  },
  // Leans in to the visitor
  inviting: {
    shot: shot([0.22, 1.2, 1.55], [0, 1.08, 0.25], 34, -4),
    bones: { spine1: [0.12, 0, 0], spine2: [0.1, 0, 0], neck: [-0.05, 0, 0], head: [-0.08, 0, -0.12] },
    hold: 0.9,
  },
  // Shoulders up, head to one side
  shrug: {
    shot: shot([0.5, 0.98, 1.85], [0, 1.06, 0.2], 34, 6),
    bones: { shoulderL: [0, 0, 0.34], shoulderR: [0, 0, -0.34], neck: [0, 0, 0.08], head: [-0.06, 0, 0.2] },
    hold: 0.35,
  },
  // Weight on one arm, at ease
  easy: {
    shot: shot([0.95, 1.12, 1.45], [0, 1.06, 0.2], 34, -6),
    bones: { spine1: [0, 0.05, -0.05], spine2: [0, 0.06, -0.05], neck: [0, 0, 0.05], head: [0.04, 0, 0.12] },
    hold: 1,
  },
  // Looks away and down, then comes back to own it
  wince: {
    shot: shot([-0.55, 1.5, 1.4], [0, 1.06, 0.22], 34, -9),
    bones: {
      spine2: [-0.06, 0.05, 0],
      shoulderL: [0, 0, 0.16],
      shoulderR: [0, 0, -0.16],
      neck: [0.18, 0.3, 0],
      head: [0.32, 0.62, 0.14],
    },
    hold: 0.2,
  },
  // Sinks back, eyes on the ceiling
  relaxed: {
    shot: shot([-0.8, 0.86, 1.95], [0, 1.04, 0.15], 36, 5),
    bones: { spine1: [-0.05, 0, 0.03], neck: [-0.08, 0.06, 0], head: [-0.2, 0.16, 0.1] },
    hold: 0.75,
  },
};

const REACTION_SECONDS = 1.3;
const SETTLE_SECONDS = 0.8;

const smooth = (x: number) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/** His pose `seconds` into an answer of `length` characters: the reaction, then nods while he talks. */
export function interviewPose(pose: BoneRotations, mood: InterviewMood, seconds: number, length: number): BoneRotations {
  const { bones, hold } = INTERVIEW_MOODS[mood];
  const amount = 1 - (1 - hold) * smooth((seconds - REACTION_SECONDS) / SETTLE_SECONDS);
  const talking = smooth(seconds / 0.4) * (1 - smooth(seconds - length / TALK_CHARS_PER_SECOND));
  // He has no mouth, so the head carries the rhythm of speech: two beats that never line up
  const nod = talking * (0.055 * Math.sin(seconds * 8.3) + 0.04 * Math.sin(seconds * 5.1));
  const sway = talking * 0.05 * Math.sin(seconds * 3.7);

  const out: BoneRotations = { ...pose };
  const add = (bone: string, [x, y, z]: Vec3, k: number) => {
    const from = out[bone] ?? [0, 0, 0];
    out[bone] = [from[0] + x * k, from[1] + y * k, from[2] + z * k];
  };
  for (const [bone, turn] of Object.entries(bones)) add(bone, turn, amount);
  add('head', [nod, sway, sway * 0.6], 1);
  add('spine3', [nod * 0.3, sway * 0.4, 0], 1);
  return out;
}

export interface Point {
  x: number;
  y: number;
}

const path = (points: Point[]) => points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/** A point `gap` pixels from his head on the way to `from`, or null when there is no room for one. */
function besideHead(head: Point, from: Point, gap: number): Point | null {
  const [dx, dy] = [from.x - head.x, from.y - head.y];
  const distance = Math.hypot(dx, dy);
  if (distance < gap + 30) return null;
  return { x: head.x + (dx / distance) * gap, y: head.y + (dy / distance) * gap };
}

/** The lightning tail that ties his balloon to his head. `base` is on the balloon's top edge. */
export function boltPoints(head: Point, base: Point, gap: number): string | null {
  const tip = besideHead(head, base, gap);
  if (!tip || tip.y > base.y - 24) return null;
  const at = (k: number, dx: number): Point => ({ x: base.x + (tip.x - base.x) * k + dx, y: base.y + (tip.y - base.y) * k });
  return path([at(0, -34), at(0.52, -26), at(0.44, -2), tip, at(0.6, 26), at(0.68, 2), at(0, 44)]);
}

/** The shard from his head to the question the visitor is at. */
export function shardPoints(head: Point, strip: Point, halfHeight: number, gap: number): string | null {
  const tip = besideHead(head, strip, gap);
  if (!tip) return null;
  return path([tip, { x: strip.x, y: strip.y - halfHeight }, { x: strip.x + 30, y: strip.y + halfHeight }]);
}
