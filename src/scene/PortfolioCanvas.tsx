import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneRig } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BoneRotations, CameraShot, HotspotId, Vec3 } from '../config/schema';
import {
  clamp01,
  computeCameraShake,
  easeOutFastSlow,
  evaluateCameraFlight,
  evaluateCurvedPath,
  evaluateSlowTurntableOrbit,
} from '../core/cameraSystem';
import {
  computeHeadTrackingAngles,
  easeOutSpringSnap,
  evaluateBlendedPoseQuaternions,
  evaluatePeriodicIdleBehavior,
  getBoneKinematicTiming,
  IdleBehaviorSnapshot,
} from '../core/poseEngine';
import { pickThronePose, resolveSeatedPose, THRONE_POSES, type ThronePose } from '../core/thronePoses';
import { createDeckThrowActing, DECK_BURST, DECK_CATCH, DECK_FAN_OPEN, DECK_LAUNCH } from '../core/deckThrow';
import { evaluateHotspotTimeline } from '../core/hotspotRunner';
import { INTERVIEW_CUT, INTERVIEW_MOODS, interviewPose } from '../core/interview';
import { THRONE_DEPTH, throneSink } from '../core/journeyTimeline';
import { soundEngine } from '../core/soundEngine';
import { hotspotMarkers, type MarkerPoint } from '../core/hotspotMagnet';
import { FrameGovernor, isLite, parseTier, pixelRatioFor, QUALITY, tierForGpu, type QualityTier } from '../core/quality';
import { usePortfolioStore } from '../core/store';
import { PHONE_BEZEL, PHONE_H, PHONE_W } from '../cards/phone/phoneHome';
import {
  createCreaseEdgeLines,
  createInkOutlineMaterial,
  createSpiderVerseMaterial,
  setRimAccents,
} from './materials';
import {
  buildGlassesProp,
  buildPhonePropWithFloatingSocials,
  createProjectCardFan,
  HandGrip,
  PHONE_IN_HAND_POINTS,
  ProjectCardFanController,
} from './propsBuilder';
import { BoneSpring } from './boneSpring';
import { ArmContact } from './armContact';
import { DRONE_SECONDS, deckDroneGuide, DroneRig, deckStoryRate } from './deckDroneShot';
import { BodyCollider, CapsuleSpec, fitCapsuleRadii } from './bodyCollider';
import { setUpThrone, type Throne } from './throne';
import { HotspotGlow } from './hotspotGlow';
import { Journey } from './journey';
import { SkillActing } from './skillActing';
import { floorTransform, SkillFlight, STEEP, THRONE_Z } from './skillCamera';
import { MAP_PX } from '../core/skillLayout';
import { SKILL_MAP_HALF, skillMap } from '../core/skillMap';
import { JourneyStage, type JourneyMotion } from './journeyStage';
import { createWatercolorSky } from './watercolorSky';

// Pre-allocated module-scope scratch objects for zero GC inside requestAnimationFrame
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _vec3Head = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _quatDelta = new THREE.Quaternion();
const _quatTarget = new THREE.Quaternion();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

type PhoneScreenPoint = { x: number; y: number };

function getPhoneScreenTransform(
  [topLeft, topRight, bottomRight, bottomLeft]: readonly [
    PhoneScreenPoint,
    PhoneScreenPoint,
    PhoneScreenPoint,
    PhoneScreenPoint,
  ],
  width: number,
  height: number
): string {
  const dx1 = topRight.x - bottomRight.x;
  const dx2 = bottomLeft.x - bottomRight.x;
  const dx3 = topLeft.x - topRight.x + bottomRight.x - bottomLeft.x;
  const dy1 = topRight.y - bottomRight.y;
  const dy2 = bottomLeft.y - bottomRight.y;
  const dy3 = topLeft.y - topRight.y + bottomRight.y - bottomLeft.y;

  let g = 0;
  let h = 0;
  if (Math.abs(dx3) + Math.abs(dy3) > 1e-6) {
    const denominator = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(denominator) > 1e-6) {
      g = (dx3 * dy2 - dx2 * dy3) / denominator;
      h = (dx1 * dy3 - dx3 * dy1) / denominator;
    }
  }

  const a = topRight.x - topLeft.x + g * topRight.x;
  const b = topRight.y - topLeft.y + g * topRight.y;
  const c = bottomLeft.x - topLeft.x + h * bottomLeft.x;
  const d = bottomLeft.y - topLeft.y + h * bottomLeft.y;
  const values = [
    a / width,
    b / width,
    0,
    g / width,
    c / height,
    d / height,
    0,
    h / height,
    0,
    0,
    1,
    0,
    topLeft.x,
    topLeft.y,
    0,
    1,
  ];

  return `matrix3d(${values.map((value) => value.toFixed(6)).join(',')})`;
}

export type BlenderViewPreset =
  | 'home'
  | 'front'
  | 'right'
  | 'left'
  | 'back'
  | 'top'
  | 'iso'
  | 'reset';

export interface PortfolioSceneBridge {
  getCurrentCameraShot: () => CameraShot;
  replayCurrentHotspotTransition: () => void;
  setBlenderViewPreset: (preset: BlenderViewPreset) => void;
  getCameraWidgetState: () => {
    freeMode: boolean;
    thetaDeg: number;
    phiDeg: number;
    distance: number;
  };
  getTimelineSnapshot: () => {
    poseProgress: number;
    cameraProgress: number;
    dofProgress: number;
    lineProgress: number;
    cardProgress: number;
  };
  getIdleBehaviorState: () => IdleBehaviorSnapshot;
  triggerIdleBehaviorSlot: (slotIndex: number) => void;
}

declare global {
  interface Window {
    __portfolioSceneBridge?: PortfolioSceneBridge;
  }
}

/**
 * Helper to snapshot an interpolated Euler pose at any mid-transition moment
 * so mid-move retargeting preserves per-bone kinematic stagger state cleanly.
 */
function snapshotStaggeredPoseEuler(
  fromPose: BoneRotations,
  toPose: BoneRotations,
  poseProgress: number
): BoneRotations {
  const p = clamp01(poseProgress);
  const out: BoneRotations = {};
  const keys = new Set([...Object.keys(fromPose), ...Object.keys(toPose)]);
  for (const key of keys) {
    const f = fromPose[key] || [0, 0, 0];
    const t = toPose[key] || [0, 0, 0];
    const { delay, duration } = getBoneKinematicTiming(key);
    const localRaw = clamp01((p - delay) / duration);
    const localT = easeOutSpringSnap(localRaw);
    out[key] = [
      f[0] + (t[0] - f[0]) * localT,
      f[1] + (t[1] - f[1]) * localT,
      f[2] + (t[2] - f[2]) * localT,
    ];
  }
  return out;
}

/**
 * Spider-Verse dot particles filling the air around the stage. Three THREE.Points layers
 * (fine / mid / bold dots) so sizes vary; each dot drifts up, sways, and wraps back to the floor.
 * Points face the camera, shrink with distance and take scene fog, so they read as depth, not decals.
 */
function createKirbyDust(
  accentColor: string,
  secondaryAccent: string
): {
  group: THREE.Group;
  update: (elapsedTime: number) => void;
  setPresence: (presence: number) => void;
  setDensity: (dust: number, showClusters: boolean) => void;
} {
  const group = new THREE.Group();
  group.name = 'SpiderVerseDotDust';

  // Crisp round dot sprite (hard edge = printed halftone, tiny falloff to avoid aliasing)
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.82, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const dotTex = new THREE.CanvasTexture(canvas);

  const ink = new THREE.Color('#0B0A0E');
  const accent = new THREE.Color(accentColor);
  const secondary = new THREE.Color(secondaryAccent);

  const Y_MIN = -0.35;
  const Y_SPAN = 3.4;
  const layers = [
    { count: 700, size: 0.045, opacity: 0.5 },
    { count: 260, size: 0.08, opacity: 0.7 },
    { count: 70, size: 0.13, opacity: 0.85 },
  ];

  let seed = 90210;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const systems = layers.map(({ count, size, opacity }) => {
    const base = new Float32Array(count * 3);
    const motion = new Float32Array(count * 4); // rise speed, sway freq, sway amp, phase
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Uniform over a wide disc around the stage so the whole volume has air in it
      const r = 0.35 + Math.sqrt(rand()) * 4.4;
      const a = rand() * Math.PI * 2;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = rand() * Y_SPAN;
      base[i * 3 + 2] = Math.sin(a) * r + 0.24;
      motion[i * 4] = 0.015 + rand() * 0.045;
      motion[i * 4 + 1] = 0.2 + rand() * 0.5;
      motion[i * 4 + 2] = 0.03 + rand() * 0.09;
      motion[i * 4 + 3] = rand() * Math.PI * 2;
      const pick = rand();
      const c = pick < 0.78 ? ink : pick < 0.92 ? accent : secondary;
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: dotTex,
      vertexColors: true,
      transparent: true,
      opacity,
      alphaTest: 0.2,
      depthWrite: false,
      sizeAttenuation: true,
      fog: true,
    });
    // Dots shrink away right in front of the lens, so none blots out the drone shot
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <fog_vertex>',
        '#include <fog_vertex>\n  gl_PointSize *= smoothstep(0.25, 1.2, -mvPosition.z);'
      );
    };
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.raycast = () => {};
    group.add(points);
    return { count, drawn: count, geo, base, motion, positions, mat, size, attr: geo.attributes.position as THREE.BufferAttribute };
  });

  // Clusters on top of the dust: "bubbling" ones boil in place (dots swell, pop and respawn),
  // "swarm" ones drift around the stage together, each dot wobbling in formation.
  interface ClusterDot {
    sprite: THREE.Sprite;
    offset: THREE.Vector3;
    maxSize: number;
    phase: number;
    speed: number;
  }
  interface DotCluster {
    group: THREE.Group;
    kind: 'bubble' | 'swarm';
    dots: ClusterDot[];
    center: THREE.Vector3;
    orbitRadius: number;
    orbitSpeed: number;
    angle: number;
    spread: number;
  }
  const spriteMats = [ink, ink, ink, accent, secondary].map(
    (c) => new THREE.SpriteMaterial({ map: dotTex, color: c, alphaTest: 0.2, fog: true, depthWrite: false })
  );
  // Clusters shrink away in front of the lens too
  for (const mat of spriteMats) {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        'vec2 rotatedPosition;',
        'alignedPosition *= smoothstep(0.6, 2.2, -mvPosition.z);\n  vec2 rotatedPosition;'
      );
    };
  }
  const randomOffset = (spread: number, out: THREE.Vector3) =>
    out.set((rand() - 0.5) * 2, (rand() - 0.5) * 2, (rand() - 0.5) * 2).multiplyScalar(spread);

  const clusters: DotCluster[] = [];
  const CLUSTER_COUNT = 16;
  for (let c = 0; c < CLUSTER_COUNT; c++) {
    const kind: DotCluster['kind'] = c % 2 === 0 ? 'bubble' : 'swarm';
    const clusterGroup = new THREE.Group();
    const angle = rand() * Math.PI * 2;
    const orbitRadius = 1.0 + rand() * 2.4;
    const center = new THREE.Vector3(
      Math.cos(angle) * orbitRadius,
      0.1 + rand() * 2.2,
      Math.sin(angle) * orbitRadius + 0.24
    );
    const spread = kind === 'bubble' ? 0.06 + rand() * 0.06 : 0.1 + rand() * 0.12;
    const mat = spriteMats[Math.floor(rand() * spriteMats.length)];
    const dots: ClusterDot[] = [];
    const dotCount = 6 + Math.floor(rand() * 8);
    for (let k = 0; k < dotCount; k++) {
      const sprite = new THREE.Sprite(rand() < 0.85 ? mat : spriteMats[Math.floor(rand() * spriteMats.length)]);
      sprite.raycast = () => {};
      const offset = randomOffset(spread, new THREE.Vector3());
      sprite.position.copy(offset);
      clusterGroup.add(sprite);
      dots.push({
        sprite,
        offset,
        maxSize: 0.025 + rand() * (k === 0 ? 0.07 : 0.04),
        phase: rand(),
        speed: 0.25 + rand() * 0.45,
      });
    }
    clusterGroup.position.copy(center);
    group.add(clusterGroup);
    clusters.push({
      group: clusterGroup,
      kind,
      dots,
      center,
      orbitRadius,
      orbitSpeed: (rand() < 0.5 ? 1 : -1) * (0.04 + rand() * 0.06),
      angle,
      spread,
    });
  }

  /** Draws only a share of the dust, for slow machines. */
  let hasClusters = true;
  function setDensity(dust: number, showClusters: boolean) {
    hasClusters = showClusters;
    for (const cluster of clusters) cluster.group.visible = showClusters;
    for (const sys of systems) {
      sys.drawn = Math.round(sys.count * dust);
      sys.geo.setDrawRange(0, sys.drawn);
    }
  }

  let lastT = 0;
  function updateClusters(t: number) {
    const dt = Math.max(0, Math.min(0.1, t - lastT));
    lastT = t;
    for (const cl of clusters) {
      if (cl.kind === 'swarm') {
        // Whole cluster travels a slow loop around the stage with a vertical wave
        cl.angle += cl.orbitSpeed * dt;
        cl.group.position.set(
          Math.cos(cl.angle) * cl.orbitRadius,
          cl.center.y + Math.sin(t * 0.4 + cl.orbitRadius) * 0.25,
          Math.sin(cl.angle) * cl.orbitRadius + 0.24
        );
      } else {
        cl.group.position.set(
          cl.center.x + Math.sin(t * 0.3 + cl.angle) * 0.05,
          cl.center.y + Math.sin(t * 0.5 + cl.angle) * 0.04,
          cl.center.z
        );
      }
      for (const d of cl.dots) {
        if (cl.kind === 'bubble') {
          // Each dot swells and pops on its own cycle, respawning somewhere new in the cluster
          const prev = d.phase;
          d.phase = (d.phase + dt * d.speed) % 1;
          if (d.phase < prev) randomOffset(cl.spread, d.offset);
          d.sprite.position.set(d.offset.x, d.offset.y + d.phase * 0.04, d.offset.z);
          d.sprite.scale.setScalar(d.maxSize * Math.sin(d.phase * Math.PI));
        } else {
          d.sprite.position.set(
            d.offset.x + Math.sin(t * 1.3 + d.phase * 9) * 0.02,
            d.offset.y + Math.cos(t * 1.1 + d.phase * 7) * 0.02,
            d.offset.z
          );
          d.sprite.scale.setScalar(d.maxSize * (0.85 + Math.sin(t * 2 + d.phase * 6) * 0.15));
        }
      }
    }
  }

  function update(t: number) {
    if (!group.visible) return;
    if (hasClusters) updateClusters(t);
    for (const sys of systems) {
      const { drawn, base, motion, positions } = sys;
      for (let i = 0; i < drawn; i++) {
        const rise = motion[i * 4];
        const f = motion[i * 4 + 1];
        const amp = motion[i * 4 + 2];
        const ph = motion[i * 4 + 3];
        positions[i * 3] = base[i * 3] + Math.sin(t * f + ph) * amp;
        positions[i * 3 + 1] = Y_MIN + ((base[i * 3 + 1] + t * rise) % Y_SPAN);
        positions[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * f * 0.8 + ph) * amp;
      }
      sys.attr.needsUpdate = true;
    }
  }
  update(0);

  /** Shrinks every dot away, 1..0, to leave a clear floor. */
  let shown = 1;
  function setPresence(presence: number) {
    if (presence === shown) return;
    shown = presence;
    group.visible = presence > 0;
    for (const { mat, size } of systems) mat.size = size * presence;
    for (const cluster of clusters) cluster.group.scale.setScalar(Math.max(1e-3, presence));
  }

  return { group, update, setPresence, setDensity };
}

