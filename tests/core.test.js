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
import { SkatePhysics } from '../src/physics/skatePhysics.js';
import { parseBlePayload } from '../src/input/bluetoothManager.js';

const EMPTY_INPUT = {
  steer: 0,
  throttle: 0,
  jumpHeld: false,
  jumpPressed: false,
  kickflipPressed: false,
  heelflipPressed: false,
  shuvitPressed: false,
  grabHeld: false,
  grindHeld: false,
  crouchHeld: false,
  manualHeld: false,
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

    assert.ok(maxHeight > 0.7, `${type} rises meaningfully above ground (maxH=${maxHeight.toFixed(2)})`);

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
  // Rotating +X by +90 deg around Y sends local +X to park -Z!
  const deckHit = sampleParkSurface(rotatedQp, 5, -2 - 3.0);
  assert.ok(deckHit.y > 1.5, `Expected rotated quarterpipe deck height > 1.5m, got ${deckHit.y}`);
  assert.equal(deckHit.rampId, 'qp-rot');
});

test('Skate physics supports pushing, charging ollie, landing Kickflip combo, and scoring', () => {
  const physics = new SkatePhysics();
  const preset = PARK_PRESETS.full_park;
  const rails = buildParkRails(preset.ramps);
  physics.reset({ x: -5.6, z: 0, yaw: Math.PI / 2, keepScore: false });

  // Push forward for 0.8s
  for (let i = 0; i < 48; i++) {
    physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 1 }, preset.ramps, rails);
  }
  assert.ok(physics.state.speed > 4.0, `Expected forward speed > 4 m/s, got ${physics.state.speed}`);

  // Charge ollie for 0.25s then pop
  for (let i = 0; i < 15; i++) {
    physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 0.5, jumpHeld: true }, preset.ramps, rails);
  }
  assert.ok(physics.state.ollieCharge > 0.5, 'Ollie charge accumulates while holding jump');

  physics.step(1 / 60, { ...EMPTY_INPUT, throttle: 0.5, jumpHeld: false }, preset.ramps, rails);
  assert.equal(physics.state.grounded, false, 'Skater pops airborne on jump release');

  // Trigger Kickflip mid-air
  physics.step(1 / 60, { ...EMPTY_INPUT, kickflipPressed: true }, preset.ramps, rails);
  assert.equal(physics.state.activeFlip?.type, 'Kickflip');

  // Simulate flight until landing
  let landed = false;
  for (let i = 0; i < 120; i++) {
    physics.step(1 / 60, EMPTY_INPUT, preset.ramps, rails);
    if (physics.state.grounded) {
      landed = true;
      break;
    }
  }

  assert.equal(landed, true, 'Skater returns cleanly to surface');
  assert.equal(physics.state.bailed, false, 'Full Kickflip completes before touchdown');
  assert.ok(physics.state.score >= 500, `Expected banked Ollie+Kickflip score >= 500, got ${physics.state.score}`);
});

test('Skater snaps onto Funbox A-Frame rail and accumulates grind combo points', () => {
  const physics = new SkatePhysics();
  const ramps = [{ id: 'fb', type: 'funbox', x: 0, z: 0, rotation: 0, scale: 1 }];
  const rails = buildParkRails(ramps);

  // Position skater right above center of A-Frame rail (lx=0, y=1.20, lz=1.08) descending gently
  const near = findNearestRail(rails, 0, 1.32, 1.08, 0.6);
  assert.ok(near, 'Found nearest A-Frame rail');

  physics.reset({ x: 0, z: 1.08, yaw: Math.PI / 2, keepScore: false });
  physics.state.y = near.y + 0.14;
  physics.state.vx = 6.0;
  physics.state.vy = -0.6;
  physics.state.grounded = false;

  physics.step(1 / 60, { ...EMPTY_INPUT, grindHeld: true }, ramps, rails);
  assert.equal(physics.state.grinding, true, 'Skater snaps into grind on rail');

  // Slide along rail for 0.3s
  for (let i = 0; i < 18; i++) {
    physics.step(1 / 60, EMPTY_INPUT, ramps, rails);
  }
  assert.ok(physics.state.comboPoints > 300, 'Grinding steadily builds combo points');
});

test('Web Bluetooth BLE payload parser decodes JSON, CSV, ASCII keywords, and binary frames', () => {
  const enc = new TextEncoder();

  // 1. JSON payload
  const jsonBytes = enc.encode('{"x":0.75,"y":1,"jump":1,"kick":1}');
  const jsonRes = parseBlePayload(new DataView(jsonBytes.buffer));
  assert.equal(jsonRes.steer, 0.75);
  assert.equal(jsonRes.throttle, 1);
  assert.equal(jsonRes.jump, true);
  assert.equal(jsonRes.kickflip, true);
  assert.equal(jsonRes.shuvit, false);

  // 2. CSV payload
  const csvBytes = enc.encode('-0.5,0.8,0,0,1,0,1');
  const csvRes = parseBlePayload(new DataView(csvBytes.buffer));
  assert.equal(csvRes.steer, -0.5);
  assert.equal(csvRes.throttle, 0.8);
  assert.equal(csvRes.heelflip, true);
  assert.equal(csvRes.grab, true);

  // 3. ASCII command
  const cmdBytes = enc.encode('KICKFLIP');
  const cmdRes = parseBlePayload(new DataView(cmdBytes.buffer));
  assert.equal(cmdRes.kickflip, true);

  // 4. Compact 3-byte binary joystick frame: steer=+1 (255), throttle=0 (128), jump+shuvit (0x01 | 0x08)
  const bin = new Uint8Array([255, 128, 0x09]);
  const binRes = parseBlePayload(new DataView(bin.buffer));
  assert.equal(binRes.steer, 1);
  assert.equal(binRes.throttle, 0);
  assert.equal(binRes.jump, true);
  assert.equal(binRes.shuvit, true);
  assert.equal(binRes.kickflip, false);
});
