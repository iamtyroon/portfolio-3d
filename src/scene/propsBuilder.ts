import * as THREE from 'three';
import {
  PHONE_BEZEL,
  PHONE_H,
  PHONE_RADIUS,
  PHONE_W,
  drawPhoneHome,
  type WallpaperId,
} from '../cards/phone/phoneHome';
import type { PortfolioConfig, ProjectItem } from '../config/schema';
import { DECK_BURST, DECK_CATCH, DECK_FAN_CLOSE, DECK_FAN_OPEN, DECK_LAUNCH } from '../core/deckThrow';
import { deckTossState } from '../core/poseEngine';
import type { BodyCollider } from './bodyCollider';
import { createCreaseEdgeLines } from './materials';

/**
 * The head itself is the hotspot, so this is only an empty group to anchor it.
 */
export function buildGlassesProp(_outlineColor: string, _accentColor: string): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Prop_Head_Anchor_NoGlasses';
  group.visible = false;
  return group;
}

/**
 * Phone centre and orientation in the left wrist's frame, from the same solve as the left-hand
 * finger grip in the 'base' pose of portfolio.config.ts: change them together.
 */
const PHONE_IN_HAND_POSITION = new THREE.Vector3(0.0594, 0.1058, 0.0093);
const PHONE_IN_HAND_ROTATION = new THREE.Quaternion(-0.2529, 0.6603, 0.2531, -0.6603).normalize();
/** Points across the phone in the left wrist's frame, to keep it off his head (see armContact). */
export const PHONE_IN_HAND_POINTS = [-1, 0, 1].flatMap((x) =>
  [-1, -0.5, 0, 0.5, 1].map((y) =>
    new THREE.Vector3(x * 0.048, y * 0.1, 0).applyQuaternion(PHONE_IN_HAND_ROTATION).add(PHONE_IN_HAND_POSITION)
  )
);

/**
 * Builds `floatingIconsGroup`: the 3D phone in his left hand. The home screen is painted on its
 * glass; `userData.getScreenAnchors` gives the glass corners so the interactive phone (PhoneOS)
 * can lift off exactly from there.
 */
export function buildPhonePropWithFloatingSocials(
  outlineColor: string,
  accentColor: string
): {
  floatingIconsGroup: THREE.Group;
  /** Keeps the phone in the hand; `shown` 0..1 scales it in and out. */
  updatePhone: (shown: number, handL?: THREE.Object3D) => void;
  /** Repaints the home screen on the glass. */
  paintScreen: (config: PortfolioConfig, wallpaper: WallpaperId) => void;
  /** Dims the glass while the interactive screen is lifted off it (0 = on the glass, 1 = off). */
  setScreenLifted: (lifted: number) => void;
} {
  const floatingIconsGroup = new THREE.Group();
  floatingIconsGroup.name = 'Prop_Held_3D_Phone';

  const phoneRig = new THREE.Group();
  floatingIconsGroup.add(phoneRig);

  const phoneW = 0.096;
  const px = phoneW / (PHONE_W + PHONE_BEZEL * 2);
  const screenW = PHONE_W * px;
  const screenH = PHONE_H * px;
  const phoneH = screenH + PHONE_BEZEL * 2 * px;
  const phoneD = 0.0104;
  const bevel = 0.0018;
  const cornerR = (PHONE_RADIUS + PHONE_BEZEL) * px;
  const roundedRect = (width: number, height: number, radius: number) => {
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW + radius, -halfH);
    shape.lineTo(halfW - radius, -halfH);
    shape.quadraticCurveTo(halfW, -halfH, halfW, -halfH + radius);
    shape.lineTo(halfW, halfH - radius);
    shape.quadraticCurveTo(halfW, halfH, halfW - radius, halfH);
    shape.lineTo(-halfW + radius, halfH);
    shape.quadraticCurveTo(-halfW, halfH, -halfW, halfH - radius);
    shape.lineTo(-halfW, -halfH + radius);
    shape.quadraticCurveTo(-halfW, -halfH, -halfW + radius, -halfH);
    return shape;
  };

  // Rounded metal body with coloured back glass
  const phoneBodyGeo = new THREE.ExtrudeGeometry(
    roundedRect(phoneW - bevel * 2, phoneH - bevel * 2, cornerR - bevel),
    {
      depth: phoneD - bevel * 2,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 10,
    }
  );
  phoneBodyGeo.translate(0, 0, bevel - phoneD * 0.5);
  const metalMat = new THREE.MeshStandardMaterial({ color: '#C4C7CE', roughness: 0.32, metalness: 0.6 });
  const phoneBodyMesh = new THREE.Mesh(phoneBodyGeo, metalMat);
  phoneBodyMesh.castShadow = true;
  phoneBodyMesh.receiveShadow = true;
  phoneBodyMesh.add(createCreaseEdgeLines(phoneBodyGeo, outlineColor, 28, 0.7));
  phoneRig.add(phoneBodyMesh);

  const backMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.3, metalness: 0.25 });
  const backGlass = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRect(phoneW - 0.0036, phoneH - 0.0036, cornerR - 0.0018), 10),
    backMat
  );
  backGlass.position.z = phoneD * 0.5 + 0.0002;
  phoneRig.add(backGlass);

  const frontZ = -phoneD * 0.5 - 0.0002;
  const bezel = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRect(phoneW - 0.0016, phoneH - 0.0016, cornerR - 0.0008), 10),
    new THREE.MeshBasicMaterial({ color: '#090A0D' })
  );
  bezel.rotation.y = Math.PI;
  bezel.position.z = frontZ;
  phoneRig.add(bezel);

  const screenGeo = new THREE.ShapeGeometry(roundedRect(screenW, screenH, PHONE_RADIUS * px), 10);
  // ShapeGeometry UVs are its raw x/y: map them to 0..1 across the screen
  const screenUv = screenGeo.attributes.uv;
  for (let i = 0; i < screenUv.count; i++) {
    screenUv.setXY(i, screenUv.getX(i) / screenW + 0.5, screenUv.getY(i) / screenH + 0.5);
  }
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = PHONE_W * 2;
  screenCanvas.height = PHONE_H * 2;
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.anisotropy = 8;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.rotation.y = Math.PI;
  screen.position.z = frontZ - 0.0003;
  phoneRig.add(screen);

  // Side buttons: power on the viewer's right, volume on the left
  const addButton = (side: 1 | -1, y: number, length: number) => {
    const button = new THREE.Mesh(new THREE.BoxGeometry(0.0014, length, 0.0032), metalMat);
    button.position.set(side * phoneW * 0.5, y, 0);
    phoneRig.add(button);
  };
  addButton(-1, 0.036, 0.018);
  addButton(1, 0.044, 0.011);
  addButton(1, 0.029, 0.011);

  // Camera plateau across the top of the back, with three lenses and a flash
  const plateauW = phoneW - 0.012;
  const plateauH = 0.036;
  const plateauY = phoneH * 0.5 - 0.006 - plateauH * 0.5;
  const plateauGeo = new THREE.ExtrudeGeometry(roundedRect(plateauW - 0.0016, plateauH - 0.0016, 0.0125), {
    depth: 0.0008,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.0008,
    bevelThickness: 0.0008,
    curveSegments: 8,
  });
  const plateau = new THREE.Mesh(plateauGeo, backMat);
  plateau.position.set(0, plateauY, phoneD * 0.5 + 0.0002);
  plateau.add(createCreaseEdgeLines(plateauGeo, outlineColor, 28, 0.6));
  phoneRig.add(plateau);

  const lensZ = phoneD * 0.5 + 0.0018;
  const lensGeo = new THREE.CylinderGeometry(0.0072, 0.0072, 0.0022, 28).rotateX(Math.PI / 2);
  const lensGlassGeo = new THREE.CircleGeometry(0.0058, 28);
  const lensGlassMat = new THREE.MeshStandardMaterial({ color: '#0B1017', roughness: 0.12, metalness: 0.7 });
  // Seen from the back, +x is on the right: the lenses sit on the left
  for (const [x, y] of [[-0.0262, 0.0084], [-0.0262, -0.0084], [-0.0098, 0]]) {
    const ring = new THREE.Mesh(lensGeo, metalMat);
    ring.position.set(x, plateauY + y, lensZ + 0.0008);
    ring.add(createCreaseEdgeLines(lensGeo, outlineColor, 28, 0.6));
    const glass = new THREE.Mesh(lensGlassGeo, lensGlassMat);
    glass.position.set(x, plateauY + y, lensZ + 0.0021);
    phoneRig.add(ring, glass);
  }
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 20), new THREE.MeshBasicMaterial({ color: '#FFF4D6' }));
  flash.position.set(0.026, plateauY, lensZ + 0.0003);
  phoneRig.add(flash);

  // Corner anchors on the front screen for exact 1:1 3D-to-2D screen projection
  const cornerTopLeft = new THREE.Object3D();
  cornerTopLeft.position.set(screenW * 0.5, screenH * 0.5, screen.position.z);
  const cornerTopRight = new THREE.Object3D();
  cornerTopRight.position.set(-screenW * 0.5, screenH * 0.5, screen.position.z);
  const cornerBottomRight = new THREE.Object3D();
  cornerBottomRight.position.set(-screenW * 0.5, -screenH * 0.5, screen.position.z);
  const cornerBottomLeft = new THREE.Object3D();
  cornerBottomLeft.position.set(screenW * 0.5, -screenH * 0.5, screen.position.z);
  phoneRig.add(cornerTopLeft, cornerTopRight, cornerBottomRight, cornerBottomLeft);

  floatingIconsGroup.userData.getScreenAnchors = () => ({
    topLeft: cornerTopLeft,
    topRight: cornerTopRight,
    bottomRight: cornerBottomRight,
    bottomLeft: cornerBottomLeft,
  });

  const updatePhone = (shown: number, handL?: THREE.Object3D) => {
    floatingIconsGroup.visible = shown > 0.04 && !!handL;
    if (!floatingIconsGroup.visible || !handL) return;

    handL.updateWorldMatrix(true, false);
    floatingIconsGroup.position.copy(PHONE_IN_HAND_POSITION).applyMatrix4(handL.matrixWorld);
    handL.getWorldQuaternion(floatingIconsGroup.quaternion).multiply(PHONE_IN_HAND_ROTATION);
    phoneRig.scale.setScalar(Math.min(1, shown));
  };

  const paintScreen = (config: PortfolioConfig, wallpaper: WallpaperId) => {
    const ctx = screenCanvas.getContext('2d');
    if (!ctx) return;
    drawPhoneHome(ctx, config, wallpaper);
    screenTexture.needsUpdate = true;
  };

  const setScreenLifted = (lifted: number) => screenMat.color.setScalar(1 - 0.88 * lifted);

  return { floatingIconsGroup, updatePhone, paintScreen, setScreenLifted };
}

