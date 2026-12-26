import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { defaultPortfolioConfig } from '../config/portfolio.config.ts';
import { PortfolioConfigSchema, type CameraShot, type SkillNode } from '../config/schema.ts';
import { floorTransform, SkillFlight, THRONE_Z } from '../scene/skillCamera.ts';
import { slamJolt, slamRaise } from '../scene/skillActing.ts';
import { FLOOR_Y } from './journeyTimeline.ts';
import { flattenSkills, initiallyCollapsed, laidOutSkills, linkedProjects, rankSkills, usesSkill, withAncestors } from './skillData.ts';
import { constellation, inkStamp } from './skillInk.ts';
import { MAP_PX, nodeBoxes, radialLayout, ROOT_RADIUS, treeLayout, type SkillLayout } from './skillLayout.ts';
import { fitView, SKILL_MAP_HALF, SkillMap, zoomAbout } from './skillMap.ts';
import { restoreDraft, usePortfolioStore } from './store.ts';

/** Branches given as nested counts: [2, [3, 1]] is a pair of skills beside a group with a deeper one. */
type Shape = number | Shape[];
let made = 0;
const grow = (shape: Shape, label = 'Skill'): SkillNode[] =>
  Array.isArray(shape)
    ? shape.map((s) => ({ id: `n${made++}`, label: `${label} group`, children: grow(s, label) }))
    : Array.from({ length: shape }, () => ({ id: `n${made++}`, label: `${label} ${made}` }));

const SHAPES: Record<string, SkillNode[]> = {
  shipped: defaultPortfolioConfig.skills,
  empty: [],
  'one skill': grow(1),
  'one discipline': grow([5]),
  'flat list': grow(24),
  lopsided: grow([1, 14, 1]),
  'six levels': grow([[[[[[3]]]], 2], 3]),
  wide: grow([6, 6, 6, 6, 6, 6, 6, 6, 6, 6]),
  'large and mixed': grow([[4, [5, 3], 7], [2, 2, 2], 9, [[3, 3], 6], 1], 'A rather long name'),
};

const assertClear = ({ nodes }: SkillLayout, name: string) => {
  const boxes = nodes.map(nodeBoxes);
  for (let i = 0; i < nodes.length; i++) {
    const { x, y, size } = nodes[i];
    assert.ok([x, y, size].every(Number.isFinite), `${name}: ${nodes[i].id} is somewhere`);
    assert.ok(Math.hypot(x, y) - size > ROOT_RADIUS, `${name}: ${nodes[i].id} stays off the throne's platform`);
    for (let j = i + 1; j < nodes.length; j++) {
      const hits = boxes[i].some((a) => boxes[j].some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
      assert.ok(!hits, `${name}: ${nodes[i].node.label} and ${nodes[j].node.label} overlap`);
    }
  }
};

test('Skill layouts: any number of branches at any depth, and no hexagon or label overlaps another', () => {
  for (const [name, tree] of Object.entries(SHAPES)) {
    const skills = flattenSkills(tree);
    for (const layout of [radialLayout(skills), treeLayout(skills)]) {
      assert.equal(layout.nodes.length, skills.length, name);
      assert.equal(layout.edges.length, skills.length, name);
      assert.ok(layout.edges.every((e) => e.points.length > 1 && e.points.flat().every(Number.isFinite)), `${name}: every line can be drawn`);
      assertClear(layout, name);
    }
  }
});

test('Skill layouts: children are smaller than their group, lines start at the rim, bigger branches get more room', () => {
  const skills = flattenSkills(SHAPES.lopsided);
  const { nodes, edges } = radialLayout(skills);
  const at = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) {
    if (n.parentId) assert.ok(n.size < at.get(n.parentId)!.size);
    else {
      const [x, y] = edges.find((e) => e.id === n.id)!.points[0];
      assert.ok(Math.abs(Math.hypot(x, y) - ROOT_RADIUS) < 0.1);
    }
  }
  const [small, big] = nodes.filter((n) => n.depth === 1);
  const spread = (id: string) => {
    const angles = nodes.filter((n) => n.path.includes(id)).map((n) => Math.atan2(n.y, n.x) - Math.atan2(at.get(id)!.y, at.get(id)!.x));
    return Math.max(...angles.map((a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))));
  };
  assert.ok(spread(big.id) > spread(small.id) * 5);
});

