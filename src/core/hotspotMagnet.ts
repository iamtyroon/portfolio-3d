import type { HotspotId } from '../config/schema';

export interface MarkerPoint {
  x: number;
  y: number;
  visible: boolean;
}

/** How near the pointer has to be, in pixels, for a hotspot to catch it. */
export const MAGNET_RADIUS = 96;
/** A caught hotspot holds on a little longer, so the pointer never flickers between two. */
const HOLD = 1.2;
/** How much of the way to the hotspot the cursor is drawn. Below 1 it always follows the hand, so it can leave. */
const PULL = 0.55;

/** The hotspot the pointer is caught by: the nearest one in reach. */
export function caughtHotspot(
  points: ReadonlyMap<HotspotId, MarkerPoint>,
  pointer: { x: number; y: number } | null,
  held: HotspotId | null
): HotspotId | null {
  if (!pointer) return null;
  let best: HotspotId | null = null;
  let nearest = MAGNET_RADIUS;
  for (const [id, point] of points) {
    if (!point.visible) continue;
    const distance = Math.hypot(pointer.x - point.x, pointer.y - point.y) / (id === held ? HOLD : 1);
    if (distance < nearest) {
      nearest = distance;
      best = id;
    }
  }
  return best;
}

/** How far the cursor is drawn toward a hotspot, in pixels: strongly when close, letting go toward the edge of its reach. */
export function magnetPull(point: MarkerPoint, pointer: { x: number; y: number }): { x: number; y: number } {
  const dx = point.x - pointer.x;
  const dy = point.y - pointer.y;
  const reach = Math.min(1, Math.hypot(dx, dy) / (MAGNET_RADIUS * HOLD));
  const pull = PULL * (1 - reach * reach);
  return { x: dx * pull, y: dy * pull };
}

/**
 * Between the scene, which draws the hotspots on his body, and their labels, which are plain DOM. It
 * runs every frame, so it goes around React.
 */
export const hotspotMarkers: {
  /** Set by the labels. Called with the hotspots' place on screen after every home frame. */
  onFrame: ((points: ReadonlyMap<HotspotId, MarkerPoint>, dt: number) => void) | null;
  /** The hotspot a click anywhere on the scene would open. */
  caught: HotspotId | null;
  /** While a hotspot pulls, the labels draw the cursor themselves and the scene hides the real one. */
  isPulling: boolean;
} = { onFrame: null, caught: null, isPulling: false };
