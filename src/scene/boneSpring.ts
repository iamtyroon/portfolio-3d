import * as THREE from 'three';

const MAX_STEP = 1 / 120;
const _error = new THREE.Quaternion();
const _turn = new THREE.Vector3();
const _step = new THREE.Quaternion();

/** Stiffness (rad/s) and damping ratio: the body is heavy, hands are light and loose. */
function tuning(bone: string): [omega: number, zeta: number] {
  if (bone === 'contact') return [22, 1];
  if (/^(thigh|shin|foot|toe|hips|root)/.test(bone)) return [13, 1];
  if (/^(spine|shoulder)/.test(bone)) return [12, 0.72];
  if (/^(neck|head)/.test(bone)) return [12, 0.8];
  if (/^(upperArm|forearm)/.test(bone)) return [16, 0.74];
  return [20, 0.72];
}

/** Damped spring that turns a bone toward its target pose, with follow-through. */
export class BoneSpring {
  private velocity = new THREE.Vector3();
  private readonly omega: number;
  private readonly zeta: number;

  constructor(bone: string) {
    [this.omega, this.zeta] = tuning(bone);
  }

  update(current: THREE.Quaternion, target: THREE.Quaternion, dt: number) {
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      // Remaining turn as an axis-angle vector in the bone's own frame, the short way round
      _error.copy(current).invert().multiply(target);
      const sign = _error.w < 0 ? -1 : 1;
      const sin = Math.hypot(_error.x, _error.y, _error.z);
      const scale = sin < 1e-6 ? 2 * sign : (sign * 2 * Math.atan2(sin, Math.abs(_error.w))) / sin;
      _turn.set(_error.x, _error.y, _error.z).multiplyScalar(scale);
      this.velocity
        .addScaledVector(_turn, this.omega * this.omega * h)
        .multiplyScalar(1 / (1 + 2 * this.zeta * this.omega * h));
      const speed = this.velocity.length();
      if (speed < 1e-7) continue;
      _step.setFromAxisAngle(_turn.copy(this.velocity).divideScalar(speed), speed * h);
      current.multiply(_step).normalize();
    }
  }
}
