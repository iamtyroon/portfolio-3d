import * as THREE from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import {
  echoDistance,
  echoOpacity,
  echoPeel,
  FLOOR_Y,
  groundUnderHim,
  JOURNEY_LANDING,
  JOURNEY_READY,
  leaveSeat,
  pulseStrike,
} from '../core/journeyTimeline';
import { LimbPath, type Limb } from './limbPath';
import { createInkOutlineMaterial, type CelMaterial } from './materials';

/** public/models/journey.json, baked by scripts/build-journey-motion.mts. */
export interface JourneyMotion {
  fps: number;
  landing: number;
  walkSpeed: number;
  solid: { bones: Record<string, number[]>; hips: number[]; travel: number[] };
  stride: { seconds: number; bones: Record<string, number[]>; hips: number[] };
}

const HIPS = 'DEF-hips';
/** How much of the way to solid an echo comes while it is pointed at or chosen, and what the others keep. */
const EMPHASIS = 0.45;
const BACKGROUND = 0.55;
const FIGURE_HEIGHT = 1.72;
/** Ghosts draw after the floor, the furthest one first: see `sortEchoes`. */
const ECHO_ORDER = 10;

const _a = new THREE.Quaternion();
const _b = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/** Rotation keys at a fractional frame. A bone that never moves is stored as a single key. */
function sampleTurn(keys: number[], frame: number, out: THREE.Quaternion): THREE.Quaternion {
  if (keys.length === 4) return out.fromArray(keys);
  const last = keys.length / 4 - 1;
  const i = Math.min(last, Math.max(0, Math.floor(frame)));
  out.fromArray(keys, i * 4);
  return i === last ? out : out.slerp(_b.fromArray(keys, (i + 1) * 4), Math.max(0, frame - i));
}

function sampleVector(keys: number[], frame: number, out: THREE.Vector3): THREE.Vector3 {
  const last = keys.length / 3 - 1;
  const i = Math.min(last, Math.max(0, Math.floor(frame)));
  out.fromArray(keys, i * 3);
  return i === last ? out : out.lerp(_w.fromArray(keys, (i + 1) * 3), Math.max(0, frame - i));
}

function sampleNumber(keys: number[], frame: number): number {
  const i = Math.min(keys.length - 1, Math.max(0, Math.floor(frame)));
  return keys[i] + ((keys[i + 1] ?? keys[i]) - keys[i]) * Math.max(0, frame - i);
}

