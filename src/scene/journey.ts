import * as THREE from 'three';
import type { CameraShot } from '../config/schema';
import { echoOpacity, FLOOR_Y, JOURNEY_LANDING, JOURNEY_READY, rewindSeconds } from '../core/journeyTimeline';
import { DroneRig } from './deckDroneShot';
import {
  JourneyGlide,
  journeyArrival,
  journeyCloseUp,
  journeyOverview,
  journeyReturn,
  type JourneyView,
} from './journeyCamera';
import type { JourneyStage } from './journeyStage';

/** A drone that barely leans: the figures have to stay upright. */
const BANKING = 0.2;
/** Pixels the card keeps from the figures, the window sides, the header and the markers below. */
const CARD_GAP = 16;
const CARD_MARGIN = 28;
const CARD_TOP = 76;
const CARD_BOTTOM = 112;
/** Places tried for the card in each direction. */
const CARD_GRID = 24;

const _p = new THREE.Vector3();

interface JourneyInput {
  isOpen: boolean;
  /** What the camera shows now, and where home is. */
  current: CameraShot;
  home: CameraShot;
  overview: CameraShot;
  focus: number | null;
  reducedMotion: boolean;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const shotOf = (base: CameraShot, v: JourneyView): CameraShot => ({
  ...base,
  position: [v[0], v[1], v[2]],
  target: [v[3], v[4], v[5]],
  fov: v[6],
  rollDeg: v[7],
});
const viewOf = (shot: CameraShot): JourneyView => [...shot.position, ...shot.target, shot.fov, shot.rollDeg];
const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Runs the Journey: its clock, which goes backward on the way out, and the camera that films it. */
export class Journey {
  /** Seconds into the story; 0 while he sits on his throne. */
  story = 0;
  /** True in the frame his last foot lands. */
  hasLanded = false;
  private isOpen = false;
  private readonly rig = new DroneRig(BANKING);
  private readonly glide = new JourneyGlide();
  private time = 0;
  private arrival: ((story: number) => JourneyView) | null = null;
  private isExploring = false;
  /** The way back: where it began. */
  private rewind = { story: 0, seconds: 1, time: 0, view: [] as JourneyView, axis: 0 };
  /** Where the camera is heading while the line is explored. */
  private readonly destination = new THREE.PerspectiveCamera();
  private card = { index: -1, x: 0, y: 0, goalX: 0, goalY: 0 };

  constructor(readonly stage: JourneyStage) {}

  get isReady(): boolean {
    return this.isOpen && this.story >= JOURNEY_READY;
  }

  /** Moves the story on. Returns the camera shot, or null when he is home. */
  advance(dt: number, input: JourneyInput): CameraShot | null {
    this.hasLanded = false;
    if (!input.isOpen && this.story <= 0 && !this.isOpen) return null;
    const lineLength = this.stage.figureZ(0) - this.stage.figureZ(this.stage.count - 1);
    const overview = journeyOverview(input.overview, lineLength);
    if (input.isOpen !== this.isOpen) this.turnAround(input, overview);
    if (input.reducedMotion) return this.cut(input, overview);

    const before = this.story;
    this.time += dt;
    let guide: (fraction: number) => JourneyView;
    if (!this.isOpen) {
      const { rewind } = this;
      rewind.time += dt;
      const progress = (time: number) => THREE.MathUtils.clamp(time / rewind.seconds, 0, 1);
      const p = progress(rewind.time);
      this.story = rewind.story * (1 - THREE.MathUtils.smootherstep(p, 0, 0.96));
      if (p >= 1) return this.goHome();
      guide = (fraction) =>
        journeyReturn(rewind.view, input.home, rewind.axis, progress(rewind.time - dt * (1 - fraction)));
    } else if (this.story < JOURNEY_READY) {
      this.story = Math.min(JOURNEY_READY, this.story + dt);
      this.hasLanded = before < JOURNEY_LANDING && this.story >= JOURNEY_LANDING;
      const arrival = this.arrival!;
      guide = (fraction) => arrival(before + (this.story - before) * fraction);
    } else {
      if (!this.isExploring) this.glide.reset(overview);
      this.isExploring = true;
      const goal = this.goalOf(input.focus, overview);
      guide = this.glide.step(goal, dt);
    }

    const { time } = this;
    const shot = this.rig.update(input.overview, (t) => guide(THREE.MathUtils.clamp((t - time + dt) / dt, 0, 1)), time, time);
    if (this.isOpen) return shot;
    // Lands exactly on the home view, which keeps drifting
    const settle = THREE.MathUtils.smoothstep(this.rewind.time / this.rewind.seconds, 0.7, 1);
    const home = viewOf(input.home);
    return shotOf(input.home, viewOf(shot).map((v, i) => v + (home[i] - v) * settle));
  }

  private turnAround(input: JourneyInput, overview: JourneyView) {
    this.isOpen = input.isOpen;
    this.isExploring = false;
    if (input.isOpen) {
      if (this.story <= 0) {
        this.time = 0;
        this.rig.reset(input.current);
      }
      this.arrival = journeyArrival(input.current, this.story, overview, (story) =>
        this.stage.bodyAt(story, new THREE.Vector3())
      );
      return;
    }
    const seconds = rewindSeconds(this.story);
    const axis = this.stage.bodyAt(this.story, _p).z;
    this.rewind = { story: this.story, seconds, time: 0, view: viewOf(input.current), axis };
  }