const POOL_OPACITY = 0.48;
const POOL_EDGE_OPACITY = 0.65;

/**
 * Builds the 360° Sumi-e / Persona 5 / Spider-Verse Stage Floor & Floating Kirby Krackle Dots
 * so the top-down intro descent and 360° orbit look artistic from every angle.
 */
function buildWatercolorKirbyStageEnvironment(
  outlineColor: string,
  accentColor: string,
  secondaryAccent: string
): {
  stageGroup: THREE.Group;
  kirbyDust: Pick<ReturnType<typeof createKirbyDust>, 'update' | 'setDensity'>;
  /** Shows or fades the dark pool the throne stands in. */
  setPool: (strength: number) => void;
  /** Fades the dust, compass ticks and outer rings, 1..0: the skill graph takes their place. */
  setDressing: (strength: number) => void;
} {
  const stageGroup = new THREE.Group();
  stageGroup.name = 'WatercolorKirbyStageFloor';

  const floorY = -0.32;

  // 1. Subtle sumi-wash shadow pool under the throne's launch pad
  const plinthGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.04, 32);
  const plinthMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#221E24'),
    transparent: true,
    opacity: POOL_OPACITY,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.set(0, floorY - 0.02, 0.24);
  plinthMesh.raycast = () => {};
  stageGroup.add(plinthMesh);

  const plinthEdges = createCreaseEdgeLines(plinthGeo, outlineColor, 20, POOL_EDGE_OPACITY);
  plinthMesh.add(plinthEdges);

  // 2. Concentric sumi-ink & crimson turntable rings (visible during top-down camera pan)
  const radii = [1.22, 1.95, 2.85, 3.95];
  const faded: { mat: THREE.Material; opacity: number; mesh: THREE.Object3D }[] = [];
  radii.forEach((r, idx) => {
    const ringGeo = new THREE.RingGeometry(
      r,
      r + (idx === 0 ? 0.022 : 0.012),
      64
    );
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(idx === 0 ? accentColor : outlineColor),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: idx === 0 ? 0.62 : 0.22 - idx * 0.04,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(0, floorY + 0.004, 0.24);
    ringMesh.raycast = () => {};
    stageGroup.add(ringMesh);
    if (idx > 0) faded.push({ mat: ringMat, opacity: ringMat.opacity, mesh: ringMesh });
  });

  // 3. Subtle radial degree tick lines
  const tickPts: THREE.Vector3[] = [];
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const rInner = i % 2 === 0 ? 1.28 : 1.78;
    const rOuter = 1.95;
    tickPts.push(
      new THREE.Vector3(
        Math.cos(ang) * rInner,
        floorY + 0.006,
        Math.sin(ang) * rInner + 0.24
      ),
      new THREE.Vector3(
        Math.cos(ang) * rOuter,
        floorY + 0.006,
        Math.sin(ang) * rOuter + 0.24
      )
    );
  }
  const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
  const tickLines = new THREE.LineSegments(
    tickGeo,
    new THREE.LineBasicMaterial({
      color: new THREE.Color(outlineColor),
      transparent: true,
      opacity: 0.22,
    })
  );
  tickLines.raycast = () => {};
  faded.push({ mat: tickLines.material, opacity: tickLines.material.opacity, mesh: tickLines });
  stageGroup.add(tickLines);

  // 4. Spider-Verse dot ambience: single halftone dots hanging in the air like dust
  const kirbyDust = createKirbyDust(accentColor, secondaryAccent);
  stageGroup.add(kirbyDust.group);

  const setPool = (strength: number) => {
    plinthMesh.visible = strength > 0;
    plinthMat.opacity = POOL_OPACITY * strength;
    (plinthEdges.material as THREE.LineBasicMaterial).opacity = POOL_EDGE_OPACITY * strength;
  };

  const setDressing = (strength: number) => {
    kirbyDust.setPresence(strength);
    for (const { mat, opacity, mesh } of faded) {
      mat.opacity = opacity * strength;
      mesh.visible = strength > 0;
    }
  };

  return { stageGroup, kirbyDust, setPool, setDressing };
}

/** Journey: how far a drag has to go to count as a swipe, and the rest between two wheel steps. */
const JOURNEY_SWIPE_PX = 50;
const JOURNEY_WHEEL_MS = 420;

/** Leaving the skill graph for a project: how long its lines retract before the camera drops. */
const SKILL_EXIT_SECONDS = 0.34;
/** The deck is already on its way up then, so the camera falls through the cards as they burst. */
const SKILL_EXIT_STORY = DECK_LAUNCH - 0.55;
/** How far his head turns after a skill, in radians, and how far he looks down at the floor. */
const GAZE_YAW = 0.95;
const GAZE_PITCH = 0.2;
/** A jolt felt from eleven metres up has to be bigger to be seen. */
const OVERHEAD_SHAKE = 5;

/** Hotspot 3 at rest, seen from where its drone shot ends (see deckDroneGuide). */
const deckWideShot = (shot: CameraShot): CameraShot => ({
  ...shot,
  position: shot.position.map((p, i) => shot.target[i] + (p - shot.target[i]) * 1.2) as Vec3,
  fov: shot.fov + 4,
});

/** Without the reflected room light of the higher tiers, the plain light has to make up for it. */
const LITE_AMBIENT = 2.5;

/** Home camera sweep: radians either side of the front, and its pace (one full sweep in ~45s). */
const HOME_SWEEP_ANGLE = 0.95;
const HOME_SWEEP_SPEED = 0.14;

/** How he sits this visit: random on every load. `?pose=king` picks one (see THRONE_POSES). */
const visitSeat: ThronePose = (() => {
  const asked = new URLSearchParams(window.location.search).get('pose');
  if (asked && Object.hasOwn(THRONE_POSES, asked)) return THRONE_POSES[asked as keyof typeof THRONE_POSES];
  let last: string | null = null;
  try {
    last = localStorage.getItem('throne_pose_last');
  } catch {
    // Storage blocked: any pose will do
  }
  const id = pickThronePose(last);
  try {
    localStorage.setItem('throne_pose_last', id);
  } catch {
    // Storage blocked: he may sit the same way twice
  }
  return THRONE_POSES[id];
})();
/** The editor edits the 'base' pose, so he sits in it while the editor is open. */
const currentSeat = () => (usePortfolioStore.getState().editorOpen ? THRONE_POSES.lounge : visitSeat);
const seatedPose = (poses: Record<string, BoneRotations>, poseId: string) =>
  resolveSeatedPose(poses, poseId, currentSeat());