test('Skill layouts: hand-cut, not evenly spaced, and the same on every visit', () => {
  const skills = flattenSkills(defaultPortfolioConfig.skills);
  for (const make of [radialLayout, treeLayout]) {
    assert.deepEqual(make(skills), make(skills));
    const disciplines = make(skills).nodes.filter((n) => n.depth === 1);
    const distances = disciplines.map((n) => make === radialLayout ? Math.hypot(n.x, n.y) : n.x);
    assert.ok(Math.max(...distances) - Math.min(...distances) > 25, 'branches differ in length');
  }
});

test('Skill layouts: a new skill reflows the graph by itself', () => {
  const before = radialLayout(flattenSkills(defaultPortfolioConfig.skills));
  const more = structuredClone(defaultPortfolioConfig.skills);
  more[2].children!.push({ id: 'unity', label: 'Unity' });
  const after = radialLayout(flattenSkills(more));
  assert.equal(after.nodes.length, before.nodes.length + 1);
  const git = (l: SkillLayout) => l.nodes.find((n) => n.id === 'git')!;
  assert.notEqual(git(after).x, git(before).x);
});

test('Skill data: one node per skill, however many projects share it, and only real projects are offered', () => {
  const skills = flattenSkills(defaultPortfolioConfig.skills);
  assert.equal(new Set(skills.map((s) => s.id)).size, skills.length);
  const projects = linkedProjects(defaultPortfolioConfig);
  assert.deepEqual(projects.map((p) => p.title), defaultPortfolioConfig.projects.map((p) => p.title));
  const known = new Set(defaultPortfolioConfig.projects.map((p) => p.id));
  for (const { node } of skills) for (const id of node.projects ?? []) assert.ok(known.has(id), `${node.label} names a missing project: ${id}`);

  const git = skills.find((s) => s.id === 'git')!;
  assert.ok(projects.every((p) => usesSkill(git, p.id)));
  const lit = withAncestors(skills.filter((s) => usesSkill(s, 'project-one')));
  assert.ok(lit.has('react') && lit.has('frontend') && lit.has('software-engineering') && !lit.has('godot'));

  const [first] = linkedProjects({ ...defaultPortfolioConfig, skills: [{ id: 'a', label: 'A', projects: ['project-two', 'gone'] }] });
  assert.equal(first.id, 'project-two', 'a project no skill names, or a skill names by mistake, is not offered');
});

test('Skill bars: ranked by rating, then use; unrated skills come last and are never given a score', () => {
  assert.ok(flattenSkills(defaultPortfolioConfig.skills).every((s) => s.node.proficiency === undefined), 'nothing is claimed for the owner');
  const tree = structuredClone(defaultPortfolioConfig.skills);
  const nodes = flattenSkills(tree);
  nodes.find((s) => s.id === 'godot')!.node.proficiency = 3;
  nodes.find((s) => s.id === 'react')!.node.proficiency = 5;
  const projects = linkedProjects(defaultPortfolioConfig);
  const ids = (options: Partial<Parameters<typeof rankSkills>[2]>) =>
    rankSkills(flattenSkills(tree), projects, { order: 'proficiency', discipline: null, project: null, ...options }).map((r) => r.skill.id);
  assert.deepEqual(ids({}).slice(0, 3), ['react', 'godot', 'git']);
  assert.equal(ids({ order: 'projects' })[0], 'git');
  assert.deepEqual(ids({ discipline: 'game-development' }), ['godot', 'roblox']);
  assert.deepEqual(ids({ project: 'project-three', order: 'name' }), ['blender', 'git', 'godot']);
  assert.ok(!ids({}).includes('frontend'), 'groups are not skills');
});

