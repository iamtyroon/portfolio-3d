import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  evaluateCameraFlight,
  evaluateCurvedPath,
  computeCameraShake,
} from './cameraSystem.ts';
import {
  resolveFullPoseEuler,
  slerpQuatTuple,
  eulerToQuatTuple,
  computeHeadTrackingAngles,
  evaluateBlendedPoseQuaternions,
  deckTossState,
  computeIdleBreathingLayer,
  evaluatePeriodicIdleBehavior,
  getBoneKinematicTiming,
  easeOutSpringSnap,
} from './poseEngine.ts';
import { PHONE_H, PHONE_W, getPhoneApps, socialEmbedUrl, socialKind, socialUsername } from '../cards/phone/phoneHome.ts';
import { defaultPortfolioConfig } from '../config/portfolio.config.ts';
import { evaluateHotspotTimeline } from './hotspotRunner.ts';
import * as THREE from 'three';
import { BodyCollider } from '../scene/bodyCollider.ts';
import { DRONE_SECONDS, deckDroneGuide } from '../scene/deckDroneShot.ts';
import { ArmContact } from '../scene/armContact.ts';
import { pickThronePose, resolveSeatedPose, THRONE_POSES } from './thronePoses.ts';
import { createDeckThrowActing } from './deckThrow.ts';
import { restoreDraft, serializeDraft, usePortfolioStore } from './store.ts';
import {
  echoDistance,
  echoOpacity,
  echoPeel,
  FLOOR_Y,
  groundUnderHim,
  JOURNEY_LANDING,
  JOURNEY_READY,
  leaveSeat,
  THRONE_DEPTH,
  throneSink,
} from './journeyTimeline.ts';
import { journeyArrival, journeyOverview, journeyReturn } from '../scene/journeyCamera.ts';

test('Hotspot sequence starts pose blend at t=0.0s BEFORE camera launches at t=0.2s', () => {
  const timing = {
    poseDuration: 0.9,
    cameraDelay: 0.2,
    cameraDuration: 1.8,
    dofStartTime: 1.6,
    cardStartTime: 1.8,
    reverseDuration: 1.2,
    easing: 'expoInOut' as const,
  };

  // At t=0.1s: pose has visibly started (> 10%), while camera has NOT started yet (0%)
  const t01 = evaluateHotspotTimeline(0.1, timing, 'forward');
  assert.ok(t01.poseProgress > 0.1, 'Pose should visibly start before t=0.2s');
  assert.equal(t01.cameraProgress, 0, 'Camera must remain at 0 before cameraDelay (0.2s)');
  assert.ok(t01.clickedDotScale < 0.5, 'Clicked dot should be collapsing at t=0.1s');

  // At t=1.0s: pose is complete (1.0), camera is mid-flight, card is still 0
  const t10 = evaluateHotspotTimeline(1.0, timing, 'forward');
  assert.equal(t10.poseProgress, 1);
  assert.ok(t10.cameraProgress > 0.4 && t10.cameraProgress < 0.6);
  assert.equal(t10.cardProgress, 0);

  // At t=1.7s: DOF lock has started, card still waiting for 1.8s
  const t17 = evaluateHotspotTimeline(1.7, timing, 'forward');
  assert.ok(t17.dofProgress > 0.2);
  assert.equal(t17.lineProgress, 0);

  // At t=2.2s: full sequence is complete
  const t22 = evaluateHotspotTimeline(2.2, timing, 'forward');
  assert.equal(t22.cameraProgress, 1);
  assert.equal(t22.lineProgress, 1);
  assert.equal(t22.cardProgress, 1);
  assert.equal(t22.isComplete, true);
});

test('Reverse hotspot timeline retracts card quickly and completes at reverseDuration (1.2s)', () => {
  const timing = {
    poseDuration: 0.9,
    cameraDelay: 0.2,
    cameraDuration: 1.8,
    dofStartTime: 1.6,
    cardStartTime: 1.8,
    reverseDuration: 1.2,
    easing: 'expoInOut' as const,
  };

  const revEarly = evaluateHotspotTimeline(0.3, timing, 'reverse');
  assert.equal(revEarly.cardProgress, 0, 'Card should fade out within first 0.3s of reverse');
  assert.equal(revEarly.isComplete, false);

  const revDone = evaluateHotspotTimeline(1.25, timing, 'reverse');
  assert.equal(revDone.poseProgress, 1);
  assert.equal(revDone.cameraProgress, 1);
  assert.equal(revDone.otherDotsOpacity, 1);
  assert.equal(revDone.isComplete, true);
});

