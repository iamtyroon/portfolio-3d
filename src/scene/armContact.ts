import * as THREE from 'three';
import { BoneSpring } from './boneSpring';

/** One armrest of the throne (tools/build_throne.py), for his left side; the right one is mirrored. */
const ARMREST = { inner: 0.29, outer: 0.415, top: 0.616, back: -0.21, front: 0.337 };
/** Head and neck as ellipsoids in their bone's frame: [centre, half size]. */
const HEAD: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(0, 0.124, -0.006), new THREE.Vector3(0.086, 0.136, 0.115)];
const NECK: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0.052, 0.07, 0.055)];
/** Forearm samples from elbow (0) to wrist (1), with the flesh around the bone there. */
const FOREARM: [number, number][] = [[0, 0.026], [0.25, 0.042], [0.5, 0.041], [0.75, 0.034], [1, 0.028]];
const FINGER_RADIUS = 0.012;
const MAX_PASSES = 8;

export interface ArmParts {
  /** +1 for his left arm, -1 for his right. */
  side: 1 | -1;
  upperArm: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
  /** Knuckles and fingertips. */
  fingers: THREE.Object3D[];
  /** Corners of what the hand holds, in the hand's frame. */
  held: THREE.Vector3[];
}

const _p = new THREE.Vector3();
const _wrist = new THREE.Vector3();
const _push = new THREE.Vector3();
const _best = new THREE.Vector3();
const _bestPoint = new THREE.Vector3();
const _shoulder = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _inverse = new THREE.Matrix4();

/** Faces of the armrest a point can leave by. */
const NONE = 0;
const TOP = 1;
const INNER = 2;
const OUTER = 3;
const FRONT = 4;

/**
 * Way out of the armrest for a ball of radius r at p, through the face it came in by (`last`), so a
 * resting arm never flips between two faces. Returns the face, or NONE when it isn't touching.
 */
function outOfArmrest(p: THREE.Vector3, r: number, side: number, last: number, out: THREE.Vector3): number {
  const x = p.x * side;
  const depth = [0, ARMREST.top + r - p.y, x - (ARMREST.inner - r), ARMREST.outer + r - x, ARMREST.front + r - p.z];
  if (p.z < ARMREST.back || depth.some((d, face) => face !== NONE && d <= 0)) return NONE;
  const face = last || depth.indexOf(Math.min(...depth.slice(1)));
  if (face === TOP) out.set(0, depth[TOP], 0);
  else if (face === FRONT) out.set(0, 0, depth[FRONT]);
  else out.set((face === INNER ? -depth[INNER] : depth[OUTER]) * side, 0, 0);
  return face;
}

function outOfEllipsoid(p: THREE.Vector3, r: number, bone: THREE.Object3D, [centre, half]: typeof HEAD, out: THREE.Vector3): boolean {
  _inverse.copy(bone.matrixWorld).invert();
  out.copy(p).applyMatrix4(_inverse).sub(centre);
  const depth = 1 - Math.hypot(out.x / (half.x + r), out.y / (half.y + r), out.z / (half.z + r));
  if (depth <= 0) return false;
  const reach = depth * out.length();
  out.set(out.x / half.x ** 2, out.y / half.y ** 2, out.z / half.z ** 2);
  out.transformDirection(bone.matrixWorld).multiplyScalar(reach);
  return true;
}

/** Swings the arm at the shoulder until its deepest point is clear. `faces` remembers each point's way out. */
export function clearArm(arm: ArmParts, faces: number[], head: THREE.Object3D, neck: THREE.Object3D) {
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    _best.set(0, 0, 0);
    let index = 0;
    const test = (r: number, isHand: boolean) => {
      const keep = () => {
        if (_push.lengthSq() <= _best.lengthSq()) return;
        _best.copy(_push);
        _bestPoint.copy(_p);
      };
      const face = outOfArmrest(_p, r, arm.side, faces[index] ?? NONE, _push);
      if (face !== NONE) keep();
      // Lifted clear within this frame still counts as resting on it
      if (face !== NONE || pass === 0) faces[index] = face;
      index++;
      if (isHand && outOfEllipsoid(_p, r, head, HEAD, _push)) keep();
      if (isHand && outOfEllipsoid(_p, r, neck, NECK, _push)) keep();
    };
    arm.hand.getWorldPosition(_wrist);
    for (const [t, r] of FOREARM) {
      arm.forearm.getWorldPosition(_p).lerp(_wrist, t);
      test(r, false);
    }
    for (const finger of arm.fingers) {
      finger.getWorldPosition(_p);
      test(FINGER_RADIUS, true);
    }
    for (const corner of arm.held) {
      _p.copy(corner).applyMatrix4(arm.hand.matrixWorld);
      test(0.004, true);
    }
    if (_best.lengthSq() < 1e-8) return;

    _bestPoint.sub(arm.upperArm.getWorldPosition(_shoulder));
    _axis.crossVectors(_bestPoint, _best);
    const lever = _axis.length();
    if (lever < 1e-6) return;
    _turn.setFromAxisAngle(_axis.divideScalar(lever), Math.min(0.3, lever / _bestPoint.lengthSq()));
    arm.upperArm.parent!.getWorldQuaternion(_parent);
    // The world turn, written in the parent's frame
    _turn.multiply(_parent).premultiply(_parent.invert());
    arm.upperArm.quaternion.premultiply(_turn);
    arm.upperArm.updateWorldMatrix(false, true);
  }
}

/**
 * Keeps an arm out of the armrest, and its hand (with what it holds) off his head, whatever pose he
 * comes from or goes to: it slides over things instead of through them. The way out is worked out
 * from the untouched pose and eased in on its own spring, so contact never makes the arm twitch.
 */
export class ArmContact {
  private readonly faces: number[] = [];
  private readonly posed = new THREE.Quaternion();
  private readonly offset = new THREE.Quaternion();
  private readonly target = new THREE.Quaternion();
  private readonly spring = new BoneSpring('contact');

  constructor(private readonly arm: ArmParts) {
    this.posed.copy(arm.upperArm.quaternion);
  }

  /** Puts the arm back in its untouched pose. Call before posing it. */
  release() {
    this.arm.upperArm.quaternion.copy(this.posed);
  }

  /** Call once the skeleton is posed and its world matrices are up to date. */
  resolve(head: THREE.Object3D, neck: THREE.Object3D, dt: number) {
    const { upperArm } = this.arm;
    this.posed.copy(upperArm.quaternion);
    clearArm(this.arm, this.faces, head, neck);
    this.target.copy(this.posed).invert().multiply(upperArm.quaternion);
    this.spring.update(this.offset, this.target, dt);
    upperArm.quaternion.copy(this.posed).multiply(this.offset);
    upperArm.updateWorldMatrix(false, true);
  }
}
