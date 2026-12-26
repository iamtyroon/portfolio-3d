import * as THREE from 'three';
import type { HotspotId } from '../config/schema';

/** How far each pulse spreads over the surface, in metres. */
const REACH: Record<HotspotId, number> = { glasses: 0.12, phone: 0.1, hand: 0.12, shoes: 0.12, rocks: 0.15 };
/**
 * The sockets sit inside the limb. From there each pulse reaches this far toward the viewer, in metres,
 * and shows on the skin it meets on the way, whatever the angle.
 */
const DEPTH: Record<HotspotId, number> = { glasses: 0.1, phone: 0.07, hand: 0.09, shoes: 0.1, rocks: 0.03 };
const SPOTS = Object.keys(REACH) as HotspotId[];
/** Pulses per second. */
const PACE = 0.7;
/** Where the ring stands still for visitors who asked for less motion. */
const STILL_PHASE = 0.45;

export interface GlowFrame {
  /** World position of a hotspot, written to `out`. */
  locate: (id: HotspotId, out: THREE.Vector3) => void;
  viewer: THREE.Vector3;
  near: HotspotId | null;
  isOn: boolean;
  isStill: boolean;
  accent: string;
  dt: number;
}

/**
 * The hotspots: a soft pulse in the very surface of his body, the phone and the throne, there only while the
 * pointer is near. It is painted by their
 * own materials from the distance to a line in space, so it bends round him and moves with him.
 */
export class HotspotGlow {
  private readonly uniforms = {
    /** xyz: the centre, w: the reach. */
    uSpot: { value: SPOTS.map((id) => new THREE.Vector4(0, 0, 0, REACH[id])) },
    /** From the centre toward the viewer. */
    uSpotAxis: { value: SPOTS.map(() => new THREE.Vector3(0, 0, 1)) },
    /** x: how far the ring has run, 0..1, y: how much of the pulse shows, 0..1. */
    uSpotState: { value: SPOTS.map(() => new THREE.Vector2(0, 0)) },
    uGlow: { value: 0 },
    uGlowAccent: { value: new THREE.Color() },
  };
  private readonly at = new THREE.Vector3();

  /** Lets these hotspots show on a material. Call before it is first drawn. */
  paintOn(material: THREE.Material, ids: HotspotId[]) {
    const before = material.onBeforeCompile;
    const paint = ids.map((id) => `glow(uSpot[${SPOTS.indexOf(id)}], uSpotAxis[${SPOTS.indexOf(id)}], uSpotState[${SPOTS.indexOf(id)}]);`).join('\n');
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader =
        'varying vec3 vGlowAt;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n  vGlowAt = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader =
        `
        varying vec3 vGlowAt;
        uniform vec4 uSpot[${SPOTS.length}];
        uniform vec3 uSpotAxis[${SPOTS.length}];
        uniform vec2 uSpotState[${SPOTS.length}];
        uniform float uGlow;
        uniform vec3 uGlowAccent;
        ` +
        shader.fragmentShader
          .replace(
            'void main() {',
            `
            void glow(vec4 spot, vec3 axis, vec2 state) {
              if (state.y <= 0.0) return;
              // 0 at the centre, 1 where the pulse dies out
              vec3 away = vGlowAt - spot.xyz;
              float d = length(away - axis * clamp(dot(away, axis) / dot(axis, axis), 0.0, 1.0)) / spot.w;
              if (d > 1.1) return;
              float soft = min(fwidth(d), 0.2) + 0.012;
              float run = state.x;
              vec3 accent = linearToOutputTexel(vec4(uGlowAccent, 1.0)).rgb;

              // Warmth under the skin that swells with each beat, and a faint ring running outward
              float heat = pow(max(0.0, 1.0 - d), 1.8) * (0.6 + 0.2 * exp(-4.0 * run));
              float width = mix(0.07, 0.02, run);
              float ring = (1.0 - smoothstep(width, width + soft + 0.05, abs(d - run))) * (1.0 - run) * 0.5;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, accent, max(heat, ring) * state.y * uGlow);
            }

            void main() {`
          )
          .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n  if (uGlow > 0.0) {\n    ${paint}\n  }`);
    };
    // three tells programs apart by this text, and the wrapper above reads the same for all of them
    material.customProgramCacheKey = () => `glow:${ids.join()}:${before.toString()}`;
  }

  update({ locate, viewer, near, isOn, isStill, accent, dt }: GlowFrame) {
    const { uSpot, uSpotAxis, uSpotState, uGlow, uGlowAccent } = this.uniforms;
    uGlow.value = isStill ? Number(isOn) : THREE.MathUtils.damp(uGlow.value, isOn ? 1 : 0, isOn ? 5 : 12, dt);
    if (uGlow.value < 0.004) uGlow.value = 0;
    if (uGlow.value === 0) return;
    uGlowAccent.value.set(accent);
    SPOTS.forEach((id, i) => {
      locate(id, this.at);
      uSpotAxis.value[i].subVectors(viewer, this.at).setLength(DEPTH[id]);
      uSpot.value[i].set(this.at.x, this.at.y, this.at.z, REACH[id]);
      const state = uSpotState.value[i];
      state.y = THREE.MathUtils.damp(state.y, id === near ? 1 : 0, 7, dt);
      if (state.y < 0.004) state.set(0, 0);
      else state.x = isStill ? STILL_PHASE : (state.x + dt * PACE) % 1;
    });
  }
}
