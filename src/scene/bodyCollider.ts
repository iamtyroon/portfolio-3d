import * as THREE from 'three';

/** A segment with a radius, wrapping one body part. `group` lets a prop ignore a part it grips. */
export interface Capsule {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
  group: string;
}

/**
 * Body part capsules: [from bone key, to bone key, fallback radius in metres, group, fit bone].
 * The fit bone (default: the from bone) owns the skin vertices the radius is measured from.
 */
export type CapsuleSpec = [string, string, number, string, string?];

/** Share of a part's skin vertices its capsule must enclose (the rest are seams and outliers). */
const FIT_COVERAGE = 0.95;

/**
 * Sizes each capsule to the actual mesh: every skin vertex is assigned to its most-weighted bone,
 * then to the nearest capsule fitted from that bone, and the capsule radius becomes the
 * FIT_COVERAGE percentile of those vertices' distances to it. Returns the specs with fitted radii
 * (a capsule with too few vertices keeps its fallback radius). Run once, after the model loads.
 */
export function fitCapsuleRadii(
  specs: CapsuleSpec[],
  meshes: THREE.SkinnedMesh[],
  keyOfBone: (bone: THREE.Object3D) => string | undefined,
  getPos: (bone: string, out: THREE.Vector3) => boolean
): CapsuleSpec[] {
  const segs = specs.map(([from, to, , , fit]) => {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const ok = getPos(from, a) && getPos(to, b);
    return { a, b, ok, fit: fit ?? from, dists: [] as number[] };
  });
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const distTo = (seg: (typeof segs)[number]) => {
    ab.subVectors(seg.b, seg.a);
    const lenSq = ab.lengthSq();
    const t = lenSq > 1e-9 ? THREE.MathUtils.clamp(c.subVectors(v, seg.a).dot(ab) / lenSq, 0, 1) : 0;
    return v.distanceTo(c.copy(seg.a).addScaledVector(ab, t));
  };
  for (const mesh of meshes) {
    const skinIndex = mesh.geometry.attributes.skinIndex;
    const skinWeight = mesh.geometry.attributes.skinWeight;
    if (!skinIndex || !skinWeight) continue;
    const boneKeys = mesh.skeleton.bones.map(keyOfBone);
    for (let i = 0; i < skinIndex.count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
      const key = boneKeys[skinIndex.getComponent(i, best)];
      if (!key) continue;
      mesh.getVertexPosition(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      let nearest: (typeof segs)[number] | null = null;
      let nearestD = Infinity;
      for (const seg of segs) {
        if (!seg.ok || seg.fit !== key) continue;
        const d = distTo(seg);
        if (d < nearestD) {
          nearestD = d;
          nearest = seg;
        }
      }
      nearest?.dists.push(nearestD);
    }
  }
  return specs.map((spec, i) => {
    const { dists } = segs[i];
    if (dists.length < 8) return spec;
    dists.sort((x, y) => x - y);
    const r = dists[Math.min(dists.length - 1, Math.floor(dists.length * FIT_COVERAGE))];
    return [spec[0], spec[1], r, spec[3], spec[4]];
  });
}

/**
 * Collision body for the mannequin: capsules along his bones, rebuilt from the live skeleton each
 * frame. Props call `resolve` to be pushed out of him so nothing ever sinks into his mesh.
 * ponytail: capsules approximate the mesh (radii fitted to its vertices, see fitCapsuleRadii);
 * flat parts like the palm get a few capsules side by side. Swap in an SDF if a part ever needs
 * tighter contact.
 */
export class BodyCollider {
  readonly capsules: Capsule[] = [];
  private readonly _c = new THREE.Vector3();
  private readonly _ab = new THREE.Vector3();
  private readonly _p = new THREE.Vector3();
  private readonly _push = new THREE.Vector3();

  /** Rebuilds the capsules from bone world positions (`getPos` returns false for a missing bone). */
  update(specs: CapsuleSpec[], getPos: (bone: string, out: THREE.Vector3) => boolean) {
    let n = 0;
    for (const [from, to, r, group] of specs) {
      const cap = this.capsules[n] ?? { a: new THREE.Vector3(), b: new THREE.Vector3(), r, group };
      if (!getPos(from, cap.a) || !getPos(to, cap.b)) continue;
      cap.r = r;
      cap.group = group;
      this.capsules[n++] = cap;
    }
    this.capsules.length = n;
  }

  /**
   * How far a rigid set of points must move along `dir` (unit) to clear every capsule (except
   * `skipGroup`) by `margin`. One direction and a max over all contacts, so the answer is stable
   * frame to frame (no flip-flopping between neighbouring capsules). Returns 0 when already clear.
   */
  liftAlong(points: THREE.Vector3[], dir: THREE.Vector3, margin: number, skipGroup?: string): number {
    let lift = 0;
    for (let pass = 0; pass < 3; pass++) {
      let needed = lift;
      for (const point of points) {
        for (const cap of this.capsules) {
          if (cap.group === skipGroup) continue;
          this._p.copy(point).addScaledVector(dir, lift);
          this._ab.subVectors(cap.b, cap.a);
          const lenSq = this._ab.lengthSq();
          const t = lenSq > 1e-9 ? THREE.MathUtils.clamp(this._c.subVectors(this._p, cap.a).dot(this._ab) / lenSq, 0, 1) : 0;
          this._c.copy(cap.a).addScaledVector(this._ab, t);
          // Exit distance along dir from the sphere around the closest point: |p + h dir - c| = R
          const R = cap.r + margin;
          this._push.subVectors(this._p, this._c);
          const b = this._push.dot(dir);
          const cc = this._push.lengthSq() - R * R;
          if (cc >= 0) continue;
          const h = -b + Math.sqrt(b * b - cc);
          if (lift + h > needed) needed = lift + h;
        }
      }
      if (needed <= lift) break;
      lift = needed;
    }
    return lift;
  }

  /**
   * Moves a rigid set of points (a card's centre and corners) out of every capsule, except those
   * in `skipGroup`, keeping `margin` of air. Adds the correction to `offset` and returns whether
   * anything was pushed.
   */
  resolve(points: THREE.Vector3[], margin: number, offset: THREE.Vector3, skipGroup?: string): boolean {
    let moved = false;
    for (let iter = 0; iter < 4; iter++) {
      let deepest = 0;
      for (const point of points) {
        this._p.addVectors(point, offset);
        for (const cap of this.capsules) {
          if (cap.group === skipGroup) continue;
          this._ab.subVectors(cap.b, cap.a);
          const lenSq = this._ab.lengthSq();
          const t = lenSq > 1e-9 ? THREE.MathUtils.clamp(this._c.subVectors(this._p, cap.a).dot(this._ab) / lenSq, 0, 1) : 0;
          this._c.copy(cap.a).addScaledVector(this._ab, t);
          const d = this._p.distanceTo(this._c);
          const pen = cap.r + margin - d;
          if (pen > deepest) {
            deepest = pen;
            if (d > 1e-6) this._push.subVectors(this._p, this._c).multiplyScalar(pen / d);
            else this._push.set(0, pen, 0);
          }
        }
      }
      if (deepest <= 0) break;
      offset.add(this._push);
      moved = true;
    }
    return moved;
  }
}
