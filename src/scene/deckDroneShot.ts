import * as THREE from 'three';
import { DECK_BURST, DECK_CATCH, DECK_LAUNCH } from '../core/deckThrow';
import type { CameraShot } from '../config/schema';

/** World-space points the Hotspot 3 drone shot flies past. Read live from the bones each frame. */
export interface DroneAnchors {
  /** Toes of the foot planted on the dais (his left). */
  foot: THREE.Vector3;
  /** Toes of his right foot: up on the left knee, or on the floor, depending on how he sits. */
  shoe: THREE.Vector3;
  /** Throwing hand (his right). */
  palm: THREE.Vector3;
  chest: THREE.Vector3;
}

/**
 * Track value: [azimuth, radius, height, targetX, targetY, targetZ, fov, rollDeg]. The position is
 * polar around the throne, so no blend between two keys can cut through it.
 * Azimuth 0 is in front of him and grows toward his left.
 */
export interface Key {
  t: number;
  v: number[];
}

/** Story seconds until the drone shot settles on the wide shot. */
export const DRONE_SECONDS = 7.55;
/** Vertical axis the drone circles: the middle of the throne. */
const AXIS_Z = 0.1;
/** Extra real seconds for the opening when the flight starts right behind the throne. */
const BEHIND_START_SECONDS = 0.9;
/** Story time at which the drone reaches his foot. */
const FOOT = 0.85;

const { smoothstep } = THREE.MathUtils;

const startAzimuth = (start: CameraShot) => Math.atan2(start.position[0], start.position[2] - AXIS_Z);

/**
 * Speed ramp for the whole Hotspot 3 sequence (camera, deck and acting share this clock): story
 * seconds per real second. Real time through the dive and the lap, deep slow motion while the
 * cards scatter, a shorter dip as he grabs the first card, then an easy glide out.
 */
export function deckStoryRate(story: number, start?: CameraShot): number {
  const scatter = smoothstep(story, DECK_LAUNCH + 0.15, DECK_BURST) * (1 - smoothstep(story, DECK_BURST + 0.45, DECK_CATCH - 0.25));
  const grab = smoothstep(story, DECK_CATCH - 0.2, DECK_CATCH) * (1 - smoothstep(story, DECK_CATCH + 0.05, DECK_CATCH + 0.45));
  const rate = 1 - 0.7 * scatter - 0.45 * grab;
  if (!start || story >= FOOT) return rate;
  const behind = Math.abs(startAzimuth(start)) / Math.PI;
  return rate / (1 + (BEHIND_START_SECONDS / FOOT) * behind * behind);
}

/**
 * Cubic Hermite through timed keys. Tangents are finite differences of the neighbours (smooth
 * speed through every key, no stops) and zero at both ends (eases out of the start, into the end).
 */
export function sampleTrack(keys: Key[], t: number): number[] {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0].v.slice();
  if (t >= keys[n - 1].t) return keys[n - 1].v.slice();
  let i = 0;
  while (t > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.t - a.t;
  const s = (t - a.t) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const tangent = (k: number, d: number) =>
    k === 0 || k === n - 1
      ? 0
      : (keys[k + 1].v[d] - keys[k - 1].v[d]) / (keys[k + 1].t - keys[k - 1].t);
  return a.v.map((av, d) => h00 * av + h10 * h * tangent(i, d) + h01 * b.v[d] + h11 * h * tangent(i + 1, d));
}

/**
 * Guide path for the Hotspot 3 drone shot, one lap that never reverses: dives from wherever the
 * camera is to his planted foot, slows to curl round it and up the shin, banks round the back of the
 * throne and comes out low on his throwing side as he flicks the deck up. It chases the deck,
 * arcs round the burst in slow motion, drops to the front as he grabs the first card, then eases
 * back to the wide shot.
 * Returns [posX, posY, posZ, targetX, targetY, targetZ, fov, rollDeg].
 */
