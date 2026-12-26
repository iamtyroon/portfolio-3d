import React, { useEffect, useRef } from 'react';
import type { HotspotId, PortfolioConfig } from '../config/schema';
import { caughtHotspot, hotspotMarkers, magnetPull } from '../core/hotspotMagnet';
import { usePortfolioStore } from '../core/store';
import './hotspots.css';

/** Labels read "Head · Interview": the part of him, then what it opens. */
const sectionName = ({ label }: PortfolioConfig['hotspots'][number]) => label.split('·').pop()!.trim();

/** How quickly the pull takes hold and lets go, per second. */
const FOLLOW = 14;
const EDGE = 28;

/** Who he is and the five sections by name, lettered into the empty space beside him. */
export const HotspotIndex: React.FC = () => {
  const site = usePortfolioStore((s) => s.config.site);
  const hotspots = usePortfolioStore((s) => s.config.hotspots);
  const hovered = usePortfolioStore((s) => s.hoveredHotspot);
  const selectHotspot = usePortfolioStore((s) => s.selectHotspot);
  const setHovered = usePortfolioStore((s) => s.setHoveredHotspot);

  return (
    <header className="hs-index">
      <h1>{site.name}</h1>
      <p>{site.title}</p>
      <nav aria-label="Sections">
        <ul>
          {hotspots.map((hs) => (
            <li key={hs.id}>
              <button
                type="button"
                className={hovered === hs.id ? 'is-on' : ''}
                onClick={() => selectHotspot(hs.id)}
                onMouseEnter={() => setHovered(hs.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(hs.id)}
                onBlur={() => setHovered(null)}
              >
                {sectionName(hs)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
};

/**
 * Names the hotspot the pointer is near; the pulse itself is in his skin (see scene/hotspotGlow.ts). A
 * click anywhere in its reach counts, and the cursor is drawn toward it. The real cursor cannot be moved by
 * a page, so near a hotspot a drawn one stands in for it. On touch screens these are the invisible buttons over the pulses.
 * The index above serves keyboards and screen readers, so they stay out of the tab order.
 */
export const HotspotMarkers: React.FC = () => {
  const hotspots = usePortfolioStore((s) => s.config.hotspots);
  const hovered = usePortfolioStore((s) => s.hoveredHotspot);
  const selectHotspot = usePortfolioStore((s) => s.selectHotspot);
  const markers = useRef(new Map<HotspotId, HTMLButtonElement>());
  const cursor = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let pointer: { x: number; y: number } | null = null;
    let pull = { x: 0, y: 0 };
    const { setHoveredHotspot, reducedMotion } = usePortfolioStore.getState();

    const placeCursor = () => {
      if (!cursor.current) return;
      cursor.current.style.visibility = hotspotMarkers.isPulling && pointer ? 'visible' : 'hidden';
      if (pointer) cursor.current.style.transform = `translate3d(${pointer.x + pull.x}px, ${pointer.y + pull.y}px, 0)`;
    };
    const onPointerMove = (e: PointerEvent) => {
      // Not while the scene is dragged round, nor over anything lying on it
      const isFree = e.pointerType !== 'touch' && e.buttons === 0 && e.target instanceof HTMLCanvasElement;
      pointer = isFree ? { x: e.clientX, y: e.clientY } : null;
      // Between frames too, or it would trail the hand on a slow machine
      placeCursor();
    };
    const onPointerLeave = () => {
      pointer = null;
    };

    hotspotMarkers.onFrame = (points, dt) => {
      const caught = caughtHotspot(points, pointer, hotspotMarkers.caught);
      if (caught !== hotspotMarkers.caught) {
        hotspotMarkers.caught = caught;
        setHoveredHotspot(caught);
      }
      const held = caught && points.get(caught);
      const goal = held && pointer && !reducedMotion ? magnetPull(held, pointer) : { x: 0, y: 0 };
      const step = pointer ? 1 - Math.exp(-FOLLOW * dt) : 1;
      pull = { x: pull.x + (goal.x - pull.x) * step, y: pull.y + (goal.y - pull.y) * step };
      hotspotMarkers.isPulling = !reducedMotion && pointer !== null && (caught !== null || Math.hypot(pull.x, pull.y) > 0.5);
      placeCursor();

      for (const [id, point] of points) {
        const marker = markers.current.get(id);
        if (!marker) continue;
        const x = Math.max(EDGE, Math.min(window.innerWidth - EDGE, point.x));
        const y = Math.max(EDGE, Math.min(window.innerHeight - EDGE, point.y));
        marker.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        marker.style.visibility = point.visible ? 'visible' : 'hidden';
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      hotspotMarkers.onFrame = null;
      hotspotMarkers.caught = null;
      hotspotMarkers.isPulling = false;
      setHoveredHotspot(null);
    };
  }, []);

  return (
    <div aria-hidden="true" className="hs-markers">
      {hotspots.map((hs) => (
        <button
          key={hs.id}
          ref={(el) => {
            if (el) markers.current.set(hs.id, el);
            else markers.current.delete(hs.id);
          }}
          type="button"
          tabIndex={-1}
          className={`hs-marker ${hovered === hs.id ? 'is-on' : ''}`}
          onClick={() => selectHotspot(hs.id)}
        >
          <span className="hs-label">{sectionName(hs)}</span>
        </button>
      ))}
      <svg ref={cursor} className="hs-cursor" width="24" height="30" viewBox="0 0 24 30">
        <path d="M1.5 1.5 21 16.5l-8.6 1.2 4.4 8.6-4.4 2.2-4.3-8.7-6.2 5.6z" />
      </svg>
    </div>
  );
};