test('Catmull-Rom curved path passes through start, midpoint at t=0.5, and end', () => {
  const p0: [number, number, number] = [0, 0, 2];
  const pMid: [number, number, number] = [1, 1, 1.5];
  const p2: [number, number, number] = [0, 1, 0.5];

  const start = evaluateCurvedPath(p0, pMid, p2, 0);
  const mid = evaluateCurvedPath(p0, pMid, p2, 0.5);
  const end = evaluateCurvedPath(p0, pMid, p2, 1);

  assert.deepEqual(start, p0);
  assert.ok(Math.abs(mid[0] - pMid[0]) < 1e-6);
  assert.ok(Math.abs(mid[1] - pMid[1]) < 1e-6);
  assert.ok(Math.abs(mid[2] - pMid[2]) < 1e-6);
  assert.deepEqual(end, p2);
});

test('Camera flight introduces mid-move roll tilt and settles to 0 roll at endpoints', () => {
  const startShot = {
    position: [0, 0, 2] as [number, number, number],
    target: [0, 0.5, 0] as [number, number, number],
    fov: 40,
    rollDeg: 0,
    dofFocusDistance: 2,
    dofBokehScale: 1,
  };
  const endShot = {
    position: [-0.5, 1.2, 0.8] as [number, number, number],
    target: [0, 1.2, 0] as [number, number, number],
    fov: 30,
    rollDeg: -4.0,
    dofFocusDistance: 0.9,
    dofBokehScale: 3.5,
  };

  const f0 = evaluateCameraFlight(startShot, endShot, 0);
  const fMid = evaluateCameraFlight(startShot, endShot, 0.5);
  const f1 = evaluateCameraFlight(startShot, endShot, 1);

  assert.equal(f0.rollRad, 0);
  assert.ok(Math.abs(fMid.rollRad) > 0.04, 'Mid-flight roll tilt must be non-zero');
  assert.ok(Math.abs(f1.rollRad) < 1e-9, 'Roll tilt must settle back to 0 at destination');
  assert.equal(f1.fov, 30);
});

test('Pose engine merges delta bones over base pose and slerps quaternions smoothly', () => {
  const poses = {
    base: {
      spine1: [0.1, 0, 0] as [number, number, number],
      head: [0.2, -0.1, 0] as [number, number, number],
    },
    glasses: {
      head: [-0.15, 0.25, 0.08] as [number, number, number],
    },
  };

  const resolved = resolveFullPoseEuler(poses, 'glasses');
  assert.deepEqual(resolved.spine1, [0.1, 0, 0], 'Unchanged bones inherit from base pose');
  assert.deepEqual(resolved.head, [-0.15, 0.25, 0.08], 'Modified bones override base pose');

  const qA = eulerToQuatTuple(0, 0, 0);
  const qB = eulerToQuatTuple(0, Math.PI / 2, 0);
  const qHalf = slerpQuatTuple(qA, qB, 0.5);
  const norm = Math.hypot(...qHalf);
  assert.ok(Math.abs(norm - 1) < 1e-6, 'Slerped quaternion must remain unit length');

  const blended = evaluateBlendedPoseQuaternions(poses.base, resolved, 0.5, 1.2);
  assert.ok(blended.head.length === 4);
  assert.ok(blended.spine1.length === 4);
});

test('Kinematic chain stagger leads with head/neck before torso, arms, and fingers', () => {
  const headTiming = getBoneKinematicTiming('head');
  const spineTiming = getBoneKinematicTiming('spine1');
  const armTiming = getBoneKinematicTiming('upperArmR');
  const forearmTiming = getBoneKinematicTiming('forearmR');
  const fingerTiming = getBoneKinematicTiming('index1R');

  assert.equal(headTiming.group, 'lead');
  assert.equal(spineTiming.group, 'core');
  assert.equal(armTiming.group, 'proximal');
  assert.equal(forearmTiming.group, 'distal');
  assert.equal(fingerTiming.group, 'extremity');

  assert.ok(headTiming.delay < spineTiming.delay, 'Head must lead spine');
  assert.ok(spineTiming.delay < armTiming.delay, 'Spine must lead upper arm');
  assert.ok(armTiming.delay < forearmTiming.delay, 'Upper arm must lead forearm');
  assert.ok(forearmTiming.delay < fingerTiming.delay, 'Forearm must lead fingers');

  // Verify spring snap curve starts at 0, overshoots 1.0 slightly for comic snap, and ends at 1.0
  assert.equal(easeOutSpringSnap(0), 0);
  assert.ok(easeOutSpringSnap(0.85) > 1.0, 'Spring snap should slightly overshoot 1.0 near peak settle');
  assert.ok(Math.abs(easeOutSpringSnap(1) - 1) < 1e-6);
});

