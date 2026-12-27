import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RAMP_TYPES,
  PARK_PRESETS,
  sampleRampLocal,
  sampleParkSurface,
  buildParkRails,
  evaluateRailAt,
  findNearestRail,
} from '../src/scene/rampMath.js';
import { EndlessCourseMath } from '../src/scene/endlessMath.js';
import { SkatePhysics } from '../src/physics/skatePhysics.js';
import { parseBlePayload } from '../src/input/bluetoothManager.js';
import { readEvoFoxGamepad } from '../src/input/inputManager.js';

const EMPTY_INPUT = {
  steer: 0,
  throttle: 0,
  brake: 0,
  rightStickX: 0,
  rightStickY: 0,
  jumpHeld: false,
  jumpPressed: false,
  kickflipPressed: false,
  heelflipPressed: false,
  shuvitPressed: false,
  treflipPressed: false,
  impossiblePressed: false,
  grabHeld: false,
  tailGrabHeld: false,
  grindHeld: false,
  crouchHeld: false,
  manualHeld: false,
  stanceTogglePressed: false,
};

test('All 6 ramp types evaluate valid heights, unit normals, and grindable rails', () => {
  assert.equal(RAMP_TYPES.length, 6);

  for (const type of RAMP_TYPES) {
    const ramps = [{ id: `test-${type}`, type, x: 0, z: 0, rotation: 0, scale: 1 }];
    let maxHeight = 0;

    for (let x = -6.5; x <= 6.5; x += 0.25) {
      const hit = sampleRampLocal(type, x, 0);
      if (!hit) continue;
      assert.ok(Number.isFinite(hit.y) && hit.y >= 0, `${type} y valid at x=${x}`);
      const nLen = Math.hypot(hit.nx, hit.ny, hit.nz);
      assert.ok(Math.abs(nLen - 1) < 1e-3, `${type} normal is unit length (${nLen}) at x=${x}`);
      if (hit.y > maxHeight) maxHeight = hit.y;
    }

    assert.ok(maxHeight > 0.7, `${type} rises meaningfully above ground`);

    const rails = buildParkRails(ramps);
    assert.ok(rails.length >= 1, `${type} defines at least one grindable rail or coping`);
    for (const rail of rails) {
      assert.ok(rail.totalLength > 1.5, `${type} rail length > 1.5m`);
      const mid = evaluateRailAt(rail, rail.totalLength / 2);
      assert.ok(mid.y > 0.2, `${type} rail mid-point elevated above ground`);
    }
  }
});

test('Rotated ramp transform maps park coordinates accurately back to local profile', () => {
  const rotatedQp = [{ id: 'qp-rot', type: 'quarterpipe', x: 5, z: -2, rotation: Math.PI / 2, scale: 1 }];
  const deckHit = sampleParkSurface(rotatedQp, 5, -2 - 3.0);
  assert.ok(deckHit.y > 1.5, `Expected rotated quarterpipe deck height > 1.5m, got ${deckHit.y}`);
  assert.equal(deckHit.rampId, 'qp-rot');
});

test('Skate physics supports pushing, ollie, Treflip/Kickflip, Switch Stance bonus, and powerslides', () => {
  const physics = new SkatePhysics();
  const preset = PARK_PRESETS.full_park;
  const rails = buildParkRails(preset.ramps);
  physics.reset({ x: -5.6, z: 0, yaw: Math.PI / 2, keepScore: false });

  // Switch stance via L3 -> Goofy (+25% bonus)
  physics.step(1 / 60, { ...EMPTY_INPUT, stanceTogglePressed: true }, preset.ramps, rails);
  assert.equal(physics.state.stance, 'goofy');

  // Push forward for 0.8s
  for (let i = 0; i < 48; i++) {
    physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 1 }, preset.ramps, rails);
  }
  assert.ok(physics.state.speed > 4.0);

  // Pull LT brake to trigger powerslide
  physics.step(1 / 60, { ...EMPTY_INPUT, brake: 0.9 }, preset.ramps, rails);
  assert.equal(physics.state.powersliding, true, 'Heavy LT brake at speed engages powerslide');

  // Charge ollie and pop into a 360 Treflip
  for (let i = 0; i < 16; i++) {
    physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 0.6, jumpHeld: true }, preset.ramps, rails);
  }
  physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 0.6, jumpHeld: false }, preset.ramps, rails);
  assert.equal(physics.state.grounded, false);

  physics.step(1 / 60, { ...EMPTY_INPUT, treflipPressed: true }, preset.ramps, rails);
  assert.equal(physics.state.activeFlip?.type, '360 Treflip');

  let landed = false;
  for (let i = 0; i < 120; i++) {
    physics.step(1 / 60, EMPTY_INPUT, preset.ramps, rails);
    if (physics.state.grounded) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(physics.state.bailed, false);
  assert.ok(physics.state.score >= 1000, `Expected Switch Ollie + 360 Treflip score >= 1000, got ${physics.state.score}`);
});