test('Old configs and drafts: the tech stack carries over, and a rating in words is never turned into a number', () => {
  const { skills: _skills, ...rest } = structuredClone(defaultPortfolioConfig);
  const chunk = { id: 'c1', name: 'Elixir', category: 'Backend', note: 'For chat servers.', proficiency: 'Daily driver', githubRepo: 'elixir-lang/elixir', arcOffset: [0, 0, 0] };
  const rock = { id: 'r1', label: 'Backend', subtitle: 'Servers', tintColor: '#fff', chunks: [chunk, { ...chunk, id: 'c2', name: 'Go', proficiency: 'Proficiency' }] };
  const parsed = PortfolioConfigSchema.parse({ ...rest, rocks: [rock] });
  const [elixir, go] = parsed.skills[0].children!;
  assert.deepEqual([elixir.label, elixir.usage, elixir.proficiencyNote, elixir.repo], ['Elixir', 'For chat servers.', 'Daily driver', 'elixir-lang/elixir']);
  assert.equal(elixir.proficiency, undefined);
  assert.equal(go.proficiencyNote, undefined, 'the placeholder is not a rating');

  assert.equal(restoreDraft(JSON.stringify({ ...rest, rocks: [rock] }))!.skills[0].label, 'Backend', 'an edited stack is kept');
  const shipped = { ...chunk, id: 'chunk_fe_2', name: 'React', note: 'How you use React in your work.', proficiency: 'Proficiency', githubRepo: 'facebook/react' };
  const untouched = restoreDraft(JSON.stringify({ ...rest, rocks: [{ ...rock, chunks: [shipped] }] }))!;
  assert.deepEqual(untouched.skills, defaultPortfolioConfig.skills, 'an unedited one becomes the new graph');
});

test('Skill config: links that could run code and repeated IDs are refused', () => {
  const withSkill = (node: SkillNode) => ({ ...defaultPortfolioConfig, skills: [...defaultPortfolioConfig.skills, node] });
  const evidence = (url: string) => withSkill({ id: 'new', label: 'New', evidence: [{ label: 'Demo', url }] });
  assert.ok(PortfolioConfigSchema.safeParse(evidence('https://example.com')).success);
  assert.ok(!PortfolioConfigSchema.safeParse(evidence('javascript:alert(1)')).success);
  assert.ok(!PortfolioConfigSchema.safeParse(withSkill({ id: 'react', label: 'React again' })).success);
});

const home = defaultPortfolioConfig.homeCamera;
const hotspot = defaultPortfolioConfig.hotspots.find((h) => h.id === 'rocks')!;
const shotAt = (position: CameraShot['position'], target = home.target): CameraShot => ({ ...home, position, target });
const DT = 1 / 60;

/** Flies until it arrives and returns every frame. */
function fly(flight: SkillFlight, isOpen: boolean, current: CameraShot, frames = 600, reducedMotion = false) {
  const map = { x: 0, y: 0, zoom: 0.9 };
  const shots = [];
  for (let i = 0; i < frames; i++) {
    const shot = flight.advance(DT, { leg: isOpen ? 'up' : 'home', current, landing: home, overhead: hotspot.cameraShot, map, height: 900, timing: hotspot.timing, reducedMotion });
    if (!shot) break;
    shots.push(shot);
    if (isOpen && flight.isReady) break;
  }
  return shots;
}

