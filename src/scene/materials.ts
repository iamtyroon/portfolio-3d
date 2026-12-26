import * as THREE from 'three';

/** The pale sheen that reflected room light gives the full materials. */
const LITE_SHEEN = new THREE.Color(0.15, 0.15, 0.15);

export type CelMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;

/**
 * Creates a Spider-Verse + Japanese Watercolor Cel-Shaded material with:
 * - Soft color-graded ambient depth (warm sunlit ivory/apricot top grade -> cool sumi-indigo shadow grade)
 * - 3-band stepped cel shading with smooth anti-aliased transitions
 * - Screen-space Ben-Day halftone dots & diagonal comic ink cross-hatching
 * - Dual-tone chromatic rim light
 */
export function createSpiderVerseMaterial(options: {
  baseColor: string;
  shadeColor: string;
  rimColor: string;
  /** Theme accents used for the dual-tone rim light. */
  accentColor: string;
  secondaryAccent: string;
  halftoneIntensity: number;
  roughness?: number;
  metalness?: number;
  flatShading?: boolean;
  /** For slow GPUs: plain per-pixel lighting, without the comic layer. */
  isLite: boolean;
}): CelMaterial {
  const shared = {
    color: new THREE.Color(options.baseColor),
    flatShading: options.flatShading ?? false,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 1.5,
  };
  const mat = options.isLite
    ? new THREE.MeshLambertMaterial({ ...shared, emissive: LITE_SHEEN })
    : new THREE.MeshStandardMaterial({
        ...shared,
        roughness: options.roughness ?? 0.84,
        metalness: options.metalness ?? 0.04,
      });
  if (options.isLite) return mat;

  const uniforms = {
    uShadeColor: { value: new THREE.Color(options.shadeColor) },
    uRimColor: { value: new THREE.Color(options.rimColor) },
    uRimCoolColor: { value: new THREE.Color(options.secondaryAccent) },
    uRimHotColor: { value: new THREE.Color(options.accentColor) },
    uAmbientWarmColor: { value: new THREE.Color('#FFF1E0') },
    uAmbientCoolColor: { value: new THREE.Color('#42365E') },
    uHalftoneIntensity: { value: options.halftoneIntensity },
  };

  mat.userData.spiderUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShadeColor = uniforms.uShadeColor;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimCoolColor = uniforms.uRimCoolColor;
    shader.uniforms.uRimHotColor = uniforms.uRimHotColor;
    shader.uniforms.uAmbientWarmColor = uniforms.uAmbientWarmColor;
    shader.uniforms.uAmbientCoolColor = uniforms.uAmbientCoolColor;
    shader.uniforms.uHalftoneIntensity = uniforms.uHalftoneIntensity;

    shader.fragmentShader =
      `
      uniform vec3 uShadeColor;
      uniform vec3 uRimColor;
      uniform vec3 uRimCoolColor;
      uniform vec3 uRimHotColor;
      uniform vec3 uAmbientWarmColor;
      uniform vec3 uAmbientCoolColor;
      uniform float uHalftoneIntensity;

      float spiderHalftone(vec2 fragCoord, float scale) {
        float angle = 0.785398; // 45 deg
        mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
        vec2 p = rot * (fragCoord / scale);
        vec2 grid = fract(p) - 0.5;
        return length(grid);
      }

      float comicCrossHatch(vec2 fragCoord, float spacing) {
        float lineA = abs(fract((fragCoord.x + fragCoord.y) / spacing) - 0.5);
        float lineB = abs(fract((fragCoord.x - fragCoord.y) / (spacing * 1.15)) - 0.5);
        return step(0.36, min(lineA, lineB));
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      // Compute luminance from outgoing light relative to diffuse color
      float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
      float baseLum = max(0.05, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
      float lightRatio = clamp(lum / (baseLum * 1.12), 0.0, 1.55);

      // Soft color-graded vertical & normal hemisphere blend to enhance 3D sculptural depth
      float hemiFactor = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
      vec3 ambientGrade = mix(uAmbientCoolColor, uAmbientWarmColor, hemiFactor);

      // 4-band stepped cel-watercolor shading with soft anti-aliased transitions
      float stepShadow = smoothstep(0.28, 0.37, lightRatio);
      float stepMid = smoothstep(0.55, 0.64, lightRatio);
      float stepHigh = smoothstep(0.82, 0.91, lightRatio);
      float celFactor = mix(0.14, mix(0.54, mix(0.84, 1.14, stepHigh), stepMid), stepShadow);

      // Ben-Day halftone dots in the mid-to-shadow transition zone
      float dotDist = spiderHalftone(gl_FragCoord.xy, 5.4);
      float midZone = smoothstep(0.18, 0.46, lightRatio) * (1.0 - smoothstep(0.50, 0.78, lightRatio));
      float halftoneMask = step(dotDist, 0.38) * midZone * uHalftoneIntensity;

      // Diagonal comic ink cross-hatching in deep shadow pockets
      float deepShadowZone = 1.0 - smoothstep(0.14, 0.34, lightRatio);
      float hatchLines = (1.0 - comicCrossHatch(gl_FragCoord.xy, 5.8)) * deepShadowZone * uHalftoneIntensity * 0.42;

      // Color-graded shadow & base diffuse blend
      vec3 gradedShadow = mix(uShadeColor, uShadeColor * ambientGrade * 1.25, 0.42);
      vec3 gradedBase = mix(diffuseColor.rgb, diffuseColor.rgb * ambientGrade, 0.22);

      vec3 celColor = mix(
        gradedShadow * (1.0 - hatchLines * 0.45),
        gradedBase,
        clamp(celFactor - halftoneMask * 0.46, 0.0, 1.0)
      );

      // Warm watercolor wash highlight on top band
      celColor += gradedBase * 0.15 * stepHigh;

      // Spider-Verse + Persona 5 dual-tone chromatic rim light
      vec3 viewDir = normalize(vViewPosition);
      float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
      float rim = smoothstep(0.62, 0.87, 1.0 - ndotv) * (0.35 + 0.65 * stepShadow);
      float rimDots = step(spiderHalftone(gl_FragCoord.xy, 4.2), 0.44);
      float sideBlend = smoothstep(-0.35, 0.35, normal.x);
      vec3 dualRimTint = mix(uRimCoolColor, mix(uRimColor, uRimHotColor, 0.48), sideBlend);
      celColor = mix(celColor, dualRimTint, rim * (0.36 + 0.32 * rimDots * uHalftoneIntensity));

      outgoingLight = celColor;
      #include <dithering_fragment>
      `
    );
  };

  return mat;
}

