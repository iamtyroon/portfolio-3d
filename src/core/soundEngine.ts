const SOUNDS = {
  click: '/audio/click.wav',
  whoosh: '/audio/whoosh.wav',
  fan: '/audio/card-fan.wav',
  slam: '/audio/slam.wav',
  splash: '/audio/splash.wav',
};

/**
 * Self-hosted CC0 Sound Engine (muted by default with toggle).
 * Uses the bundled CC0 PCM WAV files in /audio/*.wav with zero external network calls,
 * and falls back gracefully if audio playback is blocked by browser autoplay policies.
 */
class SoundEngine {
  private muted = true;
  private buffers: Map<string, HTMLAudioElement> = new Map();

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    // Nothing is downloaded for a visitor who never turns the sound on
    if (muted || this.buffers.size > 0 || typeof Audio === 'undefined') return;
    for (const [key, src] of Object.entries(SOUNDS)) this.buffers.set(key, new Audio(src));
  }

  public play(name: keyof typeof SOUNDS, volume = 0.55): void {
    if (this.muted || typeof window === 'undefined') return;
    const base = this.buffers.get(name);
    if (!base) return;
    try {
      const clone = base.cloneNode() as HTMLAudioElement;
      clone.volume = Math.max(0, Math.min(1, volume));
      clone.play().catch(() => {
        // Ignore user-gesture restriction errors
      });
    } catch {
      // Ignore audio errors
    }
  }
}

export const soundEngine = new SoundEngine();
