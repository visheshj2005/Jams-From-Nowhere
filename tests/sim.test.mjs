// Run with: node --test
// Checks that the model really shows the effects the explorable talks about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Road, HUMAN, makePlatoon, sweepFlow } from '../js/sim.js';

function jammedAfter(setup, seconds = 300) {
  const road = new Road({ n: 22, params: HUMAN, seed: 3 });
  setup?.(road);
  road.tapBrakes(0);
  road.advance(seconds);
  return road.stopsPerMinute > 0;
}

test('22 human drivers on a 230 m ring jam after one brake tap', () => {
  assert.equal(jammedAfter(), true);
});

test('a jam forms with no brake tap at all, just wobble', () => {
  const road = new Road({ n: 22, params: HUMAN, seed: 3 });
  road.advance(150);
  assert.ok(road.stopsPerMinute > 0);
});

test('fewer cars stay smooth', () => {
  const road = new Road({ n: 12, params: HUMAN, seed: 3 });
  road.tapBrakes(0);
  road.advance(300);
  assert.equal(road.stopsPerMinute, 0);
});

test('a 2-second gap stays smooth', () => {
  const road = new Road({ n: 22, params: { ...HUMAN, T: 2 }, seed: 3 });
  road.tapBrakes(0);
  road.advance(300);
  assert.equal(road.stopsPerMinute, 0);
});

test('one calm driver dissolves the jam', () => {
  assert.equal(jammedAfter(r => { r.cars[0].kind = 'calm'; }), false);
});

test('a reader driving at the average speed dissolves the jam', () => {
  const road = new Road({ n: 22, params: HUMAN, seed: 3 });
  road.tapBrakes(0);
  road.advance(90);
  road.cars[0].kind = 'you';
  road.userSpeed = 8 / 3.6;
  road.advance(180);
  assert.equal(road.stopsPerMinute, 0);
});

test('cars never overlap', () => {
  const road = new Road({ n: 34, params: { ...HUMAN, noise: 0.6 }, seed: 9 });
  for (let i = 0; i < 4000; i++) {
    road.step();
    for (let j = 0; j < road.cars.length; j++) assert.ok(road.gap(j) >= 0.49, `gap ${road.gap(j)}`);
  }
});

test('changing the car count keeps the ring sorted', () => {
  const road = new Road({ n: 22, params: HUMAN });
  road.setCount(30);
  road.setCount(9);
  assert.equal(road.cars.length, 9);
  road.cars.forEach((c, i) => i && assert.ok(c.x >= road.cars[i - 1].x));
});

test('a short brake by the front car stops every car behind it', () => {
  const road = makePlatoon(10, 5);
  road.advance(2);
  road.userBrake = true;
  road.advance(2);
  road.userBrake = false;
  const mins = road.cars.map(c => c.v);
  for (let i = 0; i < 1200; i++) { road.step(); road.cars.forEach((c, k) => { mins[k] = Math.min(mins[k], c.v); }); }
  assert.ok(Math.max(...mins) < 1.5, mins.join(','));
});

test('flow peaks at a middle density, then falls', () => {
  const pts = sweepFlow(HUMAN);
  const best = pts.reduce((a, b) => (b.flow > a.flow ? b : a));
  assert.ok(best.n > pts[0].n && best.n < pts.at(-1).n);
  assert.ok(pts.at(-1).flow < best.flow / 2);
});
