import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ThemeConfig } from '../config/schema';
import { FLOOR_Y, THRONE_DEPTH } from '../core/journeyTimeline';
import type { HotspotGlow } from './hotspotGlow';
import { createCreaseEdgeLines, createInkOutlineMaterial, createSpiderVerseMaterial, setRimAccents } from './materials';

/** Seconds the orbital ring takes to go round once. */
const RING_TURN_SECONDS = 90;
const HOVER_HEIGHT = 0.012;

export interface Throne {
  update: (elapsedTime: number) => void;
  /** Lowers it straight into the ground, in metres. The floor cuts off what is below it. */
  sink: (depth: number) => void;
  updateTheme: (theme: ThemeConfig) => void;
}

/**
 * Dresses the throne model (built by tools/build_throne.py) in the site's comic look: cel-shaded
 * concrete with ink outlines, light slits in the theme accent, and a slow drift for its loose parts.
 */
export function setUpThrone(root: THREE.Object3D, theme: ThemeConfig, isLite: boolean, glow: HotspotGlow): Throne {
  const cel = (baseColor: string, shadeColor: string, rimColor: string) =>
    createSpiderVerseMaterial({
      accentColor: theme.accentColor,
      secondaryAccent: theme.secondaryAccent,
      baseColor,
      shadeColor,
      rimColor,
      halftoneIntensity: theme.halftoneIntensity * 0.6,
      roughness: 0.92,
      isLite,
    });
  const celMaterials = {
    Concrete: cel('#77737D', '#353240', '#DCD6E0'),
    Dark: cel('#1E1B22', '#0E0C10', '#4A4552'),
    Pad: cel('#2C2831', '#141218', '#6E6678'),
  };
  for (const material of Object.values(celMaterials)) glow.paintOn(material, ['rocks']);
  const light = new THREE.MeshBasicMaterial({ color: theme.accentColor });
  const materials: Record<string, THREE.Material> = { ...celMaterials, Light: light };
  const outline = createInkOutlineMaterial(theme.outlineColor, theme.outlineThickness);

  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const name = (mesh.material as THREE.Material).name;
    mesh.material = materials[name] ?? celMaterials.Concrete;
    mesh.raycast = () => {};
    if (name === 'Light') continue;
    mesh.castShadow = !isLite;
    mesh.receiveShadow = !isLite;
    if (name === 'Dark') continue;

    // The outline swells along the normals, so corners need one shared normal or the shell splits
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', mesh.geometry.getAttribute('position'));
    shell.setIndex(mesh.geometry.getIndex());
    const welded = mergeVertices(shell, 1e-5);
    welded.computeVertexNormals();
    const ink = new THREE.Mesh(welded, outline);
    ink.raycast = () => {};
    mesh.add(ink);
    if (name === 'Concrete') mesh.add(createCreaseEdgeLines(welded, theme.outlineColor, 40, 0.5));
  }

  const ground = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y + 0.002)];
  root.traverse((o) => {
    const material = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (material) Object.assign(material, { clippingPlanes: ground, clipShadows: true });
  });

  const ring = root.getObjectByName('Ring');
  const blocks = root.children
    .filter((o) => o.name.startsWith('Float'))
    .map((object) => ({ object, y: object.position.y }));

  return {
    update: (elapsedTime) => {
      ring?.rotateZ((-elapsedTime / RING_TURN_SECONDS) * Math.PI * 2 - (ring.userData.turn ?? 0));
      if (ring) ring.userData.turn = (-elapsedTime / RING_TURN_SECONDS) * Math.PI * 2;
      blocks.forEach(({ object, y }, i) => {
        object.position.y = y + Math.sin(elapsedTime * 0.7 + i * 1.9) * HOVER_HEIGHT;
      });
    },
    sink: (depth) => {
      root.position.y = -depth;
      root.visible = depth < THRONE_DEPTH;
    },
    updateTheme: (next) => {
      light.color.set(next.accentColor);
      for (const mat of Object.values(celMaterials)) setRimAccents(mat, next.accentColor, next.secondaryAccent);
    },
  };
}
