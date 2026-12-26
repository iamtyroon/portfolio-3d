import type { CameraShot, Vec3 } from '../config/schema.ts';

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Smooth C2-continuous Quintic Hermite ease-in-out (0 velocity & 0 acceleration at both t=0 and t=1)
 * for silky ease-in and ease-out without abrupt starts.
 */
export function easeInOutQuint(x: number): number {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Dramatic cinema-drone ease-in / ease-out:
 * Deliberate slow-in wind-up (0..25%), exhilarating mid-flight sweep (25..70%),
 * and a long, feathery ease-out landing (70..100%).
 */
export function easeInOutExpo(x: number): number {
  const t = clamp01(x);
  if (t === 0) return 0;
  if (t === 1) return 1;
  const expo =
    t < 0.5
      ? Math.pow(2, 18 * t - 9) / 2
      : (2 - Math.pow(2, -18 * t + 9)) / 2;
  const quint = easeInOutQuint(t);
  return quint * 0.35 + expo * 0.65;
}

export function easeInOutCubic(x: number): number {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeOutQuart(x: number): number {
  const t = clamp01(x);
  const easeInRamp = clamp01(t / 0.15);
  const smoothStart = easeInRamp * easeInRamp * (3 - 2 * easeInRamp);
  const quart = 1 - Math.pow(1 - t, 4);
  return quart * smoothStart;
}

/**
 * Smooth ease-in then long gliding ease-out for the top-down opening camera descent.
 */
export function easeOutFastSlow(x: number): number {
  const t = clamp01(x);
  if (t === 0) return 0;
  if (t === 1) return 1;
  const entry = t < 0.22 ? Math.pow(t / 0.22, 2.1) * 0.22 : t;
  const normalized = clamp01(entry);
  return 1 - Math.pow(1 - normalized, 3.1);
}

export function applyEasing(
  t: number,
  mode: 'expoInOut' | 'cubicInOut' | 'quartOut' = 'expoInOut'
): number {
  if (mode === 'cubicInOut') return easeInOutCubic(t);
  if (mode === 'quartOut') return easeOutQuart(t);
  return easeInOutExpo(t);
}

/**
 * Evaluates a 3-point Catmull-Rom / quadratic-converted cubic spline from p0 -> p1 (mid control) -> p2.
 * Guarantees exact pass-through of p0 at t=0, p1 at t=0.5, and p2 at t=1.
 */
export function evaluateCurvedPath(p0: Vec3, pMid: Vec3, p2: Vec3, rawT: number): Vec3 {
  const t = clamp01(rawT);
  const cx = 2 * pMid[0] - 0.5 * (p0[0] + p2[0]);
  const cy = 2 * pMid[1] - 0.5 * (p0[1] + p2[1]);
  const cz = 2 * pMid[2] - 0.5 * (p0[2] + p2[2]);

  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * cx + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * cy + t * t * p2[1],
    u * u * p0[2] + 2 * u * t * cz + t * t * p2[2],
  ];
}

export function computeDefaultMidControlPoint(startPos: Vec3, endPos: Vec3, explicitControl?: Vec3): Vec3 {
  const dx = endPos[0] - startPos[0];
  const dy = endPos[1] - startPos[1];
  const dz = endPos[2] - startPos[2];
  const dist3d = Math.hypot(dx, dy, dz);

  const avgX = (startPos[0] + endPos[0]) * 0.5;
  const avgY = (startPos[1] + endPos[1]) * 0.5;
  const avgZ = (startPos[2] + endPos[2]) * 0.5;

  // Detect if the camera is sweeping from front of the mannequin to behind the mannequin (or back)
  // so it orbits wide around the shoulder instead of passing through the character's head/torso!
  const crossesBehindCharacter = startPos[2] < 0.25 || endPos[2] < 0.25;
  if (crossesBehindCharacter) {
    const sideSign = (startPos[0] + endPos[0]) >= 0 ? 1 : -1;
    const orbitSideX = sideSign * Math.max(1.28, Math.abs(avgX) + 1.05);
    const orbitHighY = Math.max(startPos[1], endPos[1]) + 0.24;
    const orbitMidZ = avgZ + 0.22;
    if (explicitControl) {
      return [
        explicitControl[0] * 0.75 + orbitSideX * 0.25,
        explicitControl[1] * 0.75 + orbitHighY * 0.25,
        explicitControl[2] * 0.75 + orbitMidZ * 0.25,
      ];
    }
    return [orbitSideX, orbitHighY, orbitMidZ];
  }

  const lateralSwing =
    Math.abs(dx) > 0.2
      ? Math.sign(dx) * Math.min(0.55, Math.abs(dx) * 0.42 + 0.14)
      : (dz >= 0 ? 1 : -1) * Math.min(0.42, dist3d * 0.22);
  const dronePullbackZ =
    Math.max(avgZ, Math.max(startPos[2], endPos[2]) * 0.78) + Math.min(0.62, dist3d * 0.28);
  const droneLiftY = avgY + Math.min(0.34, dist3d * 0.18);

  if (explicitControl) {
    return [
      explicitControl[0] * 0.72 + (avgX + lateralSwing) * 0.28,
      explicitControl[1] * 0.72 + droneLiftY * 0.28,
      Math.max(dronePullbackZ * 0.85, explicitControl[2] * 0.72 + avgZ * 0.28),
    ];
  }

  return [
    avgX + lateralSwing,
    droneLiftY,
    dronePullbackZ,
  ];
}

export interface EvaluatedCameraState {
  position: Vec3;
  target: Vec3;
  fov: number;
  rollRad: number;
  dofFocusDistance: number;
  dofBokehScale: number;
}

export function evaluateCameraFlight(
  startShot: CameraShot,
  endShot: CameraShot,
  rawProgress: number,
  easingMode: 'expoInOut' | 'cubicInOut' | 'quartOut' = 'expoInOut',
  reducedMotion = false
): EvaluatedCameraState {
  const t = clamp01(rawProgress);
  if (reducedMotion) {
    const snap = t >= 0.5 ? endShot : startShot;
    return {
      position: [...snap.position],
      target: [...snap.target],
      fov: snap.fov,
      rollRad: 0,
      dofFocusDistance: snap.dofFocusDistance,
      dofBokehScale: snap.dofBokehScale,
    };
  }

  const easedPos = applyEasing(t, easingMode);
  // Look-at target leads the drone pan so the camera turns toward the subject as it sweeps in
  const easedTarget = easeInOutCubic(clamp01(t * 1.08));

  const midControl = computeDefaultMidControlPoint(
    startShot.position,
    endShot.position,
    endShot.controlOffset
  );

  const position = evaluateCurvedPath(startShot.position, midControl, endShot.position, easedPos);
  const target: Vec3 = [
    startShot.target[0] + (endShot.target[0] - startShot.target[0]) * easedTarget,
    startShot.target[1] + (endShot.target[1] - startShot.target[1]) * easedTarget,
    startShot.target[2] + (endShot.target[2] - startShot.target[2]) * easedTarget,
  ];

  // Dramatic cinema-drone FOV dolly-zoom surge mid-flight (0 at t=0 and t=1)
  const fovKick = Math.sin(Math.PI * easedPos) * 4.2;
  const fov = startShot.fov + (endShot.fov - startShot.fov) * easedPos + fovKick;

  // Dynamic drone horizon banking roll mid-move that peaks at t=0.5 and settles cleanly to 0 at endpoints
  const rollBell = Math.sin(Math.PI * easedPos);
  const panDx = endShot.position[0] - startShot.position[0];
  const droneBankDeg = Math.max(-5.5, Math.min(5.5, panDx * 3.4));
  const baseRoll =
    endShot.rollDeg && Math.abs(endShot.rollDeg) > 0.1
      ? endShot.rollDeg
      : droneBankDeg || 3.8;
  const rollDeg = baseRoll * rollBell;
  const rawRollRad = (rollDeg * Math.PI) / 180;
  const rollRad = Math.abs(rawRollRad) < 1e-12 ? 0 : rawRollRad;

  const dofFocusDistance =
    startShot.dofFocusDistance + (endShot.dofFocusDistance - startShot.dofFocusDistance) * easedPos;
  const dofBokehScale =
    startShot.dofBokehScale + (endShot.dofBokehScale - startShot.dofBokehScale) * easedPos;

  return {
    position,
    target,
    fov,
    rollRad,
    dofFocusDistance,
    dofBokehScale,
  };
}

/**
 * Computes a slow, continuous 360-degree turntable camera orbit around the character
 * after the top-down opening descent completes.
 */
export function evaluateSlowTurntableOrbit(
  homeShot: CameraShot,
  orbitAngleRad: number,
  elapsedTime: number
): CameraShot {
  const dx = homeShot.position[0] - homeShot.target[0];
  const dz = homeShot.position[2] - homeShot.target[2];
  const baseRadius = Math.hypot(dx, dz) || 2.85;
  const baseTheta = Math.atan2(dx, dz);

  const theta = baseTheta + orbitAngleRad;
  // Gentle vertical wave as the camera orbits 360° around the mannequin
  const verticalBreath = Math.sin(orbitAngleRad * 2.0 + elapsedTime * 0.35) * 0.14;
  const radiusBreath = Math.cos(orbitAngleRad) * 0.08;
  const r = baseRadius + radiusBreath;

  return {
    ...homeShot,
    position: [
      homeShot.target[0] + Math.sin(theta) * r,
      homeShot.position[1] + verticalBreath + 0.12 * (1 - Math.cos(orbitAngleRad)),
      homeShot.target[2] + Math.cos(theta) * r,
    ],
    target: [
      homeShot.target[0],
      homeShot.target[1] + Math.sin(elapsedTime * 0.6) * 0.025,
      homeShot.target[2],
    ],
  };
}

/**
 * Decaying trauma-based camera impulse for dramatic moments.
 */
export function computeCameraShake(trauma: number, elapsedTime: number): { offset: Vec3; rollOffset: number } {
  const clamped = clamp01(trauma);
  const shake = clamped * clamped;
  if (shake <= 0.0001) {
    return { offset: [0, 0, 0], rollOffset: 0 };
  }
  const ox = Math.sin(elapsedTime * 38.0) * 0.018 * shake;
  const oy = Math.cos(elapsedTime * 49.0) * 0.016 * shake;
  const oz = Math.sin(elapsedTime * 31.0) * 0.012 * shake;
  const rollOffset = Math.sin(elapsedTime * 42.0) * 0.014 * shake;
  return { offset: [ox, oy, oz], rollOffset };
}
