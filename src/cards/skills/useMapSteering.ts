import { useEffect, useRef, type RefObject } from 'react';
import { skillMap } from '../../core/skillMap';

/** A press that travels further than this is a drag, not a click. */
const DRAG_PX = 5;
const WHEEL_LINE_PX = 16;

const fromMiddle = (x: number, y: number) => [x - window.innerWidth / 2, y - window.innerHeight / 2] as const;

/**
 * Drag, wheel and pinch from anywhere on the map, hexagons included. Returns whether a drag is going
 * on, as a ref the frame loop can read.
 */
export function useMapSteering(surface: RefObject<HTMLElement | null>, isEnabled: boolean): RefObject<boolean> {
  const isDragging = useRef(false);

  useEffect(() => {
    const el = surface.current;
    if (!el || !isEnabled) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let travelled = 0;

    const setDragging = (dragging: boolean) => {
      isDragging.current = dragging;
      el.classList.toggle('is-dragging', dragging);
    };
    /** Distance between two fingers and the point between them. */
    const pinch = () => {
      const [a, b] = [...fingers.values()];
      return { spread: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };

    const onDown = (e: PointerEvent) => {
      if (e.button > 1) return;
      if (!fingers.size) travelled = 0;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onMove = (e: PointerEvent) => {
      const last = fingers.get(e.pointerId);
      if (!last) return;
      const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
      travelled += Math.hypot(dx, dy);
      const before = fingers.size === 2 ? pinch() : null;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (travelled < DRAG_PX) return;
      setDragging(true);
      skillMap.panBy(dx / fingers.size, dy / fingers.size);
      if (!before?.spread) return;
      const after = pinch();
      skillMap.zoomBy(after.spread / before.spread, ...fromMiddle(after.x, after.y));
    };
    const onUp = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) setDragging(false);
    };
    // The click that ends a drag must not open the hexagon under the pointer. Keyboard clicks have no detail.
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0 && travelled >= DRAG_PX) e.stopPropagation();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX : 1);
      const step = Math.max(-120, Math.min(120, delta)) * (e.ctrlKey ? 0.01 : 0.002);
      skillMap.zoomBy(Math.exp(-step), ...fromMiddle(e.clientX, e.clientY));
    };

    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('click', onClick, true);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      setDragging(false);
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('wheel', onWheel);
    };
  }, [surface, isEnabled]);

  return isDragging;
}