test('Head tracking clamps yaw and pitch within anatomical limits', () => {
  const track = computeHeadTrackingAngles([0, 1.2, 0], [10, 10, 0.5], 0.38, 0.26);
  assert.ok(Math.abs(track.yaw) <= 0.38001);
  assert.ok(Math.abs(track.pitch) <= 0.26001);
});

test('Periodic idle behaviors cycle through looking around, stretching, hand inspection, and neck roll', () => {
  const rest0 = evaluatePeriodicIdleBehavior(0.4, 'base');
  assert.equal(rest0.behaviorId, 'breathing_rest');
  assert.equal(rest0.intensity, 0);

  const slot0 = evaluatePeriodicIdleBehavior(3.2, 'base');
  assert.equal(slot0.behaviorId, 'curious_look_around');
  assert.ok(slot0.intensity > 0.7);
  assert.ok(Math.abs(slot0.boneOffsets.head[1]) > 0.1, 'Head should yaw during look-around');

  const slot1 = evaluatePeriodicIdleBehavior(7.5 + 3.5, 'base');
  assert.equal(slot1.behaviorId, 'shoulder_arm_stretch');
  assert.ok(slot1.intensity > 0.9);
  assert.ok(slot1.boneOffsets.upperArmR[0] > 0.2, 'Right arm should lift upward during stretch');

  const slot2 = evaluatePeriodicIdleBehavior(15.0 + 3.5, 'base');
  assert.equal(slot2.behaviorId, 'check_hand_and_wrist');
  assert.ok(slot2.intensity > 0.9);
  assert.ok(slot2.boneOffsets.forearmR[0] > 0.15, 'Forearm should lift during hand inspection');

  const slot3 = evaluatePeriodicIdleBehavior(22.5 + 2.2, 'base');
  assert.equal(slot3.behaviorId, 'neck_crack_and_groove');
  assert.ok(slot3.intensity > 0.5);
  assert.ok(Math.abs(slot3.boneOffsets.head[2]) > 0.05, 'Head should roll during neck crack');
});

test('Idle deck toss: rests, dips before release, flies, lands, loops', () => {
  assert.equal(deckTossState(1).air, null);
  assert.equal(deckTossState(1).lift, 0);
  assert.ok(deckTossState(3.7).lift < 0, 'hand dips before the toss');
  const mid = deckTossState(4.25);
  assert.ok(mid.air !== null && mid.air > 0.4 && mid.air < 0.6, 'deck mid-flight');
  assert.equal(deckTossState(4.8).air, null, 'landed');
  assert.deepEqual(deckTossState(4.25 + 5), mid, 'loops every 5s');
});

test('Editor drafts: content survives, but old poses and cameras never load over a new scene', () => {
  const edited = structuredClone(defaultPortfolioConfig);
  edited.projects[0].title = 'My real project';
  edited.poses.base.head = [1, 1, 1];
  const current = restoreDraft(serializeDraft(edited))!;
  assert.deepEqual(current.poses.base.head, [1, 1, 1], 'pose edits made on this scene are kept');
  const stale = restoreDraft(JSON.stringify(edited))!;
  assert.deepEqual(stale.poses, defaultPortfolioConfig.poses);
  assert.deepEqual(stale.hotspots, defaultPortfolioConfig.hotspots);
  assert.equal(stale.projects[0].title, 'My real project');
});