/** Re-tints the rim light of a material made by createSpiderVerseMaterial. */
export function setRimAccents(
  mat: THREE.Material,
  accentColor: string,
  secondaryAccent: string
): void {
  const u = mat.userData.spiderUniforms;
  if (!u) return;
  u.uRimHotColor.value.set(accentColor);
  u.uRimCoolColor.value.set(secondaryAccent);
}

/**
 * Creates an inverted-hull backface outline material that supports both regular Meshes
 * and SkinnedMeshes (pushing vertices outward along their normal in object/skinned space).
 */
export function createInkOutlineMaterial(
  outlineColor: string,
  thickness: number
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(outlineColor),
    side: THREE.BackSide,
  });

  const uniforms = {
    uOutlineThickness: { value: thickness },
  };
  mat.userData.outlineUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineThickness = uniforms.uOutlineThickness;
    shader.vertexShader =
      `uniform float uOutlineThickness;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        // three only computes objectNormal for skinned basic materials
        #ifdef USE_SKINNING
          transformed += normalize(objectNormal) * uOutlineThickness;
        #else
          transformed += normalize(normal) * uOutlineThickness;
        #endif
        `
      );
  };

  return mat;
}

/** How far crease lines are lifted toward the camera, in metres (as a GLSL float). */
const CREASE_LIFT = '0.005';

/**
 * Adds crisp black comic crease-line edges to any BufferGeometry mesh.
 */
export function createCreaseEdgeLines(
  geometry: THREE.BufferGeometry,
  outlineColor: string,
  thresholdAngle = 16,
  opacity = 0.96
): THREE.LineSegments {
  const edgesGeo = new THREE.EdgesGeometry(geometry, thresholdAngle);
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(outlineColor),
    transparent: opacity < 1,
    opacity,
  });
  lineMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      // Drawn as if ${CREASE_LIFT} m nearer, so lines win over their own surface at any distance but
      // never show through what is in front of them
      vec4 lifted = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + ${CREASE_LIFT}, 1.0);
      gl_Position.z = lifted.z / lifted.w * gl_Position.w;
      `
    );
  };
  const lines = new THREE.LineSegments(edgesGeo, lineMat);
  lines.raycast = () => {}; // Never intercept pointer raycasts
  return lines;
}