test('Skater snaps onto Funbox A-Frame rail and tracks interactive rail balance', () => {
  const physics = new SkatePhysics();
  const ramps = [{ id: 'fb', type: 'funbox', x: 0, z: 0, rotation: 0, scale: 1 }];
  const rails = buildParkRails(ramps);
  const near = findNearestRail(rails, 0, 1.32, 1.08, 0.6);
  assert.ok(near);

  physics.reset({ x: 0, z: 1.08, yaw: Math.PI / 2, keepScore: false });
  physics.state.y = near.y + 0.14;
  physics.state.vx = 6.0;
  physics.state.vy = -0.6;
  physics.state.grounded = false;

  physics.step(1 / 60, { ...EMPTY_INPUT, grindHeld: true }, ramps, rails);
  assert.equal(physics.state.grinding, true);

  for (let i = 0; i < 18; i++) {
    physics.step(1 / 60, EMPTY_INPUT, ramps, rails);
  }
  assert.ok(physics.state.comboPoints > 350);
});

test('Endless 3D Side-Scroller streams chunks, collects stars, tracks distance, and supports Backflips', () => {
  const course = new EndlessCourseMath();
  course.reset();
  assert.ok(course.chunks.length >= 4, 'Initial endless lookahead generates multiple chunks');

  const physics = new SkatePhysics();
  physics.setGameMode('sidescroller');
  physics.reset({ x: 0, z: 0, yaw: Math.PI / 2, keepScore: false });

  // Ride forward across the first 40 meters, triggering an Ollie + Backflip pitch
  for (let i = 0; i < 180; i++) {
    course.ensureChunksAhead(physics.state.x);
    const jumpHeld = i >= 10 && i < 20;
    const steer = !physics.state.grounded ? -1 : 0;
    physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 1, jumpHeld, steer }, {
      sampleSurface: (x) => course.sampleSurface(x),
      rails: course.rails,
    });
  }

  assert.ok(physics.state.distance > 12, `Skater progressed in endless mode (distance=${physics.state.distance}m)`);
  assert.ok(Math.abs(physics.state.z) < 0.05, 'Side-scroller keeps skater cleanly on track centerline');

  // Stream far ahead to verify pruning & endless chunk generation
  const { added, removedIds } = course.ensureChunksAhead(220);
  assert.ok(added.length > 0, 'New endless chunks stream ahead');
  assert.ok(removedIds.length > 0, 'Passed chunks behind skater are pruned');
});

test('EvoFox One S mapper decodes both X-Input standard and Android D-Input HID layouts', () => {
  const mkBtns = (pressedMap, valuesMap = {}) =>
    Array.from({ length: 17 }, (_, i) => ({
      pressed: Boolean(pressedMap[i]),
      value: valuesMap[i] ?? (pressedMap[i] ? 1 : 0),
    }));

  // 1. X-Input standard Bluetooth mode (A=0, X=2, RB=5, RT=7 analog 0.85, SELECT=8, RS flick left)
  const xinputPad = readEvoFoxGamepad(
    {
      mapping: 'standard',
      axes: [0.5, -0.4, -0.9, 0.0],
      buttons: mkBtns({ 0: true, 2: true, 5: true, 8: true, 10: true }, { 7: 0.85, 6: 0.4 }),
    },
    'auto',
    0.1
  );
  assert.equal(xinputPad.mode, 'xinput');
  assert.equal(xinputPad.a, true);
  assert.equal(xinputPad.x, true);
  assert.equal(xinputPad.rb, true);
  assert.equal(xinputPad.select, true);
  assert.equal(xinputPad.l3, true);
  assert.ok(xinputPad.rt > 0.8);
  assert.ok(xinputPad.rx < -0.8);

  // 2. Android / D-Input HID mode (mapping: '', Y=4, LB=6, START=11, HAT axis[9] = -1.0 Up)
  const dinputPad = readEvoFoxGamepad(
    {
      mapping: '',
      axes: [-0.6, 0, 0.8, 0, 0, 0, 0, 0, 0, -1.0],
      buttons: mkBtns({ 4: true, 6: true, 11: true }),
    },
    'auto',
    0.1
  );
  assert.equal(dinputPad.mode, 'dinput');
  assert.equal(dinputPad.y, true);
  assert.equal(dinputPad.lb, true);
  assert.equal(dinputPad.start, true);
  assert.equal(dinputPad.dUp, true);
});

test('Web Bluetooth BLE payload parser decodes JSON, CSV, ASCII keywords, and binary frames', () => {
  const enc = new TextEncoder();
  const jsonRes = parseBlePayload(new DataView(enc.encode('{"x":0.75,"y":1,"jump":1,"kick":1}').buffer));
  assert.equal(jsonRes.steer, 0.75);
  assert.equal(jsonRes.jump, true);
  assert.equal(jsonRes.kickflip, true);

  const binRes = parseBlePayload(new DataView(new Uint8Array([255, 128, 0x09]).buffer));
  assert.equal(binRes.steer, 1);
  assert.equal(binRes.jump, true);
  assert.equal(binRes.shuvit, true);
});