/** Soft round shadow that grounds a figure. */
function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(34,20,24,0.85)');
    g.addColorStop(0.4, 'rgba(34,20,24,0.42)');
    g.addColorStop(1, 'rgba(34,20,24,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

interface Echo {
  rig: THREE.Object3D;
  bones: Map<string, THREE.Object3D>;
  layers: THREE.Mesh[];
  body: CelMaterial;
  ink: THREE.MeshBasicMaterial;
  emphasis: number;
}

interface Figure {
  shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Invisible capsule the pointer picks. */
  target: THREE.Mesh;
}

export interface JourneyStageOptions {
  model: THREE.Object3D;
  /** A copy of the model with its outline, taken before anything was put on his head or in his hands. */
  rigTemplate: THREE.Object3D;
  motion: JourneyMotion;
  characterRoot: THREE.Object3D;
  /** His own outline, which flares as the pulse passes through him. */
  outline: THREE.MeshBasicMaterial;
  bodyMaterial: CelMaterial;
  /** A second material with the look of his body, for one ghost. */
  createBodyMaterial: () => CelMaterial;
}

/**
 * The figures of the Journey: moves the real mannequin off his throne and down his path, and keeps one
 * frozen ghost of him for every earlier career entry. Ghosts have their own skeletons and materials.
 */
export class JourneyStage {
  readonly group = new THREE.Group();
  readonly targets: THREE.Mesh[] = [];
  private readonly options: JourneyStageOptions;
  private readonly bones = new Map<string, THREE.Object3D>();
  /** How he sits, set aside while the walk is laid over it. */
  private readonly seated = new Map<string, THREE.Quaternion>();
  private readonly seatedHips = new THREE.Vector3();
  private isOverlaid = false;
  private readonly limbs: LimbPath[];
  private echoes: Echo[] = [];
  private figures: Figure[] = [];
  private readonly shadowTexture = createShadowTexture();
  private readonly shadowGeometry = new THREE.PlaneGeometry(0.72, 1.3).rotateX(-Math.PI / 2);
  private readonly targetGeometry = new THREE.CapsuleGeometry(0.27, FIGURE_HEIGHT - 0.54, 2, 8);
  private readonly accent = new THREE.Color();
  /** 0..1: someone is pointed at or chosen, and whether that is him today. */
  private attention = 0;
  private ownEmphasis = 0;
  private readonly inkColor = new THREE.Color();

  constructor(options: JourneyStageOptions) {
    this.options = options;
    this.group.name = 'Journey';
    this.group.visible = false;
    for (const name of Object.keys(options.motion.solid.bones)) {
      const bone = options.model.getObjectByName(name);
      if (!bone) continue;
      this.bones.set(name, bone);
      this.seated.set(name, bone.quaternion.clone());
    }
    this.seatedHips.copy(this.bones.get(HIPS)!.position);
    const limb = (kind: Limb['kind'], ...names: string[]) =>
      new LimbPath({ kind, bones: names.map((name) => this.bones.get(name)!) as Limb['bones'] });
    this.limbs = ['L', 'R'].flatMap((s) => [
      limb('leg', `DEF-thigh${s}`, `DEF-shin${s}`, `DEF-foot${s}`),
      limb('arm', `DEF-upper_arm${s}`, `DEF-forearm${s}`, `DEF-hand${s}`),
    ]);
  }

  get count(): number {
    return this.figures.length;
  }

  /** One figure per career entry, the present one included. */
  setCount(count: number) {
    if (count === this.count) return;
    this.disposeFigures();
    for (let i = 0; i < count; i++) {
      const shadow = new THREE.Mesh(
        this.shadowGeometry,
        new THREE.MeshBasicMaterial({ map: this.shadowTexture, transparent: true, depthWrite: false, opacity: 0 })
      );
      shadow.raycast = () => {};
      const target = new THREE.Mesh(this.targetGeometry);
      target.visible = false;
      target.userData.journeyIndex = i;
      this.group.add(shadow, target);
      this.figures.push({ shadow, target });
      this.targets.push(target);
      if (i > 0) this.echoes.push(this.createEcho());
    }
  }

  private createEcho(): Echo {
    const rig = cloneRig(this.options.rigTemplate);
    const bones = new Map<string, THREE.Object3D>();
    const body = this.options.createBodyMaterial();
    body.transparent = true;
    const ink = createInkOutlineMaterial('#000000', 0);
    ink.userData.outlineUniforms.uOutlineThickness = this.options.outline.userData.outlineUniforms.uOutlineThickness;
    ink.transparent = true;
    // Fills the depth buffer first, so a ghost never shows its own far arm through its chest
    const depth = new THREE.MeshBasicMaterial({
      colorWrite: false,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: body.polygonOffsetFactor,
      polygonOffsetUnits: body.polygonOffsetUnits,
    });

    const skins: THREE.SkinnedMesh[] = [];
    rig.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh);
      if (this.options.motion.stride.bones[o.name]) bones.set(o.name, o);
    });
    const layers: THREE.Mesh[] = [];
    for (const skin of skins) {
      const isOutline = skin.material === this.options.outline;
      skin.castShadow = skin.receiveShadow = false;
      skin.frustumCulled = false;
      skin.raycast = () => {};
      skin.material = isOutline ? ink : body;
      skin.userData.layer = isOutline ? 0.2 : 0.1;
      layers.push(skin);
      if (isOutline) continue;
      const fill = new THREE.SkinnedMesh(skin.geometry, depth);
      fill.bind(skin.skeleton, skin.bindMatrix);
      fill.frustumCulled = false;
      fill.raycast = () => {};
      fill.userData.layer = 0;
      skin.parent?.add(fill);
      layers.push(fill);
    }
    this.group.add(rig);
    return { rig, bones, layers, body, ink, emphasis: 0 };
  }

  /** World Z of a figure once the line stands still. */
  figureZ(index: number): number {
    const { travel } = this.options.motion.solid;
    const landed = travel[Math.round(JOURNEY_LANDING * this.options.motion.fps)];
    return this.startZ + landed - echoDistance(index, this.count);
  }
  private startZ = 0;

  /** World position of his hips at a story time, for the camera to follow. */
  bodyAt(story: number, out: THREE.Vector3): THREE.Vector3 {
    const { motion } = this.options;
    const frame = story * motion.fps;
    sampleVector(motion.solid.hips, frame, out);
    // The hips' own axes: Z up, -Y forward
    return out.set(out.x, out.z + groundUnderHim(story), this.startZ - out.y + sampleNumber(motion.solid.travel, frame));
  }

  /** Gives him back his seated pose. Call before posing him. */
  release() {
    if (!this.isOverlaid) return;
    for (const [name, bone] of this.bones) bone.quaternion.copy(this.seated.get(name)!);
    this.bones.get(HIPS)!.position.copy(this.seatedHips);
    this.isOverlaid = false;
  }

  /** Call once he is posed on his seat: takes him from there to where the story has him. */
  update(
    story: number,
    home: { x: number; z: number; rotationY: number },
    emphasised: number | null,
    accent: string,
    elapsedTime: number,
    dt: number
  ) {
    this.startZ = home.z;
    this.accent.set(accent);
    this.group.visible = story > 0;
    if (story <= 0) {
      this.attention = this.ownEmphasis = 0;
      return;
    }
    this.poseHim(story, home);
    this.breathe(story, elapsedTime);
    this.placeEchoes(story, home, emphasised, dt);
  }

  private poseHim(story: number, home: { x: number; z: number; rotationY: number }) {
    const { motion, characterRoot } = this.options;
    const frame = story * motion.fps;
    const weight = leaveSeat(story);
    const hips = this.bones.get(HIPS)!;
    const { position, rotation } = characterRoot;
    const isLeaving = weight < 1;
    if (isLeaving) {
      characterRoot.updateMatrixWorld(true);
      for (const limb of this.limbs) limb.readFrom();
    }
    for (const [name, bone] of this.bones) this.seated.get(name)!.copy(bone.quaternion);
    this.seatedHips.copy(hips.position);
    this.isOverlaid = true;
    const seat = { x: position.x, y: position.y, rotationY: rotation.y };

    const pose = (w: number) => {
      for (const [name, bone] of this.bones) {
        bone.quaternion.copy(this.seated.get(name)!).slerp(sampleTurn(motion.solid.bones[name], frame, _a), w);
      }
      hips.position.copy(this.seatedHips).lerp(sampleVector(motion.solid.hips, frame, _v), w);
      position.x = seat.x + (home.x - seat.x) * w;
      position.y = seat.y + (groundUnderHim(story) - seat.y) * w;
      position.z = home.z + sampleNumber(motion.solid.travel, frame);
      rotation.y = seat.rotationY + (home.rotationY - seat.rotationY) * w;
      characterRoot.updateMatrixWorld(true);
    };
    pose(1);
    if (!isLeaving) return;
    for (const limb of this.limbs) limb.readTo();
    pose(weight);
    for (const limb of this.limbs) limb.apply(weight);
  }

  /** The past is frozen; he is alive. */
  private breathe(story: number, elapsedTime: number) {
    const depth = 0.022 * THREE.MathUtils.smoothstep(story, JOURNEY_LANDING + 0.3, JOURNEY_READY);
    if (depth <= 0) return;
    const breath = Math.sin(elapsedTime * 1.85) * depth;
    this.bones.get('DEF-spine002')?.rotateX(-breath);
    this.bones.get('DEF-spine003')?.rotateX(-breath * 0.8);
    this.bones.get('DEF-neck')?.rotateX(breath * 1.2);
  }

  private placeEchoes(story: number, home: { x: number }, emphasised: number | null, dt: number) {
    const { motion, bodyMaterial } = this.options;
    const isOut = story > JOURNEY_LANDING;
    this.attention = THREE.MathUtils.damp(this.attention, emphasised === null ? 0 : 1, 6, dt);
    this.ownEmphasis = THREE.MathUtils.damp(this.ownEmphasis, emphasised === 0 ? 1 : 0, 9, dt);
    this.figures.forEach(({ shadow, target }, i) => {
      const peel = i === 0 ? 1 : echoPeel(i, this.count, story);
      const back = echoDistance(i, this.count) * peel;
      const frontZ = i === 0 ? this.bodyAt(story, _v).z - 0.02 : this.figureZ(0) - back + 0.02;
      shadow.position.set(home.x, FLOOR_Y + 0.008 + i * 0.0004, frontZ);
      target.position.set(home.x, FLOOR_Y + FIGURE_HEIGHT / 2, frontZ);
      target.updateMatrixWorld();
      if (i === 0) {
        shadow.material.opacity = THREE.MathUtils.smoothstep(story, 1.8, 2.5);
        return;
      }

      const echo = this.echoes[i - 1];
      echo.emphasis = THREE.MathUtils.damp(echo.emphasis, emphasised === i ? 1 : 0, 9, dt);
      echo.rig.visible = isOut && peel > 0;
      shadow.visible = echo.rig.visible;
      if (!echo.rig.visible) return;

      // Rewinds through his own walk to the moment it is frozen in, feet on the ground all the way
      const time = motion.stride.seconds / 2 - back / motion.walkSpeed;
      const frame = THREE.MathUtils.euclideanModulo(time, motion.stride.seconds) * motion.fps;
      for (const [name, bone] of echo.bones) sampleTurn(motion.stride.bones[name], frame, bone.quaternion);
      sampleVector(motion.stride.hips, frame, echo.bones.get(HIPS)!.position);
      echo.rig.position.set(home.x, FLOOR_Y, this.figureZ(0) - back);

      const settled = echoOpacity(i, this.count);
      const recede = 1 - (1 - BACKGROUND) * this.attention * (1 - echo.emphasis);
      const strength =
        settled * recede + (0.85 - settled) * Math.max(0, 1 - peel) + EMPHASIS * echo.emphasis * (1 - settled);
      echo.body.opacity = strength;
      echo.body.color.copy(bodyMaterial.color);
      echo.ink.opacity = Math.min(1, strength * 1.3 + 0.06);
      // The pulse runs down the line as a flare in the ink
      const flare = Math.max(1 - peel, echo.emphasis * 0.9);
      echo.ink.color.copy(this.inkColor).lerp(this.accent, flare);
      shadow.material.opacity = Math.min(1, 0.22 + strength * 0.8);
    });
  }

  /** Lights up his outline as the pulse strikes. Needs the theme's ink, so it can always go back to it. */
  strike(story: number, ink: string) {
    this.inkColor.set(ink);
    this.options.outline.color.copy(this.inkColor).lerp(this.accent, story > 0 ? Math.max(pulseStrike(story), this.ownEmphasis * 0.9) : 0);
  }

  /** Ghosts blend, so the ones behind have to be drawn first. */
  sortEchoes(camera: THREE.Camera) {
    if (!this.group.visible) return;
    const order = [...this.echoes].sort(
      (a, b) => b.rig.position.distanceToSquared(camera.position) - a.rig.position.distanceToSquared(camera.position)
    );
    order.forEach((echo, rank) => {
      for (const layer of echo.layers) layer.renderOrder = ECHO_ORDER + rank + layer.userData.layer;
    });
  }

  private disposeFigures() {
    for (const { rig, body, ink, layers } of this.echoes) {
      rig.removeFromParent();
      body.dispose();
      ink.dispose();
      for (const layer of layers) if (layer.userData.layer === 0) (layer.material as THREE.Material).dispose();
      for (const layer of layers) (layer as THREE.SkinnedMesh).skeleton.dispose();
    }
    for (const { shadow, target } of this.figures) {
      shadow.removeFromParent();
      shadow.material.dispose();
      target.removeFromParent();
    }
    this.echoes = [];
    this.figures = [];
    this.targets.length = 0;
  }
}