export function deckDroneGuide(start: CameraShot, end: CameraShot, a: DroneAnchors, t: number): number[] {
  const { foot, shoe, palm, chest } = a;
  const deg = Math.PI / 180;
  const lap = Math.PI * 2;
  const entryAz = THREE.MathUtils.clamp(startAzimuth(start) * 0.4, -20 * deg, -6 * deg);
  const wide = end.position.map((p, d) => end.target[d] + (p - end.target[d]) * 1.2);
  const key = (time: number, az: number, r: number, y: number, target: number[], fov: number, roll = 0): Key => ({
    t: time,
    v: [az, r, y, ...target, fov, roll],
  });
  const sole = [foot.x, foot.y + 0.05, foot.z - 0.06];
  const keys: Key[] = [
    key(
      0,
      startAzimuth(start),
      Math.hypot(start.position[0], start.position[2] - AXIS_Z),
      start.position[1],
      start.target,
      start.fov,
      start.rollDeg
    ),
    // Arrives beside his planted foot, already turning, so it brushes past instead of ramming it
    key(FOOT, entryAz, 1.24, 0.2, sole, 50, -4),
    // Slows and curls round the toes at a steady distance, then climbs the shin past the other shoe
    key(1.3, 14 * deg, 1.1, 0.13, sole, 50, -5),
    key(1.7, 36 * deg, 1.12, 0.3, [sole[0], sole[1] + 0.14, sole[2] - 0.02], 51, -3),
    key(2.05, 64 * deg, 1.2, 0.68, [shoe.x * 0.6, Math.max(shoe.y, 0.45) + 0.05, shoe.z - 0.3], 53),
    // The lap: over his left armrest, high across the back, down his right side
    key(2.4, 108 * deg, 1.34, 1.12, [chest.x, chest.y + 0.08, chest.z], 56),
    key(2.78, 172 * deg, 1.45, 1.45, [0, 1.05, -0.1], 56),
    key(3.16, 236 * deg, 1.4, 1.22, [0, 0.95, 0.05], 56),
    key(3.5, 286 * deg, 1.2, 0.85, [palm.x, palm.y + 0.05, palm.z], 54),
    // Low at his throwing side, looking up the arm as the deck leaves the hand
    key(DECK_LAUNCH, 312 * deg, 1.12, 0.7, [palm.x * 0.7, palm.y + 0.3, palm.z], 56),
    // Chases the deck up, then hangs in slow motion, arcing round the burst with his face below it
    key(DECK_BURST, 319 * deg, 1.06, 1.32, [chest.x - 0.05, chest.y + 0.76, chest.z + 0.1], 52),
    key(DECK_BURST + 0.45, 338 * deg, 1.12, 1.64, [chest.x - 0.05, chest.y + 0.7, chest.z + 0.1], 52),
    // Drops with the first card and slides to the front as he grabs it
    key(DECK_CATCH, 352 * deg, 1.22, 1.22, [chest.x * 0.4 + palm.x * 0.45, chest.y + 0.36, chest.z + 0.1], 46),
    key(DECK_CATCH + 0.7, 357 * deg, 1.55, 1.08, [end.target[0], end.target[1] + 0.12, end.target[2]], 44),
    key(
      DRONE_SECONDS,
      Math.atan2(wide[0], wide[2] - AXIS_Z) + lap,
      Math.hypot(wide[0], wide[2] - AXIS_Z),
      wide[1],
      end.target,
      end.fov + 4,
      end.rollDeg
    ),
  ];
  const [az, r, y, ...rest] = sampleTrack(keys, t);
  return [Math.sin(az) * r, y, AXIS_Z + Math.cos(az) * r, ...rest];
}
/** Fixed integration step: frame-rate independent spring behaviour. */
const STEP = 1 / 240;
/** Body: carries a little momentum through the turns without wobbling. */
const BODY_OMEGA = 12;
const BODY_ZETA = 0.8;
/** Aim: the operator's framing lags the body slightly and settles more softly. */
const AIM_OMEGA = 8;
const AIM_ZETA = 0.85;
/** Bank: degrees of roll per m/s² of sideways acceleration, and its limit. */
const BANK_PER_ACCEL = 1.1;
const BANK_MAX = 22;
/** Extra FOV per m/s of speed (sense of speed), and its limit. */
const FOV_PER_SPEED = 1.1;
const FOV_KICK_MAX = 7;

const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * Physical camera that flies the guide path: a spring-damper body tracking the guide with
 * velocity feed-forward, so it holds the line on straights but carries momentum through tight
 * turns (overshoot + recovery). It banks into turns from its own sideways acceleration, widens
 * the lens with speed, and adds a little hover float.
 */
export class DroneRig {
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private aimVel = new THREE.Vector3();
  private guidePos = new THREE.Vector3();
  private guideAim = new THREE.Vector3();
  private prevGuidePos = new THREE.Vector3();
  private prevGuideAim = new THREE.Vector3();
  private accel = new THREE.Vector3();
  private outPos = new THREE.Vector3();
  private outAim = new THREE.Vector3();
  private bank = 0;
  private fovKick = 0;
  private time = 0;
  /** Real time and story time at the previous update, to spread story time over the substeps. */
  private lastT = 0;
  private lastStory = 0;
  private _f = new THREE.Vector3();
  private _r = new THREE.Vector3();
  private _up = new THREE.Vector3(0, 1, 0);

  /** `banking` scales how far it leans into turns: 1 is a racing drone, 0 stays level. */
  constructor(private readonly banking = 1) {}

