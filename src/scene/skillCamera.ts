import * as THREE from 'three';
import type { CameraShot, HotspotTiming } from '../config/schema';
import { clamp01, easeInOutQuint } from '../core/cameraSystem';
import { FLOOR_Y } from '../core/journeyTimeline';
import { MAP_PX } from '../core/skillLayout';
import type { MapView } from '../core/skillMap';

/** Centre of the throne's platform, and of the map. */
export const THRONE_Z = 0.24;
const DEG = Math.PI / 180;
const OVERHEAD = Math.PI / 2;

/**
 * Around a point instead of at a place, so straight down is a view like any other and no blend cuts
 * through him: target, azimuth, elevation, distance, half the height in view (both as logarithms, so
 * the scale changes evenly), the lens shift in metres, and roll.
 */
type View = [x: number, y: number, z: number, azimuth: number, elevation: number, distance: number, half: number, shiftX: number, shiftZ: number, roll: number];

function viewOf({ position, target, fov, rollDeg }: CameraShot): View {
  const [x, y, z] = position.map((v, i) => v - target[i]);
  const distance = Math.max(0.05, Math.hypot(x, y, z));
  return [
    ...target,
    Math.atan2(x, z),
    Math.asin(y / distance),
    Math.log(distance),
    Math.log(distance * Math.tan((fov / 2) * DEG)),
    0,
    0,
    rollDeg,
  ];
}

export interface SkillShot {
  shot: CameraShot;
  azimuth: number;
  elevation: number;
  /** Lens shift in screen pixels. It slides the map without moving the camera off the throne. */
  shift: { x: number; y: number };
  /** 0 = level with him, 1 = straight above. */
  rise: number;
}

/** From here on the camera's own look-at would spin, and the hand-held sway with it. */
export const STEEP = 78 * DEG;
/**
 * Share of the way up at which his fist comes down and the graph bursts out: steep enough for the
 * throne not to hide the floor behind it, with the camera still settling.
 */
const HIT_AT = 0.78;
/** Where a flight leads: up over the throne, home, or into the projects. */
export type SkillLeg = 'up' | 'home' | 'projects';

/**
 * Hotspot 5 camera: one arc from wherever it is to straight above the throne, and back. Each way
 * starts from the view of that moment, so it can be turned round halfway.
 */
export class SkillFlight {
  private from: View | null = null;
  private view: View | null = null;
  private time = 0;
  private leg: SkillLeg = 'home';
  private hitTime = 0;

  get isActive(): boolean {
    return this.view !== null;
  }

  /** Seconds from the moment his fist lands, negative before it. Null when he is not on his way to it. */
  get sinceHit(): number | null {
    return this.view && this.leg === 'up' ? this.time - this.hitTime : null;
  }

  /** Hits exactly once per flight. */
  hasHit = false;

  /** Overhead and at rest. */
  isReady = false;

  advance(
    dt: number,
    { leg, current, landing, overhead, map, height, timing, reducedMotion }: {
      leg: SkillLeg;
      current: CameraShot;
      /** Where it comes down, on the legs that do. */
      landing: CameraShot;
      overhead: CameraShot;
      map: MapView;
      /** Of the screen, in pixels. */
      height: number;
      timing: HotspotTiming;
      reducedMotion: boolean;
    }
  ): SkillShot | null {
    const isOpen = leg === 'up';
    if (!this.view && !isOpen) return null;
    if (!this.view || leg !== this.leg) {
      this.from = this.view ?? viewOf(current);
      this.time = 0;
      this.leg = leg;
    }
    const from = this.from!;
    const seconds = reducedMotion ? 0.001 : isOpen ? timing.cameraDuration : timing.reverseDuration;
    this.hitTime = seconds * HIT_AT;
    this.hasHit = isOpen && this.time < this.hitTime && this.time + dt >= this.hitTime;
    this.time += dt;
    const progress = clamp01(this.time / seconds);
    this.isReady = isOpen && progress === 1;

    const goal: View = isOpen
      ? [
          0,
          FLOOR_Y,
          THRONE_Z,
          0,
          OVERHEAD,
          Math.log(overhead.position[1] - FLOOR_Y),
          Math.log(height / 2 / (map.zoom * MAP_PX)),
          map.x / MAP_PX,
          map.y / MAP_PX,
          0,
        ]
      : viewOf(landing);
    // The short way round
    const azimuth = from[3] + Math.atan2(Math.sin(goal[3] - from[3]), Math.cos(goal[3] - from[3]));
    const t = easeInOutQuint(progress);
    // Pulls back first and tips over last, so it climbs in an arc instead of a straight line
    const early = easeInOutQuint(clamp01(progress * 1.12));
    const ease = isOpen ? [t, t, t, t, t, early, early, t, t, early] : from.map(() => t);
    this.view = from.map((v, i) => v + ((i === 3 ? azimuth : goal[i]) - v) * ease[i]) as View;

    const result = this.toShot(this.view, height);
    if (!isOpen && progress === 1) this.view = null;
    return result;
  }

  private toShot([x, y, z, azimuth, elevation, logDistance, logHalf, shiftX, shiftZ, roll]: View, height: number): SkillShot {
    const distance = Math.exp(logDistance);
    const half = Math.exp(logHalf);
    const flat = Math.cos(elevation) * distance;
    const pixels = height / 2 / half;
    return {
      shot: {
        position: [x + Math.sin(azimuth) * flat, y + Math.sin(elevation) * distance, z + Math.cos(azimuth) * flat],
        target: [x, y, z],
        fov: (2 * Math.atan(half / distance)) / DEG,
        rollDeg: roll,
        dofFocusDistance: distance,
        dofBokehScale: 0,
      },
      azimuth,
      elevation,
      shift: { x: shiftX * pixels, y: shiftZ * pixels },
      rise: clamp01(elevation / OVERHEAD),
    };
  }
}

const _toScreen = new THREE.Matrix4();
const _map = new THREE.Matrix4();

/** The CSS transform that lays an element of map pixels, its middle on the throne, flat on the floor. */
export function floorTransform(camera: THREE.PerspectiveCamera, width: number, height: number, half: number): string {
  // prettier-ignore
  _toScreen.set(width / 2, 0, 0, width / 2,  0, -height / 2, 0, height / 2,  0, 0, 1, 0,  0, 0, 0, 1);
  const s = 1 / MAP_PX;
  // prettier-ignore
  _map.set(s, 0, 0, -half * s,  0, 0, 0, FLOOR_Y,  0, s, 0, THRONE_Z - half * s,  0, 0, 0, 1);
  const m = _toScreen.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(_map).elements;
  const w = m[15];
  const css = [m[0], m[1], 0, m[3], m[4], m[5], 0, m[7], 0, 0, w, 0, m[12], m[13], 0, w].map((v) => v / w);
  // Straight down there is no perspective left: a plain matrix keeps the type sharp
  if (Math.abs(css[3]) + Math.abs(css[7]) < 1e-7) return `matrix(${[css[0], css[1], css[4], css[5], css[12], css[13]].map((v) => v.toFixed(5)).join(',')})`;
  return `matrix3d(${css.map((v) => v.toFixed(8)).join(',')})`;
}
