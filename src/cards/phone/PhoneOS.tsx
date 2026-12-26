import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BatteryFull, ChevronLeft, Hand, Wifi } from 'lucide-react';
import type { PortfolioConfig } from '../../config/schema';
import { usePortfolioStore } from '../../core/store';
import { PhoneAppScreen } from './PhoneApps';
import {
  CONTACT_LINE,
  CONTACT_TITLE,
  DOCK_RECT,
  PHONE_H,
  PHONE_RADIUS,
  PHONE_W,
  WIDGET_CLOCK,
  WIDGET_CONTACT,
  clockText,
  drawWallpaper,
  getPhoneApps,
  mailAppId,
  type PhoneApp,
  type Rect,
  type WallpaperId,
} from './phoneHome';
import './phone.css';

const place = ({ x, y, w, h }: Rect): React.CSSProperties => ({
  left: x,
  top: y,
  width: w,
  height: h,
});

const FULL_FRAME: Keyframe = {
  transform: 'matrix(1, 0, 0, 1, 0, 0)',
  clipPath: `inset(0px 0px round ${PHONE_RADIUS}px)`,
};

/** The app window shrunk onto its icon: scaled to the icon's width, top and bottom clipped to a square. */
function iconFrame({ x, y, w }: Rect): Keyframe {
  const scale = w / PHONE_W;
  const trim = (PHONE_H - PHONE_W) / 2;
  return {
    transform: `matrix(${scale}, 0, 0, ${scale}, ${x}, ${y - trim * scale})`,
    clipPath: `inset(${trim}px 0px round ${PHONE_W * 0.26}px)`,
  };
}

/** Swiping the home bar up this many screen pixels goes home. */
const SWIPE_HOME = 70;

export function AppIcon({ app }: { app: PhoneApp }) {
  const { d, stroke } = app.glyph;
  return (
    <span
      className="pos-icon"
      style={{ background: `linear-gradient(${app.colors[0]}, ${app.colors[1]})`, color: app.glyph.ink }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" data-stroke={stroke || undefined}>
        <path d={d} />
      </svg>
    </span>
  );
}

export function Wallpaper({ id }: { id: WallpaperId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) drawWallpaper(ctx, id);
  }, [id]);
  return (
    <canvas ref={ref} width={PHONE_W} height={PHONE_H} className="pos-wallpaper" aria-hidden="true" />
  );
}

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

interface HomeProps {
  apps: PhoneApp[];
  config: PortfolioConfig;
  now: Date;
  onLaunch: (id: string) => void;
}

function HomeScreen({ apps, config, now, onLaunch }: HomeProps) {
  const mailId = mailAppId(config);
  const { time, date } = clockText(now);
  return (
    <>
      <div className="pos-glass pos-clock" style={place(WIDGET_CLOCK)}>
        <span>{date}</span>
        <strong>{time}</strong>
      </div>
      {mailId && (
        <button
          type="button"
          className="pos-glass pos-contact"
          style={place(WIDGET_CONTACT)}
          onClick={() => onLaunch(mailId)}
        >
          <Hand aria-hidden="true" />
          <strong>{CONTACT_TITLE}</strong>
          <span>{CONTACT_LINE}</span>
        </button>
      )}
      <div className="pos-glass pos-dock" style={place(DOCK_RECT)} />
      {apps.map((app) => (
        <button
          key={app.id}
          type="button"
          className="pos-launcher"
          style={place(app.rect)}
          onClick={() => onLaunch(app.id)}
          aria-label={app.label}
          title={app.inDock ? app.label : undefined}
        >
          <AppIcon app={app} />
          {!app.inDock && <span className="pos-launcher-label">{app.label}</span>}
        </button>
      ))}
    </>
  );
}

/**
 * Hotspot 2: the phone he holds. The scene positions two elements every frame: the invisible
 * `#phone-open-button` over the held glass, and `#phone-os`, which lifts off that glass and docks
 * at the side of the screen while `phoneOpen` is set. Nothing covers the scene, so it stays
 * draggable and the held phone stays tappable (tapping it again puts the screen back).
 */