test('Hotspot 3 acting: starts in the lounge, ends holding the card, never jumps', () => {
  const base = resolveFullPoseEuler(defaultPortfolioConfig.poses, 'base');
  const hand = resolveFullPoseEuler(defaultPortfolioConfig.poses, 'hand');
  const acting = createDeckThrowActing(base, hand);
  const angle = (a: number[], b: number[]) =>
    2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
  for (const bone of ['spine2', 'head', 'upperArmR', 'forearmR', 'handR', 'forearmL']) {
    assert.ok(angle(acting(bone, 0)!, eulerToQuatTuple(...base[bone])) < 1e-3, bone);
    assert.ok(angle(acting(bone, 9)!, eulerToQuatTuple(...hand[bone])) < 1e-3, bone);
    for (let t = 0; t < 7; t += 1 / 60) {
      assert.ok(angle(acting(bone, t)!, acting(bone, t + 1 / 60)!) < 0.2, `${bone} jumps at ${t}`);
    }
  }
  assert.equal(acting('thighL', 3), null, 'legs stay on the throne');
});

test('Throne poses: random on every load, never the same twice in a row, all of them reachable', () => {
  const ids = Object.keys(THRONE_POSES);
  for (const last of [null, ...ids]) {
    const picked = new Set(Array.from({ length: 200 }, (_, i) => pickThronePose(last, i / 200)));
    assert.equal(picked.size, last ? ids.length - 1 : ids.length);
    assert.ok(!last || !picked.has(last as never));
  }
});

test('Throne poses: every one keeps the phone grip, still planted feet, and a smooth deck throw', () => {
  const { poses } = defaultPortfolioConfig;
  const angle = (a: number[], b: number[]) =>
    2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
  for (const [id, seat] of Object.entries(THRONE_POSES)) {
    const home = resolveSeatedPose(poses, 'base', seat);
    const hand = resolveSeatedPose(poses, 'hand', seat);
    assert.deepEqual(hand.thighR, home.thighR, `${id}: hotspots keep his legs as they were`);
    assert.deepEqual(home.index1L, poses.base.index1L, `${id}: phone grip`);
    if (!seat.legCrossed) assert.equal(computeIdleBreathingLayer(3, 'base', seat).footR, undefined, id);
    const acting = createDeckThrowActing(home, hand);
    for (const bone of ['spine2', 'head', 'upperArmR', 'forearmR', 'handR', 'upperArmL', 'forearmL', 'handL']) {
      for (let t = 0; t < 7; t += 1 / 60) {
        assert.ok(angle(acting(bone, t)!, acting(bone, t + 1 / 60)!) < 0.2, `${id}: ${bone} jumps at ${t}`);
      }
    }
  }
});

test('Arm contact: an arm posed through the armrest comes to rest on it, and stays there calmly', () => {
  const upperArm = new THREE.Object3D();
  const forearm = new THREE.Object3D();
  const hand = new THREE.Object3D();
  const body = new THREE.Group();
  const head = new THREE.Object3D();
  body.add(upperArm.add(forearm.add(hand)), head);
  upperArm.position.set(0.35, 0.8, -0.1);
  forearm.position.set(0, -0.12, 0.1);
  hand.position.set(0, -0.08, 0.25); // wrist at 0.60, below the 0.616 pad
  head.position.set(0, 1.5, 0);
  body.updateMatrixWorld(true);
  const contact = new ArmContact({ side: 1, upperArm, forearm, hand, fingers: [], held: [] });
  const wrist = new THREE.Vector3();
  let last = 0;
  for (let i = 0; i < 90; i++) {
    contact.release();
    body.updateMatrixWorld(true);
    contact.resolve(head, head, 1 / 60);
    const y = hand.getWorldPosition(wrist).y;
    if (i > 0) assert.ok(Math.abs(y - last) < 0.02, 'eases, never snaps');
    last = y;
  }
  assert.ok(last > 0.64, `wrist rests on the pad, got ${last}`);
  contact.release();
  assert.ok(upperArm.quaternion.angleTo(new THREE.Quaternion()) < 1e-6, 'the pose itself is untouched');
});

