import * as THREE from 'three';

/** Seconds before the hit at which he starts to raise his arm, and at which it comes down. */
const RAISE = 0.8;
const DROP = 0.13;

/** Where his right arm points at the top of the swing, in the world: out to his side, fist up. */
const UPPER_UP = new THREE.Vector3(-0.8, 0.58, 0.16).normalize();
const FOREARM_UP = new THREE.Vector3(-0.12, 0.98, -0.16).normalize();
const SIDEWAYS = new THREE.Vector3(1, 0, 0);

const { smoothstep } = THREE.MathUtils;

/** 0 = his arm rests as he sits, 1 = raised. `time` is seconds from the hit, negative before it. */
export function slamRaise(time: number): number {
  if (time <= -RAISE) return 0;
  if (time < -DROP) return smoothstep(time, -RAISE, -DROP - 0.16);
  if (time < 0) return 1 - (1 + time / DROP) ** 2;
  // The fist bounces off once
  return 0.16 * Math.exp(-9 * time) * Math.abs(Math.sin(time * 13));
}

/** How hard the hit is going through his body: a jolt that dies in half a second. */
export const slamJolt = (time: number): number => (time < 0 ? 0 : Math.sin(Math.min(1, time / 0.07) * (Math.PI / 2)) * Math.exp(-6 * time));

export interface SlamBones {
  spine: THREE.Object3D;
  head: THREE.Object3D;
  upperArm: THREE.Object3D;
  forearm: THREE.Object3D;
  hand: THREE.Object3D;
}

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _none = new THREE.Quaternion();

/** Applies a turn given in the world to a bone. */
function turnInWorld(bone: THREE.Object3D, turn: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(_parent);
  _turn.copy(turn).multiply(_parent).premultiply(_parent.invert());
  bone.quaternion.premultiply(_turn);
  bone.updateWorldMatrix(false, true);
}

const _aim = new THREE.Quaternion();
/** Turns a bone so that the next joint lies in `direction` from it, by `amount`. */
function aim(bone: THREE.Object3D, next: THREE.Object3D, direction: THREE.Vector3, amount: number) {
  bone.getWorldPosition(_from);
  next.getWorldPosition(_to).sub(_from).normalize();
  turnInWorld(bone, _aim.setFromUnitVectors(_to, direction).slerp(_none, 1 - amount));
}

/** How far he leans over to a skill and turns his shoulders after it, in radians. */
const LEAN = 0.2;
const TWIST = 0.42;
const UPRIGHT = new THREE.Vector3(0, 1, 0);
const _axis = new THREE.Vector3();

/**
 * Hotspot 5: he raises his right fist and brings it down on the throne, and the skill graph bursts out
 * of the hit. Worked out in the world on top of the pose he sits in, so the arm always lands where it
 * rested, whichever pose that is. Afterwards he leans toward whatever skill the visitor is at: seen from
 * straight above, a turn of the head alone would not show.
 */
export class SkillActing {
  private readonly posed: [THREE.Object3D, THREE.Quaternion][];

  constructor(private readonly bones: SlamBones) {
    this.posed = [bones.spine, bones.head, bones.upperArm, bones.forearm].map((bone) => [bone, bone.quaternion.clone()]);
  }

  /** Puts the bones back in their untouched pose, for the springs that drive them. */
  release() {
    for (const [bone, quaternion] of this.posed) bone.quaternion.copy(quaternion);
  }

  /** Call once he is posed. `time` is seconds from the hit; `watch` is the way he looks, its length how much. */
  apply(time: number, watch: { x: number; z: number }) {
    for (const [bone, quaternion] of this.posed) quaternion.copy(bone.quaternion);
    const raise = slamRaise(time);
    const jolt = slamJolt(time);
    const interest = Math.hypot(watch.x, watch.z);
    if (raise < 1e-3 && jolt < 1e-3 && interest < 1e-3) return;
    const { spine, head, upperArm, forearm, hand } = this.bones;
    turnInWorld(spine, _aim.setFromAxisAngle(SIDEWAYS, -0.12 * raise + 0.2 * jolt));
    if (interest > 1e-3) {
      const turn = THREE.MathUtils.clamp(Math.atan2(watch.x, watch.z), -1.6, 1.6) / 1.6;
      turnInWorld(spine, _aim.setFromAxisAngle(UPRIGHT, turn * TWIST * interest));
      turnInWorld(spine, _aim.setFromAxisAngle(_axis.set(watch.z, 0, -watch.x).divideScalar(interest), LEAN * interest));
    }
    turnInWorld(head, _aim.setFromAxisAngle(SIDEWAYS, 0.24 * jolt));
    aim(upperArm, forearm, UPPER_UP, raise);
    aim(forearm, hand, FOREARM_UP, raise);
  }
}
