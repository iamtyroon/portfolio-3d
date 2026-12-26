import * as THREE from 'three';

/** Armrests of the throne (tools/build_throne.py) with room for a hand round them: |x| from, |x| to, top. */
const REST = { inner: 0.29, outer: 0.415, top: 0.69, fade: 0.09 };

const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _end = new THREE.Vector3();
const _line = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _to = new THREE.Vector3();
const _goal = new THREE.Vector3();
const _swing = new THREE.Quaternion();
const _world = new THREE.Quaternion();
const _parent = new THREE.Quaternion();

/** Turns a bone so that what was along `from` (world) is along `to`. */
function swingBone(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  _swing.setFromUnitVectors(from.normalize(), to.normalize());
  setWorldTurn(bone, _swing.multiply(bone.getWorldQuaternion(_world)));
}

function setWorldTurn(bone: THREE.Object3D, world: THREE.Quaternion) {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(_parent).invert().multiply(world));
  bone.updateWorldMatrix(false, true);
}

/** Two-bone IK: puts the end of the limb at `goal`, bent the way it already is. */
function reach([upper, lower, end]: THREE.Object3D[], goal: THREE.Vector3) {
  upper.getWorldPosition(_hip);
  lower.getWorldPosition(_knee);
  end.getWorldPosition(_end);
  const a = _knee.distanceTo(_hip);
  const b = _end.distanceTo(_knee);
  _line.subVectors(goal, _hip);
  const length = Math.min(_line.length(), (a + b) * 0.998);
  _line.normalize();
  const along = (a * a - b * b + length * length) / (2 * length);
  _bend.subVectors(_knee, _hip);
  _bend.addScaledVector(_line, -_bend.dot(_line)).normalize();
  _to.copy(_line).multiplyScalar(along).addScaledVector(_bend, Math.sqrt(Math.max(0, a * a - along * along)));
  swingBone(upper, _knee.sub(_hip), _to);
  lower.getWorldPosition(_knee);
  end.getWorldPosition(_end);
  swingBone(lower, _end.sub(_knee), _to.copy(_hip).addScaledVector(_line, length).sub(_knee));
}

export interface Limb {
  kind: 'arm' | 'leg';
  /** Upper bone, lower bone, hand or foot. */
  bones: [THREE.Object3D, THREE.Object3D, THREE.Object3D];
}

/**
 * Takes hands and feet from one pose to another along a path through free space, where blending the
 * joints would drag a hand through the armrest or a crossed leg through the other one.
 */
export class LimbPath {
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly fromTurn = new THREE.Quaternion();
  private readonly toTurn = new THREE.Quaternion();

  constructor(private readonly limb: Limb) {}

  /** Call with the skeleton in the pose it leaves. */
  readFrom() {
    this.limb.bones[2].getWorldPosition(this.from);
    this.limb.bones[2].getWorldQuaternion(this.fromTurn);
  }

  /** Call with the skeleton in the pose it goes to. */
  readTo() {
    this.limb.bones[2].getWorldPosition(this.to);
    this.limb.bones[2].getWorldQuaternion(this.toTurn);
  }

  /** Call with the skeleton in the blended pose, `t` of the way there. */
  apply(t: number) {
    _goal.lerpVectors(this.from, this.to, t);
    const arc = Math.sin(Math.PI * t);
    if (this.limb.kind === 'arm') {
      const x = Math.abs(_goal.x);
      const { smoothstep } = THREE.MathUtils;
      const over = smoothstep(x, REST.inner - REST.fade, REST.inner) * (1 - smoothstep(x, REST.outer, REST.outer + REST.fade));
      _goal.y += Math.max(0, REST.top - _goal.y) * over;
    } else {
      // A foot that has to come down off the other knee swings out in front of it first
      const drop = Math.max(0, this.from.y - this.to.y);
      const slide = Math.hypot(this.from.x - this.to.x, this.from.z - this.to.z);
      _goal.y += arc * Math.min(0.08, slide * 0.4);
      _goal.z += arc * drop * 0.55;
    }
    reach(this.limb.bones, _goal);
    if (this.limb.kind === 'leg') setWorldTurn(this.limb.bones[2], _world.slerpQuaternions(this.fromTurn, this.toTurn, t).clone());
  }
}