test('Hotspot 3 drone: from any start it laps the throne without cutting through it', () => {
  const { homeCamera, hotspots } = defaultPortfolioConfig;
  const end = hotspots.find((h) => h.id === 'hand')!.cameraShot;
  const anchors = {
    foot: new THREE.Vector3(0.23, -0.05, 0.58),
    shoe: new THREE.Vector3(0.26, 0.52, 0.58),
    palm: new THREE.Vector3(-0.35, 0.75, 0.33),
    chest: new THREE.Vector3(0, 0.8, 0),
  };
  for (let deg = -180; deg <= 180; deg += 30) {
    const a = (deg * Math.PI) / 180;
    const position: [number, number, number] = [Math.sin(a) * 3, 0.8, Math.cos(a) * 3];
    const start = { ...homeCamera, position };
    const at = (t: number) => deckDroneGuide(start, end, anchors, t);
    at(0).slice(0, 3).forEach((x, d) => assert.ok(Math.abs(x - position[d]) < 1e-6, 'no cut at the start'));
    let isBehind = false;
    for (let t = 0; t <= DRONE_SECONDS; t += 0.02) {
      const [x, y, z] = at(t);
      assert.ok(Math.hypot(x, z - 0.1) > 0.9, `too close from ${deg} deg at ${t}`);
      assert.ok(y > 0, 'above the launch pad');
      if (t > 1.8 && z < -1) isBehind = true;
    }
    assert.ok(isBehind, 'goes round the back');
  }
});

test('Body collider pushes a prop out of a limb capsule, ignoring a skipped group', () => {
  const body = new BodyCollider();
  body.update([['a', 'b', 0.05, 'handR']], (key, out) => {
    out.set(key === 'a' ? 0 : 1, 0, 0);
    return true;
  });
  const push = new THREE.Vector3();
  assert.ok(body.resolve([new THREE.Vector3(0.5, 0.01, 0)], 0.002, push));
  assert.ok(Math.abs(0.01 + push.y - 0.052) < 1e-6, 'resting on the surface plus the gap');
  const skipped = new THREE.Vector3();
  assert.equal(body.resolve([new THREE.Vector3(0.5, 0.01, 0)], 0.002, skipped, 'handR'), false);
});

test('Phone grip: idle motion never moves the fingers wrapped round it', () => {
  for (const pose of ['base', 'glasses', 'phone', 'hand']) {
    for (let t = 0; t < 40; t += 0.7) {
      const moving = Object.keys(computeIdleBreathingLayer(t, pose)).filter((bone) =>
        /^(index|middle|ring|pinky|thumb)\dL$/.test(bone)
      );
      assert.deepEqual(moving, [], pose);
    }
  }
});

test('Phone home screen: every social gets an app, icons stay on screen and never overlap', () => {
  const apps = getPhoneApps(defaultPortfolioConfig);
  for (const social of defaultPortfolioConfig.socials) {
    assert.ok(apps.some((a) => a.id === social.id), social.id);
  }
  apps.forEach(({ rect: a }, i) => {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= PHONE_W && a.y + a.h <= PHONE_H);
    for (const { rect: b } of apps.slice(i + 1)) {
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
    }
  });
});

test('Social apps show the live profile, never a stranger behind the placeholder handle', () => {
  assert.equal(socialUsername('https://www.tiktok.com/@some.name?lang=en'), 'some.name');
  assert.equal(socialUsername('https://github.com/your-handle'), null);
  assert.equal(socialEmbedUrl({ url: 'https://instagram.com/your-handle' }), null);
  assert.equal(socialEmbedUrl({ url: 'https://instagram.com/nasa/' }), 'https://www.instagram.com/nasa/embed/');
  assert.equal(socialEmbedUrl({ url: 'https://tiktok.com/@nasa' }), 'https://www.tiktok.com/embed/@nasa');
  assert.match(
    socialEmbedUrl({ url: 'https://youtube.com/@nasa', embed: 'UCLA_DiR1FfKNvjuUpBHmylQ' }) ?? '',
    /list=UULA_DiR1FfKNvjuUpBHmylQ$/
  );
  assert.match(socialEmbedUrl({ url: 'https://x.com/jack', embed: 'https://x.com/jack/status/20' }) ?? '', /id=20&/);
  assert.equal(socialEmbedUrl({ url: 'https://x.com/jack' }), null);
});

test('Social links open the right phone app', () => {
  assert.equal(socialKind('mailto:a@b.c'), 'mail');
  assert.equal(socialKind('https://x.com/me'), 'x');
  assert.equal(socialKind('https://twitter.com/me'), 'x');
  assert.equal(socialKind('https://www.youtube.com/@me'), 'youtube');
  assert.equal(socialKind('https://open.spotify.com/playlist/abc'), 'music');
  assert.equal(socialKind('https://netflix.com'), 'web');
});