export const PortfolioCanvas: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialStore = usePortfolioStore.getState();
    const initialTheme = initialStore.config.theme;

    // 1. Renderer setup. How fast this GPU paints the sky decides what the rest may cost. Smooth edges
    // are fixed when a renderer is made, so a slow GPU gets a new one without them.
    const createRenderer = (antialias: boolean) => {
      const next = new THREE.WebGLRenderer({ antialias, powerPreference: 'high-performance' });
      // Asking for errors waits for every shader in turn
      next.debug.checkShaderErrors = import.meta.env.DEV;
      return { renderer: next, watercolorSky: createWatercolorSky(next) };
    };
    const askedTier = parseTier(new URLSearchParams(window.location.search).get('quality'));
    let made: ReturnType<typeof createRenderer>;
    let tier: QualityTier;
    try {
      made = createRenderer(true);
      tier = askedTier ?? tierForGpu(made.watercolorSky.paintMs);
      if (isLite(tier)) {
        made.watercolorSky.dispose();
        made.renderer.dispose();
        made.renderer.forceContextLoss();
        made = createRenderer(false);
      }
    } catch (error: unknown) {
      console.error('WebGL renderer failed to start', error);
      initialStore.setWebglLost(true);
      return;
    }
    const { renderer, watercolorSky } = made;
    const governor = new FrameGovernor(tier);
    const lite = isLite(tier);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    // The ground cuts off the throne as it sinks (Hotspot 4)
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = !lite;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    renderer.domElement.setAttribute('data-testid', 'portfolio-webgl-canvas');
    renderer.domElement.className = 'w-full h-full block outline-none select-none touch-none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      usePortfolioStore.getState().setWebglLost(true);
    };
    const onContextRestored = () => {
      usePortfolioStore.getState().setWebglLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    // 2. Scene, Japanese Watercolor Sky Dome & Soft Atmospheric Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialTheme.backdropColor);
    scene.fog = new THREE.FogExp2(initialTheme.backdropColor, 0.032);

    scene.add(watercolorSky.mesh);

    if (!lite) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      pmremGenerator.dispose();
    }

    // 3. Camera
    const camera = new THREE.PerspectiveCamera(
      initialStore.config.homeCamera.fov,
      (container.clientWidth || 1440) / (container.clientHeight || 900),
      0.16,
      60
    );

    // 4. Soft Color-Graded Cel-Shaded Ambient + Studio Lighting Rig
    // Enhances the mannequin's 3D anatomical depth with warm ivory-apricot top light and cool sumi-indigo shadow fill
    const ambientGradeLight = new THREE.AmbientLight('#EDD8C6', lite ? LITE_AMBIENT : 0.65);
    scene.add(ambientGradeLight);

    const hemiLight = new THREE.HemisphereLight('#FFF5E8', '#463A66', 1.05);
    hemiLight.position.set(0, 8, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 2.25);
    keyLight.position.set(2.8, 4.6, 3.6);
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const d = 3.0;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#BAE6FD', 0.88);
    fillLight.position.set(-3.4, 1.8, 2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FECDD3', 1.6);
    rimLight.position.set(-1.5, 3.2, -3.5);
    scene.add(rimLight);

    // Soft contact shadow disc on the ground under the throne
    const contactShadowGeo = new THREE.CircleGeometry(0.54, 28);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#221418'),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadowMesh.position.set(0, -0.355, 0.04);
    scene.add(contactShadowMesh);

    // 5. Scene Groups & Controllers
    const worldRoot = new THREE.Group();
    scene.add(worldRoot);

    const { stageGroup, kirbyDust, setPool, setDressing } =
      buildWatercolorKirbyStageEnvironment(
        initialTheme.outlineColor,
        initialTheme.accentColor,
        initialTheme.secondaryAccent
      );
    worldRoot.add(stageGroup);

    const fitToWindow = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(pixelRatioFor(QUALITY[governor.tier], w, h, window.devicePixelRatio));
      renderer.setSize(w, h);
    };
    const applyQuality = () => {
      const { shadows, liveSky, dust, clusters } = QUALITY[governor.tier];
      keyLight.castShadow = shadows;
      watercolorSky.setLive(liveSky);
      kirbyDust.setDensity(dust, clusters);
      fitToWindow();
      document.documentElement.dataset.quality = governor.tier;
    };
    applyQuality();

    const characterRoot = new THREE.Group();
    characterRoot.position.fromArray(initialStore.config.character.position);
    characterRoot.rotation.y = initialStore.config.character.rotationY;
    characterRoot.scale.setScalar(initialStore.config.character.scale);
    worldRoot.add(characterRoot);

    const createMannequinMaterial = () =>
      createSpiderVerseMaterial({
        baseColor: initialTheme.mannequinColor,
        shadeColor: initialTheme.mannequinShadeColor,
        rimColor: '#FDE68A',
        accentColor: initialTheme.accentColor,
        secondaryAccent: initialTheme.secondaryAccent,
        halftoneIntensity: initialTheme.halftoneIntensity,
        roughness: 0.84,
        flatShading: false,
        isLite: lite,
      });
    const mannequinMat = createMannequinMaterial();
    const hotspotGlow = new HotspotGlow();
    hotspotGlow.paintOn(mannequinMat, ['glasses', 'phone', 'hand', 'shoes']);

    const outlineMat = createInkOutlineMaterial(
      initialTheme.outlineColor,
      initialTheme.outlineThickness
    );

    const bonesByGlbName: Map<string, THREE.Object3D> = new Map();
    const baseSeatedQuatByGlbName: Map<string, THREE.Quaternion> = new Map();

    const getBoneByGlbName = (name: string): THREE.Object3D | undefined => {
      return (
        bonesByGlbName.get(name) ||
        bonesByGlbName.get(name.replace(/\./g, '')) ||
        bonesByGlbName.get(THREE.PropertyBinding.sanitizeNodeName(name))
      );
    };

    const makeGrip = (): HandGrip => ({
      palm: new THREE.Vector3(),
      pinch: new THREE.Vector3(),
      fingers: new THREE.Vector3(),
      across: new THREE.Vector3(),
      normal: new THREE.Vector3(),
    });
    /**
     * His collision body: capsules along the bones. Radii are fallbacks; the real ones are fitted
     * to the mesh when it loads (fitCapsuleRadii). 'headTop' is a virtual point above the head
     * joint. The palm is three capsules fanned from the wrist plus one across the knuckles.
     */
    const BODY_CAPSULES: CapsuleSpec[] = [
      ['hips', 'spine2', 0.11, 'torso'],
      ['spine2', 'spine3', 0.11, 'torso'],
      ['spine3', 'neck', 0.1, 'torso'],
      // Wide parts get a cross capsule so their width doesn't inflate the spine capsule
      ['upperArmL', 'upperArmR', 0.08, 'torso', 'spine3'],
      ['thighL', 'thighR', 0.09, 'torso', 'hips'],
      ['neck', 'head', 0.045, 'head'],
      ['head', 'headTop', 0.08, 'head'],
      ...(['L', 'R'] as const).flatMap((s): CapsuleSpec[] => [
        [`shoulder${s}`, `upperArm${s}`, 0.05, `arm${s}`],
        [`upperArm${s}`, `forearm${s}`, 0.045, `arm${s}`],
        [`forearm${s}`, `hand${s}`, 0.035, `arm${s}`],
        [`hand${s}`, `middle1${s}`, 0.02, `hand${s}`],
        [`hand${s}`, `index1${s}`, 0.018, `hand${s}`],
        [`hand${s}`, `pinky1${s}`, 0.018, `hand${s}`],
        [`index1${s}`, `pinky1${s}`, 0.016, `hand${s}`, `hand${s}`],
        [`index1${s}`, `index3${s}`, 0.009, `hand${s}`],
        [`middle1${s}`, `middle3${s}`, 0.009, `hand${s}`],
        [`ring1${s}`, `ring3${s}`, 0.009, `hand${s}`],
        [`pinky1${s}`, `pinky3${s}`, 0.008, `hand${s}`],
        [`thumb1${s}`, `thumb3${s}`, 0.01, `hand${s}`],
        [`thigh${s}`, `shin${s}`, 0.075, `leg${s}`],
        [`shin${s}`, `foot${s}`, 0.05, `leg${s}`],
        [`foot${s}`, `toe${s}`, 0.04, `leg${s}`],
      ]),
    ];
    const bodyCollider = new BodyCollider();
    let bodyCapsules = BODY_CAPSULES;
    /** Right hand + wrist skin vertices (the deck rests on these), and their live positions. */
    const handSkinVerts: { mesh: THREE.SkinnedMesh; index: number }[] = [];
    let handSkin = { points: new Float32Array(0), count: 0 };
    const HAND_SKIN_KEYS = new Set([
      'forearmR', 'handR',
      'index1R', 'index2R', 'index3R', 'middle1R', 'middle2R', 'middle3R',
      'ring1R', 'ring2R', 'ring3R', 'pinky1R', 'pinky2R', 'pinky3R',
      // No thumb: it stands beside the deck, gripping its edge, and must not prop it up
    ]);
    const _skinV = new THREE.Vector3();
    const HAND_SKIN_STRIDE = lite ? 9 : 3;
    const _headUp = new THREE.Vector3();
    const getBoneWorldPos = (key: string, out: THREE.Vector3): boolean => {
      const bm = usePortfolioStore.getState().config.character.boneMap;
      const bone = getBoneByGlbName(bm[key === 'headTop' ? 'head' : key] ?? key);
      if (!bone) return false;
      bone.getWorldPosition(out);
      if (key === 'headTop') {
        _headUp.setFromMatrixColumn(bone.matrixWorld, 1).normalize();
        out.addScaledVector(_headUp, 0.14);
      }
      return true;
    };
    const deckGrip = makeGrip();
    const _gripKnuckle = new THREE.Vector3();
    const _gripA = new THREE.Vector3();
    const _gripB = new THREE.Vector3();
    const _gripC = new THREE.Vector3();
    /**
     * Grip frame of a hand from its bones, so held props sit in the hand whatever the rig's bone
     * axes are: palm centre, wrist-to-knuckle direction, across the palm, the palm normal (the
     * side the thumb and curled fingers are on) and the point between index and middle fingers.
     */
    const computeHandGrip = (side: 'L' | 'R', out: HandGrip): boolean => {
      const bm = usePortfolioStore.getState().config.character.boneMap;
      const wrist = getBoneByGlbName(bm[`hand${side}`]);
      const middle1 = getBoneByGlbName(bm[`middle1${side}`]);
      const middle3 = getBoneByGlbName(bm[`middle3${side}`]);
      const index1 = getBoneByGlbName(bm[`index1${side}`]);
      const index2 = getBoneByGlbName(bm[`index2${side}`]);
      const middle2 = getBoneByGlbName(bm[`middle2${side}`]);
      const pinky1 = getBoneByGlbName(bm[`pinky1${side}`]);
      const thumb3 = getBoneByGlbName(bm[`thumb3${side}`]);
      if (!wrist || !middle1 || !middle2 || !middle3 || !index1 || !index2 || !pinky1 || !thumb3) return false;
      wrist.getWorldPosition(_gripA);
      middle1.getWorldPosition(_gripKnuckle);
      out.palm.copy(_gripA).lerp(_gripKnuckle, 0.55);
      out.fingers.subVectors(_gripKnuckle, _gripA).normalize();
      index1.getWorldPosition(_gripB);
      pinky1.getWorldPosition(_gripC);
      out.across.subVectors(_gripB, _gripC);
      out.across.addScaledVector(out.fingers, -out.across.dot(out.fingers)).normalize();
      out.normal.crossVectors(out.fingers, out.across).normalize();
      // Palm side = where the thumb tip and the curled middle finger point
      thumb3.getWorldPosition(_gripB);
      middle3.getWorldPosition(_gripC);
      _gripB.sub(out.palm);
      _gripC.sub(_gripKnuckle);
      if (_gripB.add(_gripC).dot(out.normal) < 0) out.normal.negate();
      // Card grip: between the index and middle fingers at their middle joints
      index2.getWorldPosition(out.pinch);
      middle2.getWorldPosition(_gripC);
      out.pinch.lerp(_gripC, 0.5);
      return true;
    };

    const getBaseQuatByGlbName = (name: string): THREE.Quaternion | undefined => {
      return (
        baseSeatedQuatByGlbName.get(name) ||
        baseSeatedQuatByGlbName.get(name.replace(/\./g, '')) ||
        baseSeatedQuatByGlbName.get(THREE.PropertyBinding.sanitizeNodeName(name))
      );
    };

    // Props & Card Fan controllers
    const glassesProp = buildGlassesProp(
      initialTheme.outlineColor,
      initialTheme.accentColor
    );
    const { floatingIconsGroup, updatePhone, paintScreen, setScreenLifted } = buildPhonePropWithFloatingSocials(
      initialTheme.outlineColor,
      initialTheme.accentColor
    );
    const cardFanController: ProjectCardFanController = createProjectCardFan(
      initialStore.config.projects,
      initialTheme.outlineColor,
      initialTheme.accentColor,
      initialTheme.secondaryAccent
    );

    worldRoot.add(floatingIconsGroup);
    const phoneMaterials = new Set<THREE.Material>();
    floatingIconsGroup.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (material instanceof THREE.MeshStandardMaterial) phoneMaterials.add(material);
    });
    for (const material of phoneMaterials) hotspotGlow.paintOn(material, ['phone']);
    worldRoot.add(cardFanController.group);

    const socketAnchors: Map<HotspotId, THREE.Object3D> = new Map();

    // 6. Load GLB Assets (mannequin.glb and throne.glb)
    const loader = new GLTFLoader();
    let throne: Throne | null = null;
    let isDisposed = false;
    /** False until every shader is ready: drawing earlier would wait for them one by one. */
    let canDraw = false;
    const throneReady = loader.loadAsync(initialStore.config.character.throneModelUrl).then(
      (gltf) => {
        throne = setUpThrone(gltf.scene, usePortfolioStore.getState().config.theme, lite, hotspotGlow);
        worldRoot.add(gltf.scene);
      },
      (error: unknown) => console.error('Throne model failed to load', error)
    );
    let journey: Journey | null = null;
    let journeyBuilt: Promise<void> = Promise.resolve();
    const buildJourney = async (model: THREE.Object3D, rigTemplate: THREE.Object3D) => {
      try {
        const loaded = await new THREE.FileLoader().setResponseType('json').loadAsync('/models/journey.json');
        const stage = new JourneyStage({
          model,
          rigTemplate,
          motion: loaded as unknown as JourneyMotion,
          characterRoot,
          outline: outlineMat,
          bodyMaterial: mannequinMat,
          createBodyMaterial: createMannequinMaterial,
        });
        stage.setCount(initialStore.config.timeline.length);
        worldRoot.add(stage.group);
        journey = new Journey(stage);
      } catch (error: unknown) {
        console.error('Journey motion failed to load', error);
      }
    };
    const markAssetLoaded = async () => {
      // Reveal the scene only once he has something to sit on
      await Promise.all([throneReady, journeyBuilt]);
      if (isDisposed) return;
      // All shaders at once and off this thread, where the browser can: one by one they take seconds
      await renderer.compileAsync(scene, camera);
      if (isDisposed) return;
      canDraw = true;
      usePortfolioStore.getState().setLoadProgress(100, true);
    };

    // Load Quaternius Universal Animation Library Mannequin GLB
    loader.load(
      initialStore.config.character.modelUrl,
      (gltf) => {
        const model = gltf.scene;
        characterRoot.add(model);

        model.traverse((obj) => {
          if (obj.name) {
            bonesByGlbName.set(obj.name, obj);
            bonesByGlbName.set(obj.name.replace(/\./g, ''), obj);
          }
          if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
            const sm = obj as THREE.SkinnedMesh;
            sm.material = mannequinMat;
            sm.castShadow = !lite;
            sm.receiveShadow = !lite;
            sm.frustumCulled = false;

            const outlineClone = new THREE.SkinnedMesh(sm.geometry, outlineMat);
            outlineClone.bind(sm.skeleton, sm.bindMatrix);
            outlineClone.frustumCulled = false;
            outlineClone.raycast = () => {};
            sm.parent?.add(outlineClone);
          }
        });

        // His earlier selves in the Journey are copies of him as he is here, empty-handed
        journeyBuilt = buildJourney(model, cloneRig(model));

        const sitClip =
          gltf.animations.find((a) => a.name === 'Sitting_Idle_Loop') ||
          gltf.animations[0];
        if (sitClip) {
          const mixer = new THREE.AnimationMixer(model);
          const action = mixer.clipAction(sitClip);
          action.play();
          mixer.setTime(0);
          mixer.update(0);
        }

        for (const [name, obj] of bonesByGlbName.entries()) {
          baseSeatedQuatByGlbName.set(name, obj.quaternion.clone());
        }

        // Fit his collision capsules to the actual mesh
        model.updateMatrixWorld(true);
        const skinned: THREE.SkinnedMesh[] = [];
        model.traverse((o) => {
          const sm = o as THREE.SkinnedMesh;
          if (sm.isSkinnedMesh && sm.material !== outlineMat) skinned.push(sm);
        });
        const keyByGlbName = new Map<string, string>();
        for (const [key, glbName] of Object.entries(usePortfolioStore.getState().config.character.boneMap)) {
          keyByGlbName.set(glbName, key);
          keyByGlbName.set(glbName.replace(/\./g, ''), key);
          keyByGlbName.set(THREE.PropertyBinding.sanitizeNodeName(glbName), key);
        }
        bodyCapsules = fitCapsuleRadii(
          BODY_CAPSULES,
          skinned,
          (bone) => keyByGlbName.get(bone.name),
          getBoneWorldPos
        );
        // Forearm skin only near the wrist: the far forearm is never under the deck
        const wristPos = new THREE.Vector3();
        const hasWrist = getBoneWorldPos('handR', wristPos);
        for (const sm of skinned) {
          const si = sm.geometry.attributes.skinIndex;
          const sw = sm.geometry.attributes.skinWeight;
          if (!si || !sw) continue;
          const keys = sm.skeleton.bones.map((b) => keyByGlbName.get(b.name));
          // Only some vertices: the hand mesh is dense, contact stays within a few millimetres
          for (let i = 0; i < si.count; i += HAND_SKIN_STRIDE) {
            let best = 0;
            for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
            const key = keys[si.getComponent(i, best)];
            if (!key || !HAND_SKIN_KEYS.has(key)) continue;
            if (key === 'forearmR' && hasWrist) {
              sm.getVertexPosition(i, _skinV).applyMatrix4(sm.matrixWorld);
              if (_skinV.distanceTo(wristPos) > 0.06) continue;
            }
            handSkinVerts.push({ mesh: sm, index: i });
          }
        }
        handSkin = { points: new Float32Array(handSkinVerts.length * 3), count: 0 };

        const st = usePortfolioStore.getState();
        const bm = st.config.character.boneMap;

        const headBone = getBoneByGlbName(bm.head) || model;
        headBone.add(glassesProp);

        for (const hs of st.config.hotspots) {
          const parentBoneName = bm[hs.socketBone] || hs.socketBone;
          const parentBone =
            hs.socketBone === 'root'
              ? worldRoot
              : getBoneByGlbName(parentBoneName) || characterRoot;
          const anchor = new THREE.Object3D();
          anchor.name = `Socket_${hs.id}`;
          anchor.position.fromArray(hs.socketOffset);
          parentBone.add(anchor);
          socketAnchors.set(hs.id, anchor);
        }

        markAssetLoaded();
      },
      (ev) => {
        if (ev.total > 0) {
          const pct = 20 + Math.round((ev.loaded / ev.total) * 55);
          usePortfolioStore.getState().setLoadProgress(pct, false);
        }
      },
      () => {
        markAssetLoaded();
      }
    );

    // 7. Interactive Blender Viewport Camera / 360° Turntable Orbit / Transition State
    let lastTickPerfMs = performance.now();
    let elapsedTime = 0;
    let introElapsed = 0;
    let homeTurntableAngle = 0;
    let homeSweepClock = 0;
    let trauma = 0;

    let pointerNormX = 0;
    let pointerNormY = 0;

    let userFreeLookActive = false;
    let dragMode: 'none' | 'orbit' | 'pan' = 'none';
    let dragStartX = 0;
    let dragStartY = 0;
    let lastDragX = 0;
    let lastDragY = 0;

    const freeOrbitTarget = new THREE.Vector3().fromArray(
      initialStore.config.homeCamera.target
    );
    const desiredOrbitTarget = freeOrbitTarget.clone();

    const initOffset = new THREE.Vector3()
      .fromArray(initialStore.config.homeCamera.position)
      .sub(freeOrbitTarget);
    const freeSpherical = new THREE.Spherical().setFromVector3(initOffset);
    const desiredSpherical = freeSpherical.clone();

    const syncFreeCameraFromShot = (shot: CameraShot) => {
      freeOrbitTarget.fromArray(shot.target);
      desiredOrbitTarget.copy(freeOrbitTarget);
      _vec3A.fromArray(shot.position).sub(freeOrbitTarget);
      if (_vec3A.lengthSq() < 0.001) {
        _vec3A.set(0, 0, 2.2);
      }
      freeSpherical.setFromVector3(_vec3A);
      desiredSpherical.copy(freeSpherical);
    };

    const keysDown = new Set<string>();

    let lastActiveHotspot: HotspotId | null = null;
    let lastTransitionDirection: 'idle' | 'forward' | 'reverse' = 'idle';
    let lastQuestion: number | null = null;
    /** Hotspot 1's lens: its tilt, and how far he is moved to the left of the window to make room. */
    const interviewLens = { roll: 0, shift: 0 };
    let transitionTimer = 0;
    /** The current move is from one question to another, not into Hotspot 1. */
    let isInterviewCut = false;
    /** 1 while the Hotspot 3 camera drifts around the card orbit, eased to 0 when a card opens. */
    let deckCamDrift = 0;
    /** Feet / palm / chest the drone shot flies past: damped so bone motion never jolts the lens. */
    const droneAnchors = {
      foot: new THREE.Vector3(),
      shoe: new THREE.Vector3(),
      palm: new THREE.Vector3(),
      chest: new THREE.Vector3(),
    };
    const _droneProbe = new THREE.Vector3();
    const _droneKnuckle = new THREE.Vector3();
    const droneRig = new DroneRig();
    const boneSprings = new Map<string, BoneSpring>();
    let armContacts: ArmContact[] = [];
    /** Both arms for the contact pass, looked up once the model has loaded. */
    const getArmContacts = (bm: Record<string, string>): ArmContact[] => {
      if (armContacts.length) return armContacts;
      armContacts = (['L', 'R'] as const).flatMap((side) => {
        const bone = (key: string) => getBoneByGlbName(bm[key + side]);
        const upperArm = bone('upperArm');
        const forearm = bone('forearm');
        const hand = bone('hand');
        if (!upperArm || !forearm || !hand) return [];
        const fingers = ['index1', 'middle1', 'pinky1', 'thumb2', 'index3', 'middle3', 'pinky3']
          .map(bone)
          .filter((b): b is THREE.Object3D => !!b);
        const held = side === 'L' ? PHONE_IN_HAND_POINTS : [];
        return [new ArmContact({ side: side === 'L' ? 1 : -1, upperArm, forearm, hand, fingers, held })];
      });
      return armContacts;
    };
    let skillActing: SkillActing | null = null;
    /** Built once the model has loaded. */
    const getSkillActing = (bm: Record<string, string>): SkillActing | null => {
      if (skillActing) return skillActing;
      const [spine, head, upperArm, forearm, hand] = ['spine2', 'head', 'upperArmR', 'forearmR', 'handR'].map((key) => getBoneByGlbName(bm[key]));
      if (spine && head && upperArm && forearm && hand) skillActing = new SkillActing({ spine, head, upperArm, forearm, hand });
      return skillActing;
    };
    /** Hotspot 3 performance, rebuilt when the poses are edited. */
    let deckActingPoses = initialStore.config.poses;
    let deckActingSeat = currentSeat();
    let deckThrowActing = createDeckThrowActing(
      seatedPose(deckActingPoses, 'base'),
      seatedPose(deckActingPoses, 'hand')
    );
    /** Hotspot 3 story clock (speed-ramped, see deckStoryRate): camera, deck and flick share it. */
    let deckStory = 0;
    /** Story time at the previous camera update, to fire the burst hit once. */
    let deckStoryPrev = 0;

    /**
     * Hotspot 3 camera: the drone shot (see deckDroneShot), then a slow arc around the character
     * with a gentle push-in while the cards orbit him. The arc eases out while a card is open.
     */
    const applyDeckThrowCamera = (
      start: CameraShot,
      end: CameraShot,
      t: number,
      story: number,
      dt: number
    ): CameraShot => {
      const bm = usePortfolioStore.getState().config.character.boneMap;
      const foot = getBoneByGlbName(bm.toeL);
      const shoe = getBoneByGlbName(bm.toeR);
      const hand = getBoneByGlbName(bm.handR);
      const knuckle = getBoneByGlbName(bm.middle1R);
      const chest = getBoneByGlbName(bm.spine3);
      if (!foot || !shoe || !hand || !knuckle || !chest) return end;
      // Snap on the first frame, then follow. The palm freezes before the throw flick so the
      // camera skims where the hand is, not where it whips to.
      const first = t <= dt;
      if (first) droneRig.reset(start);
      const k = first ? 1 : 1 - Math.exp(-8 * dt);
      foot.getWorldPosition(_droneProbe);
      droneAnchors.foot.lerp(_droneProbe, k);
      shoe.getWorldPosition(_droneProbe);
      droneAnchors.shoe.lerp(_droneProbe, k);
      chest.getWorldPosition(_droneProbe);
      droneAnchors.chest.lerp(_droneProbe, k);
      if (story < DECK_LAUNCH - 0.3 || first) {
        hand.getWorldPosition(_droneProbe);
        knuckle.getWorldPosition(_droneKnuckle);
        _droneProbe.lerp(_droneKnuckle, 0.6);
        droneAnchors.palm.lerp(_droneProbe, k);
      }
      // Fallen in from the skill graph there is no lap: it hangs where that camera came to rest
      const wide = deckWideShot(end);
      if (deckEntry === 'falling') {
        droneRig.reset(wide);
        deckEntry = 'landed';
      }
      const guide = (s: number) =>
        deckEntry === 'landed' ? [...wide.position, ...wide.target, wide.fov, wide.rollDeg] : deckDroneGuide(start, end, droneAnchors, s);
      const shot = droneRig.update(end, guide, t, story);

      // Burst hit: a jolt of camera shake and a quick lens punch as the deck explodes
      if (!first && deckStoryPrev < DECK_BURST && story >= DECK_BURST) trauma = Math.max(trauma, 0.2);
      deckStoryPrev = story;
      const sinceBurst = story - DECK_BURST;
      if (sinceBurst > 0) shot.fov += 6 * (1 - Math.exp(-40 * sinceBurst)) * Math.exp(-6 * sinceBurst);

      const driftIn = clamp01((story - DRONE_SECONDS) / 2.5);
      const driftEase = driftIn * driftIn * (3 - 2 * driftIn);
      deckCamDrift = THREE.MathUtils.damp(
        deckCamDrift,
        usePortfolioStore.getState().projectDetailOpen ? 0 : 1,
        2.5,
        dt
      );
      const drift = driftEase * deckCamDrift;
      if (drift < 1e-4) return shot;
      const angle = Math.sin((story - DRONE_SECONDS) * 0.2) * 0.3 * drift;
      const push = 1 - 0.07 * drift;
      const [tx, , tz] = shot.target;
      const dx = shot.position[0] - tx;
      const dz = shot.position[2] - tz;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      return {
        ...shot,
        position: [
          tx + (dx * cos - dz * sin) * push,
          shot.position[1],
          tz + (dx * sin + dz * cos) * push,
        ],
      };
    };

    let currentCameraState: CameraShot = structuredClone(
      initialStore.config.homeCamera
    );
    let transitionStartShot: CameraShot = structuredClone(
      initialStore.config.homeCamera
    );
    let transitionTargetShot: CameraShot = structuredClone(
      initialStore.config.homeCamera
    );

    const basePoseInitial = seatedPose(
      initialStore.config.poses,
      'base'
    );
    let transitionFromPose: BoneRotations = structuredClone(basePoseInitial);
    let transitionToPose: BoneRotations = structuredClone(basePoseInitial);

    let latestTimelineSnap = {
      poseProgress: 1,
      cameraProgress: 1,
      dofProgress: 0,
      lineProgress: 0,
      cardProgress: 0,
    };

    const captureCurrentLiveShot = (): CameraShot => ({
      position: [
        Number(camera.position.x.toFixed(3)),
        Number(camera.position.y.toFixed(3)),
        Number(camera.position.z.toFixed(3)),
      ],
      target: [
        Number(freeOrbitTarget.x.toFixed(3)),
        Number(freeOrbitTarget.y.toFixed(3)),
        Number(freeOrbitTarget.z.toFixed(3)),
      ],
      fov: Math.round(camera.fov),
      rollDeg: Number(currentCameraState.rollDeg.toFixed(1)),
      dofFocusDistance: Number(currentCameraState.dofFocusDistance.toFixed(2)),
      dofBokehScale: Number(currentCameraState.dofBokehScale.toFixed(1)),
    });

    const applyBlenderPreset = (preset: BlenderViewPreset) => {
      const st = usePortfolioStore.getState();
      if (st.introPlaying) {
        st.endIntro();
      }
      if (preset === 'home' || preset === 'reset') {
        userFreeLookActive = false;
        homeTurntableAngle = 0;
        homeSweepClock = 0;
        const targetShot =
          st.activeHotspot !== null
            ? st.config.hotspots.find((h) => h.id === st.activeHotspot)?.cameraShot ||
              st.config.homeCamera
            : st.config.homeCamera;
        transitionStartShot = captureCurrentLiveShot();
        transitionTargetShot = structuredClone(targetShot);
        syncFreeCameraFromShot(targetShot);
        return;
      }

      userFreeLookActive = true;
      desiredOrbitTarget.set(0, 0.72, 0.24);
      const dist = Math.max(1.8, Math.min(3.6, desiredSpherical.radius || 2.55));
      desiredSpherical.radius = dist;

      if (preset === 'front') {
        desiredSpherical.theta = 0;
        desiredSpherical.phi = Math.PI * 0.48;
      } else if (preset === 'right') {
        desiredSpherical.theta = Math.PI * 0.5;
        desiredSpherical.phi = Math.PI * 0.48;
      } else if (preset === 'left') {
        desiredSpherical.theta = -Math.PI * 0.5;
        desiredSpherical.phi = Math.PI * 0.48;
      } else if (preset === 'back') {
        desiredSpherical.theta = Math.PI;
        desiredSpherical.phi = Math.PI * 0.48;
      } else if (preset === 'top') {
        desiredSpherical.theta = 0;
        desiredSpherical.phi = 0.14;
      } else if (preset === 'iso') {
        desiredSpherical.theta = Math.PI * 0.24;
        desiredSpherical.phi = Math.PI * 0.36;
      }
    };

    window.__portfolioSceneBridge = {
      getCurrentCameraShot: captureCurrentLiveShot,
      replayCurrentHotspotTransition: () => {
        const st = usePortfolioStore.getState();
        userFreeLookActive = false;
        transitionStartShot = structuredClone(st.config.homeCamera);
        transitionFromPose = seatedPose(st.config.poses, 'base');
        transitionTimer = 0;
      },
      setBlenderViewPreset: applyBlenderPreset,
      getCameraWidgetState: () => ({
        freeMode: userFreeLookActive,
        thetaDeg: Math.round(((freeSpherical.theta * 180) / Math.PI) % 360),
        phiDeg: Math.round((freeSpherical.phi * 180) / Math.PI),
        distance: Number(freeSpherical.radius.toFixed(2)),
      }),
      getTimelineSnapshot: () => latestTimelineSnap,
      getIdleBehaviorState: () =>
        evaluatePeriodicIdleBehavior(elapsedTime + idleTimeOffset, 'base'),
      triggerIdleBehaviorSlot: (slotIndex: number) => {
        const clampedSlot = ((slotIndex % 4) + 4) % 4;
        idleTimeOffset = clampedSlot * 7.5 + 3.5 - elapsedTime;
      },
    };

    // 8. Pointer, Wheel & Keyboard Listeners (Full Blender Orbit / Pan / Dolly Zoom)
    const onPointerDown = (e: PointerEvent) => {
      const st = usePortfolioStore.getState();
      if (st.introPlaying) return;

      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      // The Journey has its own camera: drags there step along the line (see onPointerUp).
      // So has the skill graph, whose overlay takes the pointer itself.
      if (st.activeHotspot === 'shoes' || st.activeHotspot === 'rocks') return;

      if (e.button === 2 || (e.shiftKey && (e.button === 0 || e.button === 1))) {
        dragMode = 'pan';
      } else if (e.button === 0 || e.button === 1) {
        dragMode = 'orbit';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      pointerNormX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNormY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

      const st = usePortfolioStore.getState();

      if (dragMode !== 'none') {
        const dx = (e.clientX - lastDragX) / rect.width;
        const dy = (e.clientY - lastDragY) / rect.height;
        lastDragX = e.clientX;
        lastDragY = e.clientY;

        if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 3) {
          if (!userFreeLookActive) {
            syncFreeCameraFromShot({
              ...currentCameraState,
              position: [camera.position.x, camera.position.y, camera.position.z],
            });
            userFreeLookActive = true;
          }

          if (dragMode === 'orbit') {
            desiredSpherical.theta -= dx * Math.PI * 2.1;
            desiredSpherical.phi = Math.max(
              0.08,
              Math.min(Math.PI - 0.08, desiredSpherical.phi - dy * Math.PI * 1.35)
            );
          } else if (dragMode === 'pan') {
            _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
            _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
            const panScale = Math.max(0.8, desiredSpherical.radius * 1.15);
            desiredOrbitTarget.addScaledVector(_camRight, -dx * panScale);
            desiredOrbitTarget.addScaledVector(_camUp, dy * panScale);
            desiredOrbitTarget.y = Math.max(-0.5, Math.min(2.6, desiredOrbitTarget.y));
          }
        }
      }

      if (dragMode !== 'none') {
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }

      // Throttle hover raycasting to ~18Hz so laptop trackpads / high-Hz mice never stutter
      const nowHoverMs = performance.now();
      if (nowHoverMs - lastHoverRaycastMs < 55) {
        return;
      }
      lastHoverRaycastMs = nowHoverMs;

      if (st.activeHotspot === 'rocks') return;

      _pointerNdc.set(pointerNormX, pointerNormY);
      _raycaster.setFromCamera(_pointerNdc, camera);

      if (st.activeHotspot === 'shoes') {
        // Over a card or a button those decide what is highlighted
        if (e.target !== renderer.domElement || e.pointerType === 'touch') return;
        const figure = journey?.isReady ? journey.pick(_raycaster) : null;
        st.setJourneyHover(figure);
        renderer.domElement.style.cursor = figure === null ? 'default' : 'pointer';
        return;
      }

      let isPointerOverInteractive3D = false;

      if (st.activeHotspot === 'hand') {
        const cardHits = _raycaster.intersectObjects(cardFanController.cardMeshes, false);
        const hitIdx =
          cardHits.length > 0 && typeof cardHits[0].object.userData?.projectIndex === 'number'
            ? (cardHits[0].object.userData.projectIndex as number)
            : null;
        if (hitIdx !== st.hoveredProjectIndex) {
          st.setHoveredProjectIndex(hitIdx);
        }
        if (hitIdx !== null) {
          isPointerOverInteractive3D = true;
        }
      }

      // At home the markers decide (see 9h)
      if (st.activeHotspot !== null) renderer.domElement.style.cursor = isPointerOverInteractive3D ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const movedDist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      dragMode = 'none';

      const { activeHotspot, stepJourney, focusJourney } = usePortfolioStore.getState();
      if (activeHotspot === 'shoes') {
        if (e.target !== renderer.domElement || e.button !== 0 || !journey?.isReady) return;
        const dx = e.clientX - dragStartX;
        // The line follows the drag: pulling it right brings in the past, which is on the left
        if (Math.abs(dx) > JOURNEY_SWIPE_PX) return stepJourney(dx > 0 ? 1 : -1);
        if (movedDist >= 6) return;
        const rect = renderer.domElement.getBoundingClientRect();
        _pointerNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
        _raycaster.setFromCamera(_pointerNdc, camera);
        focusJourney(journey.pick(_raycaster));
        return;
      }

      if (movedDist < 6 && e.button === 0) {
        const st = usePortfolioStore.getState();
        if (st.activeHotspot === null && hotspotMarkers.caught && e.target === renderer.domElement) {
          st.selectHotspot(hotspotMarkers.caught);
          return;
        }
        _pointerNdc.set(pointerNormX, pointerNormY);
        _raycaster.setFromCamera(_pointerNdc, camera);

        if (st.activeHotspot === 'hand') {
          const cardHits = _raycaster.intersectObjects(cardFanController.cardMeshes, false);
          if (cardHits.length > 0 && typeof cardHits[0].object.userData?.projectIndex === 'number') {
            st.openProject(cardHits[0].object.userData.projectIndex as number);
            return;
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      const st = usePortfolioStore.getState();
      if (st.introPlaying || st.activeHotspot === 'rocks') return;

      if (st.activeHotspot === 'shoes') {
        const now = performance.now();
        if (Math.abs(e.deltaY) < 4 || now - lastJourneyWheelMs < JOURNEY_WHEEL_MS) return;
        lastJourneyWheelMs = now;
        st.stepJourney(e.deltaY > 0 ? 1 : -1);
        return;
      }

      if (st.activeHotspot === 'hand' && (st.hoveredProjectIndex !== null || e.altKey)) {
        if (Math.abs(e.deltaY) > 10) {
          if (e.deltaY > 0) st.nextProject();
          else st.prevProject();
        }
        return;
      }

      if (!userFreeLookActive) {
        syncFreeCameraFromShot({
          ...currentCameraState,
          position: [camera.position.x, camera.position.y, camera.position.z],
        });
        userFreeLookActive = true;
      }

      const zoomFactor = 1 + Math.max(-0.25, Math.min(0.25, e.deltaY * 0.0012));
      desiredSpherical.radius = Math.max(
        0.5,
        Math.min(9.5, desiredSpherical.radius * zoomFactor)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const { activeHotspot } = usePortfolioStore.getState();
      if (activeHotspot === 'shoes' || activeHotspot === 'rocks') return;
      const key = e.key.toLowerCase();
      if (key === 'f' || key === '.' || key === '0') {
        applyBlenderPreset('reset');
      } else if (['w', 'a', 's', 'd', 'q', 'e'].includes(key)) {
        if (key !== 'e') {
          keysDown.add(key);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.key.toLowerCase());
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    window.addEventListener('resize', fitToWindow);

    // 9. Main Render & Animation Loop
    let rafId = 0;
    let lastScreenProjectionTime = 0;
    let lastHoverRaycastMs = 0;
    let lastJourneyWheelMs = 0;
    let lastThemeKey = '';
    const skillFlight = new SkillFlight();
    /** Hotspot 3 was entered from above: 'falling' while the skill camera comes down, then 'landed'. */
    let deckEntry: 'throw' | 'falling' | 'landed' = 'throw';
    let skillExitTimer = 0;
    const aimAt = new THREE.Vector2();
    const gaze = { yaw: 0, pitch: 0, weight: 0, x: 0, z: 0 };
    /** 1 = phone in his hand, 0 = put away (only while he is on his Journey) */
    let phoneShown = 1;
    /** 0 = interactive screen sits on the held phone's glass, 1 = docked at the side */
    let phoneLift = 0;
    let phonePaintKey = '';
    let phonePaintConfig: unknown = null;
    let idleTimeOffset = 0;
    const phoneScreenQuad: [
      PhoneScreenPoint,
      PhoneScreenPoint,
      PhoneScreenPoint,
      PhoneScreenPoint,
    ] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];

    const hotspotPoints = new Map<HotspotId, MarkerPoint>();
    const projectSocket = (id: HotspotId, w: number, h: number): MarkerPoint => {
      const anchor = socketAnchors.get(id);
      if (!anchor) return { x: 0, y: 0, visible: false };
      anchor.getWorldPosition(_vec3A).project(camera);
      return { x: (_vec3A.x * 0.5 + 0.5) * w, y: (0.5 - _vec3A.y * 0.5) * h, visible: _vec3A.z < 1 };
    };

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      if (!canDraw) {
        lastTickPerfMs = nowMs;
        return;
      }

      // Loading hitches say nothing about how the scene will run
      if (!askedTier && usePortfolioStore.getState().isLoaded && governor.sample(nowMs - lastTickPerfMs)) applyQuality();

      const dt = Math.min(0.25, Math.max(0.001, (nowMs - lastTickPerfMs) / 1000));
      lastTickPerfMs = nowMs;
      elapsedTime += dt;

      const st = usePortfolioStore.getState();
      const cfg = st.config;

      // Update procedural Japanese Watercolor Sky Dome
      watercolorSky.update(elapsedTime);

      // Sync theme uniforms ONLY when theme values change (zero per-frame THREE.Color allocations)
      const themeKey = `${cfg.theme.backdropColor}|${cfg.theme.mannequinColor}|${cfg.theme.mannequinShadeColor}|${cfg.theme.outlineColor}|${cfg.theme.halftoneIntensity}|${cfg.theme.outlineThickness}|${cfg.theme.accentColor}|${cfg.theme.secondaryAccent}`;
      if (themeKey !== lastThemeKey) {
        lastThemeKey = themeKey;
        (scene.background as THREE.Color).set(cfg.theme.backdropColor);
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.set(cfg.theme.backdropColor);
        }
        mannequinMat.color.set(cfg.theme.mannequinColor);
        if (mannequinMat.userData.spiderUniforms) {
          mannequinMat.userData.spiderUniforms.uShadeColor.value.set(
            cfg.theme.mannequinShadeColor
          );
          mannequinMat.userData.spiderUniforms.uHalftoneIntensity.value =
            cfg.theme.halftoneIntensity;
        }
        setRimAccents(mannequinMat, cfg.theme.accentColor, cfg.theme.secondaryAccent);
        outlineMat.color.set(cfg.theme.outlineColor);
        if (outlineMat.userData.outlineUniforms) {
          outlineMat.userData.outlineUniforms.uOutlineThickness.value =
            cfg.theme.outlineThickness;
        }
        throne?.updateTheme(cfg.theme);
      }

      // Detect hotspot or transition state change
      if (
        st.activeHotspot !== lastActiveHotspot ||
        st.transitionState !== lastTransitionDirection ||
        st.interviewQuestion !== lastQuestion
      ) {
        transitionStartShot = captureCurrentLiveShot();
        transitionFromPose = snapshotStaggeredPoseEuler(
          transitionFromPose,
          transitionToPose,
          latestTimelineSnap.poseProgress
        );
        transitionTimer = 0;
        userFreeLookActive = false;
        if (st.activeHotspot === 'rocks') {
          // Whatever was held to steer the free camera lets go
          dragMode = 'none';
          keysDown.clear();
        }

        if (st.transitionState === 'reverse' || st.activeHotspot === null) {
          transitionTargetShot = evaluateSlowTurntableOrbit(
            cfg.homeCamera,
            homeTurntableAngle,
            elapsedTime
          );
          transitionToPose = seatedPose(cfg.poses, 'base');
        } else {
          const hs = cfg.hotspots.find((h) => h.id === st.activeHotspot);
          if (hs) {
            const answer = st.interviewQuestion === null ? undefined : cfg.dialogue[st.interviewQuestion];
            transitionTargetShot = structuredClone(answer ? INTERVIEW_MOODS[answer.mood].shot : hs.cameraShot);
            transitionToPose = seatedPose(cfg.poses, hs.poseId);
            isInterviewCut = hs.id === 'glasses' && st.activeHotspot === lastActiveHotspot;
          }
        }

        syncFreeCameraFromShot(transitionTargetShot);
        lastActiveHotspot = st.activeHotspot;
        lastTransitionDirection = st.transitionState;
        lastQuestion = st.interviewQuestion;
      }

      // Hotspot 4 runs on its own clock, backward on the way out
      const isJourneyOpen = st.activeHotspot === 'shoes' && st.transitionState === 'forward';
      if (journey && journey.story <= 0) journey.stage.setCount(cfg.timeline.length);
      const journeyShot =
        journey?.advance(dt, {
          isOpen: isJourneyOpen,
          current: currentCameraState,
          home: evaluateSlowTurntableOrbit(cfg.homeCamera, homeTurntableAngle, elapsedTime),
          overview: (cfg.hotspots.find((h) => h.id === 'shoes') ?? cfg.hotspots[0]).cameraShot,
          focus: st.journeyFocus,
          reducedMotion: st.reducedMotion,
        }) ?? null;
      const journeyStory = journey?.story ?? 0;
      if (journey?.hasLanded) {
        trauma = Math.max(trauma, 0.24);
        soundEngine.play('whoosh', 0.5);
      }
      // Without its motion file there is no show, but always a way home
      const isJourneyReady = journey?.isReady ?? true;
      if (isJourneyOpen && isJourneyReady !== st.journeyReady) st.setJourneyReady(isJourneyReady);

      // Hotspot 5 has its own camera too: up over the throne and back
      const isSkillsOpen = st.activeHotspot === 'rocks' && st.transitionState === 'forward';
      const skillsHotspot = cfg.hotspots.find((h) => h.id === 'rocks');
      skillMap.step(dt);
      const isFallingToDeck = st.activeHotspot === 'hand' && st.transitionState === 'forward';
      const deckShot = cfg.hotspots.find((h) => h.id === 'hand')?.cameraShot ?? cfg.homeCamera;
      const skillShot =
        (skillsHotspot &&
          skillFlight.advance(dt, {
            leg: isSkillsOpen ? 'up' : isFallingToDeck ? 'projects' : 'home',
            current: currentCameraState,
            landing: isFallingToDeck ? deckWideShot(deckShot) : evaluateSlowTurntableOrbit(cfg.homeCamera, homeTurntableAngle, elapsedTime),
            overhead: skillsHotspot.cameraShot,
            map: skillMap.now,
            height: renderer.domElement.clientHeight || 900,
            timing: skillsHotspot.timing,
            reducedMotion: st.reducedMotion,
          })) ??
        null;
      const sinceHit = skillFlight.sinceHit;
      if (isSkillsOpen && st.skillExit === null) {
        // The lines burst out of the hit, not before
        st.setSkillsPhase(skillFlight.isReady ? 'ready' : sinceHit !== null && sinceHit >= 0 ? 'drawn' : 'hidden');
        if (skillFlight.hasHit && !st.reducedMotion) {
          trauma = Math.max(trauma, 0.75);
          soundEngine.play('slam', 0.7);
          soundEngine.play('splash', 0.4);
        }
      }
      skillExitTimer = isSkillsOpen && st.skillExit !== null ? skillExitTimer + dt : 0;
      if (skillExitTimer > SKILL_EXIT_SECONDS && st.skillExit !== null) {
        usePortfolioStore.setState({ activeHotspot: 'hand', activeProjectIndex: st.skillExit });
      }

      // 9a. Opening Top-Down Descent -> Slow 360° Turntable Orbit -> Hotspot Flights
      if (st.introPlaying && !st.reducedMotion) {
        introElapsed += dt;
        const rawT = clamp01(introElapsed / cfg.openingCinematic.duration);
        const eased = easeOutFastSlow(rawT);

        // Smoothly pan from top-down zenith down into the rotating 360° orbit
        const pos = evaluateCurvedPath(
          cfg.openingCinematic.startPosition,
          cfg.openingCinematic.midControlPoint,
          cfg.homeCamera.position,
          eased
        );
        const tgt: Vec3 = [
          cfg.openingCinematic.startTarget[0] +
            (cfg.homeCamera.target[0] - cfg.openingCinematic.startTarget[0]) * eased,
          cfg.openingCinematic.startTarget[1] +
            (cfg.homeCamera.target[1] - cfg.openingCinematic.startTarget[1]) * eased,
          cfg.openingCinematic.startTarget[2] +
            (cfg.homeCamera.target[2] - cfg.openingCinematic.startTarget[2]) * eased,
        ];

        currentCameraState = {
          ...cfg.homeCamera,
          position: pos,
          target: tgt,
        };
        syncFreeCameraFromShot(currentCameraState);

        if (rawT >= 1) {
          st.endIntro();
        }
      } else if (st.transitionState === 'forward' && st.activeHotspot) {
        transitionTimer += dt;
        const hs =
          cfg.hotspots.find((h) => h.id === st.activeHotspot) || cfg.hotspots[0];
        const timing = hs.id === 'glasses' && isInterviewCut ? { ...hs.timing, ...INTERVIEW_CUT } : hs.timing;
        const snap = evaluateHotspotTimeline(transitionTimer, timing, 'forward');
        latestTimelineSnap = snap;
        if (hs.id === 'hand') {
          if (transitionTimer <= dt) {
            deckEntry = skillShot ? 'falling' : 'throw';
            deckStory = skillShot ? SKILL_EXIT_STORY : 0;
          }
          deckStory += deckStoryRate(deckStory, transitionStartShot) * dt;
        }

        const answer = st.interviewQuestion === null ? undefined : cfg.dialogue[st.interviewQuestion];
        if (answer) {
          transitionToPose = interviewPose(seatedPose(cfg.poses, hs.poseId), answer.mood, transitionTimer, answer.reply.length);
        }

        if (skillShot) {
          currentCameraState = skillShot.shot;
          syncFreeCameraFromShot(currentCameraState);
          userFreeLookActive = false;
        } else if (!userFreeLookActive && journeyShot) {
          currentCameraState = journeyShot;
          syncFreeCameraFromShot(currentCameraState);
        } else if (!userFreeLookActive && hs.id === 'hand' && !st.reducedMotion) {
          currentCameraState = applyDeckThrowCamera(
            transitionStartShot,
            transitionTargetShot,
            transitionTimer,
            deckStory,
            dt
          );
          syncFreeCameraFromShot(currentCameraState);
          // Came for one project: its card opens as soon as the ring of cards stands
          if (st.skillExit !== null && deckStory > DECK_CATCH + 0.5) {
            st.openProject(st.skillExit);
            usePortfolioStore.setState({ skillExit: null });
          }
        } else if (!userFreeLookActive) {
          const camEval = evaluateCameraFlight(
            transitionStartShot,
            transitionTargetShot,
            snap.cameraProgress,
            hs.timing.easing,
            st.reducedMotion
          );
          currentCameraState = {
            position: camEval.position,
            target: camEval.target,
            fov: camEval.fov,
            rollDeg: (camEval.rollRad * 180) / Math.PI,
            dofFocusDistance: camEval.dofFocusDistance,
            dofBokehScale: camEval.dofBokehScale,
          };
          syncFreeCameraFromShot(currentCameraState);
        }
      } else if (st.transitionState === 'reverse') {
        transitionTimer += dt;
        const hs =
          cfg.hotspots.find((h) => h.id === st.activeHotspot) || cfg.hotspots[0];
        const snap = evaluateHotspotTimeline(transitionTimer, hs.timing, 'reverse');
        latestTimelineSnap = snap;

        if (skillShot) {
          currentCameraState = skillShot.shot;
          syncFreeCameraFromShot(currentCameraState);
        } else if (!userFreeLookActive && journeyShot) {
          currentCameraState = journeyShot;
          syncFreeCameraFromShot(currentCameraState);
        } else if (!userFreeLookActive && !(journey && hs.id === 'shoes')) {
          const homeOrbitShot = evaluateSlowTurntableOrbit(
            cfg.homeCamera,
            homeTurntableAngle,
            elapsedTime
          );
          const camEval = evaluateCameraFlight(
            transitionStartShot,
            homeOrbitShot,
            snap.cameraProgress,
            hs.timing.easing,
            st.reducedMotion
          );
          currentCameraState = {
            position: camEval.position,
            target: camEval.target,
            fov: camEval.fov,
            rollDeg: (camEval.rollRad * 180) / Math.PI,
            dofFocusDistance: camEval.dofFocusDistance,
            dofBokehScale: camEval.dofBokehScale,
          };
          syncFreeCameraFromShot(currentCameraState);
        }

        const isBack =
          skillFlight.isActive ? false : hs.id === 'rocks' ? true : journey && hs.id === 'shoes' ? journeyStory <= 0 : snap.isComplete;
        if (isBack) {
          usePortfolioStore.setState({
            activeHotspot: null,
            transitionState: 'idle',
          });
          lastActiveHotspot = null;
          lastTransitionDirection = 'idle';
          transitionFromPose = seatedPose(cfg.poses, 'base');
          transitionToPose = structuredClone(transitionFromPose);
        }
      } else {
        // Home View: slow sweep from side to side. A full circle would hide him behind the throne;
        // dragging still goes all the way round.
        if (!userFreeLookActive) {
          if (!st.reducedMotion) {
            homeSweepClock += dt;
            homeTurntableAngle = Math.sin(homeSweepClock * HOME_SWEEP_SPEED) * HOME_SWEEP_ANGLE;
          }
          currentCameraState = evaluateSlowTurntableOrbit(
            cfg.homeCamera,
            homeTurntableAngle,
            elapsedTime
          );
          syncFreeCameraFromShot(currentCameraState);
        }
        const baseResolved = seatedPose(cfg.poses, 'base');
        transitionFromPose = baseResolved;
        transitionToPose = baseResolved;
        latestTimelineSnap = {
          poseProgress: 1,
          cameraProgress: 1,
          dofProgress: 0,
          lineProgress: 0,
          cardProgress: 0,
        };
      }

      // Process WASD / Q continuous Blender fly-pan if keys held
      if (keysDown.size > 0 && !st.introPlaying) {
        if (!userFreeLookActive) {
          syncFreeCameraFromShot({
            ...currentCameraState,
            position: [camera.position.x, camera.position.y, camera.position.z],
          });
          userFreeLookActive = true;
        }
        const flySpeed = 1.45 * dt;
        _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        _camRight.y = 0;
        _camRight.normalize();
        _vec3C.set(0, 0, -1).applyQuaternion(camera.quaternion);
        _vec3C.y = 0;
        _vec3C.normalize();

        if (keysDown.has('w')) desiredOrbitTarget.addScaledVector(_vec3C, flySpeed);
        if (keysDown.has('s')) desiredOrbitTarget.addScaledVector(_vec3C, -flySpeed);
        if (keysDown.has('d')) desiredOrbitTarget.addScaledVector(_camRight, flySpeed);
        if (keysDown.has('a')) desiredOrbitTarget.addScaledVector(_camRight, -flySpeed);
        if (keysDown.has('q'))
          desiredOrbitTarget.y = Math.max(-0.5, desiredOrbitTarget.y - flySpeed);
      }

      const isInterview = st.activeHotspot === 'glasses' && st.transitionState === 'forward';
      const lensRoll = isInterview && !userFreeLookActive && !st.reducedMotion ? transitionTargetShot.rollDeg : 0;
      interviewLens.roll = THREE.MathUtils.damp(interviewLens.roll, lensRoll, 7, dt);
      const lensShift = !isInterview ? 0 : st.interviewQuestion === null ? 0.24 : 0.17;
      interviewLens.shift = st.reducedMotion ? lensShift : THREE.MathUtils.damp(interviewLens.shift, lensShift, 5, dt);
      const interviewRoll = (interviewLens.roll * Math.PI) / 180;

      // 9b. Apply Camera Position
      trauma = Math.max(0, trauma - dt * 1.45);
      const shake = computeCameraShake(trauma, elapsedTime);

      if (userFreeLookActive) {
        const dampFactor = 12;
        freeSpherical.theta = THREE.MathUtils.damp(
          freeSpherical.theta,
          desiredSpherical.theta,
          dampFactor,
          dt
        );
        freeSpherical.phi = THREE.MathUtils.damp(
          freeSpherical.phi,
          desiredSpherical.phi,
          dampFactor,
          dt
        );
        freeSpherical.radius = THREE.MathUtils.damp(
          freeSpherical.radius,
          desiredSpherical.radius,
          dampFactor,
          dt
        );

        freeOrbitTarget.x = THREE.MathUtils.damp(
          freeOrbitTarget.x,
          desiredOrbitTarget.x,
          dampFactor,
          dt
        );
        freeOrbitTarget.y = THREE.MathUtils.damp(
          freeOrbitTarget.y,
          desiredOrbitTarget.y,
          dampFactor,
          dt
        );
        freeOrbitTarget.z = THREE.MathUtils.damp(
          freeOrbitTarget.z,
          desiredOrbitTarget.z,
          dampFactor,
          dt
        );

        _vec3A.setFromSpherical(freeSpherical).add(freeOrbitTarget);
        camera.position.set(
          _vec3A.x + shake.offset[0],
          _vec3A.y + shake.offset[1],
          _vec3A.z + shake.offset[2]
        );
        camera.fov = THREE.MathUtils.damp(camera.fov, 39, 8, dt);
        camera.updateProjectionMatrix();
        camera.lookAt(freeOrbitTarget);
        camera.rotateZ(shake.rollOffset + interviewRoll);

        currentCameraState = {
          ...currentCameraState,
          position: [camera.position.x, camera.position.y, camera.position.z],
          target: [freeOrbitTarget.x, freeOrbitTarget.y, freeOrbitTarget.z],
          fov: camera.fov,
          rollDeg: 0,
        };
      } else if (skillShot && skillShot.elevation > STEEP) {
        // Looking down there is no "up" for lookAt to hold on to, so the angles are set directly
        camera.position.fromArray(skillShot.shot.position);
        camera.position.x += shake.offset[0] * OVERHEAD_SHAKE;
        camera.position.z += shake.offset[1] * OVERHEAD_SHAKE;
        camera.rotation.set(-skillShot.elevation, skillShot.azimuth, (skillShot.shot.rollDeg * Math.PI) / 180 + shake.rollOffset, 'YXZ');
        camera.fov = skillShot.shot.fov;
        camera.updateProjectionMatrix();
      } else {
        // The hand-held sway dies out on the way up, where the angles above take over
        const steady = skillShot ? 1 - THREE.MathUtils.smoothstep(skillShot.elevation, STEEP * 0.5, STEEP) : 1;
        const parallaxScale =
          (st.activeHotspot === null && !st.introPlaying ? 0.042 : 0.014) * steady;
        const slowDriftX = Math.sin(elapsedTime * 0.45) * 0.014 * steady;
        const slowDriftY = Math.cos(elapsedTime * 0.38) * 0.01 * steady;

        _vec3A.fromArray(currentCameraState.position);
        _vec3B.fromArray(currentCameraState.target);

        camera.position.set(
          _vec3A.x + pointerNormX * parallaxScale + slowDriftX + shake.offset[0],
          _vec3A.y + pointerNormY * parallaxScale * 0.65 + slowDriftY + shake.offset[1],
          _vec3A.z + shake.offset[2]
        );
        camera.fov = currentCameraState.fov;
        camera.updateProjectionMatrix();
        camera.lookAt(_vec3B);
        camera.rotateZ(
          (currentCameraState.rollDeg * Math.PI) / 180 + shake.rollOffset + interviewRoll
        );
      }

      // 9c. Continuous Animated Mannequin Pose Blending + Frame-to-Frame Quaternion Damping (Never Snaps!)
      const poseP =
        st.transitionState === 'idle' && st.activeHotspot === null
          ? 1
          : latestTimelineSnap.poseProgress;

      const activePoseId =
        st.activeHotspot && st.transitionState !== 'reverse'
          ? cfg.hotspots.find((h) => h.id === st.activeHotspot)?.poseId || 'base'
          : 'base';

      const idleClock = elapsedTime + idleTimeOffset;
      const currentIdleBehavior = evaluatePeriodicIdleBehavior(idleClock, activePoseId);
      const stretchLiftY =
        currentIdleBehavior.behaviorId === 'shoulder_arm_stretch'
          ? currentIdleBehavior.intensity * 0.016
          : 0;

      // Only ever lift off the seat, never sink into it
      const transitionBounceY =
        poseP > 0.001 && poseP < 0.999
          ? Math.max(
              0,
              0.014 * Math.sin(poseP * Math.PI) + 0.008 * Math.sin(poseP * Math.PI * 2)
            )
          : (Math.sin(elapsedTime * 1.85) * 0.5 + 0.5) * 0.008 + stretchLiftY;

      characterRoot.position.set(
        cfg.character.position[0] + Math.sin(elapsedTime * 0.78) * 0.005,
        cfg.character.position[1] + transitionBounceY,
        cfg.character.position[2]
      );
      characterRoot.rotation.y =
        cfg.character.rotationY + Math.sin(elapsedTime * 0.65) * 0.022;

      const headObj = getBoneByGlbName(cfg.character.boneMap.head);
      if (headObj) {
        headObj.getWorldPosition(_vec3Head);
      } else {
        _vec3Head.set(0, 1.35, 0);
      }

      const isThrowing = st.activeHotspot === 'hand' && st.transitionState === 'forward';
      const seat = currentSeat();
      if (cfg.poses !== deckActingPoses || seat !== deckActingSeat) {
        deckActingPoses = cfg.poses;
        deckActingSeat = seat;
        deckThrowActing = createDeckThrowActing(
          seatedPose(cfg.poses, 'base'),
          seatedPose(cfg.poses, 'hand')
        );
      }

      const headTrack = computeHeadTrackingAngles(
        [_vec3Head.x, _vec3Head.y, _vec3Head.z],
        [camera.position.x, camera.position.y, camera.position.z]
      );

      if (isThrowing) {
        // His eyes are on the cards from the wind-up to the catch, then back on the viewer
        const { smoothstep } = THREE.MathUtils;
        const watching =
          smoothstep(deckStory, DECK_FAN_OPEN - 0.1, DECK_FAN_OPEN + 0.4) * (1 - smoothstep(deckStory, DECK_CATCH + 0.4, DECK_CATCH + 1.3));
        headTrack.yaw *= 1 - watching;
        headTrack.pitch *= 1 - watching;
      }

      // Over the skill graph he follows the visitor: his head turns to the hexagon they are at
      const watched = skillShot && isSkillsOpen ? skillMap.gaze : null;
      gaze.weight = THREE.MathUtils.damp(gaze.weight, watched ? 1 : 0, 5, dt);
      if (watched) {
        const [dx, dz] = [watched.x / MAP_PX - _vec3Head.x, watched.y / MAP_PX + THRONE_Z - _vec3Head.z];
        const angle = Math.atan2(dx, dz) - characterRoot.rotation.y;
        const yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -GAZE_YAW, GAZE_YAW);
        gaze.yaw = THREE.MathUtils.damp(gaze.yaw, yaw, 7, dt);
        gaze.pitch = GAZE_PITCH;
        aimAt.set(dx, dz).normalize();
      } else {
        aimAt.set(0, 0);
      }
      gaze.x = THREE.MathUtils.damp(gaze.x, aimAt.x, 5, dt);
      gaze.z = THREE.MathUtils.damp(gaze.z, aimAt.y, 5, dt);
      headTrack.yaw += (gaze.yaw - headTrack.yaw) * gaze.weight;
      headTrack.pitch += (gaze.pitch - headTrack.pitch) * gaze.weight;

      const activePoseQuats = evaluateBlendedPoseQuaternions(
        transitionFromPose,
        transitionToPose,
        poseP,
        idleClock,
        // Holding the phone he reads it instead of following the viewer
        activePoseId === 'phone' ? undefined : headTrack,
        activePoseId,
        isThrowing ? (bone) => deckThrowActing(bone, deckStory) : undefined,
        seat
      );

      journey?.stage.release();
      for (const arm of armContacts) arm.release();
      const acting = getSkillActing(cfg.character.boneMap);
      acting?.release();
      // Every bone chases its pose on a spring, so joints carry momentum and settle instead of snapping
      for (const [logicalKey, glbBoneName] of Object.entries(cfg.character.boneMap)) {
        const boneObj = getBoneByGlbName(glbBoneName);
        const baseQuat = getBaseQuatByGlbName(glbBoneName);
        if (!boneObj || !baseQuat) continue;

        const qTuple = activePoseQuats[logicalKey];
        if (qTuple) {
          _quatDelta.set(qTuple[0], qTuple[1], qTuple[2], qTuple[3]);
          _quatTarget.copy(baseQuat).multiply(_quatDelta);
        } else {
          _quatTarget.copy(baseQuat);
        }
        let spring = boneSprings.get(logicalKey);
        if (!spring) boneSprings.set(logicalKey, (spring = new BoneSpring(logicalKey)));
        spring.update(boneObj.quaternion, _quatTarget, dt);
      }

      // Then his arms slide off the armrests and his head instead of passing through them
      const neckObj = getBoneByGlbName(cfg.character.boneMap.neck);
      if (headObj && neckObj) {
        characterRoot.updateMatrixWorld(true);
        acting?.apply(sinceHit !== null && !st.reducedMotion ? sinceHit : -Infinity, { x: gaze.x, z: gaze.z });
        for (const arm of getArmContacts(cfg.character.boneMap)) arm.resolve(headObj, neckObj, dt);
      }

      // Hotspot 4 takes him from his seat onto the floor, with his earlier selves behind him
      if (journey) {
        const { position, rotationY } = cfg.character;
        const home = { x: position[0], z: position[2], rotationY };
        const chosen = st.journeyHover ?? st.journeyFocus;
        journey.stage.update(journeyStory, home, chosen, cfg.theme.accentColor, elapsedTime, dt);
        journey.stage.strike(journeyStory, cfg.theme.outlineColor);
      }
      throne?.sink(throneSink(journeyStory));
      // The pool it went down into closes over it
      const pool = 1 - THREE.MathUtils.smoothstep(throneSink(journeyStory), THRONE_DEPTH * 0.55, THRONE_DEPTH);
      setPool(pool);
      contactShadowMat.opacity = 0.34 * (1 - THREE.MathUtils.smoothstep(throneSink(journeyStory), 0, 0.3));

      setDressing(skillShot ? 1 - THREE.MathUtils.smoothstep(skillShot.rise, 0.45, 0.85) : 1);

      // 9d. Animate 360° Kirby Krackle Stage Dots
      kirbyDust.update(elapsedTime);
      throne?.update(elapsedTime);

      // 9e. Update Props: 3D Phone (left hand) & Card Deck (right hand). He puts both away to get up.
      const areHandsFree = isJourneyOpen || journeyStory > 0.5;
      phoneShown = THREE.MathUtils.damp(phoneShown, areHandsFree ? 0 : 1, isJourneyOpen ? 11 : 6, dt);
      updatePhone(phoneShown, getBoneByGlbName(cfg.character.boneMap.handL));

      if (floatingIconsGroup.visible) {
        // Repaint the glass when the clock, wallpaper or content changes
        const paintKey = `${Math.floor(Date.now() / 60000)}${st.phoneWallpaper}`;
        if (paintKey !== phonePaintKey || cfg !== phonePaintConfig) {
          phonePaintKey = paintKey;
          phonePaintConfig = cfg;
          paintScreen(cfg, st.phoneWallpaper);
        }
      }
      // Spring the interactive screen between the held glass and the side of the window
      const liftTarget = st.phoneOpen ? 1 : 0;
      if (st.reducedMotion) {
        phoneLift = liftTarget;
      } else {
        phoneLift = THREE.MathUtils.damp(phoneLift, liftTarget, 7.5, dt);
        if (Math.abs(phoneLift - liftTarget) < 0.0008) phoneLift = liftTarget;
      }
      setScreenLifted(phoneLift);

      // Project deck: rests on the right palm (idle toss at home), thrown into an orbit on Hotspot 3
      const chestObj = getBoneByGlbName(cfg.character.boneMap.spine3);
      const deckReady = !!chestObj && computeHandGrip('R', deckGrip);
      bodyCollider.update(bodyCapsules, getBoneWorldPos);
      // Live hand skin for the deck to rest on (only while the deck can be in his hand)
      handSkin.count = 0;
      if (deckReady && !areHandsFree) {
        getBoneByGlbName(cfg.character.boneMap.forearmR)?.updateWorldMatrix(true, true);
        const pts = handSkin.points;
        for (const { mesh, index } of handSkinVerts) {
          mesh.getVertexPosition(index, _skinV).applyMatrix4(mesh.matrixWorld);
          pts[handSkin.count * 3] = _skinV.x;
          pts[handSkin.count * 3 + 1] = _skinV.y;
          pts[handSkin.count * 3 + 2] = _skinV.z;
          handSkin.count++;
        }
      }
      if (chestObj) chestObj.getWorldPosition(_vec3C);
      const cardLanded = cardFanController.updateFan({
        active: st.activeHotspot === 'hand' && st.transitionState !== 'reverse',
        idleDeck: !areHandsFree,
        // Not on the way up to the skills: that hand is about to come down on the throne
        canToss: st.activeHotspot === null || (st.activeHotspot === 'rocks' && skillFlight.isReady),
        activeIndex: st.activeProjectIndex,
        hoveredIndex: st.hoveredProjectIndex,
        detailOpen: st.projectDetailOpen && st.activeHotspot === 'hand',
        elapsedTime,
        storyTime: deckStory,
        hand: deckReady ? deckGrip : undefined,
        collider: bodyCollider,
        handSkin,
        chest: deckReady ? _vec3C : undefined,
        camera,
      });
      if (cardLanded !== st.projectCardLanded) st.setProjectCardLanded(cardLanded);

      for (const hs of cfg.hotspots) {
        const anchor = socketAnchors.get(hs.id);
        if (anchor) {
          anchor.position.fromArray(hs.socketOffset);
        }
      }

      const w = renderer.domElement.clientWidth || 1440;
      const h = renderer.domElement.clientHeight || 900;

      // Docked phone screen: right of the window, below the header button. The view slides over by
      // half its width so he stays centred in the space that is left.
      const phoneScale = Math.min((h - 100) / (PHONE_H + PHONE_BEZEL * 2), 1.15);
      const phoneLeft = w - 32 - (PHONE_W + PHONE_BEZEL) * phoneScale;
      const phoneTop = 72 + (h - 100 - PHONE_H * phoneScale) / 2;
      if (skillShot) camera.setViewOffset(w, h, skillShot.shift.x, skillShot.shift.y, w, h);
      else if (phoneLift > 0 || interviewLens.shift > 1e-3)
        camera.setViewOffset(w, h, ((w - phoneLeft) / 2) * phoneLift + interviewLens.shift * w, 0, w, h);
      else if (camera.view) camera.clearViewOffset();

      journey?.stage.sortEchoes(camera);

      // The hotspot the pointer is near pulses in his skin
      hotspotGlow.update({
        locate: (id, out) => socketAnchors.get(id)?.getWorldPosition(out),
        viewer: camera.position,
        near: hotspotMarkers.caught ?? st.hoveredHotspot,
        isOn: st.activeHotspot === null && !st.introPlaying,
        isStill: st.reducedMotion,
        accent: cfg.theme.accentColor,
        dt,
      });

      // 9g. Render Scene
      renderer.render(scene, camera);

      // 9g-2. Direct zero-React-overhead 3D-to-DOM screen projection for the Held 3D Phone & Held 3D Cards!
      if (st.activeHotspot === 'phone' && floatingIconsGroup.visible) {
        const openButton = document.getElementById('phone-open-button');
        const phoneDom = document.getElementById('phone-os');
        const { topLeft, topRight, bottomRight, bottomLeft } =
          floatingIconsGroup.userData.getScreenAnchors();
        [topLeft, topRight, bottomRight, bottomLeft].forEach((anchor: THREE.Object3D, i) => {
          anchor.getWorldPosition(_vec3A).project(camera);
          phoneScreenQuad[i].x = (_vec3A.x * 0.5 + 0.5) * w;
          phoneScreenQuad[i].y = (-_vec3A.y * 0.5 + 0.5) * h;
        });
        if (openButton) {
          // Orbited behind the phone: its corners wind the other way and there is no glass to tap
          const [tl, tr, , bl] = phoneScreenQuad;
          const isFacing = (tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x) > 0;
          openButton.style.visibility = isFacing ? '' : 'hidden';
          openButton.style.transform = getPhoneScreenTransform(phoneScreenQuad, PHONE_W, PHONE_H);
        }
        if (phoneDom) {
          phoneScreenQuad.forEach((corner, i) => {
            const x = phoneLeft + (i === 1 || i === 2 ? PHONE_W * phoneScale : 0);
            const y = phoneTop + (i >= 2 ? PHONE_H * phoneScale : 0);
            corner.x += (x - corner.x) * phoneLift;
            corner.y += (y - corner.y) * phoneLift;
          });
          phoneDom.style.transform = getPhoneScreenTransform(phoneScreenQuad, PHONE_W, PHONE_H);
          phoneDom.style.opacity = String(Math.min(1, phoneLift * 9));
          phoneDom.style.visibility = phoneLift > 0.002 ? 'visible' : 'hidden';
        }
      }

      if (skillShot) {
        const map = document.getElementById('skill-map');
        if (map) map.style.transform = floorTransform(camera, w, h, SKILL_MAP_HALF);
        skillMap.onFrame?.(w, h);
      }

      const cardFigure = st.journeyHover ?? st.journeyFocus;
      if (journey?.isReady && cardFigure !== null) {
        const card = document.getElementById('journey-card');
        const leader = document.getElementById('journey-leader');
        if (card && leader) journey.placeCard(card, leader, cardFigure, camera, w, h, dt);
      }

      // 9h. Where the hotspots are on screen: the home markers follow every frame, around React
      if (st.activeHotspot === null && !st.introPlaying && hotspotMarkers.onFrame) {
        for (const hs of cfg.hotspots) hotspotPoints.set(hs.id, projectSocket(hs.id, w, h));
        hotspotMarkers.onFrame(hotspotPoints, dt);
        if (dragMode === 'none')
          renderer.domElement.style.cursor = hotspotMarkers.isPulling ? 'none' : hotspotMarkers.caught ? 'pointer' : 'grab';
      } else if (renderer.domElement.style.cursor === 'none') {
        renderer.domElement.style.cursor = 'grab';
      }
      // The interview's balloon points at his head
      if (st.activeHotspot === 'glasses' && nowMs - lastScreenProjectionTime > 64) {
        lastScreenProjectionTime = nowMs;
        const head = projectSocket('glasses', w, h);
        if (!st.headPoint || Math.abs(head.x - st.headPoint.x) > 2 || Math.abs(head.y - st.headPoint.y) > 2) {
          usePortfolioStore.setState({ headPoint: head });
        }
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', fitToWindow);
      isDisposed = true;
      watercolorSky.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 w-full h-full overflow-hidden z-0"
      aria-label="Interactive 3D Character Portfolio Stage"
    />
  );
};