/**
 * Project card face: paper frame around an ink panel, accent slash, huge index numeral,
 * card code and wrapped title. Drawn at 4x the card's aspect so it stays crisp in close-up.
 */
function createSpellCardTexture(
  index: number,
  project: ProjectItem,
  accent: string,
  accent2: string
): THREE.CanvasTexture {
  const W = 256;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Paper frame + ink panel
    ctx.fillStyle = '#FAF5EB';
    ctx.fillRect(0, 0, W, H);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#1C1822');
    bg.addColorStop(1, '#0B0A0E');
    ctx.fillStyle = bg;
    ctx.fillRect(10, 10, W - 20, H - 20);

    // Halftone dots fading down the panel
    ctx.fillStyle = 'rgba(250,245,235,0.07)';
    for (let y = 22; y < H - 20; y += 10) {
      const r = 2.6 * (1 - y / H);
      for (let x = 20 + ((y / 10) % 2) * 5; x < W - 14; x += 10) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Diagonal accent slash with a thin secondary echo
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(10, 150);
    ctx.lineTo(W - 10, 92);
    ctx.lineTo(W - 10, 176);
    ctx.lineTo(10, 226);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent2;
    ctx.beginPath();
    ctx.moveTo(10, 236);
    ctx.lineTo(W - 10, 186);
    ctx.lineTo(W - 10, 192);
    ctx.lineTo(10, 242);
    ctx.closePath();
    ctx.fill();

    // Huge index numeral breaking out of the slash
    const num = String(index + 1).padStart(2, '0');
    ctx.font = 'italic 900 132px Archivo, "Arial Black", sans-serif';
    ctx.textAlign = 'right';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0B0A0E';
    ctx.strokeText(num, W - 22, 214);
    ctx.fillStyle = '#FAF5EB';
    ctx.fillText(num, W - 22, 214);

    // Card code tag
    ctx.textAlign = 'left';
    ctx.font = '800 18px Archivo, sans-serif';
    const code = (project.cardCode || '').toUpperCase();
    const codeW = ctx.measureText(code).width;
    ctx.fillStyle = '#FAF5EB';
    ctx.fillRect(22, 26, codeW + 18, 28);
    ctx.fillStyle = '#0B0A0E';
    ctx.fillText(code, 31, 47);

    // Title, wrapped, max 3 lines
    ctx.fillStyle = '#FAF5EB';
    ctx.font = 'italic 900 30px Archivo, "Arial Black", sans-serif';
    const words = project.title.toUpperCase().split(' ');
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > W - 50 && line) {
        lines.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, 24, 288 + i * 32));

    // Footer rule + year
    ctx.fillStyle = accent2;
    ctx.fillRect(24, H - 44, 40, 4);
    ctx.font = '700 15px Archivo, sans-serif';
    ctx.fillStyle = 'rgba(250,245,235,0.6)';
    ctx.textAlign = 'right';
    ctx.fillText(project.year || '', W - 24, H - 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Vertical white band on transparent, with clear edges: rotated in UV space and slid via
 * offset.x it sweeps diagonally across a card as a foil sheen (clamped edges stay empty).
 */
function createSheenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 4;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0.38, 'rgba(255,255,255,0)');
    g.addColorStop(0.47, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.53, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.62, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 4);
  }
  return new THREE.CanvasTexture(canvas);
}

function createGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Card back: ink with an accent frame and diamond emblem. Used for the deck and card backs. */
function createCardBackTexture(accent: string, accent2: string): THREE.CanvasTexture {
  const W = 128;
  const H = 192;
  const canvas = document.createElement('canvas');
  // Drawn at 2x: the drone shot passes close to the deck
  canvas.width = W * 2;
  canvas.height = H * 2;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(2, 2);
    ctx.fillStyle = '#FAF5EB';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#141217';
    ctx.fillRect(6, 6, W - 12, H - 12);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(13, 13, W - 26, H - 26);
    // Diamond emblem
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(W / 2, H / 2 - 34);
    ctx.lineTo(W / 2 + 22, H / 2);
    ctx.lineTo(W / 2, H / 2 + 34);
    ctx.lineTo(W / 2 - 22, H / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent2;
    ctx.beginPath();
    ctx.moveTo(W / 2, H / 2 - 14);
    ctx.lineTo(W / 2 + 9, H / 2);
    ctx.lineTo(W / 2, H / 2 + 14);
    ctx.lineTo(W / 2 - 9, H / 2);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface CardCarouselFrame {
  /** True while Hotspot 3 is open: the deck is thrown and the cards orbit the character. */
  active: boolean;
  /** The deck rests on his right palm (every view but the levitating one). */
  idleDeck: boolean;
  /** Home view: he idly tosses the resting deck (see deckTossState). */
  canToss: boolean;
  activeIndex: number;
  hoveredIndex: number | null;
  /** When true the active card leaves its slot, flies to the camera and flips. */
  detailOpen: boolean;
  elapsedTime: number;
  /** Hotspot 3 story clock (speed-ramped seconds since it opened); drives the deck timeline. */
  storyTime: number;
  /** Right hand grip frame and chest, world space. */
  hand?: HandGrip;
  chest?: THREE.Vector3;
  camera: THREE.Camera & { fov?: number };
  /** His collision body (world space = this group's parent space): cards never sink into him. */
  collider?: BodyCollider;
  /** Live world positions of his right hand / wrist skin (xyz triplets): the deck rests on these. */
  handSkin?: { points: Float32Array; count: number };
}

/** Grip frame of a hand, built from its bones (world space, unit directions). */
export interface HandGrip {
  /** Palm centre. */
  palm: THREE.Vector3;
  /** Between the index and middle fingers: where a card is gripped. */
  pinch: THREE.Vector3;
  /** Wrist to knuckles. */
  fingers: THREE.Vector3;
  /** Pinky side to index side, across the palm. */
  across: THREE.Vector3;
  /** Out of the palm (the side the fingers curl toward). */
  normal: THREE.Vector3;
}

export interface ProjectCardFanController {
  group: THREE.Group;
  /** One mesh per project: the raycast targets for hover and click. */
  cardMeshes: THREE.Mesh[];
  /** Returns true once the active card has landed flipped in front of the camera. */
  updateFan: (frame: CardCarouselFrame) => boolean;
  rebuildCards: (projects: ProjectItem[], outlineColor: string) => void;
}

const CARD_W = 0.072;
const CARD_H = 0.108;
/** Cardstock thickness and corner radius: real 3D cards whose edges catch the light as they turn. */
const CARD_T = 0.0012;
const CARD_R = 0.0065;
/** Seconds for a card to fly out of its slot and flip. The detail screen waits for this. */
const CARD_FLIP_SECONDS = 0.8;
const FLIP_DISTANCE = 0.42;
/** Fraction of the viewport height the flipped card covers (matches the detail screen). */
const FLIP_SCREEN_FILL = 0.6;

/** Where the thrown deck peaks and breaks apart, relative to the chest (well above his head). */
const DECK_APEX_UP = 1.05;
const DECK_APEX_FORWARD = 0.12;
/** Thrown deck tumble: end-over-end turns over the flight (constant rate), and a slight yaw. */
const THROW_TURNS = 1.1;
const THROW_YAW = 0.5;
/**
 * Break-apart at the apex, zero-g style: each card drifts off with its own velocity (part toward
 * its slot, part random; story-metres per second) slowed by drag, keeps tumbling, and glides into
 * its slot over HOMING_SECONDS (staggered a little per card, never frozen).
 */
const DRIFT_TO_SLOT = 0.55;
const DRIFT_RANDOM = 0.35;
const DRIFT_DRAG = 1.6;
const HOMING_SECONDS = 1.3;
const HOMING_STAGGER = 0.04;
/** Seconds the featured card hangs in the burst before it drops to his hand (DECK_CATCH). */
const HELD_DROP_DELAY = 0.3;
/** In-flight stack spacing multiplier at the apex (the deck loosens as it rises). */
const FLIGHT_SPREAD = 5.05;
/** The cards grow a little as they fly, so the slow-motion burst fills the frame. */
const BURST_SCALE = 1.45;
/** Seconds for the cards to gather back into the hand when the hotspot closes. */
const GATHER_SECONDS = 0.6;

/** Orbit ring of project cards around the chest. */
// Wide enough to pass behind the throne and outside its ring
const ORBIT_RADIUS = 0.88;
const ORBIT_DEPTH = 0.92;
const ORBIT_LIFT = 0.1;
const ORBIT_TILT = 0.1;
const ORBIT_SPEED = 0.22;
/** Idle toss: peak height above the palm, and turns in the air (end over end, and flat spin). */
const TOSS_HEIGHT = 0.22;
const TOSS_FLIPS = 1;
const TOSS_SPIN = 0.5;
/** Card corners in half-size units, and the air kept between a card and his skin. */
const CORNERS: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const CONTACT_GAP = 0.002;
/** Hand-local height separating the upper palm skin from the back of the hand. */
const PALM_SURFACE_FLOOR = 0.015;
/** Palm fit: distance over which skin points fade in at the footprint edges and the floor. */
const PALM_FADE = 0.01;
/** Resting deck tilt toward the palm slope: rate (1/s) and limit (rad). */
const PALM_TILT_RATE = 4;
const PALM_TILT_MAX = 0.6;
/** Decorative card backs that fill the scene around the ring (not clickable). */
const FILLER_COUNT = 18;
/** Fillers keep out of this half-angle (radians) in front of him, so they never block the view. */
const FILLER_CLEAR_CONE = 0.65;

const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
/** Stable per-card pseudo random in [0, 1). */
const rnd = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Rounded card face (UVs 0..1 across the card) and the extruded rim between front and back. */
function createCardGeometries() {
  const w = CARD_W / 2;
  const h = CARD_H / 2;
  const r = CARD_R;
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);

  const face = new THREE.ShapeGeometry(shape, 4);
  const pos = face.attributes.position;
  const uv = face.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) + w) / CARD_W, (pos.getY(i) + h) / CARD_H);
  }
  // Groups: 0 = caps (hidden, the faces cover them), 1 = the rim
  const rim = new THREE.ExtrudeGeometry(shape, { depth: CARD_T, bevelEnabled: false, curveSegments: 4 });
  return { face, rim };
}

