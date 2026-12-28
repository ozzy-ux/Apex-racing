import test from 'node:test';
import assert from 'node:assert/strict';
import { getCircuitData, queryNearestTrack } from './trackMath.ts';
import { buildSafetyLayout, getBarrierOffsetAt } from './safetyMath.ts';
import { createInitialCarState, stepCarPhysics } from './carPhysics.ts';

const circuit = getCircuitData();
const safety = buildSafetyLayout(circuit);

test('test car spawns grounded on main straight asphalt facing forward', () => {
  const car = createInitialCarState(circuit);
  const nearest = queryNearestTrack(car.x, car.z, circuit);
  assert.ok(nearest.distance < 1.0, `car should spawn near centerline, got ${nearest.distance.toFixed(2)}m`);
  assert.ok(Math.abs(car.y - nearest.roadY) < 0.15, 'car height must sit flush with road surface');
  assert.equal(car.surface, 'asphalt');
  assert.equal(car.lap, 1);
});

test('test car accelerates smoothly and shifts gears under throttle', () => {
  let car = createInitialCarState(circuit);
  for (let i = 0; i < 180; i++) {
    car = stepCarPhysics(car, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60, circuit, safety);
  }
  assert.ok(car.speed > 35, `expected brisk acceleration > 35 m/s after 3s, got ${car.speed.toFixed(2)}`);
  assert.ok(car.gear >= 3, `expected gear >= 3, got ${car.gear}`);
  assert.ok(car.wheelSpin > 50, 'wheels should spin forward');
});

test('test car steers reliably and remains inside safety barriers when turning into walls', () => {
  let car = createInitialCarState(circuit);
  const n = circuit.samples.length;
  for (let i = 0; i < 360; i++) {
    car = stepCarPhysics(car, { throttle: 1, brake: 0, steer: 1, handbrake: false }, 1 / 60, circuit, safety);
    const nearest = queryNearestTrack(car.x, car.z, circuit);
    const side: -1 | 1 = nearest.signedOffset >= 0 ? 1 : -1;
    const maxLat = nearest.sample.halfWidth + getBarrierOffsetAt(nearest.index, side, n, safety.gravelTraps);
    assert.ok(
      Math.abs(nearest.signedOffset) <= maxLat + 0.5,
      `car escaped barrier at step ${i}: offset=${nearest.signedOffset.toFixed(2)} max=${maxLat.toFixed(2)}`
    );
    assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y) && Number.isFinite(car.z));
  }
});

test('test car slows down and stops cleanly under braking', () => {
  let car = createInitialCarState(circuit);
  for (let i = 0; i < 120; i++) {
    car = stepCarPhysics(car, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 1 / 60, circuit, safety);
  }
  const peak = car.speed;
  for (let i = 0; i < 30; i++) {
    car = stepCarPhysics(car, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, circuit, safety);
  }
  assert.ok(car.speed < peak * 0.65, `expected heavy braking deceleration from ${peak.toFixed(1)}, got ${car.speed.toFixed(1)}`);
  assert.equal(car.braking, true);
});