test('Skill camera: from any start one steady climb to straight above the throne, clear of it, and home again', () => {
  const starts = [home, shotAt([2.7, 0.5, 1.9]), shotAt([-3, 1.4, -1.2]), shotAt([0, 0.6, -3.2]), ...defaultPortfolioConfig.hotspots.map((h) => h.cameraShot)];
  for (const start of starts) {
    const flight = new SkillFlight();
    const up = fly(flight, true, start);
    const first = up[0].shot.position;
    assert.ok(Math.hypot(...first.map((v, i) => v - start.position[i])) < 0.02, 'leaves from where it is');
    for (let i = 1; i < up.length; i++) {
      const [a, b] = [up[i - 1].shot.position, up[i].shot.position];
      assert.ok(Math.hypot(...b.map((v, k) => v - a[k])) < 0.35, 'no jumps');
      assert.ok(b[1] > FLOOR_Y, 'never under the floor');
    }
    const { shot, elevation } = up.at(-1)!;
    assert.ok(Math.abs(elevation - Math.PI / 2) < 1e-9);
    assert.ok(Math.abs(shot.position[0]) < 1e-9 && Math.abs(shot.position[2] - THRONE_Z) < 1e-9);

    const down = fly(flight, false, home);
    assert.ok(Math.hypot(...down.at(-1)!.shot.position.map((v, i) => v - home.position[i])) < 1e-6, 'back at the home view');
    assert.ok(!flight.isActive);
  }
});

test('Skill camera: turning round halfway carries on from there, and reduced motion cuts', () => {
  const flight = new SkillFlight();
  const half = fly(flight, true, home, 90).at(-1)!.shot.position;
  const back = fly(flight, false, home, 1)[0].shot.position;
  assert.ok(Math.hypot(...back.map((v, i) => v - half[i])) < 0.02);
  assert.equal(flight.sinceHit, null, 'nothing bursts out on the way back');
  assert.equal(fly(new SkillFlight(), true, home, 600, true).length, 1);
});

test('Skill camera: his fist lands once, late enough to see the floor all round, and the way out can change its mind', () => {
  const flight = new SkillFlight();
  const map = { x: 0, y: 0, zoom: 0.9 };
  const step = (leg: 'up' | 'home' | 'projects', landing: CameraShot) =>
    flight.advance(DT, { leg, current: home, landing, overhead: hotspot.cameraShot, map, height: 900, timing: hotspot.timing, reducedMotion: false });
  let hits = 0;
  for (let i = 0; i < 400; i++) {
    const { elevation } = step('up', home)!;
    if (!flight.hasHit) continue;
    hits++;
    assert.ok(elevation > (78 * Math.PI) / 180, 'the throne hides none of the floor');
    assert.ok(!flight.isReady, 'while the camera still moves');
  }
  assert.equal(hits, 1);

  const cards = defaultPortfolioConfig.hotspots.find((h) => h.id === 'hand')!.cameraShot;
  let last = step('projects', cards)!.shot.position;
  for (let i = 0; i < 300; i++) {
    const shot = step(i < 60 ? 'projects' : 'home', i < 60 ? cards : home);
    if (!shot) break;
    const { position } = shot.shot;
    assert.ok(Math.hypot(...position.map((v, k) => v - last[k])) < 0.35, 'Escape on the way down does not jump');
    last = position;
  }
  assert.ok(Math.hypot(...last.map((v, i) => v - home.position[i])) < 1e-6);
});

test('Throne slam: the arm goes up, comes down fast and rests; the jolt only follows the hit', () => {
  assert.equal(slamRaise(-2), 0);
  assert.ok(slamRaise(-0.25) > 0.99);
  assert.ok(slamRaise(0) < 1e-6 && slamJolt(-0.01) === 0);
  assert.ok(slamJolt(0.07) > 0.6);
  assert.ok(slamRaise(1.5) < 1e-3 && slamJolt(1.5) < 1e-3);
  for (let t = -1; t < 1; t += 1 / 240) assert.ok(Math.abs(slamRaise(t + 1 / 240) - slamRaise(t)) < 0.09, 'no snapping');
});