/**
 * Project deck. When Hotspot 3 opens a deck of real cards is dealt into the right hand, fans open
 * to show the project faces, squares up and is flicked into the air. It bursts at the apex: the
 * project cards spin into a slow orbit around his chest, decorative cards tumble out around the
 * scene, and the featured (latest main) project drops back into his hand. Hovered cards lift and
 * catch a foil sheen; the opened card flies to the camera, flips and hands over to the 2D detail
 * screen. Closing gathers every card back into his palm.
 */
export function createProjectCardFan(
  projects: ProjectItem[],
  outlineColor: string,
  accentColor: string,
  secondaryAccent: string
): ProjectCardFanController {
  const group = new THREE.Group();
  group.name = 'Project_Deck_Cards';
  group.visible = false;

  const { face: faceGeo, rim: rimGeo } = createCardGeometries();
  const glowGeo = new THREE.PlaneGeometry(CARD_W * 2.1, CARD_H * 1.7);
  const glowTex = createGlowTexture();
  const sheenTex = createSheenTexture();
  const backTex = createCardBackTexture(accentColor, secondaryAccent);
  const idleGlow = new THREE.Color('#FAF5EB');
  const activeGlow = new THREE.Color(accentColor);
  const hoverGlow = new THREE.Color(secondaryAccent);
  // Lit materials so cards shade as they tilt; a little emissive keeps the faces legible
  const backMat = new THREE.MeshStandardMaterial({
    map: backTex,
    emissive: '#ffffff',
    emissiveMap: backTex,
    emissiveIntensity: 0.3,
    roughness: 0.35,
    metalness: 0.2,
  });
  // Gilded rim in the theme accent: flashes in the environment light as the card turns edge-on
  const rimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.25,
    metalness: 0.85,
  });
  const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });

  const noRaycast = () => {};
  /** Front face is the root (and raycast target); back face and rim are children. */
  const makeCard = (frontMat: THREE.Material) => {
    const mesh = new THREE.Mesh(faceGeo, frontMat);
    const rimMesh = new THREE.Mesh(rimGeo, [hiddenMat, rimMat]);
    rimMesh.position.z = -CARD_T;
    rimMesh.raycast = noRaycast;
    const back = new THREE.Mesh(faceGeo, backMat);
    back.position.z = -CARD_T;
    back.rotation.y = Math.PI;
    back.raycast = noRaycast;
    mesh.add(rimMesh, back);
    return mesh;
  };

  interface DeckCard {
    mesh: THREE.Mesh;
    /** Project card extras; null for decorative fillers. */
    fx: {
      mat: THREE.MeshStandardMaterial;
      glowMat: THREE.MeshBasicMaterial;
      sheenMat: THREE.MeshBasicMaterial;
    } | null;
    /** Project index, or -1 for a filler. */
    projectIndex: number;
    /** Project: ring index, or -1 for the featured card held in the hand. Filler: filler index. */
    slot: number;
    /** Position in the hand deck, 0 = front. */
    stackIndex: number;
    /** Tumble axis for the burst (and, for fillers, the idle spin). */
    axis: THREE.Vector3;
    /** 0 = in its slot, 1 = flipped in front of the camera */
    flip: number;
    /** Damped 0..1 hover amount, so lift / glow tween instead of snapping */
    hover: number;
    /** Damped scale emphasis (active > hovered > idle) */
    emph: number;
    /** Smoothed push keeping the card out of his body */
    push: THREE.Vector3;
  }
  const cards: DeckCard[] = [];
  const cardMeshes: THREE.Mesh[] = [];
  let orbitCount = 0;
  let projectCount = 0;

  const randomAxis = (i: number) =>
    new THREE.Vector3(rnd(i, 1) - 0.5, rnd(i, 2) - 0.5, rnd(i, 3) - 0.5).normalize();

  function rebuildCards(items: ProjectItem[], _inkColor: string) {
    for (const c of cards) {
      if (!c.fx) continue;
      c.fx.mat.map?.dispose();
      c.fx.mat.dispose();
      c.fx.glowMat.dispose();
      c.fx.sheenMat.map?.dispose();
      c.fx.sheenMat.dispose();
    }
    group.clear();
    cards.length = 0;
    cardMeshes.length = 0;

    const featuredIndex = Math.max(
      0,
      items.findIndex((p) => p.featured)
    );
    orbitCount = 0;
    projectCount = items.length;

    items.forEach((proj, projectIndex) => {
      const faceTex = createSpellCardTexture(projectIndex, proj, accentColor, secondaryAccent);
      const mat = new THREE.MeshStandardMaterial({
        map: faceTex,
        emissive: '#ffffff',
        emissiveMap: faceTex,
        emissiveIntensity: 0.45,
        roughness: 0.4,
        metalness: 0.1,
      });
      const mesh = makeCard(mat);
      mesh.name = `ProjectCard_${projectIndex}`;
      mesh.userData = { projectIndex, projectId: proj.id };

      const glowMat = new THREE.MeshBasicMaterial({
        map: glowTex,
        color: idleGlow.clone(),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      glow.position.z = -CARD_T - 0.003;
      glow.raycast = noRaycast;
      mesh.add(glow);

      // Per-card sheen texture (shared image) so each card's band slides independently
      const cardSheen = sheenTex.clone();
      cardSheen.center.set(0.5, 0.5);
      cardSheen.rotation = -0.5;
      cardSheen.needsUpdate = true;
      const sheenMat = new THREE.MeshBasicMaterial({
        map: cardSheen,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const sheen = new THREE.Mesh(faceGeo, sheenMat);
      sheen.position.z = 0.0004;
      sheen.raycast = noRaycast;
      mesh.add(sheen);

      mesh.visible = false;
      group.add(mesh);
      cards.push({
        mesh,
        fx: { mat, glowMat, sheenMat },
        projectIndex,
        slot: projectIndex === featuredIndex ? -1 : orbitCount++,
        stackIndex: projectIndex,
        axis: randomAxis(projectIndex),
        flip: 0,
        hover: 0,
        emph: 1,
        push: new THREE.Vector3(),
      });
      cardMeshes.push(mesh);
    });

    for (let f = 0; f < FILLER_COUNT; f++) {
      const mesh = makeCard(backMat);
      mesh.name = `DeckFiller_${f}`;
      mesh.raycast = noRaycast;
      mesh.visible = false;
      group.add(mesh);
      cards.push({
        mesh,
        fx: null,
        projectIndex: -1,
        slot: f,
        stackIndex: items.length + f,
        axis: randomAxis(40 + f),
        flip: 0,
        hover: 0,
        emph: 1,
        push: new THREE.Vector3(),
      });
    }
  }

  rebuildCards(projects, outlineColor);

  const _palm = new THREE.Vector3();
  const _deckPush = new THREE.Vector3();
  const _cardPush = new THREE.Vector3();
  const _cornerBase = new THREE.Vector3();
  const _skin = new THREE.Vector3();
  const _qCorner = new THREE.Quaternion();
  const _corners = Array.from({ length: 8 }, () => new THREE.Vector3());
  /** One card's four corners and centre (shares vectors with _corners). */
  const _cardPoints = _corners.slice(0, 5);
  const _launchPos = new THREE.Vector3();
  const _qLaunch = new THREE.Quaternion();
  const _qBurst = new THREE.Quaternion();
  const _drift = new THREE.Vector3();
  const _free = new THREE.Vector3();
  /** The thrown deck has left the hand (launch pose frozen). */
  let launched = false;
  /** The idle toss had the deck in the air last frame. */
  let wasInAir = false;
  /** Smoothed lift keeping the deck on top of his hand. */
  let deckLift = 0;
  const _home = new THREE.Vector3();
  const _restUp = new THREE.Vector3();
  /** Resting deck's tilt (deck-local) to match the palm skin's slope, refined every frame. */
  const palmTilt = new THREE.Quaternion();
  const _qTiltStep = new THREE.Quaternion();
  const _qIdentity = new THREE.Quaternion();
  const _tiltTarget = new THREE.Vector3();
  const _homePos = new THREE.Vector3();
  const _qHome = new THREE.Quaternion();
  const _qHomeCard = new THREE.Quaternion();
  const _pinch = new THREE.Vector3();
  const _fingers = new THREE.Vector3();
  const _across = new THREE.Vector3();
  const _normal = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _face = new THREE.Vector3();
  const _bx = new THREE.Vector3();
  const _bz = new THREE.Vector3();
  const _c = new THREE.Vector3();
  const _apex = new THREE.Vector3();
  const _deckPos = new THREE.Vector3();
  const _start = new THREE.Vector3();
  const _slot = new THREE.Vector3();
  const _p = new THREE.Vector3();
  const _local = new THREE.Vector3();
  const _camLocal = new THREE.Vector3();
  const _toCam = new THREE.Vector3();
  const _front = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _qHand = new THREE.Quaternion();
  const _qDeck = new THREE.Quaternion();
  const _qLocal = new THREE.Quaternion();
  const _qStart = new THREE.Quaternion();
  const _qSlot = new THREE.Quaternion();
  const _qSpin = new THREE.Quaternion();
  const _qFront = new THREE.Quaternion();
  const _qParent = new THREE.Quaternion();
  const _qFlip = new THREE.Quaternion();
  const _qRoll = new THREE.Quaternion();
  const _xAxis = new THREE.Vector3(1, 0, 0);
  const _yAxis = new THREE.Vector3(0, 1, 0);
  const _zAxis = new THREE.Vector3(0, 0, 1);
  /** Story seconds since the hotspot opened (held while the cards gather back into the hand). */
  let showTime = 0;
  /** 1 = cards out, 0 = gathered into the hand */
  let out = 0;
  let orbitAngle = 0;
  let lastElapsed = 0;

  /** Quaternion whose +Z faces `target` from `from`, rotated by local X / Y / Z (in that order). */
  const faceToward = (q: THREE.Quaternion, from: THREE.Vector3, target: THREE.Vector3, rx: number, ry: number, rz: number) => {
    _m.lookAt(target, from, _yAxis);
    q.setFromRotationMatrix(_m);
    if (rx) q.multiply(_qRoll.setFromAxisAngle(_xAxis, rx));
    if (ry) q.multiply(_qRoll.setFromAxisAngle(_yAxis, ry));
    if (rz) q.multiply(_qRoll.setFromAxisAngle(_zAxis, rz));
    return q;
  };

  /** Quaternion with local +Y along `y` and local +Z as close to `z` as stays orthogonal. */
  const basisFrom = (q: THREE.Quaternion, y: THREE.Vector3, z: THREE.Vector3) => {
    _bx.crossVectors(y, z).normalize();
    _bz.crossVectors(_bx, y);
    _m.makeBasis(_bx, y, _bz);
    return q.setFromRotationMatrix(_m);
  };

  /**
   * Least-squares plane h = a*x + b*y + c through the skin points under the bottom card
   * (x, y in its plane from its centre _cornerBase, h along `up`), using only those at or above
   * `floor` (the palm's upper surface, not the back of the hand). Points fade in over 1 cm at
   * the footprint's edges and at the floor, so the fit glides instead of jumping as the hand
   * moves. Null if too few to fit.
   */
  const fitPalmPlane = (pts: Float32Array, count: number, up: THREE.Vector3, halfW: number, halfH: number, floor: number) => {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, sh = 0, sxh = 0, syh = 0;
    for (let k = 0; k < count; k++) {
      _skin.set(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]).sub(_cornerBase);
      const x = _skin.dot(_bx);
      const y = _skin.dot(_bz);
      const h = _skin.dot(up);
      const w =
        clamp01(Math.min(halfW - Math.abs(x), halfH - Math.abs(y)) / PALM_FADE) * clamp01((h - floor) / PALM_FADE);
      if (w <= 0) continue;
      n += w; sx += w * x; sy += w * y; sxx += w * x * x; sxy += w * x * y; syy += w * y * y;
      sh += w * h; sxh += w * x * h; syh += w * y * h;
    }
    if (n < 4) return null;
    // Normal equations [sxx sxy sx; sxy syy sy; sx sy n] [a b c] = [sxh syh sh], by Cramer's rule
    const det = sxx * (syy * n - sy * sy) - sxy * (sxy * n - sy * sx) + sx * (sxy * sy - syy * sx);
    if (Math.abs(det) < 1e-12) return null;
    const a = (sxh * (syy * n - sy * sy) - sxy * (syh * n - sy * sh) + sx * (syh * sy - syy * sh)) / det;
    const b = (sxx * (syh * n - sy * sh) - sxh * (sxy * n - sy * sx) + sx * (sxy * sh - syh * sx)) / det;
    const c = (sxx * (syy * sh - syh * sy) - sxy * (sxy * sh - syh * sx) + sxh * (sxy * sy - syy * sx)) / det;
    return { a, b, c };
  };

  function updateFan(frame: CardCarouselFrame): boolean {
    const { active, idleDeck, canToss, activeIndex, hoveredIndex, detailOpen, elapsedTime, storyTime, hand, chest, camera, collider, handSkin } =
      frame;
    const dt = Math.max(0, Math.min(0.1, elapsedTime - lastElapsed));
    lastElapsed = elapsedTime;

    if (active) {
      showTime = storyTime;
      out = 1;
    } else {
      out = Math.max(0, out - dt / GATHER_SECONDS);
      if (out === 0) showTime = 0;
    }
    const burst = showTime >= DECK_BURST;

    // Fly-and-flip timers. Only one card is out at a time: when the active project changes,
    // the open card returns to its slot before the next one leaves.
    const otherCardOut = cards.some((c) => c.fx && c.projectIndex !== activeIndex && c.flip > 0);
    let anyFlipping = false;
    for (const card of cards) {
      if (!card.fx) continue;
      const target =
        detailOpen && burst && card.projectIndex === activeIndex && !otherCardOut ? 1 : 0;
      const step = dt / CARD_FLIP_SECONDS;
      card.flip = target === 1 ? Math.min(1, card.flip + step) : Math.max(0, card.flip - step);
      if (card.flip > 0) anyFlipping = true;
    }
    const landed = cards.some((c) => c.fx && c.projectIndex === activeIndex && c.flip >= 1);

    // The whole deck sits on the palm, tossed now and then in the home view
    const holding = idleDeck && !active && out === 0 && !anyFlipping;
    group.visible = (holding || out > 0 || anyFlipping) && !!hand && !!chest;
    if (!group.visible || !hand || !chest) return landed;

    // Work in the group's parent space so everything follows any world transform
    const parent = group.parent;
    _palm.copy(hand.palm);
    _pinch.copy(hand.pinch);
    _c.copy(chest);
    if (parent) {
      parent.worldToLocal(_palm);
      parent.worldToLocal(_pinch);
      parent.worldToLocal(_c);
      parent.getWorldQuaternion(_qParent).invert();
    } else {
      _qParent.identity();
    }
    _fingers.copy(hand.fingers).applyQuaternion(_qParent);
    _across.copy(hand.across).applyQuaternion(_qParent);
    _normal.copy(hand.normal).applyQuaternion(_qParent);
    _camLocal.copy(camera.position);
    if (parent) parent.worldToLocal(_camLocal);

    // Flip destination: centred in front of the camera, sized to the detail screen
    const fovRad = THREE.MathUtils.degToRad(camera.fov ?? 40);
    const frontScale = (FLIP_SCREEN_FILL * 2 * Math.tan(fovRad / 2) * FLIP_DISTANCE) / CARD_H;
    camera.getWorldDirection(_front).multiplyScalar(FLIP_DISTANCE).add(camera.position);
    if (parent) parent.worldToLocal(_front);
    _qFront.copy(_qParent).multiply(camera.quaternion);

    _apex.set(_c.x, _c.y + DECK_APEX_UP, _c.z + DECK_APEX_FORWARD);

    // Deck frame: lying in the palm (long edge along the fingers, faces out of the palm, bottom
    // card on the skin). On release it leaves the hand for good (launch pose frozen), flies a
    // ballistic arc to the apex (decelerating like gravity), tumbles end over end at a steady
    // rate, and loosens as it goes.
    const throwT = Math.max(0, (showTime - DECK_LAUNCH) / (DECK_BURST - DECK_LAUNCH));
    const flightT = Math.min(1, throwT);
    basisFrom(_qHand, _fingers, _normal);
    const stackDepth = (cards.length - 1) * CARD_T * 1.05;
    _deckPos
      .copy(_palm)
      .addScaledVector(_normal, 0.008 + stackDepth)
      .addScaledVector(_fingers, 0.012);
    if (throwT > 0) {
      if (!launched) {
        _launchPos.copy(_deckPos);
        _qLaunch.copy(_qHand);
        launched = true;
      }
      _deckPos.lerpVectors(_launchPos, _apex, flightT);
      _deckPos.y = _launchPos.y + (_apex.y - _launchPos.y) * (1 - (1 - flightT) ** 2);
      _qDeck
        .copy(_qLaunch)
        .multiply(_qSpin.setFromAxisAngle(_xAxis, -throwT * Math.PI * 2 * THROW_TURNS))
        .multiply(_qRoll.setFromAxisAngle(_zAxis, throwT * THROW_YAW));
      _qBurst
        .copy(_qLaunch)
        .multiply(_qSpin.setFromAxisAngle(_xAxis, -Math.PI * 2 * THROW_TURNS))
        .multiply(_qRoll.setFromAxisAngle(_zAxis, THROW_YAW));
    } else {
      launched = false;
      _qDeck.copy(_qHand);
    }
    const loosen = flightT * flightT;

    // Resting deck on the palm (home view, and where cards gather back to when the hotspot
    // closes): centred on the stack's middle so the idle toss spins it about its own centre
    const total = cards.length;
    // A toss already in the air when a hotspot opens still lands
    const tossNow = deckTossState(elapsedTime);
    const toss = holding && (canToss || wasInAir) ? tossNow : { air: null, lift: 0 };
    wasInAir = toss.air !== null;
    // Lying on the palm, tilted to the palm skin's actual slope (fitted below, from the last frame)
    basisFrom(_qHome, _fingers, _normal).multiply(palmTilt);
    _restUp.set(0, 0, 1).applyQuaternion(_qHome);
    _homePos
      .copy(_palm)
      .addScaledVector(_restUp, 0.008 + stackDepth / 2)
      .addScaledVector(_fingers, 0.012);
    if (toss.air !== null) {
      const a = toss.air;
      _homePos.y += 4 * TOSS_HEIGHT * a * (1 - a);
      _qHome
        .multiply(_qSpin.setFromAxisAngle(_xAxis, a * Math.PI * 2 * TOSS_FLIPS))
        .multiply(_qRoll.setFromAxisAngle(_zAxis, a * Math.PI * 2 * TOSS_SPIN));
    }
    // Cards loosen slightly in the air, then square up again on the catch
    const airSpread = toss.air !== null ? Math.sin(toss.air * Math.PI) : 0;

    // While the deck sits in his hand it moves as one block, set down on his actual skin: the
    // highest hand/wrist vertex under the bottom card's footprint (true contact, no float, no
    // sinking). Falls back to the capsule body if the skin isn't available.
    const inHand = holding || (active && throwT <= 0);
    _deckPush.set(0, 0, 0);
    if (collider && inHand) {
      let n = 0;
      for (const idx of [0, total - 1]) {
        if (holding) {
          _cornerBase.set(0, 0, -(idx - (total - 1) / 2) * CARD_T * 1.05).applyQuaternion(_qHome).add(_homePos);
          _qCorner.copy(_qHome);
        } else {
          _cornerBase.set(0, 0, -idx * CARD_T * 1.05).applyQuaternion(_qDeck).add(_deckPos);
          _qCorner.copy(_qDeck);
        }
        for (const [cx, cy] of CORNERS) {
          _corners[n++].set(cx * CARD_W * 0.5, cy * CARD_H * 0.5, 0).applyQuaternion(_qCorner).add(_cornerBase);
        }
      }
      const liftDir = holding ? _restUp : _normal;
      let lift = 0;
      if (handSkin && handSkin.count > 0) {
        // Bottom card (last corner loop): its underside, and its in-plane axes
        _bx.set(1, 0, 0).applyQuaternion(_qCorner);
        _bz.set(0, 1, 0).applyQuaternion(_qCorner);
        _cornerBase.addScaledVector(liftDir, -CARD_T);
        const halfW = CARD_W * 0.5 + 0.004;
        const halfH = CARD_H * 0.5 + 0.004;
        let highest = -Infinity;
        const pts = handSkin.points;
        for (let k = 0; k < handSkin.count; k++) {
          _skin.set(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]).sub(_cornerBase);
          if (Math.abs(_skin.dot(_bx)) > halfW || Math.abs(_skin.dot(_bz)) > halfH) continue;
          const h = _skin.dot(liftDir);
          if (h > highest) highest = h;
        }
        if (highest > -Infinity) lift = highest + CONTACT_GAP;
        // Resting on his palm: the low-poly palm has a few lone ridge vertices, so sitting on the
        // single highest one leaves the deck hovering over the rest of the hand. Fit a plane to
        // the palm's upper surface instead, tilt the deck to it, and rest on it like on a soft
        // palm (ridges may press up to PALM_SINK into the hidden underside)
        if (holding && toss.air === null && highest > -Infinity) {
          const fit = fitPalmPlane(pts, handSkin.count, liftDir, halfW, halfH, PALM_SURFACE_FLOOR);
          if (fit) {
            lift = fit.c + CONTACT_GAP;
            // Turn the deck so its underside follows the fitted slope (converges over frames)
            _tiltTarget.set(-fit.a, -fit.b, 1).normalize();
            _qTiltStep.setFromUnitVectors(_zAxis, _tiltTarget);
            _qTiltStep.slerp(_qIdentity, 1 - Math.min(1, dt * PALM_TILT_RATE));
            palmTilt.multiply(_qTiltStep);
            if (palmTilt.angleTo(_qIdentity) > PALM_TILT_MAX) palmTilt.rotateTowards(_qIdentity, palmTilt.angleTo(_qIdentity) - PALM_TILT_MAX);
          }
        }
      } else {
        lift = collider.liftAlong(_corners, liftDir, CONTACT_GAP);
      }
      // Rise fast (never visibly inside), settle gently
      // On the palm (soft fit, its underside hidden) evenly, so the fit can't make it flicker
      const liftRate = holding && toss.air === null ? 14 : lift > deckLift ? 40 : 10;
      deckLift = THREE.MathUtils.damp(deckLift, lift, liftRate, dt);
      _deckPush.copy(liftDir).multiplyScalar(deckLift);
    } else {
      deckLift = 0;
    }

    const fanOpen = easeInOutCubic(clamp01((showTime - DECK_FAN_OPEN) / 0.35));
    const fanClose = easeInOutCubic(clamp01((showTime - DECK_FAN_CLOSE) / 0.3));
    const fan = fanOpen * (1 - fanClose);

    // Orbit drifts unless a card is hovered or opened, so it can be clicked / returned to
    if (hoveredIndex === null && !anyFlipping) orbitAngle += dt * ORBIT_SPEED;
    const gather = easeInOutCubic(out);

    for (let i = 0; i < total; i++) {
      const card = cards[i];
      const { mesh, fx, projectIndex, slot, stackIndex, axis } = card;
      const isProject = fx !== null;
      const held = isProject && slot < 0;
      const isActive = isProject && projectIndex === activeIndex;
      const isHover = isProject && projectIndex === hoveredIndex;
      card.hover = THREE.MathUtils.damp(card.hover, isHover && burst ? 1 : 0, 12, dt);
      card.emph = THREE.MathUtils.damp(
        card.emph,
        isProject ? (isActive ? 1.4 : isHover ? 1.3 : 1.1) * (held ? 1.1 : 1) : 0.85 + rnd(i, 7) * 0.9,
        10,
        dt
      );

      // --- Resting in the deck on the palm (face down) ----------------------------------------
      _local
        .set(0, 0, -(stackIndex - (total - 1) / 2) * CARD_T * (1.05 + airSpread * 1.5))
        .applyQuaternion(_qHome);
      _home.copy(_homePos).add(_local);
      _qHomeCard.copy(_qHome).multiply(_qSpin.setFromAxisAngle(_yAxis, Math.PI));
      if (holding) {
        mesh.position.copy(_home).add(_deckPush);
        mesh.quaternion.copy(_qHomeCard);
        mesh.scale.setScalar(1);
        mesh.visible = true;
        if (fx) {
          fx.glowMat.opacity = 0;
          fx.sheenMat.opacity = 0;
        }
        continue;
      }

      // --- Pose inside the deck (palm / in flight) -------------------------------------------
      // Project cards fan out from the bottom corner and turn face-up, then square up again
      // before the throw.
      let fanAngle = 0;
      let faceUp = 0;
      if (isProject) {
        fanAngle = ((projectCount - 1) / 2 - stackIndex) * 0.3 * fan;
        faceUp = easeInOutCubic(clamp01((showTime - DECK_FAN_OPEN - stackIndex * 0.05) / 0.3));
      }
      const pivot = CARD_H * 0.42;
      _local.set(
        -Math.sin(fanAngle) * pivot + (rnd(i, 4) - 0.5) * 0.06 * loosen,
        Math.cos(fanAngle) * pivot - pivot + (rnd(i, 5) - 0.5) * 0.06 * loosen,
        -stackIndex * CARD_T * (1.05 + loosen * (FLIGHT_SPREAD - 1.05))
      ).applyQuaternion(_qDeck);
      _start.copy(_deckPos).add(_local);
      _qLocal
        .setFromAxisAngle(_zAxis, fanAngle + (rnd(i, 6) - 0.5) * 0.05)
        .multiply(_qSpin.setFromAxisAngle(_yAxis, Math.PI * (1 - faceUp)));
      _qStart.copy(_qDeck).multiply(_qLocal);

      // --- Slot after the burst ---------------------------------------------------------------
      const settle = 1 - card.hover;
      if (held) {
        // Gripped between the index and middle fingers (the fingers are straight in this pose),
        // sticking out past the fingertips: long edge along the fingers, faces sideways between
        // the two fingers, turned to whichever side the camera is on
        _toCam.subVectors(_camLocal, _pinch);
        _face.copy(_across).multiplyScalar(_toCam.dot(_across) >= 0 ? 1 : -1);
        basisFrom(_qSlot, _fingers, _face);
        _slot.copy(_pinch).addScaledVector(_fingers, CARD_H * card.emph * 0.5 - 0.03);
      } else if (isProject) {
        const a = orbitAngle + (slot / Math.max(1, orbitCount)) * Math.PI * 2;
        _slot.set(
          _c.x + Math.sin(a) * ORBIT_RADIUS,
          _c.y + ORBIT_LIFT + Math.sin(a + 0.6) * ORBIT_TILT + Math.sin(elapsedTime * 1.3 + i) * 0.015,
          _c.z + Math.cos(a) * ORBIT_RADIUS * ORBIT_DEPTH
        );
        // Angled with the ring (cards on the sides turn edge-ward) so they read as 3D objects
        faceToward(
          _qSlot,
          _slot,
          _camLocal,
          Math.sin(elapsedTime * 1.6 + i * 1.3) * 0.12 * settle,
          -Math.sin(a) * 0.55 * settle,
          Math.sin(elapsedTime * 2.1 + i * 0.7) * 0.1 * settle
        );
      } else {
        // Filler: a shell around him outside the ring, clear of the space in front, tumbling slowly
        const span = Math.PI * 2 - FILLER_CLEAR_CONE * 2;
        const az =
          FILLER_CLEAR_CONE + ((slot + rnd(i, 8) * 0.8) / FILLER_COUNT) * span +
          Math.sin(elapsedTime * 0.15 + i) * 0.08;
        const radius = 0.75 + rnd(i, 9) * 0.8;
        _slot.set(
          _c.x + Math.sin(az) * radius,
          _c.y - 0.6 + rnd(i, 10) * 1.4 + Math.sin(elapsedTime * (0.5 + rnd(i, 11) * 0.5) + i) * 0.05,
          _c.z + Math.cos(az) * radius
        );
        _qSlot.setFromAxisAngle(axis, elapsedTime * (0.25 + rnd(i, 12) * 0.6) + i);
      }

      // --- Break-apart: free zero-g drift from where the card was in the deck at the apex,
      // still tumbling, blended smoothly into its slot (e = 0 in the deck, 1 in the slot) ------
      const tau = showTime - DECK_BURST;
      let e = 0;
      if (tau > 0) {
        _local
          .set((rnd(i, 4) - 0.5) * 0.06, (rnd(i, 5) - 0.5) * 0.06, -stackIndex * CARD_T * FLIGHT_SPREAD)
          .applyQuaternion(_qBurst);
        _drift.subVectors(_slot, _apex).normalize().multiplyScalar(DRIFT_TO_SLOT).addScaledVector(axis, DRIFT_RANDOM);
        _free
          .copy(_apex)
          .add(_local)
          .addScaledVector(_drift, (1 - Math.exp(-DRIFT_DRAG * tau)) / DRIFT_DRAG);
        const delay = held ? HELD_DROP_DELAY : isProject ? slot * HOMING_STAGGER : rnd(i, 13) * 0.2;
        const h = clamp01((tau - delay) / (held ? DECK_CATCH - DECK_BURST - HELD_DROP_DELAY : HOMING_SECONDS));
        // The featured card falls into his fingers, still moving as they close on it
        e = held ? h * h : h * h * h * (h * (h * 6 - 15) + 10);
        _p.lerpVectors(_free, _slot, e);
        // Keeps the deck's tumble plus its own spin until it settles
        _qStart.multiply(_qSpin.setFromAxisAngle(axis, tau * (1.5 + rnd(i, 14) * 2.5)));
      } else {
        _p.copy(_start);
      }
      // Closing: every card is pulled back into the deck on his palm
      _p.lerp(idleDeck ? _home : _palm, 1 - gather);

      // Hover: lift the card toward the camera (barely, for the card held in his fingers)
      if (card.hover > 0.001) {
        _toCam.subVectors(_camLocal, _p).normalize();
        _p.addScaledVector(_toCam, (held ? 0.008 : 0.045) * easeOutCubic(card.hover));
      }
      mesh.position.copy(_p);
      if (inHand) mesh.position.add(_deckPush);
      mesh.quaternion.copy(_qStart).slerp(_qSlot, e);
      if (idleDeck && gather < 1) mesh.quaternion.slerp(_qHomeCard, 1 - gather);

      // Gathering back into the resting deck keeps full size; otherwise cards shrink away
      let scale =
        THREE.MathUtils.lerp(1 + (BURST_SCALE - 1) * loosen * gather, card.emph, e * gather) * (idleDeck ? 1 : Math.min(1, gather * 2.5));

      if (fx) {
        const { glowMat, sheenMat } = fx;
        // Foil sheen: slow idle sweep, fast bright sweep while hovered
        const sweepSpeed = 0.35 + card.hover * 1.2;
        const sweep = ((elapsedTime * sweepSpeed + i * 0.37) % 1.6) - 0.8;
        sheenMat.map!.offset.x = sweep;
        sheenMat.opacity = (0.2 + card.hover * 0.55) * faceUp + Math.sin(e * Math.PI) * 0.4;

        if (card.flip > 0) {
          // Fly out of the slot in an upward arc, barrel-roll, then turn over (face -> back).
          // The turn lags the flight so the face stays readable while it travels.
          const fe = easeInOutCubic(card.flip);
          const turn = easeInOutCubic(clamp01((card.flip - 0.2) / 0.8));
          const bump = Math.sin(fe * Math.PI);
          _qSlot.copy(mesh.quaternion);
          mesh.position.lerp(_front, fe);
          mesh.position.y += bump * 0.06;
          _qFlip.setFromAxisAngle(_yAxis, Math.PI * turn);
          _qRoll.setFromAxisAngle(_zAxis, bump * 0.45);
          mesh.quaternion.copy(_qSlot).slerp(_qFront, fe).multiply(_qRoll).multiply(_qFlip);
          scale = THREE.MathUtils.lerp(Math.max(scale, 1.4), frontScale, fe);
          // Stays visible under the detail screen so the hand-off never blinks
          mesh.visible = true;
          glowMat.color.copy(activeGlow);
          glowMat.opacity = 0.9 * (1 - fe);
          sheenMat.opacity = 0.9 * bump;
        } else {
          mesh.visible = scale > 0.01;
          glowMat.color.copy(isActive ? activeGlow : idleGlow).lerp(hoverGlow, card.hover);
          glowMat.opacity = ((isActive ? 0.35 : 0.08) + card.hover * 0.5) * e;
        }
      } else {
        mesh.visible = scale > 0.01;
      }
      if (!mesh.visible) continue;
      mesh.scale.setScalar(scale);

      // Loose cards: pushed out of his body individually (the held card may touch the fingers
      // gripping it, so it ignores his right hand only)
      if (collider && !inHand && card.flip === 0) {
        _cardPush.set(0, 0, 0);
        let n = 0;
        for (const [cx, cy] of CORNERS) {
          _corners[n++]
            .set(cx * CARD_W * 0.5 * scale, cy * CARD_H * 0.5 * scale, 0)
            .applyQuaternion(mesh.quaternion)
            .add(mesh.position);
        }
        _corners[n++].copy(mesh.position);
        collider.resolve(_cardPoints, CONTACT_GAP, _cardPush, held ? 'handR' : undefined);
        // Smoothed so a card brushing past him glides round instead of popping
        card.push.lerp(_cardPush, 1 - Math.exp(-(_cardPush.lengthSq() > card.push.lengthSq() ? 40 : 12) * dt));
        mesh.position.add(card.push);
      } else {
        card.push.set(0, 0, 0);
      }
    }
    return landed;
  }

  return { group, cardMeshes, updateFan, rebuildCards };
}