const journeyMotion = JSON.parse(readFileSync('public/models/journey.json', 'utf8')) as {
  fps: number;
  landing: number;
  solid: { hips: number[]; travel: number[] };
};
/** His hips in the world at a story time, as JourneyStage.bodyAt reads them. */
const journeyBody = (story: number): THREE.Vector3 => {
  const { hips, travel } = journeyMotion.solid;
  const i = Math.min(travel.length - 1, Math.round(story * journeyMotion.fps));
  return new THREE.Vector3(hips[i * 3], hips[i * 3 + 2] + groundUnderHim(story), 0.3 - hips[i * 3 + 1] + travel[i]);
};

test('Journey: the clock matches the baked walk, and the throne is flush with the floor before he steps off it', () => {
  assert.equal(journeyMotion.landing, JOURNEY_LANDING);
  assert.equal(leaveSeat(0), 0, 'starts from the way he sits');
  assert.equal(throneSink(0), 0);
  assert.equal(throneSink(JOURNEY_LANDING), THRONE_DEPTH, 'gone before the last foot lands');
  assert.ok(leaveSeat(1.25) === 1 && throneSink(1.25) === 0, 'it only sinks once he is up');
  assert.equal(groundUnderHim(2), FLOOR_Y);
});

test('Journey: one figure per career entry, fading and evenly spaced, each leaving from his body', () => {
  for (const count of [1, 2, 4, 6, 12]) {
    const figures = Array.from({ length: count }, (_, i) => i);
    assert.equal(echoOpacity(0, count), 1);
    for (const i of figures.slice(1)) {
      assert.ok(echoOpacity(i, count) < echoOpacity(i - 1, count) && echoOpacity(i, count) > 0.1);
      assert.ok(echoDistance(i, count) - echoDistance(i - 1, count) > 0.4, 'far enough apart to be picked');
      assert.equal(echoPeel(i, count, JOURNEY_LANDING), 0, 'still inside him as the foot lands');
      assert.ok(echoPeel(i, count, JOURNEY_READY) === 1, 'standing still once it can be explored');
    }
  }
});

test('Journey camera: from any start one smooth arc that never cuts through him, ending behind him', () => {
  const { homeCamera, hotspots } = defaultPortfolioConfig;
  const overview = journeyOverview(hotspots.find((h) => h.id === 'shoes')!.cameraShot, 2.7);
  for (let deg = -180; deg <= 180; deg += 30) {
    const a = (deg * Math.PI) / 180;
    const start = { ...homeCamera, position: [Math.sin(a) * 3, 0.8, Math.cos(a) * 3] as [number, number, number] };
    const guide = journeyArrival(start, 0, overview, journeyBody);
    guide(0).slice(0, 3).forEach((x, d) => assert.ok(Math.abs(x - start.position[d]) < 1e-6, 'no cut at the start'));
    let last = guide(0);
    for (let t = 1 / 60; t <= JOURNEY_READY; t += 1 / 60) {
      const view = guide(t);
      const body = journeyBody(t);
      assert.ok(Math.hypot(view[0] - body.x, view[2] - body.z) > 1.8, `too close from ${deg} deg at ${t}`);
      assert.ok(view[1] > 0, 'above the floor');
      assert.ok(Math.hypot(...view.slice(0, 3).map((x, d) => x - last[d])) * 60 < 7, `rushes from ${deg} deg at ${t}`);
      last = view;
    }
    assert.ok(guide(JOURNEY_LANDING)[2] < journeyBody(JOURNEY_LANDING).z - 1, 'behind him when the foot lands');
  }
  const home = journeyReturn(overview, homeCamera, 2.3, 1);
  homeCamera.position.forEach((x, d) => assert.ok(Math.abs(home[d] - x) < 1e-6, 'comes back home'));
});

test('Journey: other sections wait until he sits again, and the focus stays on the line', () => {
  const state = usePortfolioStore.getState;
  state().selectHotspot('shoes');
  state().stepJourney(1);
  assert.equal(state().journeyFocus, null, 'nothing to explore during the way in');
  state().selectHotspot('hand');
  assert.equal(state().activeHotspot, 'shoes');
  state().setJourneyReady(true);
  for (let i = 0; i < 20; i++) state().stepJourney(1);
  assert.equal(state().journeyFocus, state().config.timeline.length - 1);
  state().returnHome();
  assert.deepEqual([state().transitionState, state().journeyFocus, state().journeyReady], ['reverse', null, false]);
});