test('Skill ink: the same on every visit, and a project ties a thread that never crosses him', () => {
  const skills = flattenSkills(defaultPortfolioConfig.skills);
  assert.deepEqual(inkStamp(40, 'react'), inkStamp(40, 'react'));
  assert.notEqual(inkStamp(40, 'react').shape, inkStamp(40, 'git').shape);
  const areas = new Set<string | null>();
  for (const { id } of defaultPortfolioConfig.projects) {
    const used = radialLayout(skills).nodes.filter((n) => !n.isGroup && usesSkill(n, id));
    const { threads, area } = constellation(used, false);
    assert.ok(threads.length >= used.length - 1);
    areas.add(area);
    for (const thread of threads)
      for (let i = 1; i < thread.length; i++)
        for (let t = 0; t <= 1; t += 0.02) {
          const [x, y] = [0, 1].map((k) => thread[i - 1][k] + (thread[i][k] - thread[i - 1][k]) * t);
          assert.ok(Math.hypot(x, y) > ROOT_RADIUS, `${id} stays off the platform`);
        }
  }
  assert.ok(areas.size >= 4, 'every project has its own shape');
  assert.deepEqual(constellation([], false), { threads: [], area: null });
});

test('Skill graph state: leaving for a project closes the graph once and remembers which card to open', () => {
  const state = usePortfolioStore.getState;
  usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
  state().selectHotspot('rocks');
  state().leaveForProject('project-three');
  assert.equal(state().skillExit, null, 'not before the graph is up');
  state().setSkillsPhase('ready');
  state().leaveForProject('nowhere');
  assert.equal(state().skillExit, null);
  state().activateSkill('godot');
  state().leaveForProject('project-three');
  assert.deepEqual([state().skillExit, state().skillsPhase, state().skillSelected], [2, 'hidden', null]);
  state().returnHome();
  assert.equal(state().skillExit, null, 'Escape forgets it');
  usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
});

test('Skill map: lies on the floor under the throne, whatever the lens does', () => {
  const [w, h] = [1440, 900];
  const camera = new THREE.PerspectiveCamera(20, w / h, 0.16, 60);
  camera.position.set(0, 11, THRONE_Z);
  camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
  camera.setViewOffset(w, h, 120, -40, w, h);
  camera.updateMatrixWorld();
  const [a, b, c, d, e, f] = floorTransform(camera, w, h, SKILL_MAP_HALF).match(/^matrix\((.*)\)$/)![1].split(',').map(Number);
  for (const [x, y] of [[0, 0], [300, -150], [-480, 420]]) {
    const world = new THREE.Vector3(x / MAP_PX, FLOOR_Y, THRONE_Z + y / MAP_PX).project(camera);
    const [u, v] = [x + SKILL_MAP_HALF, y + SKILL_MAP_HALF];
    assert.ok(Math.abs(a * u + c * v + e - (world.x * 0.5 + 0.5) * w) < 0.1);
    assert.ok(Math.abs(b * u + d * v + f - (0.5 - world.y * 0.5) * h) < 0.1);
  }
  camera.position.set(0, 8, 6);
  camera.lookAt(0, FLOOR_Y, THRONE_Z);
  camera.updateMatrixWorld();
  assert.match(floorTransform(camera, w, h, SKILL_MAP_HALF), /^matrix3d/, 'in perspective until it is overhead');
});

