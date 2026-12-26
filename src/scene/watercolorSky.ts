import * as THREE from 'three';

/** Width of the painted sheet in noise units: the washes' whole range of view directions. */
const SHEET_SPAN = 5.2;
const STRIPS = 16;
const GRAIN = 0.035;

const NOISE = `
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
`;

export interface WatercolorSky {
  mesh: THREE.Mesh;
  /** Milliseconds the whole sheet took to paint: a measure of this GPU. */
  paintMs: number;
  /** Paints the next strip, if the sky is live. */
  update: (elapsedTime: number) => void;
  /** Whether the washes keep flowing, with paper grain over them. */
  setLive: (isLive: boolean) => void;
  dispose: () => void;
}

/** The washes, as four masks: warm bloom, its wet edge, cool bloom, its wet edge. */
function createWashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vP;
      void main() {
        vP = position.xy * ${(SHEET_SPAN / 2).toFixed(2)};
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vP;
      ${NOISE}
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vP;
        float drift = uTime * 0.018;

        // Domain-warped FBM for wet-on-wet watercolor pigment diffusion
        vec2 q = vec2(
          fbm(p + vec2(0.0, drift)),
          fbm(p + vec2(5.2, 1.3 - drift))
        );
        vec2 r = vec2(
          fbm(p + 2.4 * q + vec2(1.7, 9.2)),
          fbm(p + 2.4 * q + vec2(8.3, 2.8))
        );
        float f = fbm(p + 1.8 * r);
        float c = length(q);

        gl_FragColor = vec4(
          smoothstep(0.38, 0.72, f),
          smoothstep(0.46, 0.54, f) * (1.0 - smoothstep(0.54, 0.62, f)),
          smoothstep(0.42, 0.76, c),
          smoothstep(0.52, 0.59, c) * (1.0 - smoothstep(0.59, 0.66, c))
        );
      }
    `,
  });
}

function createDomeMaterial(wash: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uWash: { value: wash },
      uGrain: { value: 0 },
      uPaperColor: { value: new THREE.Color('#F3EDE0') },
      uWarmWash: { value: new THREE.Color('#E6C4BE') },
      uCoolWash: { value: new THREE.Color('#C5D0DC') },
      uSumiWash: { value: new THREE.Color('#D5CCC0') },
      uCrimsonAccent: { value: new THREE.Color('#E5A9A9') },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uWash;
      uniform float uGrain;
      uniform vec3 uPaperColor;
      uniform vec3 uWarmWash;
      uniform vec3 uCoolWash;
      uniform vec3 uSumiWash;
      uniform vec3 uCrimsonAccent;
      varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 dir = normalize(vDir);
        // Continuous projection avoids the longitude wrap seam in the watercolor wash.
        vec2 p = vec2(
          dot(dir, vec3(0.7071, 0.0, 0.7071)),
          dot(dir, vec3(-0.4082, 0.8165, 0.4082))
        );
        vec4 wash = texture2D(uWash, p * 0.5 + 0.5);

        // Base warm handmade Kozo washi paper gradient, the washes over it, darker where water pools
        vec3 col = mix(uSumiWash, uPaperColor, smoothstep(-0.65, 0.85, dir.y));
        col = mix(col, uWarmWash, wash.r * 0.62);
        col = mix(col, uCrimsonAccent, wash.g * 0.35);
        col = mix(col, uCoolWash, wash.b * 0.45);
        col -= vec3(0.04, 0.045, 0.035) * (wash.g + wash.a);

        // Subtle handmade Washi paper fiber & tooth grain
        if (uGrain > 0.0) {
          float fiberA = noise(gl_FragCoord.xy * 0.35);
          float fiberB = noise(gl_FragCoord.xy * vec2(0.12, 0.85));
          col += (fiberA * 0.6 + fiberB * 0.4 - 0.5) * uGrain;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * A procedural 360° Japanese watercolour and washi paper sky: warm ivory, a soft vermilion bloom, a
 * muted indigo bleed and paper grain, without any literal painted scenery.
 *
 * The washes only depend on two axes of the view direction, so they are painted on a flat sheet and the
 * dome looks them up: the noise is far too heavy to run for every pixel of every frame. A live sky
 * repaints a hidden second sheet strip by strip, then swaps the two.
 */
export function createWatercolorSky(renderer: THREE.WebGLRenderer): WatercolorSky {
  const wash = createWashMaterial();
  const brush = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), wash);
  brush.frustumCulled = false;
  const easel = new THREE.Scene().add(brush);
  const eye = new THREE.Camera();
  const createSheet = (size: number) => {
    const sheet = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
    sheet.scissorTest = true;
    return sheet;
  };
  const paintStrip = (sheet: THREE.WebGLRenderTarget, strip: number) => {
    const height = sheet.height / STRIPS;
    sheet.scissor.set(0, strip * height, sheet.width, height);
    renderer.setRenderTarget(sheet);
    renderer.render(easel, eye);
    renderer.setRenderTarget(null);
  };

  let front = createSheet(1024);
  const paintAndWait = (strips: number) => {
    for (let strip = 0; strip < strips; strip++) paintStrip(front, strip);
    // Reading a pixel back waits for the GPU
    renderer.readRenderTargetPixels(front, 0, 0, 1, 1, new Uint8Array(4));
  };
  // The first stroke compiles the shader, so only the whole sheet after it is timed
  paintAndWait(1);
  const timePaint = () => {
    const start = performance.now();
    paintAndWait(STRIPS);
    return performance.now() - start;
  };
  let paintMs = timePaint();
  // A middling time may only mean the machine was busy for a moment
  if (paintMs > 40 && paintMs < 250) paintMs = Math.min(paintMs, timePaint());

  const dome = createDomeMaterial(front.texture);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(28, 48, 32), dome);
  mesh.name = 'JapaneseWatercolorSkyDome';
  mesh.raycast = () => {};
  // After everything solid, so no pixel is painted only to be covered
  mesh.renderOrder = 1;

  let back: THREE.WebGLRenderTarget | null = null;
  let nextStrip = 0;
  let isLive = false;

  return {
    mesh,
    paintMs,
    update: (elapsedTime) => {
      if (!isLive) return;
      back ??= createSheet(front.width);
      // One moment in time per sheet, or the strips would not meet
      if (nextStrip === 0) wash.uniforms.uTime.value = elapsedTime;
      paintStrip(back, nextStrip);
      nextStrip = (nextStrip + 1) % STRIPS;
      if (nextStrip > 0) return;
      [front, back] = [back, front];
      dome.uniforms.uWash.value = front.texture;
    },
    setLive: (next) => {
      isLive = next;
      dome.uniforms.uGrain.value = next ? GRAIN : 0;
    },
    dispose: () => {
      front.dispose();
      back?.dispose();
      wash.dispose();
      brush.geometry.dispose();
      dome.dispose();
      mesh.geometry.dispose();
    },
  };
}
