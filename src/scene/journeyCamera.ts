import * as THREE from 'three';
import type { CameraShot, Vec3 } from '../config/schema';
import { FLOOR_Y, JOURNEY_LANDING, JOURNEY_READY } from '../core/journeyTimeline';
import { sampleTrack, type Key } from './deckDroneShot';

/** Where the camera is and what it looks at: [posX, posY, posZ, targetX, targetY, targetZ, fov, rollDeg]. */
export type JourneyView = number[];

const DEG = Math.PI / 180;
/** Behind him on his right side: the past is on the left of the screen, today on the right. */
const REAR = -146 * DEG;

const viewOf = (shot: CameraShot): JourneyView => [...shot.position, ...shot.target, shot.fov, shot.rollDeg];

/** Polar around a vertical axis at z, so no blend between two views can cut through him. */
const toPolar = ([x, y, z, ...rest]: JourneyView, axis: number): number[] => [
  Math.atan2(x, z - axis),
  Math.hypot(x, z - axis),
  y,
  axis,
  ...rest,
];
const fromPolar = ([azimuth, radius, y, axis, ...rest]: number[]): JourneyView => [
  Math.sin(azimuth) * radius,
  y,
  axis + Math.cos(azimuth) * radius,
  ...rest,
];

/** The turn nearest to `from` that points the same way as `to`. */
const nearestTurn = (to: number, from: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * The way in, as one unbroken arc from wherever the camera is: it drops to watch him rise as the throne
 * goes under, runs low along his right side while he walks, and swings in behind his shoulder just before
 * the last foot lands. The burst comes straight at it, and it is carried back and up to the whole line.
 */
export function journeyArrival(
  start: CameraShot,
  startStory: number,
  overview: JourneyView,
  bodyAt: (story: number) => THREE.Vector3
): (story: number) => JourneyView {
  const first = toPolar(viewOf(start), bodyAt(startStory).z);
  const rear = nearestTurn(REAR, first[0]);
  const key = (t: number, way: number, radius: number, y: number, lead: number, targetY: number, fov: number, roll = 0): Key => {
    const { z } = bodyAt(t);
    return { t, v: [first[0] + (rear - first[0]) * way, radius, y, z, 0, targetY, z + lead, fov, roll] };
  };
  const last = toPolar(overview, (overview[2] + overview[5]) / 2);
  last[0] = nearestTurn(last[0], rear);
  const keys = [
    key(0.95, 0.12, 2.9, 0.42, 0.05, 0.74, 42),
    key(1.75, 0.34, 3.0, 0.36, -0.05, 0.68, 44, -1),
    key(2.55, 0.6, 3.0, 0.5, -0.32, 0.56, 45, -2),
    key(3.25, 0.85, 2.6, 0.8, -0.05, 0.58, 46, -1.5),
    key(JOURNEY_LANDING, 0.99, 2.35, 1.08, 0.0, 0.6, 46),
    key(JOURNEY_LANDING + 0.5, 1.02, 2.8, 1.32, -0.45, 0.45, 47),
  ].filter(({ t }) => t > startStory + 0.35);
  const track = [{ t: startStory, v: first }, ...keys, { t: JOURNEY_READY, v: last }];
  return (story) => fromPolar(sampleTrack(track, story));
}

/** The way out: round him and back to the home view, wherever that is by now. */
export function journeyReturn(from: JourneyView, home: CameraShot, axis: number, progress: number): JourneyView {
  const a = toPolar(from, axis);
  const b = toPolar(viewOf(home), 0.1);
  b[0] = nearestTurn(b[0], a[0]);
  const t = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
  return fromPolar(a.map((v, i) => v + (b[i] - v) * t));
}

/** The whole line from behind. The configured shot frames four figures; a longer line needs more room. */
export function journeyOverview(shot: CameraShot, lineLength: number): JourneyView {
  const view = viewOf(shot);
  const extra = Math.max(0, lineLength - 2.7);
  const room = 1 + extra * 0.28;
  for (let i = 0; i < 3; i++) view[i] = view[i + 3] + (view[i] - view[i + 3]) * room;
  view[2] -= extra / 2;
  view[5] -= extra / 2;
  return view;
}

/** One figure from behind his shoulder, set to the side so its card has room next to it. */
export function journeyCloseUp(z: number): JourneyView {
  const target: Vec3 = [0.12, FLOOR_Y + 0.84, z + 0.3];
  return [-2.45, FLOOR_Y + 1.46, z - 1.75, ...target, 42, 0];
}

/** Critically damped glide between views, for exploring the line. */
export class JourneyGlide {
  private view: JourneyView = [];
  private speed: number[] = [];
  private last: JourneyView = [];

  reset(view: JourneyView) {
    this.view = view.slice();
    this.last = view.slice();
    this.speed = view.map(() => 0);
  }

  /** Moves toward `goal`; the result can be read at any fraction of this step. */
  step(goal: JourneyView, dt: number, omega = 4.2): (fraction: number) => JourneyView {
    this.last = this.view.slice();
    const decay = Math.exp(-omega * dt);
    this.view = this.view.map((x, i) => {
      const offset = x - goal[i];
      const pull = (this.speed[i] + omega * offset) * dt;
      this.speed[i] = (this.speed[i] - omega * pull) * decay;
      return goal[i] + (offset + pull) * decay;
    });
    const { last, view } = this;
    return (fraction) => last.map((v, i) => v + (view[i] - v) * fraction);
  }
}