test('Skill map: a fitted branch fills the free space, and zooming holds the point under the pointer', () => {
  const screen = { width: 1000, height: 800 };
  const view = fitView({ left: 100, right: 300, top: -50, bottom: 50 }, screen, { left: 0, right: 400, top: 0, bottom: 0 }, 10);
  assert.ok(Math.abs((200 - view.x) * view.zoom + 200) < 1e-9, 'centred left of the panel');
  assert.ok((300 - 100) * view.zoom <= 600);

  const before = { x: 40, y: -20, zoom: 0.9 };
  const after = zoomAbout(before, 1.7, 220, -130);
  assert.ok(Math.abs(before.x + 220 / before.zoom - (after.x + 220 / after.zoom)) < 1e-9);
  assert.ok(zoomAbout(before, 1e9, 0, 0).zoom < 10 && zoomAbout(before, 1e-9, 0, 0).zoom > 0.01, 'never lost in the distance');

  const map = new SkillMap();
  map.travelTo(after);
  for (let i = 0; i < 240; i++) map.step(DT);
  assert.ok(Math.abs(map.now.x - after.x) < 0.1 && Math.abs(map.now.zoom - after.zoom) < 1e-3);
  map.limits = { left: -500, right: 500, top: -400, bottom: 400 };
  map.panBy(-99999, 99999);
  for (let i = 0; i < 240; i++) map.step(DT);
  assert.ok(Math.abs(map.now.x - 500) < 0.1 && Math.abs(map.now.y + 400) < 0.1, 'a wild drag stops at the edge of the graph');
});

test('Skill graph state: explore, step back one thing at a time, leave clean, every time', () => {
  const state = usePortfolioStore.getState;
  usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
  for (let visit = 0; visit < 3; visit++) {
    state().selectHotspot('rocks');
    state().activateSkill('react');
    assert.equal(state().skillSelected, null, 'nothing opens before the map is there');
    state().selectHotspot('hand');
    assert.equal(state().activeHotspot, 'rocks', 'other sections wait until the camera is back');

    state().setSkillsPhase('ready');
    state().activateSkill('software-engineering');
    assert.equal(state().skillFocus, 'software-engineering');
    assert.deepEqual(state().skillsCollapsed, [], 'the first click only looks closer');
    state().activateSkill('software-engineering');
    assert.deepEqual(state().skillsCollapsed, ['software-engineering'], 'the second folds it');
    state().activateSkill('react');
    assert.deepEqual([state().skillSelected, state().skillsCollapsed], ['react', []], 'a chosen skill is always in sight');
    state().setSkillProject('project-two');

    assert.ok(state().stepBackSkills());
    assert.deepEqual([state().skillSelected, state().skillFocus], [null, 'software-engineering']);
    assert.ok(state().stepBackSkills());
    state().setSkillsView('tree');
    assert.ok(state().stepBackSkills());
    assert.equal(state().skillsView, 'graph');
    assert.equal(state().stepBackSkills(), false, 'next stop is home');

    state().setSkillsView('bars');
    state().activateSkill('godot');
    state().returnHome();
    assert.deepEqual([state().skillsPhase, state().skillSelected, state().skillFocus, state().skillProject], ['hidden', null, null, null]);
    // What the scene does once the camera is home
    usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
  }
  state().selectHotspot('rocks');
  assert.equal(state().skillsView, 'graph', 'every visit starts at the graph');
  usePortfolioStore.setState({ activeHotspot: null, transitionState: 'idle' });
});

test('Skill graph: a very large tree starts with only its disciplines open', () => {
  assert.deepEqual(initiallyCollapsed(flattenSkills(defaultPortfolioConfig.skills)), []);
  const big = flattenSkills(grow([[9, 9, 9], [9, 9, 9], [9, 9, 9]]));
  const closed = initiallyCollapsed(big);
  assert.equal(closed.length, 9);
  assert.ok(big.filter((s) => closed.includes(s.id)).every((s) => s.depth === 2));
  const reach = (skills: typeof big) => Math.max(...radialLayout(skills).nodes.map((n) => Math.hypot(n.x, n.y)));
  assert.ok(reach(laidOutSkills(big, closed)) < 620, 'and stays compact enough to read');
  const shipped = flattenSkills(defaultPortfolioConfig.skills);
  assert.equal(laidOutSkills(shipped, ['tools']).length, shipped.length, 'folding a normal graph moves nothing');
});
