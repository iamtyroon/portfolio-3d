/**
 * Bakes public/models/journey.json: how he rises from the throne and walks forward in Hotspot 4.
 *
 * Run:  npx tsx scripts/build-journey-motion.mts <AnimationLibrary_Godot_Standard.glb>
 *
 * Source: Quaternius Universal Animation Library (CC0), the library the mannequin comes from, so the
 * clips fit his skeleton as they are. Sitting_Exit is joined to Walk_Loop with leg IK holding every
 * planted foot still. Metres and seconds; +Z is forward and the floor under him is y = 0.
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const FPS = 30;
/** Ground speed of Walk_Loop: at this pace its planted feet stand still. */
const WALK_SPEED = 1.05;
const WALK_CYCLE = 4 / 3;
/** Walk_Loop time at which `travel` is 0, so that his left foot stays where it was when he sat. */
const WALK_ORIGIN = 0.133;
/** Walk_Loop times: standing on both feet, and the heel strike that ends the walk (one cycle and a step on). */
const WALK_START = 0.285;
const WALK_LAND = WALK_CYCLE * 1.5;
/** Story seconds: the first step, and the end of the motion. */
const STEP_OFF = 1.85;
const END = 5;

const source = process.argv[2];
if (!source) throw new Error('Usage: npx tsx scripts/build-journey-motion.mts <AnimationLibrary_Godot_Standard.glb>');
(globalThis as { self?: unknown }).self = globalThis;
const file = fs.readFileSync(source);
const gltf = await new GLTFLoader().parseAsync(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer,
  ''
);
const scene = gltf.scene;
const bones: THREE.Object3D[] = [];
scene.traverse((o) => {
  if (o.name.startsWith('DEF-')) bones.push(o);
});
const bone = (name: string) => bones.find((b) => b.name === THREE.PropertyBinding.sanitizeNodeName(name))!;
const hips = bone('DEF-hips');

const { smoothstep, lerp } = THREE.MathUtils;