export const PhoneOS = memo(function PhoneOS() {
  const config = usePortfolioStore((s) => s.config);
  const isOpen = usePortfolioStore((s) => s.phoneOpen);
  const wallpaper = usePortfolioStore((s) => s.phoneWallpaper);
  const reducedMotion = usePortfolioStore((s) => s.reducedMotion);
  const setPhoneOpen = usePortfolioStore((s) => s.setPhoneOpen);

  const now = useNow();
  const apps = getPhoneApps(config);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const activeApp = apps.find((a) => a.id === activeId);
  const isAppShown = !!activeApp && !isClosing;

  const deviceRef = useRef<HTMLElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const swipeStartY = useRef<number | null>(null);
  const wasSwiped = useRef(false);
  const hasOpened = useRef(false);

  const motion = (duration: number): KeyframeAnimationOptions => ({
    duration: reducedMotion ? 0 : duration,
    easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
    fill: 'both',
  });

  // Move focus with the screen: onto it when it lifts off, back to the held phone after
  useEffect(() => {
    if (isOpen) {
      hasOpened.current = true;
      // Focusable only once the scene has made it visible
      const timer = window.setTimeout(() => deviceRef.current?.focus({ preventScroll: true }), 120);
      return () => window.clearTimeout(timer);
    }
    if (hasOpened.current) openButtonRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  // Grow the app out of its icon
  useLayoutEffect(() => {
    const el = windowRef.current;
    if (!el || !activeApp) return;
    el.animate([iconFrame(activeApp.rect), FULL_FRAME], motion(460));
    el.focus({ preventScroll: true });
    // Only launching an app replays this, not a re-render of the same one
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const launch = (id: string) => {
    if (isClosing) return;
    setActiveId(id);
  };

  /** Shrinks the app back onto its icon from wherever it is now (mid-launch or mid-swipe). */
  const goHome = () => {
    const el = windowRef.current;
    if (!el || !activeApp || isClosing) return;
    const { transform, clipPath } = getComputedStyle(el);
    setIsClosing(true);
    const animation = el.animate([{ transform, clipPath }, iconFrame(activeApp.rect)], motion(380));
    animation.onfinish = () => {
      setActiveId(null);
      setIsClosing(false);
      deviceRef.current?.focus({ preventScroll: true });
    };
  };

  const onSwipeMove = (e: React.PointerEvent) => {
    const el = windowRef.current;
    if (swipeStartY.current === null || !el) return;
    const up = Math.max(0, swipeStartY.current - e.clientY);
    const scale = 1 - Math.min(0.45, up / 1100);
    el.getAnimations().forEach((a) => a.cancel());
    el.style.transform = `translate(${((1 - scale) * PHONE_W) / 2}px, ${(1 - scale) * PHONE_H * 0.5}px) scale(${scale})`;
  };

  const onSwipeEnd = (e: React.PointerEvent) => {
    const el = windowRef.current;
    const start = swipeStartY.current;
    swipeStartY.current = null;
    if (start === null || !el) return;
    // A drag also ends in a click event: only a tap may use it
    wasSwiped.current = Math.abs(start - e.clientY) > 6;
    if (!wasSwiped.current) return;
    if (start - e.clientY > SWIPE_HOME) {
      goHome();
      return;
    }
    const { transform, clipPath } = getComputedStyle(el);
    el.style.transform = '';
    el.animate([{ transform, clipPath }, FULL_FRAME], motion(260));
  };

  // Escape steps back one level: app, then home screen, then the held phone
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.nativeEvent.stopPropagation();
    if (isAppShown) goHome();
    else setPhoneOpen(false);
  };

  return (
    <>
      <button
        ref={openButtonRef}
        id="phone-open-button"
        type="button"
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Put the phone screen back' : 'Open the phone'}
        onClick={() => setPhoneOpen(!isOpen)}
      >
        {!isOpen && <span className="pos-open-hint">Tap to open</span>}
      </button>

      <section
        ref={deviceRef}
        id="phone-os"
        aria-label="Phone"
        tabIndex={-1}
        inert={!isOpen}
        onKeyDown={onKeyDown}
      >
        <div className="pos-screen">
          <Wallpaper id={wallpaper} />
          <div className="pos-home" data-behind={isAppShown || undefined} inert={isAppShown}>
            <HomeScreen apps={apps} config={config} now={now} onLaunch={launch} />
          </div>

          {activeApp && (
            <div
              ref={windowRef}
              key={activeApp.id}
              className="pos-window"
              role="region"
              aria-label={activeApp.label}
              tabIndex={-1}
            >
              <button type="button" className="pos-back" onClick={goHome}>
                <ChevronLeft aria-hidden="true" /> Home
              </button>
              <PhoneAppScreen appId={activeApp.id} apps={apps} />
              <div className="pos-splash" data-closing={isClosing || undefined} aria-hidden="true">
                <AppIcon app={activeApp} />
              </div>
            </div>
          )}

          <div className="pos-island" aria-hidden="true" />
          <div className="pos-status" data-dark={isAppShown || undefined}>
            <span>{clockText(now).time}</span>
            <span>
              <Wifi aria-hidden="true" />
              <BatteryFull aria-hidden="true" />
            </span>
          </div>

          {activeApp && (
            <button
              type="button"
              className="pos-homebar"
              aria-label="Go to home screen"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                swipeStartY.current = e.clientY;
              }}
              onPointerMove={onSwipeMove}
              onPointerUp={onSwipeEnd}
              onPointerCancel={onSwipeEnd}
              onClick={() => {
                if (!wasSwiped.current) goHome();
                wasSwiped.current = false;
              }}
            />
          )}
        </div>
      </section>
    </>
  );
});
