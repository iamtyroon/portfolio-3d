import type { HotspotTiming } from '../config/schema.ts';
import { clamp01 } from './cameraSystem.ts';

export interface HotspotSequenceSnapshot {
  /** 0 -> 1 progress of the character's pose blend (starts at t=0.0s, completes at t=0.9s) */
  poseProgress: number;
  /** 0 -> 1 progress of the camera flight (starts at t=0.2s AFTER body starts, completes at t=2.0s) */
  cameraProgress: number;
  /** 0 -> 1 scale of the clicked hotspot dot (collapses rapidly at t=0.0s) */
  clickedDotScale: number;
  /** 0 -> 1 opacity of all other hotspot dots (fades out at t=0.0s..0.25s) */
  otherDotsOpacity: number;
  /** 0 -> 1 intensity of depth-of-field blur lock (rises around t=1.6s) */
  dofProgress: number;
  /** 0 -> 1 draw progress of the thin socket-to-card leader line (draws at t=1.8s) */
  lineProgress: number;
  /** 0 -> 1 fade-up progress of the HTML info card (fades up at t=1.8s) */
  cardProgress: number;
  /** True when the transition has settled */
  isComplete: boolean;
}

/**
 * Evaluates the exact click sequence timeline driven purely by HotspotTiming data:
 * Forward sequence:
 * - t=0.0s: clicked dot collapses, other dots fade, pose blend begins.
 * - t=0.0 to 0.9s: mannequin moves into hotspot pose (anticipating camera shot).
 * - t=0.2s: camera launches deliberately AFTER the body starts.
 * - t=0.2 to 2.0s: camera flies along Catmull-Rom curve.
 * - t=1.6s: depth-of-field blur rises and focus locks on target.
 * - t=1.8s: thin line draws from socket and info card fades up.
 * Reverse sequence (Back / Esc):
 * - Reverses smoothly in ~1.2s.
 */
export function evaluateHotspotTimeline(
  elapsedSeconds: number,
  timing: HotspotTiming,
  direction: 'forward' | 'reverse' = 'forward'
): HotspotSequenceSnapshot {
  const t = Math.max(0, elapsedSeconds);

  if (direction === 'forward') {
    const totalDuration = Math.max(
      timing.poseDuration,
      timing.cameraDelay + timing.cameraDuration,
      timing.cardStartTime + 0.35
    );

    const clickedDotScale = 1 - clamp01(t / 0.18);
    const otherDotsOpacity = 1 - clamp01(t / 0.25);
    const poseProgress = clamp01(t / Math.max(0.05, timing.poseDuration));
    const cameraProgress = clamp01((t - timing.cameraDelay) / Math.max(0.05, timing.cameraDuration));
    const dofProgress = clamp01((t - timing.dofStartTime) / 0.35);
    const lineProgress = clamp01((t - timing.cardStartTime) / 0.25);
    const cardProgress = clamp01((t - (timing.cardStartTime + 0.05)) / 0.3);

    return {
      poseProgress,
      cameraProgress,
      clickedDotScale,
      otherDotsOpacity,
      dofProgress,
      lineProgress,
      cardProgress,
      isComplete: t >= totalDuration,
    };
  }

  // Reverse sequence (Back button or Esc, ~1.2s)
  const revDur = Math.max(0.2, timing.reverseDuration);
  const norm = clamp01(t / revDur);

  // Card and socket line retract immediately in the first 25% of the reverse transition
  const cardProgress = 1 - clamp01(t / (revDur * 0.22));
  const lineProgress = 1 - clamp01(t / (revDur * 0.25));
  const dofProgress = 1 - clamp01(t / (revDur * 0.45));

  // Pose and camera blend smoothly back to home (1 -> 0, or 0 -> 1 toward home)
  const poseProgress = norm;
  const cameraProgress = norm;

  // Hotspot markers fade back in as camera settles home (last 30%)
  const dotsFadeIn = clamp01((norm - 0.7) / 0.3);

  return {
    poseProgress,
    cameraProgress,
    clickedDotScale: dotsFadeIn,
    otherDotsOpacity: dotsFadeIn,
    dofProgress,
    lineProgress,
    cardProgress,
    isComplete: t >= revDur,
  };
}
