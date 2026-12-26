import type { BoneRotations } from '../config/schema.ts';
import { resolveFullPoseEuler } from './poseEngine.ts';

/** One way he sits on the throne in the home view. A random one is picked on every page load. */
export interface ThronePose {
  /** His head rests on his left hand: head and arm keep still enough to stay in contact. */
  headPropped: boolean;
  /** His right foot is off the floor, free to bob. Planted feet stay put. */
  legCrossed: boolean;
  /** Forearm axis [x, z] that raises his right hand for the idle deck toss, null = wrist only (the arm is resting). */
  tossAxis: [number, number] | null;
  /** Changes over the 'base' pose of portfolio.config.ts. */
  bones: BoneRotations;
}

/**
 * Every pose keeps the phone in his left hand and his right palm up under the deck, so all hotspots
 * work from it. Solved against the seat and arms of tools/build_throne.py: move them together.
 */
export const THRONE_POSES = {
  // The 'base' pose itself: leaning on his left armrest, right ankle on his left knee
  lounge: { headPropped: false, legCrossed: true, tossAxis: [0, 1], bones: {} },
  // Right ankle on his left knee, head resting on his left hand, the deck held out on his right palm
  offering: {
    headPropped: true,
    legCrossed: true,
    tossAxis: [-0.98, 0.22],
    bones: {
      spine1: [-0.12, 0, -0.14],
      spine2: [0.02, 0, -0.12],
      spine3: [0.1, 0, -0.08],
      neck: [0.14, 0, -0.06],
      head: [-0.129, -0.299, 0.122],
      shoulderR: [0.05, 0.04, 0.12],
      upperArmR: [0.222, -0.984, -0.024],
      forearmR: [-2.589, -0.148, -0.148],
      handR: [-0.726, -0.378, 0.251],
      shoulderL: [0.06, -0.02, 0.2],
      upperArmL: [1.137, -0.561, 0.467],
      forearmL: [1.542, 0.556, -0.308],
      handL: [-0.326, 0.392, -0.27],
    },
  },
  // Upright, both forearms along the armrests, head lowered, staring up from under his brow
  king: {
    headPropped: false,
    legCrossed: false,
    tossAxis: null,
    bones: {
      spine1: [-0.06, 0, 0],
      spine2: [-0.02, 0, 0],
      spine3: [0.04, 0, 0],
      neck: [0.2, 0, 0],
      head: [0.057, -0.192, 0.016],
      thighR: [-0.092, 0.056, 0.136],
      shinR: [0.012, 0, 0],
      footR: [-0.334, -0.055, 0.017],
      thighL: [-0.068, 0.127, -0.04],
      shinL: [-0.005, 0, 0],
      footL: [-0.359, -0.158, -0.152],
      shoulderR: [0.05, 0.03, 0.08],
      upperArmR: [0.118, 0.15, -0.003],
      forearmR: [2.326, 0.812, -2.073],
      handR: [-0.97, 0.49, 0.835],
      shoulderL: [0.05, -0.03, 0.1],
      upperArmL: [0.44, -0.151, 0.264],
      forearmL: [0.034, -0.879, 0.046],
      handL: [-0.411, -0.347, -0.248],
    },
  },
  // Sunk back with his knees wide and his chin up, hands hanging over his thighs
  slump: {
    headPropped: false,
    legCrossed: false,
    tossAxis: null,
    bones: {
      spine1: [-0.235, 0, 0.03],
      spine2: [-0.03, 0, 0.03],
      spine3: [0.16, 0, 0.02],
      neck: [-0.08, 0, 0],
      head: [-0.432, -0.083, -0.002],
      thighR: [-0.092, 0.289, 0.43],
      shinR: [-0.402, 0, 0],
      footR: [0, -0.26, -0.009],
      thighL: [-0.011, -0.091, -0.325],
      shinL: [-0.225, 0, 0],
      footL: [-0.149, 0.027, -0.051],
      shoulderR: [0.12, 0.1, 0.1],
      upperArmR: [0.614, -0.492, -0.086],
      forearmR: [2.692, -1.365, -2.962],
      handR: [0.315, -0.486, 1.282],
      shoulderL: [0.12, -0.1, 0.12],
      upperArmL: [0.528, -0.814, -0.225],
      forearmL: [-1.309, -0.339, -0.492],
      handL: [-0.267, -0.287, -0.182],
    },
  },
  // Head resting on his left hand, right arm stretched along the armrest, one foot kicked forward
  sprawl: {
    headPropped: true,
    legCrossed: false,
    tossAxis: null,
    bones: {
      spine1: [-0.12, 0.05, -0.14],
      spine2: [0.02, 0.03, -0.12],
      spine3: [0.1, 0, -0.08],
      neck: [0.12, 0, -0.06],
      head: [-0.132, -0.432, 0.105],
      thighR: [-0.071, 0.253, 0.186],
      shinR: [-0.286, 0, 0],
      footR: [-0.084, -0.218, 0.17],
      thighL: [-0.041, -0.037, -0.234],
      shinL: [-0.084, 0, 0],
      footL: [-0.264, -0.004, -0.11],
      shoulderR: [0.08, 0.08, 0.06],
      upperArmR: [0.255, -0.402, -0.299],
      forearmR: [-1.228, -1.212, -0.591],
      handR: [-0.16, -0.59, 1.109],
      shoulderL: [0.06, -0.02, 0.2],
      upperArmL: [1.146, -0.513, 0.406],
      forearmL: [1.486, 0.543, -0.329],
      handL: [-0.331, 0.389, -0.245],
    },
  },
  // Right knee over the left, chin up, the deck raised beside him like a glass
  crossed: {
    headPropped: false,
    legCrossed: true,
    tossAxis: [-0.15, 0.99],
    bones: {
      spine1: [-0.12, 0, 0.05],
      spine2: [-0.04, 0, 0.04],
      spine3: [0.03, 0, 0.02],
      neck: [0.05, 0, 0],
      head: [-0.077, -0.092, -0.022],
      thighR: [-0.303, 0.556, -0.441],
      shinR: [0.053, 0, 0],
      footR: [0.349, -0.193, 0.314],
      thighL: [-0.105, -0.076, 0.149],
      shinL: [0.166, 0, 0],
      footL: [-0.486, 0.051, -0.277],
      shoulderR: [0.05, 0.04, 0.12],
      upperArmR: [0.184, -0.401, -0.11],
      forearmR: [2.146, 0.093, -0.817],
      handR: [-1.07, 0.565, 0.119],
      shoulderL: [0.05, -0.03, 0.12],
      upperArmL: [0.49, -0.312, 0.237],
      forearmL: [-0.539, -1.123, -0.455],
      handL: [-0.434, -0.451, -0.382],
    },
  },
  // Hunched forward over wide knees, head resting on his left hand, right forearm along his thigh
  brood: {
    headPropped: true,
    legCrossed: false,
    tossAxis: null,
    bones: {
      spine1: [0.14, 0, -0.12],
      spine2: [0.14, 0, -0.1],
      spine3: [0.1, 0, -0.05],
      neck: [0.1, 0, -0.04],
      head: [-0.494, -0.347, -0.012],
      thighR: [-0.16, 0.262, 0.44],
      shinR: [-0.128, 0, 0],
      footR: [-0.207, -0.279, -0.041],
      thighL: [-0.032, -0.098, -0.325],
      shinL: [-0.143, 0, 0],
      footL: [-0.211, 0.05, -0.063],
      shoulderR: [0.08, 0.08, 0.02],
      upperArmR: [0.759, -0.491, -0.084],
      forearmR: [-2.409, -1.181, -1.753],
      handR: [0.069, -0.632, 1.231],
      shoulderL: [0.06, -0.02, 0.2],
      upperArmL: [1.405, -0.607, 0.415],
      forearmL: [1.529, 0.549, -0.4],
      handL: [-0.429, 0.416, -0.216],
    },
  },
} satisfies Record<string, ThronePose>;

export type ThronePoseId = keyof typeof THRONE_POSES;

/** A random pose, never the same one twice in a row. */
export function pickThronePose(last?: string | null, random = Math.random()): ThronePoseId {
  const ids = (Object.keys(THRONE_POSES) as ThronePoseId[]).filter((id) => id !== last);
  return ids[Math.floor(random * ids.length)];
}

const LEG = /^(thigh|shin|foot)/;

/**
 * A pose of portfolio.config.ts as he sits now: home is the throne pose, and the hotspots that
 * don't move his legs keep them the way he was sitting.
 */
export function resolveSeatedPose(
  poses: Record<string, BoneRotations>,
  poseId: string,
  seat: ThronePose
): BoneRotations {
  const base = resolveFullPoseEuler(poses, 'base');
  if (poseId === 'base') return { ...base, ...seat.bones };
  const legs = Object.fromEntries(Object.entries(seat.bones).filter(([bone]) => LEG.test(bone)));
  return { ...base, ...legs, ...poses[poseId] };
}