interface Pose {
  quats: THREE.Quaternion[];
  hips: THREE.Vector3;
}
/** A clip's pose at a time: every bone's own rotation plus where the hips are. */
function sampler(clipName: string): (time: number) => Pose {
  const clip = gltf.animations.find((a) => a.name === clipName)!;
  const track = (name: string) => clip.tracks.find((t) => t.name === name)!;
  const rotations = bones.map((b) => (track(`${b.name}.quaternion`) as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant());
  const position = (track(`${hips.name}.position`) as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
  return (time) => ({
    quats: rotations.map((r) => new THREE.Quaternion().fromArray(Array.from(r.evaluate(time)))),
    hips: new THREE.Vector3().fromArray(Array.from(position.evaluate(time))),
  });
}
const rise = sampler('Sitting_Exit');
const walkClip = sampler('Walk_Loop');
const walk = (time: number) => walkClip(((time % WALK_CYCLE) + WALK_CYCLE) % WALK_CYCLE);

function apply(pose: Pose, travel: number) {
  bones.forEach((b, i) => b.quaternion.copy(pose.quats[i]));
  hips.position.copy(pose.hips);
  scene.position.z = travel;
  scene.updateMatrixWorld(true);
}

interface Foot {
  position: THREE.Vector3;
  turn: THREE.Quaternion;
}
const legs = (['L', 'R'] as const).map((s) => ({
  thigh: bone(`DEF-thigh.${s}`),
  shin: bone(`DEF-shin.${s}`),
  foot: bone(`DEF-foot.${s}`),
}));
const leftToeZ = () => bone('DEF-toe.L').getWorldPosition(new THREE.Vector3()).z;
const footOf = (leg: (typeof legs)[number]): Foot => ({
  position: leg.foot.getWorldPosition(new THREE.Vector3()),
  turn: leg.foot.getWorldQuaternion(new THREE.Quaternion()),
});
const mixFeet = (a: Foot, b: Foot, t: number): Foot => ({
  position: a.position.clone().lerp(b.position, t),
  turn: a.turn.clone().slerp(b.turn, t),
});

function turnBone(b: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  const swing = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  setWorldTurn(b, swing.multiply(b.getWorldQuaternion(new THREE.Quaternion())));
}
function setWorldTurn(b: THREE.Object3D, world: THREE.Quaternion) {
  b.quaternion.copy(b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
  b.updateWorldMatrix(false, true);
}

/** Bends the leg until the foot is at `goal`. Returns how far short it fell. */
function plant({ thigh, shin, foot }: (typeof legs)[number], goal: Foot): number {
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  const hip = at(thigh);
  const knee = at(shin);
  const upper = knee.distanceTo(hip);
  const lower = at(foot).distanceTo(knee);
  const line = goal.position.clone().sub(hip);
  const reach = Math.min(line.length(), (upper + lower) * 0.9995);
  const missed = line.length() - reach;
  line.normalize();
  const along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach);
  // Knees forward: the clip's own knee says nothing while the leg is nearly straight
  const bend = new THREE.Vector3(0, 0, 1);
  bend.addScaledVector(line, -bend.dot(line)).normalize();
  const newKnee = hip.clone().addScaledVector(line, along).addScaledVector(bend, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
  turnBone(thigh, knee.sub(hip), newKnee.clone().sub(hip));
  turnBone(shin, at(foot).sub(newKnee), goal.position.clone().sub(newKnee));
  setWorldTurn(foot, goal.turn);
  return missed;
}

apply(rise(0), 0);
const [seatedL, seatedR] = legs.map(footOf);
const travelAt = (w: number) => WALK_SPEED * (w - WALK_ORIGIN);
apply(walk(WALK_LAND), travelAt(WALK_LAND));
const landedToeZ = leftToeZ();

/** Walk_Loop time at every baked frame: eases into the walk, hangs before the last foot lands, then settles. */
const STEPS = 20;
const walkTimes: number[] = [];
let landing = 0;
for (let i = 0, w = WALK_START; i <= END * FPS; i++) {
  walkTimes.push(w);
  for (let k = 0; k < STEPS; k++) {
    const t = (i + k / STEPS) / FPS;
    const hang = smoothstep(w, WALK_LAND - 0.3, WALK_LAND - 0.12) * (1 - smoothstep(w, WALK_LAND - 0.05, WALK_LAND));
    const settle = Math.min(1, Math.max(0, (WALK_LAND + 0.105 - w) / 0.1));
    w += (smoothstep(t, STEP_OFF, STEP_OFF + 0.6) * 1.12 * (1 - 0.5 * hang) * (w > WALK_LAND ? settle : 1)) / FPS / STEPS;
    if (!landing && w >= WALK_LAND) landing = t;
  }
}

const frames = { quats: bones.map(() => [] as number[]), hips: [] as number[], travel: [] as number[] };
let worstReach = 0;
walkTimes.forEach((w, i) => {
  const t = i / FPS;
  const a = rise(1.02 * smoothstep(t, 0.35, 1.85) * 0.35 + 1.02 * THREE.MathUtils.clamp((t - 0.45) / 1.25, 0, 1) * 0.65);
  const b = walk(w);
  const intoWalk = smoothstep(t, 1.35, 2.05);
  const travel = smoothstep(t, 0.95, 1.75) * travelAt(w);

  // Where the walk itself puts his feet
  apply(b, travel);
  const [walkL, walkR] = legs.map(footOf);
  // The clip is already lifting his back foot there: he stays standing on its toes
  if (w > WALK_LAND) walkL.position.z += landedToeZ - leftToeZ();

  // His stance on the throne is wider than his walk: keep the planted foot there until it lifts
  walkL.position.x += (seatedL.position.x - walkL.position.x) * (1 - smoothstep(w, 0.72, 1.15));
  const left = mixFeet(seatedL, walkL, intoWalk);
  const right = mixFeet(seatedR, walkR, smoothstep(w, WALK_START + 0.015, 0.55));

  const pose: Pose = {
    quats: a.quats.map((q, k) => q.clone().slerp(b.quats[k], intoWalk)),
    hips: a.hips.clone().lerp(b.hips, intoWalk),
  };
  // Weight over the left foot while the right one is in the air for the first time
  pose.hips.x += 0.055 * smoothstep(t, 1.5, STEP_OFF + 0.2) * (1 - smoothstep(w, 0.5, 0.75));
  // Soft knees while both feet are down (the hips' own Z is up)
  pose.hips.z -= 0.026 * smoothstep(t, 1.35, 1.7) * (1 - smoothstep(w, 0.36, 0.55));
  // ...and his weight sinks into the last step
  pose.hips.z -= 0.022 * smoothstep(w, WALK_LAND - 0.02, WALK_LAND + 0.08);
  apply(pose, travel);
  worstReach = Math.max(worstReach, plant(legs[0], left), plant(legs[1], right));

  bones.forEach((o, k) => frames.quats[k].push(...o.quaternion.toArray()));
  frames.hips.push(...hips.position.toArray());
  frames.travel.push(travel);
});

const round = (values: number[], digits = 4) => values.map((v) => Number(v.toFixed(digits)));
/** Neighbouring keys on the same side of the 4D sphere, and a still bone stored as one key. */
function packTurns(values: number[]): number[] {
  const out = values.slice();
  for (let i = 4; i < out.length; i += 4) {
    const dot = out[i] * out[i - 4] + out[i + 1] * out[i - 3] + out[i + 2] * out[i - 2] + out[i + 3] * out[i - 1];
    if (dot < 0) for (let k = 0; k < 4; k++) out[i + k] *= -1;
  }
  const isStill = out.every((v, i) => Math.abs(v - out[i % 4]) < 2e-4);
  return round(isStill ? out.slice(0, 4) : out);
}
const pack = (quats: number[][]) => Object.fromEntries(bones.map((b, i) => [b.name, packTurns(quats[i])]));

const cycleKeys = Math.round(WALK_CYCLE * FPS);
const cycle = Array.from({ length: cycleKeys + 1 }, (_, i) => walkClip((i / cycleKeys) * WALK_CYCLE));
const out = {
  fps: FPS,
  /** Story seconds at which the last foot lands. */
  landing: Number(landing.toFixed(3)),
  walkSpeed: WALK_SPEED,
  solid: { bones: pack(frames.quats), hips: round(frames.hips), travel: round(frames.travel) },
  /** One stride, which starts and ends on the left heel; the walk lands half way through it. */
  stride: {
    seconds: WALK_CYCLE,
    bones: pack(bones.map((_, k) => cycle.flatMap((p) => p.quats[k].toArray()))),
    hips: round(cycle.flatMap((p) => p.hips.toArray())),
  },
};
const target = 'public/models/journey.json';
fs.writeFileSync(target, JSON.stringify(out));
console.log(
  `Wrote ${target} (${(fs.statSync(target).size / 1024).toFixed(0)} KB): lands at ${out.landing}s, ` +
    `travels ${lerp(0, frames.travel.at(-1)!, 1).toFixed(2)} m, leg reach missed by ${(worstReach * 1000).toFixed(1)} mm`
);
