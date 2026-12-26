import type { BoneRotations } from '../config/schema.ts';
import { DECK_THROW_POSES } from './deckThrowPoses.ts';
import { eulerToQuatTuple, type QuatTuple } from './poseEngine.ts';

/**
 * Hotspot 3 timeline, in story seconds since it opened (speed-ramped: see deckStoryRate). His
 * acting (below), the deck (propsBuilder) and the drone shot (deckDroneShot) all run on it.
 */
export const DECK_FAN_OPEN = 2.05;
export const DECK_FAN_CLOSE = 3.15;
export const DECK_LAUNCH = 3.8;
export const DECK_BURST = 4.25;
/** The featured card lands between his fingers. */
export const DECK_CATCH = 5.4;
export const DECK_ACTING_END = 6.75;

/** Key poses of the throw. `null` = the lounging 'base' pose, 'hand' = the hotspot's own pose. */
const KEYS: { t: number; pose: keyof typeof DECK_THROW_POSES | 'hand' | null }[] = [
  { t: 0, pose: null },
  { t: 1.45, pose: null },
  { t: DECK_FAN_OPEN + 0.25, pose: 'present' },
  { t: DECK_FAN_CLOSE - 0.15, pose: 'present' },
  { t: DECK_LAUNCH - 0.25, pose: 'windup' },
  { t: DECK_LAUNCH, pose: 'release' },
  { t: DECK_LAUNCH + 0.25, pose: 'follow' },
  { t: DECK_BURST + 0.45, pose: 'watch' },
  { t: DECK_CATCH - 0.1, pose: 'reach' },
  { t: DECK_CATCH + 0.2, pose: 'catch' },
  { t: DECK_ACTING_END, pose: 'hand' },
];

/**
 * How far each part trails the body, in story seconds: the head leads, the torso drives, and the
 * arm unrolls from the shoulder out to the fingertips like a whip.
 */
function lagOf(bone: string): number {
  if (bone === 'head' || bone === 'neck') return -0.05;
  if (bone.startsWith('spine')) return -0.03;
  if (bone.startsWith('shoulder')) return 0;
  if (bone.startsWith('upperArm')) return 0.01;
  if (bone.startsWith('forearm')) return 0.035;
  if (bone.startsWith('hand')) return 0.06;
  return 0.085;
}

/**
 * The throw as one continuous motion: every bone runs through the key poses on a smooth curve
 * (Hermite on the quaternions), so nothing stops and restarts between them. Returns null for bones
 * the throw leaves alone (his legs).
 */
export function createDeckThrowActing(
  base: BoneRotations,
  hand: BoneRotations
): (bone: string, story: number) => QuatTuple | null {
  const bones = new Set(Object.values(DECK_THROW_POSES).flatMap((pose) => Object.keys(pose)));
  const tracks = new Map<string, QuatTuple[]>();
  for (const bone of bones) {
    const track: QuatTuple[] = [];
    for (const { pose } of KEYS) {
      const source = pose === null ? base : pose === 'hand' ? hand : { ...base, ...DECK_THROW_POSES[pose] };
      const [x, y, z] = source[bone] ?? [0, 0, 0];
      const q = eulerToQuatTuple(x, y, z);
      const prev = track[track.length - 1];
      // Same half of the quaternion sphere as the key before, so the curve takes the short way
      const flip = prev && prev[0] * q[0] + prev[1] * q[1] + prev[2] * q[2] + prev[3] * q[3] < 0 ? -1 : 1;
      track.push([q[0] * flip, q[1] * flip, q[2] * flip, q[3] * flip]);
    }
    tracks.set(bone, track);
  }

  return (bone, story) => {
    const track = tracks.get(bone);
    if (!track) return null;
    const last = KEYS.length - 1;
    const t = Math.min(KEYS[last].t, Math.max(0, story - lagOf(bone)));
    let i = 0;
    while (i < last - 1 && t > KEYS[i + 1].t) i++;
    const h = KEYS[i + 1].t - KEYS[i].t;
    const s = (t - KEYS[i].t) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    const slope = (k: number, d: number) =>
      k === 0 || k === last ? 0 : (track[k + 1][d] - track[k - 1][d]) / (KEYS[k + 1].t - KEYS[k - 1].t);
    const q = [0, 1, 2, 3].map(
      (d) =>
        (2 * s3 - 3 * s2 + 1) * track[i][d] +
        (s3 - 2 * s2 + s) * h * slope(i, d) +
        (3 * s2 - 2 * s3) * track[i + 1][d] +
        (s3 - s2) * h * slope(i + 1, d)
    );
    const len = Math.hypot(...q) || 1;
    return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
  };
}
