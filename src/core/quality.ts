/**
 * How much the scene draws. The tier is picked from a timed GPU job at startup (see tierForGpu), then
 * FrameGovernor steps it down while frames stay slow. `?quality=minimal` (or low, medium, high) fixes it.
 */
export type QualityTier = 'minimal' | 'low' | 'medium' | 'high';

export interface QualitySettings {
  /** Sharpness: device pixels per CSS pixel, and a ceiling on all of them so a big screen costs no more. */
  pixelRatio: number;
  maxPixels: number;
  shadows: boolean;
  /** The watercolour sky keeps flowing and has paper grain; otherwise it is painted once. */
  liveSky: boolean;
  /** Share of the dust drawn, and whether the bubbling clusters are. */
  dust: number;
  clusters: boolean;
}

const TIERS: readonly QualityTier[] = ['minimal', 'low', 'medium', 'high'];

export const QUALITY: Record<QualityTier, QualitySettings> = {
  minimal: { pixelRatio: 1, maxPixels: 230_000, shadows: false, liveSky: false, dust: 0.15, clusters: false },
  low: { pixelRatio: 1, maxPixels: 520_000, shadows: false, liveSky: false, dust: 0.35, clusters: false },
  medium: { pixelRatio: 1, maxPixels: 1_400_000, shadows: true, liveSky: false, dust: 0.7, clusters: true },
  high: { pixelRatio: 1.5, maxPixels: Infinity, shadows: true, liveSky: true, dust: 1, clusters: true },
};

export const parseTier = (value: string | null): QualityTier | null => TIERS.find((tier) => tier === value) ?? null;

/** From the milliseconds the sky took to paint at startup (see createWatercolorSky) to a tier. */
export function tierForGpu(ms: number): QualityTier {
  if (ms > 90) return 'minimal';
  if (ms > 50) return 'low';
  if (ms > 14) return 'medium';
  return 'high';
}

/** The two lowest tiers use cheaper materials, which are chosen once, when the scene is built. */
export const isLite = (tier: QualityTier): boolean => tier === 'minimal' || tier === 'low';

export function pixelRatioFor({ pixelRatio, maxPixels }: QualitySettings, width: number, height: number, dpr: number): number {
  return Math.min(dpr, pixelRatio, Math.sqrt(maxPixels / Math.max(1, width * height)));
}

/** Slower than about 30 fps for two windows in a row, or hopeless for one: one tier down. */
const SLOW_FRAME_MS = 34;
const HOPELESS_FRAME_MS = 80;
const WINDOW_MS = 1500;
const WINDOW_FRAMES = 6;
/** A longer gap is a hidden tab, not a slow frame. */
const GAP_MS = 2000;

/** ponytail: only steps down, so quality never flickers; a reload starts from the top again. */
export class FrameGovernor {
  private frames: number[] = [];
  private total = 0;
  private wasSlow = false;

  constructor(public tier: QualityTier) {}

  /** Returns the new tier when it is time to step down. */
  sample(ms: number): QualityTier | null {
    if (ms > GAP_MS) {
      this.reset();
      return null;
    }
    this.frames.push(ms);
    this.total += ms;
    if (this.total < WINDOW_MS || this.frames.length < WINDOW_FRAMES) return null;
    // The median: one hitch (a shader compiling, a texture arriving) says nothing about the machine
    const median = this.frames.sort((a, b) => a - b)[this.frames.length >> 1];
    this.reset();
    const isDue = median > HOPELESS_FRAME_MS || (median > SLOW_FRAME_MS && this.wasSlow);
    this.wasSlow = median > SLOW_FRAME_MS && !isDue;
    const index = TIERS.indexOf(this.tier);
    if (!isDue || index === 0) return null;
    this.tier = TIERS[index - 1];
    return this.tier;
  }

  private reset() {
    this.frames = [];
    this.total = 0;
  }
}
