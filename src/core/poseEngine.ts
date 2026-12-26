import type { BoneRotations, Vec3 } from '../config/schema.ts';
import { clamp01, easeInOutQuint } from './cameraSystem.ts';
import type { ThronePose } from './thronePoses.ts';

export type QuatTuple = [number, number, number, number];

/**
 * Resolves a hotspot pose by merging the 'base' seated pose with the hotspot's delta overrides.
 * Each hotspot pose in portfolio.config.ts only needs to list bones that change from 'base'.
 */
export function resolveFullPoseEuler(
  allPoses: Record<string, BoneRotations>,
  poseId: string
): BoneRotations {
  const base = allPoses.base || {};
  if (poseId === 'base' || !allPoses[poseId]) {
    return { ...base };
  }
  const override = allPoses[poseId];
  const merged: BoneRotations = { ...base };
  for (const [boneKey, euler] of Object.entries(override)) {
    merged[boneKey] = [euler[0], euler[1], euler[2]];
  }
  return merged;
}

/**
 * Converts XYZ Euler angles (radians) into a normalized quaternion [x, y, z, w].
 */
export function eulerToQuatTuple(rx: number, ry: number, rz: number): QuatTuple {
  const c1 = Math.cos(rx / 2);
  const c2 = Math.cos(ry / 2);
  const c3 = Math.cos(rz / 2);
  const s1 = Math.sin(rx / 2);
  const s2 = Math.sin(ry / 2);
  const s3 = Math.sin(rz / 2);

  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

/**
 * Multiplies two quaternions a * b.
 */
export function multiplyQuatTuples(a: QuatTuple, b: QuatTuple): QuatTuple {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

/**
 * Spherical linear interpolation (slerp) between two quaternions with shortest-arc handling.
 * Supports subtle spring overshoot (rawT slightly > 1.0) for expressive Spider-Verse follow-through.
 */
export function slerpQuatTuple(
  qa: QuatTuple,
  qb: QuatTuple,
  rawT: number,
  allowOvershoot = false
): QuatTuple {
  const t = allowOvershoot ? Math.max(0, Math.min(1.08, rawT)) : clamp01(rawT);
  if (t === 0) return [...qa];
  if (t === 1) return [...qb];

  let [x1, y1, z1, w1] = qa;
  let [x2, y2, z2, w2] = qb;

  let cosHalfTheta = w1 * w2 + x1 * x2 + y1 * y2 + z1 * z2;
  if (cosHalfTheta < 0) {
    w2 = -w2;
    x2 = -x2;
    y2 = -y2;
    z2 = -z2;
    cosHalfTheta = -cosHalfTheta;
  }

  if (cosHalfTheta >= 0.9995) {
    const x = x1 + t * (x2 - x1);
    const y = y1 + t * (y2 - y1);
    const z = z1 + t * (z2 - z1);
    const w = w1 + t * (w2 - w1);
    const len = Math.hypot(x, y, z, w) || 1;
    return [x / len, y / len, z / len, w / len];
  }

  const halfTheta = Math.acos(cosHalfTheta);
  const sinHalfTheta = Math.sqrt(1.0 - cosHalfTheta * cosHalfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;

  const rx = x1 * ratioA + x2 * ratioB;
  const ry = y1 * ratioA + y2 * ratioB;
  const rz = z1 * ratioA + z2 * ratioB;
  const rw = w1 * ratioA + w2 * ratioB;
  const len = Math.hypot(rx, ry, rz, rw) || 1;

  return [rx / len, ry / len, rz / len, rw / len];
}

/**
 * Smooth ease-in + spring-cushioned ease-out curve.
 * Uses a C2-continuous Quintic Hermite base so velocity and acceleration at t=0 are zero
 * (eliminating any sudden jerk at the start of a pose transition), then adds a soft
 * comic-book follow-through overshoot pulse near t=0.84 before settling cleanly to 1.0.
 */
export function easeOutSpringSnap(rawT: number, overshootStrength = 0.055): number {
  const t = clamp01(rawT);
  if (t === 0 || t === 1) return t;
  const base = easeInOutQuint(t);
  // Smooth bell-shaped overshoot pulse peaking around t=0.84 (> 1.0) and vanishing at t=0 and t=1
  const pulse = Math.sin(t * Math.PI) * Math.pow(t, 1.35) * (overshootStrength * 1.65);
  return base + pulse;
}

/**
 * Returns kinematic chain stagger parameters (delay, durationWindow, overshoot) per anatomical bone.
 * - Head & Neck lead the movement first (looking toward where the camera is going).
 * - Spine & Shoulders shift core weight second with an anticipation dip.
 * - Upper limbs drive next, followed by forearms/shins and finally hands/fingers/feet.
 */
export function getBoneKinematicTiming(boneKey: string): {
  delay: number;
  window: number;
  duration: number;
  overshoot: number;
  chainGroup: 'lead' | 'core' | 'proximal' | 'distal' | 'extremity';
  group: 'lead' | 'core' | 'proximal' | 'distal' | 'extremity';
} {
  if (boneKey === 'head' || boneKey === 'neck') {
    return { delay: 0.0, window: 0.68, duration: 0.68, overshoot: 0.032, chainGroup: 'lead', group: 'lead' };
  }
  if (
    boneKey === 'hips' ||
    boneKey.startsWith('spine') ||
    boneKey.startsWith('shoulder')
  ) {
    return { delay: 0.05, window: 0.74, duration: 0.74, overshoot: 0.028, chainGroup: 'core', group: 'core' };
  }
  if (boneKey.startsWith('upperArm') || boneKey.startsWith('thigh')) {
    return { delay: 0.10, window: 0.78, duration: 0.78, overshoot: 0.042, chainGroup: 'proximal', group: 'proximal' };
  }
  if (boneKey.startsWith('forearm') || boneKey.startsWith('shin')) {
    return { delay: 0.15, window: 0.80, duration: 0.80, overshoot: 0.052, chainGroup: 'distal', group: 'distal' };
  }
  return { delay: 0.20, window: 0.80, duration: 0.80, overshoot: 0.048, chainGroup: 'extremity', group: 'extremity' };
}

export type IdleBehaviorId =
  | 'breathing_rest'
  | 'curious_look_around'
  | 'shoulder_arm_stretch'
  | 'check_hand_and_wrist'
  | 'neck_crack_and_groove';

export interface IdleBehaviorSnapshot {
  behaviorId: IdleBehaviorId;
  behaviorLabel: string;
  slotIndex: number;
  phaseProgress: number; // 0..1 within the active behavior window (0 when in rest window)
  intensity: number; // Smooth C1 envelope 0..1
  boneOffsets: BoneRotations;
}

/**
 * Evaluates periodic, characterful idle behaviors for the 3D clay mannequin while waiting for user interaction:
 * - Slot 0: 'curious_look_around' — surveys the stage left-to-right with head, neck & upper spine follow-through.
 * - Slot 1: 'shoulder_arm_stretch' — deep inhale, dual shoulder roll, right arm reach & finger spread stretch.
 * - Slot 2: 'check_hand_and_wrist' — glances down at the phone in his left hand.
 * - Slot 3: 'neck_crack_and_groove' — Spider-Verse side-to-side neck roll loosening up with a rhythmic crossed-foot tap.
 *
 * Each slot lasts 7.5s (5.0s active expressive animation + 2.5s relaxed breathing interval), offset so the first
 * look-around behavior begins ~1.0s after scene start.
 */
export function evaluatePeriodicIdleBehavior(
  elapsedTime: number,
  activePoseId = 'base'
): IdleBehaviorSnapshot {
  const slotDuration = 7.5;
  const activeDuration = 5.0;
  const restLeadIn = 1.0;

  // Offset time so the first behavior triggers 1.0s after load
  const shiftedTime = Math.max(0, elapsedTime);
  const slotIndex = Math.floor(shiftedTime / slotDuration) % 4;
  const localSlotTime = shiftedTime - Math.floor(shiftedTime / slotDuration) * slotDuration;

  const behaviorOrder: Array<{ id: IdleBehaviorId; label: string }> = [
    { id: 'curious_look_around', label: 'Looking Around at Orbiting Stones' },
    { id: 'shoulder_arm_stretch', label: 'Shoulder Roll & Arm Stretch' },
    { id: 'check_hand_and_wrist', label: 'Inspecting Hand & Finger Flex' },
    { id: 'neck_crack_and_groove', label: 'Neck Roll & Foot Groove' },
  ];

  // Outside the active window [restLeadIn, restLeadIn + activeDuration], the character rests in pure breathing
  if (localSlotTime < restLeadIn || localSlotTime > restLeadIn + activeDuration) {
    return {
      behaviorId: 'breathing_rest',
      behaviorLabel: 'Relaxed Seated Breathing',
      slotIndex,
      phaseProgress: 0,
      intensity: 0,
      boneOffsets: {},
    };
  }

  const p = clamp01((localSlotTime - restLeadIn) / activeDuration);
  // Smooth raised-cosine bell envelope (0 at p=0 and p=1, 1.0 in the middle)
  const envelope = Math.sin(p * Math.PI);
  const smoothEnvelope = envelope * envelope * (3 - 2 * envelope);
  // Attenuate limb overrides when inside a dedicated hotspot pose so props (phone/cards) stay aligned
  const poseScale = activePoseId === 'base' ? 1.0 : 0.22;
  const w = smoothEnvelope * poseScale;

  const chosen = behaviorOrder[slotIndex];
  const offsets: BoneRotations = {};

  if (chosen.id === 'curious_look_around') {
    // Two-beat visual scan: first glances up-left (p < 0.5), then sweeps across to right-up (p > 0.5)
    const lookWaveYaw = Math.sin(p * Math.PI * 2); // +left then -right
    const lookWavePitch = -Math.sin(p * Math.PI) * 0.16 + Math.cos(p * Math.PI * 2) * 0.06;
    const headTiltZ = Math.sin(p * Math.PI * 2) * 0.11;

    offsets.spine1 = [0.03 * w, lookWaveYaw * 0.07 * w, 0];
    offsets.spine2 = [0.04 * w, lookWaveYaw * 0.11 * w, -headTiltZ * 0.25 * w];
    offsets.spine3 = [0.03 * w, lookWaveYaw * 0.13 * w, 0];
    offsets.neck = [lookWavePitch * 0.55 * w, lookWaveYaw * 0.24 * w, headTiltZ * 0.45 * w];
    offsets.head = [lookWavePitch * w, lookWaveYaw * 0.42 * w, headTiltZ * w];
    offsets.shoulderL = [0, lookWaveYaw * 0.06 * w, 0.04 * w];
    offsets.shoulderR = [0, -lookWaveYaw * 0.06 * w, -0.04 * w];
  } else if (chosen.id === 'shoulder_arm_stretch') {
    // Deep chest arch + dual shoulder roll + right arm reach upward/outward + finger spread
    const stretchArch = Math.sin(p * Math.PI);
    const wristRoll = Math.sin(p * Math.PI * 2);

    // Rolls forward off the backrest first, so the arch has room
    offsets.spine1 = [0.1 * stretchArch * w, 0.02 * w, 0];
    offsets.spine2 = [-0.03 * stretchArch * w, 0.04 * w, -0.04 * w];
    offsets.spine3 = [-0.04 * stretchArch * w, 0.03 * w, 0];
    offsets.neck = [-0.14 * stretchArch * w, -0.08 * w, 0.06 * w];
    offsets.head = [-0.18 * stretchArch * w, -0.12 * w, 0.08 * w];
    offsets.shoulderL = [0.10 * stretchArch * w, -0.06 * w, 0.14 * stretchArch * w];
    offsets.shoulderR = [0.12 * stretchArch * w, 0.08 * w, -0.16 * stretchArch * w];
    // Positive X on upperArmR lifts the right arm upward & forward above the knee while negative Z abducts it outward
    offsets.upperArmR = [0.38 * stretchArch * w, -0.08 * stretchArch * w, -0.16 * stretchArch * w];
    offsets.forearmR = [0.18 * stretchArch * w, wristRoll * 0.24 * w, -0.22 * stretchArch * w];
    offsets.handR = [-0.18 * stretchArch * w, wristRoll * 0.20 * w, 0.14 * w];
    offsets.index1R = [-0.24 * stretchArch * w, 0, -0.04 * w];
    offsets.middle1R = [-0.26 * stretchArch * w, 0, 0];
    offsets.ring1R = [-0.24 * stretchArch * w, 0, 0.04 * w];
    offsets.pinky1R = [-0.22 * stretchArch * w, 0, 0.08 * w];
  } else if (chosen.id === 'check_hand_and_wrist') {
    // Raises right forearm upward in front of chest, turns palm to inspect hand while looking down at it & rippling fingers
    const inspectHold = Math.sin(p * Math.PI);
    const wristTurn = Math.sin(p * Math.PI * 1.5);
    const ripple1 = Math.sin(p * Math.PI * 3.0);
    const ripple2 = Math.sin(p * Math.PI * 3.0 + 0.7);
    const ripple3 = Math.sin(p * Math.PI * 3.0 + 1.4);
    const ripple4 = Math.sin(p * Math.PI * 3.0 + 2.1);

    offsets.spine2 = [0.05 * inspectHold * w, -0.08 * inspectHold * w, -0.03 * w];
    offsets.neck = [0.14 * inspectHold * w, 0.18 * inspectHold * w, 0.05 * w];
    offsets.head = [0.22 * inspectHold * w, 0.24 * inspectHold * w, 0.08 * w];
    offsets.upperArmR = [0.28 * inspectHold * w, -0.06 * inspectHold * w, -0.10 * inspectHold * w];
    offsets.forearmR = [0.22 * inspectHold * w, wristTurn * 0.36 * w, -0.18 * inspectHold * w];
    offsets.handR = [-0.12 * inspectHold * w, wristTurn * 0.32 * w, Math.cos(p * Math.PI * 2) * 0.14 * w];
    offsets.thumb1R = [ripple1 * 0.22 * w, -0.15 * inspectHold * w, 0];
    offsets.index1R = [ripple1 * 0.28 * w, 0, 0];
    offsets.middle1R = [ripple2 * 0.28 * w, 0, 0];
    offsets.ring1R = [ripple3 * 0.28 * w, 0, 0];
    offsets.pinky1R = [ripple4 * 0.28 * w, 0, 0];
  } else if (chosen.id === 'neck_crack_and_groove') {
    // Side-to-side neck crack/roll + torso weight shift + a quick crossed-foot groove
    const neckTiltZ = Math.sin(p * Math.PI * 2) * 0.24;
    const neckYaw = Math.cos(p * Math.PI * 2) * 0.14;
    const footTap = Math.sin(p * Math.PI * 6);

    offsets.spine1 = [0.03 * w, -neckTiltZ * 0.18 * w, neckTiltZ * 0.16 * w];
    offsets.spine2 = [0.04 * w, neckYaw * 0.22 * w, neckTiltZ * 0.22 * w];
    offsets.neck = [-0.06 * w, neckYaw * 0.55 * w, neckTiltZ * 0.65 * w];
    offsets.head = [-0.08 * w, neckYaw * 0.75 * w, neckTiltZ * w];
    offsets.shoulderL = [-0.06 * Math.max(0, neckTiltZ) * w, 0, 0.10 * w];
    offsets.shoulderR = [-0.06 * Math.max(0, -neckTiltZ) * w, 0, -0.10 * w];
    offsets.footR = [footTap * 0.16 * w, Math.sin(p * Math.PI * 3) * 0.06 * w, 0];
  }

  return {
    behaviorId: chosen.id,
    behaviorLabel: chosen.label,
    slotIndex,
    phaseProgress: p,
    intensity: w,
    boneOffsets: offsets,
  };
}

/**
 * Computes rich, continuous multi-joint character animation so the mannequin is genuinely
 * animated at all times (breathing, contrapposto torso sway, rhythmic foot groove,
 * expressive wrist/finger articulation, periodic idle behaviors like looking around or stretching,
 * and pose-specific secondary loops).
 */
/** Arms carry the phone (left) and the deck (right): the big periodic idles stay off them. */
const CARRYING_ARM = /^(upperArm|forearm|hand)[LR]$/;
/** Fingers wrapped round the phone: any idle would push them through it. */
const PHONE_FINGERS = /^(index|middle|ring|pinky|thumb)\dL$/;

/** Idle deck toss loop (home view): seconds per loop, and the timeline within it. */
export const DECK_TOSS_PERIOD = 5;
const TOSS_WINDUP = 3.6;
const TOSS_RELEASE = 3.85;
const TOSS_AIRTIME = 0.8;
const TOSS_CATCH_SECONDS = 0.3;

/**
 * Where the idle deck toss is at time t: `air` is the flight progress 0..1 (null while the deck
 * rests on the palm), `lift` drives the right hand: dips before the toss (negative), flicks up
 * on release (positive), and dips again to absorb the catch. Shared by the arm acting below and
 * the deck in propsBuilder so they stay in step.
 */
export function deckTossState(t: number): { air: number | null; lift: number } {
  const u = ((t % DECK_TOSS_PERIOD) + DECK_TOSS_PERIOD) % DECK_TOSS_PERIOD;
  const pulse = (start: number, len: number) => {
    const k = (u - start) / len;
    return k > 0 && k < 1 ? Math.sin(k * Math.PI) : 0;
  };
  const land = TOSS_RELEASE + TOSS_AIRTIME;
  const lift =
    -0.6 * pulse(TOSS_WINDUP, TOSS_RELEASE - TOSS_WINDUP) +
    1.0 * pulse(TOSS_RELEASE, 0.3) -
    0.5 * pulse(land, TOSS_CATCH_SECONDS);
  const air = u >= TOSS_RELEASE && u < land ? (u - TOSS_RELEASE) / TOSS_AIRTIME : null;
  return { air, lift };
}

/** With his head resting on his left hand, how much of the head's idle motion and tracking is left. */
const PROPPED_HEAD_MOTION = 0.15;

export function computeIdleBreathingLayer(
  elapsedTime: number,
  activePoseId = 'base',
  seat?: ThronePose
): BoneRotations {
  const breath = Math.sin(elapsedTime * 1.85);
  const deepBreath = Math.cos(elapsedTime * 0.92);
  const slowDrift = Math.sin(elapsedTime * 0.78);
  const swayZ = Math.cos(elapsedTime * 1.15);
  const grooveBeat = Math.sin(elapsedTime * 3.1);
  const fingerWave = Math.sin(elapsedTime * 2.6);

  const layer: BoneRotations = {
    spine1: [breath * 0.032, slowDrift * 0.038, swayZ * 0.022],
    spine2: [breath * 0.042, slowDrift * 0.048, -swayZ * 0.026],
    spine3: [breath * 0.036, -slowDrift * 0.028, swayZ * 0.018],
    neck: [-breath * 0.024 + deepBreath * 0.018, slowDrift * 0.055, swayZ * 0.024],
    head: [-breath * 0.032 + deepBreath * 0.025, slowDrift * 0.075, -swayZ * 0.032],
    shoulderL: [breath * 0.022, slowDrift * 0.018, breath * 0.028],
    shoulderR: [breath * 0.022, -slowDrift * 0.018, -breath * 0.028],
    upperArmR: [breath * 0.028, slowDrift * 0.025, swayZ * 0.022],
    upperArmL: [swayZ * 0.024, -slowDrift * 0.022, -breath * 0.022],
    forearmR: [breath * 0.038 + Math.sin(elapsedTime * 2.2) * 0.032, slowDrift * 0.03, swayZ * 0.028],
    forearmL: [swayZ * 0.032, -slowDrift * 0.028, -breath * 0.028],
    handR: [Math.sin(elapsedTime * 2.2 + 0.5) * 0.055, swayZ * 0.042, breath * 0.03],
    handL: [Math.cos(elapsedTime * 2.0) * 0.045, -breath * 0.035, swayZ * 0.025],
    index1R: [fingerWave * 0.065, 0, 0],
    middle1R: [Math.sin(elapsedTime * 2.6 + 0.6) * 0.065, 0, 0],
    ring1R: [Math.sin(elapsedTime * 2.6 + 1.2) * 0.065, 0, 0],
    pinky1R: [Math.sin(elapsedTime * 2.6 + 1.8) * 0.065, 0, 0],
    index1L: [Math.cos(elapsedTime * 2.4) * 0.048, 0, 0],
    middle1L: [Math.cos(elapsedTime * 2.4 + 0.5) * 0.048, 0, 0],
    thighL: [breath * 0.018, -slowDrift * 0.015, 0],
    shinL: [-breath * 0.022, 0, 0],
    thighR: [swayZ * 0.018, slowDrift * 0.015, 0],
    shinR: [Math.sin(elapsedTime * 1.55) * 0.032, 0, 0],
    // The crossed foot bobs in bursts, the way a relaxed foot does; the planted one stays put
    footR: [
      grooveBeat * (0.05 + 0.11 * Math.max(0, Math.sin(elapsedTime * 0.37))),
      Math.cos(elapsedTime * 1.55) * 0.045,
      0,
    ],
  };

  // Layer periodic idle behaviors (looking around, shoulder/arm stretching, hand inspection, neck roll)
  const periodicBehavior = evaluatePeriodicIdleBehavior(elapsedTime, activePoseId);
  for (const [boneKey, deltaEuler] of Object.entries(periodicBehavior.boneOffsets)) {
    if (CARRYING_ARM.test(boneKey)) continue;
    const existing = layer[boneKey] || [0, 0, 0];
    layer[boneKey] = [
      existing[0] + deltaEuler[0],
      existing[1] + deltaEuler[1],
      existing[2] + deltaEuler[2],
    ];
  }

  for (const bone of Object.keys(layer)) if (PHONE_FINGERS.test(bone)) delete layer[bone];

  if (seat && !seat.legCrossed) {
    for (const bone of ['thighR', 'shinR', 'footR']) delete layer[bone];
  }

  // Pose-specific continuous character acting loops
  if (activePoseId === 'base') {
    // Idle deck toss: the right hand dips, flicks the deck up off the palm, and gives on the catch
    const { lift } = deckTossState(elapsedTime);
    const raise = (bone: string, angle: number, [x, z]: [number, number]) => {
      const e = layer[bone] || [0, 0, 0];
      layer[bone] = [e[0] + angle * x, e[1], e[2] + angle * z];
    };
    // +Z on handR raises the palm in every throne pose; the forearm's axis depends on the pose
    const armAxis = seat ? seat.tossAxis : ([0, 1] as [number, number]);
    if (armAxis) raise('forearmR', lift * 0.2, armAxis);
    raise('handR', lift * 0.22, [0, 1]);
    if (seat?.headPropped) {
      for (const bone of ['upperArmL', 'forearmL', 'handL']) delete layer[bone];
      for (const bone of ['neck', 'head', 'shoulderL']) {
        const [x, y, z] = layer[bone];
        layer[bone] = [x * PROPPED_HEAD_MOTION, y * PROPPED_HEAD_MOTION, z * PROPPED_HEAD_MOTION];
      }
    }
  } else if (activePoseId === 'glasses') {
    // Confident head nod
    layer.head = [-breath * 0.04 + Math.sin(elapsedTime * 1.4) * 0.045, slowDrift * 0.08, swayZ * 0.04];
  } else if (activePoseId === 'phone') {
    // Holds the screen still to read it (and to be tapped); the spine idle still moves him
    for (const bone of ['shoulderL', 'upperArmL', 'forearmL', 'handL']) delete layer[bone];
  }

  return layer;
}

/**
 * Clamped head & neck tracking toward the camera position in 360 degrees
 * so the mannequin loosely tracks the viewer as they orbit around the scene.
 */
export function computeHeadTrackingAngles(
  headWorldPos: Vec3,
  cameraWorldPos: Vec3,
  maxYawRad = 0.46,
  maxPitchRad = 0.30
): { yaw: number; pitch: number } {
  const dx = cameraWorldPos[0] - headWorldPos[0];
  const dy = cameraWorldPos[1] - headWorldPos[1];
  const dz = Math.max(0.15, Math.abs(cameraWorldPos[2] - headWorldPos[2]));

  const rawYaw = Math.atan2(dx, dz) * 0.48;
  const distXZ = Math.max(0.2, Math.hypot(dx, cameraWorldPos[2] - headWorldPos[2]));
  const rawPitch = -Math.atan2(dy, distXZ) * 0.38;

  const yaw = Math.max(-maxYawRad, Math.min(maxYawRad, rawYaw));
  const pitch = Math.max(-maxPitchRad, Math.min(maxPitchRad, rawPitch));
  return { yaw, pitch };
}

/**
 * Blends from source pose Euler map to target pose Euler map via staggered kinematic
 * quaternion slerp, mid-transition anticipation arc, spring overshoot, and continuous pose acting.
 */
export function evaluateBlendedPoseQuaternions(
  fromPose: BoneRotations,
  toPose: BoneRotations,
  rawProgress: number,
  elapsedTime: number,
  headTrack?: { yaw: number; pitch: number },
  activePoseId = 'base',
  /** Hotspot 3: the deck throw's rotation for a bone right now, played over the pose (see deckThrow). */
  performance?: (boneKey: string) => QuatTuple | null,
  /** How he sits on the throne (see thronePoses). */
  seat?: ThronePose
): Record<string, QuatTuple> {
  const p = clamp01(rawProgress);
  const idle = computeIdleBreathingLayer(elapsedTime, activePoseId, seat);
  const track = activePoseId === 'base' && seat?.headPropped ? PROPPED_HEAD_MOTION : 1;
  const allKeys = new Set([
    ...Object.keys(fromPose),
    ...Object.keys(toPose),
    ...Object.keys(idle),
  ]);

  // Global mid-transition anticipation wave (0 at p=0 and p=1, peaks at p=0.5)
  const transitionArc = Math.sin(p * Math.PI);

  const result: Record<string, QuatTuple> = {};
  for (const key of allKeys) {
    const f = fromPose[key] || [0, 0, 0];
    const t = toPose[key] || [0, 0, 0];

    // Compute per-bone staggered local progress
    const kin = getBoneKinematicTiming(key);
    const localRaw =
      p <= 0
        ? 0
        : p >= 1
        ? 1
        : clamp01((p - kin.delay) / kin.window);
    const boneProgress = easeOutSpringSnap(localRaw, kin.overshoot);

    const qFrom = eulerToQuatTuple(f[0], f[1], f[2]);
    const qTo = performance?.(key) ?? eulerToQuatTuple(t[0], t[1], t[2]);
    let qBlend = slerpQuatTuple(qFrom, qTo, boneProgress, true);

    // Layer mid-transition anticipation & secondary motion arc (vanishes at p=0 and p=1)
    if (transitionArc > 0.001) {
      let ax = 0;
      const ay = 0;
      let az = 0;

      if (key === 'spine1') {
        ax = transitionArc * 0.085;
      } else if (key === 'spine2') {
        ax = transitionArc * 0.065;
        az = transitionArc * 0.032;
      } else if (key === 'neck') {
        ax = -transitionArc * 0.055;
      } else if (
        key.startsWith('index') ||
        key.startsWith('middle') ||
        key.startsWith('ring') ||
        key.startsWith('pinky')
      ) {
        ax = -transitionArc * 0.18;
      }

      if (ax !== 0 || ay !== 0 || az !== 0) {
        qBlend = multiplyQuatTuples(qBlend, eulerToQuatTuple(ax, ay, az));
      }
    }

    const idl = idle[key];
    if (idl) {
      let ix = idl[0];
      let iy = idl[1];
      const iz = idl[2];
      if (headTrack && key === 'head') {
        ix += headTrack.pitch * 0.68 * track;
        iy += headTrack.yaw * 0.68 * track;
      } else if (headTrack && key === 'neck') {
        ix += headTrack.pitch * 0.36 * track;
        iy += headTrack.yaw * 0.36 * track;
      }
      const qIdle = eulerToQuatTuple(ix, iy, iz);
      qBlend = multiplyQuatTuples(qBlend, qIdle);
    }
    result[key] = qBlend;
  }
  return result;
}