  /** Reduced motion: no flight and no walk, just the finished picture. */
  private cut(input: JourneyInput, overview: JourneyView): CameraShot | null {
    if (!this.isOpen) return this.goHome();
    this.story = JOURNEY_READY;
    return shotOf(input.overview, this.goalOf(input.focus, overview));
  }

  private goalOf(focus: number | null, overview: JourneyView): JourneyView {
    const goal = focus === null ? overview : journeyCloseUp(this.stage.figureZ(focus));
    this.destination.position.set(goal[0], goal[1], goal[2]);
    this.destination.lookAt(goal[3], goal[4], goal[5]);
    this.destination.fov = goal[6];
    return goal;
  }

  private goHome(): null {
    this.story = 0;
    return null;
  }

  /** The figure under the pointer, or null. */
  pick(raycaster: THREE.Raycaster): number | null {
    const [hit] = raycaster.intersectObjects(this.stage.targets, false);
    return hit ? (hit.object.userData.journeyIndex as number) : null;
  }

  /** Screen rectangle of a figure, stride included. */
  private boxOf(index: number, camera: THREE.Camera, w: number, h: number): Box {
    const { position } = this.stage.targets[index];
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (let corner = 0; corner < 8; corner++) {
      _p.set(
        position.x + (corner & 1 ? 0.26 : -0.26),
        FLOOR_Y + (corner & 2 ? 1.74 : 0),
        position.z + (corner & 4 ? 0.34 : -0.34)
      ).project(camera);
      const x = (_p.x * 0.5 + 0.5) * w;
      const y = (-_p.y * 0.5 + 0.5) * h;
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
    return box;
  }

  /**
   * Sets a figure's card in the free space nearest to it, so that it hides none of the figures, and
   * joins the two with a line. The space is judged from where the camera is going, so the card waits
   * for the figures there instead of dodging them on the way.
   */
  placeCard(card: HTMLElement, leader: HTMLElement, index: number, camera: THREE.Camera, w: number, h: number, dt: number) {
    this.destination.aspect = w / h;
    this.destination.updateProjectionMatrix();
    this.destination.updateMatrixWorld();
    const boxes = this.stage.targets.map((_, i) => this.boxOf(i, this.destination, w, h));
    // If something has to be hidden, then rather a faint figure than a solid one, and never his own
    const weights = boxes.map((_, i) => (i === index ? 5 : Math.max(0.3, echoOpacity(i, boxes.length))));
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    // The line starts at his shoulders
    const shouldersOf = (box: Box) => ({ x: (box.left + box.right) / 2, y: box.top + (box.bottom - box.top) * 0.24 });
    const near = shouldersOf(boxes[index]);
    const costOf = (x: number, y: number): number => {
      const box = { left: x - CARD_GAP, right: x + cw + CARD_GAP, top: y - CARD_GAP / 2, bottom: y + ch + CARD_GAP / 2 };
      const hidden = boxes.reduce((sum, other, i) => sum + overlap(box, other) * weights[i], 0) / (cw * ch);
      const dx = Math.max(x - near.x, 0, near.x - x - cw);
      const dy = Math.max(y - near.y, 0, near.y - y - ch);
      return hidden * w + Math.hypot(dx, dy) * 1.5;
    };
    const right = w - CARD_MARGIN - cw;
    const bottom = h - CARD_BOTTOM - ch;
    let best = { x: right, y: CARD_TOP, cost: Infinity };
    for (let i = 0; i <= CARD_GRID; i++) {
      for (let j = 0; j <= CARD_GRID; j++) {
        const x = CARD_MARGIN + ((right - CARD_MARGIN) * i) / CARD_GRID;
        const y = CARD_TOP + ((bottom - CARD_TOP) * j) / CARD_GRID;
        const cost = costOf(x, y);
        if (cost < best.cost) best = { x, y, cost };
      }
    }
    // Stays where it is until somewhere else is clearly better, so it never hops about
    const isNew = this.card.index !== index || card.style.visibility !== 'visible';
    if (isNew || costOf(this.card.goalX, this.card.goalY) > best.cost + 70) {
      this.card.goalX = best.x;
      this.card.goalY = best.y;
    }
    const k = isNew ? 1 : 1 - Math.exp(-7 * dt);
    this.card.index = index;
    this.card.x += (this.card.goalX - this.card.x) * k;
    this.card.y += (this.card.goalY - this.card.y) * k;
    const { x, y } = this.card;
    card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;

    const from = shouldersOf(this.boxOf(index, camera, w, h));
    const to = { x: THREE.MathUtils.clamp(from.x, x, x + cw), y: THREE.MathUtils.clamp(from.y, y + 12, y + ch - 12) };
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    leader.style.width = `${Math.hypot(to.x - from.x, to.y - from.y).toFixed(1)}px`;
    leader.style.transform = `translate3d(${from.x.toFixed(1)}px, ${from.y.toFixed(1)}px, 0) rotate(${angle.toFixed(4)}rad)`;
    card.style.visibility = leader.style.visibility = 'visible';
  }
}
