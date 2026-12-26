import type { PortfolioConfig, SocialLink } from '../../config/schema';

/*
 * Phone home screen, shared by its two renderers so the hand-off between them is seamless:
 *   drawPhoneHome  paints it on the 3D phone's glass (real occlusion by his thumb)
 *   PhoneOS.tsx    is the live DOM version that lifts off the glass
 */
export const PHONE_W = 402;
export const PHONE_H = 874;
/** Bezel width in screen pixels; matches the 3D phone's glass border. */
export const PHONE_BEZEL = 12;
/** Corner radius of the glass, in screen pixels. */
export const PHONE_RADIUS = 52;

export const PHONE_FONT =
  "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Glyph {
  d: string;
  stroke?: boolean;
  /** Symbol colour, white when left out */
  ink?: string;
}

export interface PhoneApp {
  id: string;
  label: string;
  /** Icon background, top to bottom */
  colors: [string, string];
  glyph: Glyph;
  /** Where the icon sits on the home screen */
  rect: Rect;
  inDock: boolean;
}

const GLYPHS: Record<string, Glyph> = {
  github: {
    d: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  },
  x: {
    d: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
  },
  instagram: {
    d: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5ZM16 12a4 4 0 1 1-8 0a4 4 0 0 1 8 0ZM17.5 6.5h.01',
    stroke: true,
  },
  tiktok: {
    d: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  },
  youtube: {
    d: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
  linkedin: {
    d: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z',
  },
  web: {
    d: 'M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0ZM2.5 12h19M12 2c3 3 4 6.500 4 10s-1 7-4 10c-3-3-4-6.500-4-10s1-7 4-10Z',
    stroke: true,
  },
  mail: {
    d: 'M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.64 12 9.548l6.545-4.91 1.528-1.145C21.69 2.28 24 3.434 24 5.457z',
    ink: '#EA4335',
  },
  music: {
    d: 'M9 18.500V5.800L20 3.200v12.600M9 9.600L20 7M9 18.500a2.800 2.800 0 1 1-5.600 0a2.800 2.800 0 0 1 5.600 0ZM20 15.800a2.800 2.800 0 1 1-5.600 0a2.800 2.800 0 0 1 5.600 0Z',
    stroke: true,
  },
  photos: {
    d: 'M5.500 3.500h13a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3ZM3 17l5.500-5.500 4.500 4.500 2.500-2.500 5.500 5M16.500 8.300h.01',
    stroke: true,
  },
  settings: {
    d: 'M4 6h9M19 6h1M4 12h1M11 12h9M4 18h9M19 18h1M19 6a3 3 0 1 1-6 0a3 3 0 0 1 6 0ZM11 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0ZM19 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z',
    stroke: true,
  },
};

const ICON_COLORS: Record<string, [string, string]> = {
  github: ['#3A3F47', '#15181C'],
  x: ['#2B2B2E', '#000000'],
  instagram: ['#8A3AC8', '#FF5A36'],
  tiktok: ['#25252B', '#050507'],
  youtube: ['#FF4B4B', '#E00012'],
  linkedin: ['#2E8FE0', '#0A5CAD'],
  web: ['#35C5FF', '#0A6CFF'],
  mail: ['#FFFFFF', '#ECECF0'],
  music: ['#FF5C74', '#F5133C'],
  photos: ['#FFB23E', '#F0562B'],
  settings: ['#A4A9B3', '#646972'],
};

/** What a social link is, from its URL: decides its icon and which app screen it opens. */
export function socialKind(url: string): string {
  if (url.startsWith('mailto:')) return 'mail';
  const match = /(?:^|\/\/|\.)(github|x|twitter|instagram|tiktok|youtube|linkedin|spotify)\.com/i.exec(url);
  const name = match?.[1].toLowerCase();
  if (name === 'spotify') return 'music';
  return name === 'twitter' ? 'x' : (name ?? 'web');
}

/** Account name from a profile link; null while the config still has its placeholder. */
export function socialUsername(url: string): string | null {
  const name = /^https?:\/\/[^/]+\/@?([\w.-]+)/i.exec(url)?.[1];
  return name && name !== 'your-handle' ? name : null;
}

/** What the service lets other sites show: a live profile, his uploads, or one pinned post on X. */
export function socialEmbedUrl({ url, embed = '' }: Pick<SocialLink, 'url' | 'embed'>): string | null {
  const name = socialUsername(url);
  switch (socialKind(url)) {
    case 'instagram':
      return name && `https://www.instagram.com/${name}/embed/`;
    case 'tiktok':
      return name && `https://www.tiktok.com/embed/@${name}`;
    case 'youtube': {
      // Every channel has an uploads playlist, named after its ID
      const channel = /UC([\w-]{22})/.exec(embed);
      return channel && `https://www.youtube-nocookie.com/embed/videoseries?list=UU${channel[1]}`;
    }
    case 'x': {
      const post = /status\/(\d+)/.exec(embed);
      return post && `https://platform.twitter.com/embed/Tweet.html?id=${post[1]}&dnt=true`;
    }
    default:
      return null;
  }
}

const APP_LABELS: Record<string, string> = { x: 'X', mail: 'Gmail', music: 'Music' };

const GRID = { x: 27, y: 268, cols: 4, pitchX: 95, pitchY: 104, icon: 63 };
const DOCK = { x: 14, y: 766, w: PHONE_W - 28, h: 94, icon: 63 };
export const WIDGET_CLOCK: Rect = { x: 22, y: 72, w: 170, h: 164 };
export const WIDGET_CONTACT: Rect = { x: 210, y: 72, w: 170, h: 164 };
export const DOCK_RECT: Rect = { x: DOCK.x, y: DOCK.y, w: DOCK.w, h: DOCK.h };

/** The Mail app's id: the contact widget opens it. */
export function mailAppId(config: PortfolioConfig): string | undefined {
  return config.socials.find((s) => socialKind(s.url) === 'mail')?.id;
}

/** Every app, laid out: GitHub, Mail, Music and Photos in the dock, the rest on the grid. */
export function getPhoneApps(config: PortfolioConfig): PhoneApp[] {
  const socials = config.socials.map((s) => {
    const kind = socialKind(s.url);
    return { id: s.id, kind, label: APP_LABELS[kind] ?? s.platform };
  });
  const photos = { id: 'photos', kind: 'photos', label: 'Photos' };
  const dockApps = [
    ...['github', 'mail', 'music'].flatMap((k) => socials.find((s) => s.kind === k) ?? []),
    photos,
  ];
  const gridApps = [
    ...socials.filter((a) => !dockApps.includes(a)),
    { id: 'settings', kind: 'settings', label: 'Settings' },
  ];
  const dockGap = (DOCK.w - dockApps.length * DOCK.icon) / (dockApps.length + 1);

  const build = (a: typeof photos, x: number, y: number, size: number, inDock: boolean): PhoneApp => ({
    id: a.id,
    label: a.label,
    colors: ICON_COLORS[a.kind],
    glyph: GLYPHS[a.kind],
    rect: { x, y, w: size, h: size },
    inDock,
  });
  return [
    ...gridApps.map((a, i) =>
      build(
        a,
        GRID.x + (i % GRID.cols) * GRID.pitchX,
        GRID.y + Math.floor(i / GRID.cols) * GRID.pitchY,
        GRID.icon,
        false
      )
    ),
    ...dockApps.map((a, i) =>
      build(
        a,
        DOCK.x + dockGap + i * (DOCK.icon + dockGap),
        DOCK.y + (DOCK.h - DOCK.icon) / 2,
        DOCK.icon,
        true
      )
    ),
  ];
}

export const WALLPAPERS = {
  ember: { label: 'Ember', base: ['#1B0710', '#5A0A1E'], folds: ['#E60012', '#FF6A3D', '#7A1040', '#FFB08A', '#2A0A2E'] },
  tide: { label: 'Tide', base: ['#04121F', '#063A5C'], folds: ['#0077C8', '#00D2FF', '#123A8C', '#9BE8FF', '#0A1B3D'] },
  bloom: { label: 'Bloom', base: ['#170B2E', '#4B1C6B'], folds: ['#8A3AC8', '#FF5A8A', '#3C1C8C', '#FFC2A8', '#1B1040'] },
} as const;
export type WallpaperId = keyof typeof WALLPAPERS;

/** Overlapping folds of light, like a sheet of lit silk. */
export function drawWallpaper(
  ctx: CanvasRenderingContext2D,
  id: WallpaperId,
  w = PHONE_W,
  h = PHONE_H
): void {
  const { base, folds } = WALLPAPERS[id];
  ctx.save();
  ctx.scale(w / 100, h / 100);
  const bg = ctx.createLinearGradient(0, 0, 100, 100);
  bg.addColorStop(0, base[0]);
  bg.addColorStop(1, base[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 100, 100);
  folds.forEach((color, i) => {
    const y = 14 + i * 17;
    const fold = ctx.createLinearGradient(20 + i * 6, y - 24, 60, y + 46);
    fold.addColorStop(0, color);
    fold.addColorStop(0.55, folds[(i + 2) % folds.length]);
    fold.addColorStop(1, base[0]);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = w * 0.05;
    ctx.fillStyle = fold;
    ctx.beginPath();
    ctx.moveTo(-10, y + 26);
    ctx.bezierCurveTo(22, y - 34 + i * 5, 44, y + 44, 72, y + 4);
    ctx.bezierCurveTo(86, y - 16, 98, y - 20, 112, y - 14 - i * 3);
    ctx.lineTo(112, 112);
    ctx.lineTo(-10, 112);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}

/** Contact widget: the phone's main job is getting people to write. */
export const CONTACT_TITLE = 'Say hi';
export const CONTACT_LINE = 'Send me an email';

export function clockText(now: Date): { time: string; date: string } {
  return {
    time: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, ''),
    date: now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
  };
}

/** Paints the home screen for the 3D phone's glass. */
export function drawPhoneHome(
  ctx: CanvasRenderingContext2D,
  config: PortfolioConfig,
  wallpaper: WallpaperId
): void {
  const apps = getPhoneApps(config);
  // The canvas may be larger than the layout, for sharp text on the glass
  const density = ctx.canvas.width / PHONE_W;
  ctx.setTransform(density, 0, 0, density, 0, 0);
  drawWallpaper(ctx, wallpaper);

  const frosted = document.createElement('canvas');
  frosted.width = PHONE_W;
  frosted.height = PHONE_H;
  const frostedCtx = frosted.getContext('2d');
  if (frostedCtx) {
    frostedCtx.filter = 'blur(20px) saturate(1.5)';
    frostedCtx.drawImage(ctx.canvas, 0, 0, PHONE_W, PHONE_H);
  }
  const glass = (r: Rect, radius: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, radius);
    ctx.clip();
    ctx.drawImage(frosted, 0, 0);
    ctx.fillStyle = 'rgba(24, 14, 30, 0.3)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(r.x + 0.75, r.y + 0.75, r.w - 1.5, r.h - 1.5, radius);
    ctx.stroke();
  };
  const text = (value: string, x: number, y: number, font: string, maxWidth?: number) => {
    ctx.font = `${font} ${PHONE_FONT}`;
    ctx.fillText(value, x, y, maxWidth);
  };

  // Camera cut-out, as on the DOM version
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.roundRect((PHONE_W - 112) / 2, 12, 112, 33, 17);
  ctx.fill();

  const { time, date } = clockText(new Date());
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'alphabetic';
  text(time, 40, 40, '600 17px');

  glass(WIDGET_CLOCK, 30);
  glass(WIDGET_CONTACT, 30);
  glass(DOCK_RECT, 38);

  ctx.fillStyle = '#FFFFFF';
  text(date, WIDGET_CLOCK.x + 18, WIDGET_CLOCK.y + 34, '600 16px');
  text(time, WIDGET_CLOCK.x + 16, WIDGET_CLOCK.y + 142, '600 60px', WIDGET_CLOCK.w - 32);
  text(CONTACT_TITLE, WIDGET_CONTACT.x + 18, WIDGET_CONTACT.y + 118, '700 30px');
  text(CONTACT_LINE, WIDGET_CONTACT.x + 18, WIDGET_CONTACT.y + 143, '500 15px', WIDGET_CONTACT.w - 36);

  for (const app of apps) {
    const { x, y, w } = app.rect;
    const fill = ctx.createLinearGradient(x, y, x, y + w);
    fill.addColorStop(0, app.colors[0]);
    fill.addColorStop(1, app.colors[1]);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, w, w * 0.26);
    ctx.fill();
    ctx.save();
    ctx.translate(x + w * 0.24, y + w * 0.24);
    ctx.scale((w * 0.52) / 24, (w * 0.52) / 24);
    ctx.fillStyle = ctx.strokeStyle = app.glyph.ink ?? '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    const path = new Path2D(app.glyph.d);
    if (app.glyph.stroke) ctx.stroke(path);
    else ctx.fill(path, 'evenodd');
    ctx.restore();
    if (!app.inDock) {
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      text(app.label, x + w / 2, y + w + 19, '500 13px');
      ctx.textAlign = 'left';
    }
  }
}
