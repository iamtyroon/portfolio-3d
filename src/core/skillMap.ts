import type { Box } from './skillLayout.ts';

/** The part of the map on screen: the map point in the middle, and screen pixels per map pixel. */
export interface MapView {
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** Screen pixels to keep free on each side. */
export type Insets = Box;

/** Half the side of the element the map is drawn in, in map pixels. The drawing may overflow it. */
export const SKILL_MAP_HALF = 1000;

const MIN_ZOOM = 0.12;
const MAX_ZOOM = 3.2;
const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** The view that shows `box` in the space the insets leave, no closer than `closest`. */
export function fitView(box: Box, { width, height }: Viewport, insets: Insets, closest: number): MapView {
  const w = Math.max(80, width - insets.left - insets.right);
  const h = Math.max(80, height - insets.top - insets.bottom);
  const zoom = clampZoom(Math.min(closest, w / Math.max(1, box.right - box.left), h / Math.max(1, box.bottom - box.top)));
  return {
    x: (box.left + box.right) / 2 + (insets.right - insets.left) / 2 / zoom,
    y: (box.top + box.bottom) / 2 + (insets.bottom - insets.top) / 2 / zoom,
    zoom,
  };
}

/** Zooms about a point, given in screen pixels from the middle of the screen: it stays where it is. */
export function zoomAbout(view: MapView, factor: number, px: number, py: number): MapView {
  const zoom = clampZoom(view.zoom * factor);
  const shift = 1 / view.zoom - 1 / zoom;
  return { x: view.x + px * shift, y: view.y + py * shift, zoom };
}

/** Stiffness of the glide: calm when the view travels to a branch, tight under a finger. */
const TRAVEL = 5;
const FOLLOW = 26;

/**
 * Shared by the overlay, which decides where to look, and the scene, whose lens glides there. Kept out
 * of the store because it changes every frame.
 */
export class SkillMap {
  /** The hexagon the visitor is at, in map pixels: he looks at it too. */
  gaze: { x: number; y: number } | null = null;
  now: MapView = { x: 0, y: 0, zoom: 1 };
  /** What is drawn. Dragging and zooming keep some of it in the middle, so the map cannot get lost. */
  limits: Box = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
  private goal: MapView = { x: 0, y: 0, zoom: 1 };
  /** Called by the scene after each frame while the map is up, with the size of the screen. */
  onFrame: ((width: number, height: number) => void) | null = null;
  private speed = [0, 0, 0];
  private stiffness = TRAVEL;

  travelTo(view: MapView) {
    this.goal = view;
    this.stiffness = TRAVEL;
  }

  /** Straight there: before the map is on screen, or with reduced motion. */
  jumpTo(view: MapView) {
    this.goal = view;
    this.now = view;
    this.speed = [0, 0, 0];
  }

  panBy(dx: number, dy: number) {
    const { x, y, zoom } = this.goal;
    this.goal = this.within({ x: x - dx / zoom, y: y - dy / zoom, zoom });
    this.stiffness = FOLLOW;
  }

  zoomBy(factor: number, px = 0, py = 0) {
    this.goal = this.within(zoomAbout(this.goal, factor, px, py));
    this.stiffness = FOLLOW / 2;
  }

  private within({ x, y, zoom }: MapView): MapView {
    const { left, right, top, bottom } = this.limits;
    return { x: Math.min(right, Math.max(left, x)), y: Math.min(bottom, Math.max(top, y)), zoom };
  }

  /** Critically damped, so it can be redirected at any moment. */
  step(dt: number) {
    const omega = this.stiffness;
    const decay = Math.exp(-omega * dt);
    const goal = [this.goal.x, this.goal.y, Math.log(this.goal.zoom)];
    const [x, y, zoom] = [this.now.x, this.now.y, Math.log(this.now.zoom)].map((value, i) => {
      const offset = value - goal[i];
      const pull = (this.speed[i] + omega * offset) * dt;
      this.speed[i] = (this.speed[i] - omega * pull) * decay;
      return goal[i] + (offset + pull) * decay;
    });
    this.now = { x, y, zoom: Math.exp(zoom) };
  }
}

export const skillMap = new SkillMap();
