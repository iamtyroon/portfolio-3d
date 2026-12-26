import assert from 'node:assert/strict';
import test from 'node:test';
import type { HotspotId } from '../config/schema';
import { caughtHotspot, magnetPull, MAGNET_RADIUS, type MarkerPoint } from './hotspotMagnet';
import { FrameGovernor, pixelRatioFor, QUALITY, tierForGpu } from './quality';

const run = (governor: FrameGovernor, ms: number, seconds: number) => {
  for (let t = 0; t < seconds * 1000; t += ms) governor.sample(ms);
  return governor.tier;
};

test('Quality: a slow machine steps down to the bottom, a fast one stays put', () => {
  assert.equal(run(new FrameGovernor('high'), 16, 20), 'high');
  assert.equal(run(new FrameGovernor('high'), 120, 20), 'minimal');
  assert.equal(run(new FrameGovernor('high'), 45, 20), 'minimal');
});

test('Quality: hitches and hidden tabs do not count as slow', () => {
  const governor = new FrameGovernor('high');
  for (let i = 0; i < 600; i++) governor.sample(i % 10 === 0 ? 200 : 16);
  governor.sample(60_000);
  for (let i = 0; i < 40; i++) governor.sample(50);
  for (let i = 0; i < 200; i++) governor.sample(16);
  assert.equal(governor.tier, 'high');
});

test('Quality: the slower the GPU, the lower the tier', () => {
  assert.deepEqual([8, 30, 70, 400].map(tierForGpu), ['high', 'medium', 'low', 'minimal']);
});

test('Quality: a 4K screen draws no more pixels than a small one on the lowest tier', () => {
  const ratio = pixelRatioFor(QUALITY.minimal, 3840, 2160, 1);
  assert.ok(3840 * 2160 * ratio * ratio <= QUALITY.minimal.maxPixels + 1);
  assert.equal(pixelRatioFor(QUALITY.high, 1440, 900, 1), 1);
});

test('Magnet: catches the nearest hotspot in reach, and draws the cursor in without trapping it', () => {
  const points = new Map<HotspotId, MarkerPoint>([
    ['glasses', { x: 100, y: 100, visible: true }],
    ['phone', { x: 160, y: 100, visible: true }],
    ['hand', { x: 105, y: 100, visible: false }],
  ]);
  assert.equal(caughtHotspot(points, { x: 110, y: 100 }, null), 'glasses');
  assert.equal(caughtHotspot(points, { x: 150, y: 100 }, null), 'phone');
  assert.equal(caughtHotspot(points, { x: 132, y: 100 }, 'glasses'), 'glasses', 'keeps hold near the middle');
  assert.equal(caughtHotspot(points, { x: 160, y: 100 + MAGNET_RADIUS * 2 }, 'phone'), null);
  assert.equal(caughtHotspot(points, null, 'phone'), null);
  // Moving away always moves the drawn cursor away too, and it never passes the hotspot
  let last = -1;
  for (let d = 0; d <= MAGNET_RADIUS * 1.2; d += 4) {
    const drawn = d + magnetPull(points.get('glasses')!, { x: 100 + d, y: 100 }).x;
    assert.ok(drawn > last && drawn <= d);
    last = drawn;
  }
});