  reset(start: CameraShot) {
    this.pos.fromArray(start.position);
    this.aim.fromArray(start.target);
    this.prevGuidePos.copy(this.pos);
    this.prevGuideAim.copy(this.aim);
    this.vel.set(0, 0, 0);
    this.aimVel.set(0, 0, 0);
    this.bank = 0;
    this.fovKick = 0;
    this.time = 0;
    this.lastT = 0;
    this.lastStory = 0;
  }

  /**
   * Advances to real time t (seconds since the hotspot opened; drives the physics) at story time
   * `story` (drives the guide path, see deckDroneGuide for its values) and returns the camera shot.
   */
  update(end: CameraShot, guideAt: (story: number) => number[], t: number, story: number): CameraShot {
    const span = t - this.lastT;
    const storyAt = (rt: number) =>
      span > 1e-6 ? this.lastStory + (story - this.lastStory) * THREE.MathUtils.clamp((rt - this.lastT) / span, 0, 1) : story;
    // Whole fixed steps only; the leftover fraction is extrapolated below (no frame-rate jitter)
    const steps = Math.min(60, Math.floor(Math.max(0, t - this.time) / STEP + 1e-6));
    for (let i = 0; i < steps; i++) {
      this.time += STEP;
      const g = guideAt(storyAt(this.time));
      this.guidePos.set(g[0], g[1], g[2]);
      this.guideAim.set(g[3], g[4], g[5]);
      this.springStep(this.pos, this.vel, this.guidePos, this.prevGuidePos, BODY_OMEGA, BODY_ZETA, true);
      this.springStep(this.aim, this.aimVel, this.guideAim, this.prevGuideAim, AIM_OMEGA, AIM_ZETA, false);
      this.prevGuidePos.copy(this.guidePos);
      this.prevGuideAim.copy(this.guideAim);
    }
    if (t - this.time > STEP) this.time = t - STEP; // long stall (tab hidden): don't replay it
    const alpha = THREE.MathUtils.clamp((t - this.time) / STEP, 0, 1);
    this.outPos.copy(this.pos).addScaledVector(this.vel, alpha * STEP);
    this.outAim.copy(this.aim).addScaledVector(this.aimVel, alpha * STEP);
    const guide = guideAt(story);
    this.lastT = t;
    this.lastStory = story;

    // Bank into turns: sideways acceleration relative to the view (camera.rotateZ(+) banks left)
    this._f.subVectors(this.outAim, this.outPos).normalize();
    this._r.crossVectors(this._f, this._up).normalize();
    const lateral = this.accel.dot(this._r);
    const bankTarget = THREE.MathUtils.clamp(-lateral * BANK_PER_ACCEL, -BANK_MAX, BANK_MAX);
    const fovTarget = Math.min(FOV_KICK_MAX, this.vel.length() * FOV_PER_SPEED);
    const lerpK = 1 - Math.exp(-6 * Math.max(STEP, steps * STEP));
    this.bank += (bankTarget - this.bank) * lerpK;
    this.fovKick += (fovTarget - this.fovKick) * lerpK;

    // Hover float: a few millimetres of slow drift so it never looks locked to a rail
    const fx = Math.sin(t * 1.7) * 0.004 + Math.sin(t * 3.1 + 1.3) * 0.002;
    const fy = Math.sin(t * 1.3 + 0.7) * 0.004 + Math.sin(t * 2.6) * 0.002;
    return {
      ...end,
      position: [this.outPos.x + fx, this.outPos.y + fy, this.outPos.z],
      target: [this.outAim.x + fx * 0.5, this.outAim.y + fy * 0.5, this.outAim.z],
      fov: guide[6] + this.fovKick,
      rollDeg: wrapDeg(guide[7] + this.bank * this.banking),
    };
  }

  private springStep(
    x: THREE.Vector3,
    v: THREE.Vector3,
    goal: THREE.Vector3,
    prevGoal: THREE.Vector3,
    omega: number,
    zeta: number,
    trackAccel: boolean
  ) {
    // a = w^2 (goal - x) + 2 z w (goalVel - v): follows the guide without lag, but its momentum
    // makes it run wide of sharp turns and swing back (the overshoot)
    const gvx = (goal.x - prevGoal.x) / STEP;
    const gvy = (goal.y - prevGoal.y) / STEP;
    const gvz = (goal.z - prevGoal.z) / STEP;
    const w2 = omega * omega;
    const c = 2 * zeta * omega;
    const ax = w2 * (goal.x - x.x) + c * (gvx - v.x);
    const ay = w2 * (goal.y - x.y) + c * (gvy - v.y);
    const az = w2 * (goal.z - x.z) + c * (gvz - v.z);
    v.x += ax * STEP;
    v.y += ay * STEP;
    v.z += az * STEP;
    x.addScaledVector(v, STEP);
    if (trackAccel) this.accel.set(ax, ay, az);
  }
}
