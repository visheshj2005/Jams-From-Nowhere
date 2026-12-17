// Traffic physics. No drawing here, so it can be tested in Node.
//
// Every car follows the Intelligent Driver Model (IDM, Treiber, Hennecke & Helbing, 2000):
//   acceleration = a * (1 - (v/v0)^4 - (s*/gap)^2)
//   s* (the gap the driver wants) = s0 + v*T + v*dv / (2*sqrt(a*b))
// The first part says "speed up until you reach v0". The second says "brake if the
// gap is smaller than you'd like". dv is how much faster you are than the car ahead.

export const CAR_LENGTH = 4.5; // metres

// Units: metres, seconds, m/s.
export const HUMAN = {
  v0: 14,    // speed the driver wants on an empty road (~50 km/h)
  T: 1.0,    // time gap the driver keeps to the car ahead (seconds)
  a: 0.8,    // how quickly the driver speeds up (m/s²)
  b: 1.8,    // how gently the driver likes to brake (m/s²)
  s0: 2,     // minimum gap when stopped (metres)
  noise: 0.3 // random wobble in the driver's foot (m/s²)
};

const DT = 0.05; // physics step. Fixed, so the noise behaves the same on every screen.

export function idmAccel(v, gap, dv, p) {
  const sStar = p.s0 + Math.max(0, v * p.T + (v * dv) / (2 * Math.sqrt(p.a * p.b)));
  return p.a * (1 - (v / p.v0) ** 4 - (sStar / Math.max(gap, 0.01)) ** 2);
}

// The speed at which a driver with this gap is happy to stay (acceleration = 0).
export function equilibriumSpeed(gap, p) {
  let lo = 0, hi = p.v0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (idmAccel(mid, gap, 0, p) > 0) lo = mid; else hi = mid;
  }
  return lo;
}

// Small seeded random generator, so a test run gives the same result every time.
function makeRandom(seed) {
  let s = seed >>> 0;
  const uniform = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Box–Muller: turns two uniform numbers into one bell-curve number.
  return () => Math.sqrt(-2 * Math.log(uniform() + 1e-12)) * Math.cos(2 * Math.PI * uniform());
}

export class Road {
  // ring: true  -> cars drive round a circle of `length` metres.
  // ring: false -> a straight road; the front car has open road ahead.
  constructor({ n, length = 230, ring = true, params = HUMAN, seed = 1 }) {
    this.ring = ring;
    this.length = length;
    this.p = { ...params };
    this.gauss = makeRandom(seed);
    this.time = 0;
    this.stops = []; // times at which some car came to a stop
    this.reset(n);
  }

  reset(n) {
    const spacing = this.ring ? this.length / n : CAR_LENGTH + 20;
    const v = equilibriumSpeed(spacing - CAR_LENGTH, this.p);
    // cars[0] is at the back; cars[i + 1] is the car ahead of cars[i].
    this.cars = Array.from({ length: n }, (_, i) => ({
      id: i, x: i * spacing, v, acc: 0, kind: 'human', brakeTimer: 0, avgV: v, stopped: false
    }));
    this.stops = [];
  }

  // Change the number of cars on a ring without restarting: add or remove at the biggest gap.
  setCount(n) {
    while (this.cars.length > n) {
      // Remove the car with the most room behind it, so nobody is left in a pile-up.
      let best = 0, bestGap = -1;
      this.cars.forEach((c, i) => { const g = this.gapBehind(i); if (g > bestGap) { bestGap = g; best = i; } });
      this.cars.splice(best, 1);
    }
    while (this.cars.length < n) {
      let best = 0, bestGap = -1;
      this.cars.forEach((c, i) => { const g = this.gap(i); if (g > bestGap) { bestGap = g; best = i; } });
      const back = this.cars[best];
      const x = (back.x + CAR_LENGTH + bestGap / 2) % this.length;
      const id = Math.max(...this.cars.map(c => c.id)) + 1;
      this.cars.splice(best + 1, 0, { id, x, v: back.v, acc: 0, kind: 'human', brakeTimer: 0, avgV: back.v, stopped: false });
      this.sortRing();
    }
  }

  sortRing() { if (this.ring) this.cars.sort((a, b) => a.x - b.x); }

  leader(i) {
    if (i + 1 < this.cars.length) return this.cars[i + 1];
    return this.ring ? this.cars[0] : null;
  }

  // Free space between car i's front bumper and the back of the car ahead.
  gap(i) {
    const lead = this.leader(i);
    if (!lead) return Infinity;
    let d = lead.x - this.cars[i].x;
    if (this.ring) d = ((d % this.length) + this.length) % this.length;
    if (this.ring && this.cars.length === 1) d = this.length;
    return d - CAR_LENGTH;
  }

  gapBehind(i) {
    const n = this.cars.length;
    return this.gap((i - 1 + n) % n);
  }

  accelFor(car, gap, lead) {
    const dv = lead ? car.v - lead.v : 0;
    let acc;
    if (car.kind === 'calm') {
      // A "calm" driver (like a smoothing cruise control) does not chase the car ahead.
      // It aims for the average speed it has seen lately and keeps a bigger gap as a cushion.
      const p = { ...this.p, T: this.p.T * 1.8, v0: Math.max(2, car.avgV * 1.15) };
      acc = idmAccel(car.v, gap, dv, p);
    } else if (car.kind === 'you') {
      // The reader's car: same safety rules and a patient 1.8× gap, but the reader picks the cruise speed.
      acc = idmAccel(car.v, gap, dv, { ...this.p, T: this.p.T * 1.8, v0: Math.max(0.5, this.userSpeed ?? this.p.v0) });
      if (this.userBrake) acc = Math.min(acc, -3);
    } else {
      acc = idmAccel(car.v, gap, dv, this.p) + this.p.noise * this.gauss();
    }
    if (car.brakeTimer > 0) acc = Math.min(acc, -4.5); // someone tapped the brakes
    return Math.max(acc, -9); // a real car can't brake harder than about 9 m/s²
  }

  step(dt = DT) {
    const cars = this.cars, n = cars.length;
    // Work out every acceleration first, then move everyone, so no car gets a head start.
    for (let i = 0; i < n; i++) cars[i].acc = this.accelFor(cars[i], this.gap(i), this.leader(i));
    for (const c of cars) {
      const v = Math.max(0, c.v + c.acc * dt);
      c.x += ((c.v + v) / 2) * dt;
      c.v = v;
      c.brakeTimer = Math.max(0, c.brakeTimer - dt);
      c.avgV += (c.v - c.avgV) * (dt / 30); // average over roughly the last 30 seconds
      if (!c.stopped && c.v < 1) { c.stopped = true; this.stops.push(this.time); }
      if (c.stopped && c.v > 4) c.stopped = false;
    }
    // Safety net: nobody drives through the car ahead (the model can, with big noise).
    for (let i = n - 1; i >= 0; i--) {
      const g = this.gap(i);
      if (g < 0.5) {
        const lead = this.leader(i);
        cars[i].x -= 0.5 - g;
        cars[i].v = Math.min(cars[i].v, lead.v);
      }
    }
    if (this.ring) {
      for (const c of cars) c.x = ((c.x % this.length) + this.length) % this.length;
      this.sortRing();
    }
    this.time += dt;
    while (this.stops.length && this.stops[0] < this.time - 60) this.stops.shift();
  }

  // Run the physics for `seconds` of simulated time.
  // Leftover time is carried to the next call, so tiny animation frames still add up.
  advance(seconds) {
    this.pending = (this.pending ?? 0) + seconds;
    while (this.pending >= DT - 1e-9) { this.step(); this.pending -= DT; }
  }

  tapBrakes(id, seconds = 1.2) {
    const c = this.cars.find(c => c.id === id);
    if (c) c.brakeTimer = seconds;
  }

  get meanSpeed() { return this.cars.reduce((s, c) => s + c.v, 0) / this.cars.length; }
  get speedSpread() {
    const m = this.meanSpeed;
    return Math.sqrt(this.cars.reduce((s, c) => s + (c.v - m) ** 2, 0) / this.cars.length);
  }
  // Cars passing a point per hour = density × speed.
  get flow() { return (this.cars.length / this.length) * this.meanSpeed * 3600; }
  get stopsPerMinute() { return this.stops.filter(t => t > this.time - 60).length; }
}

// A line of n cars on a straight road, all cruising at `speed` with the gap they like.
// The front car (the last in the array) is driven by the reader.
export function makePlatoon(n, speed, params = { ...HUMAN, noise: 0 }) {
  const road = new Road({ n, ring: false, params });
  const gap = (params.s0 + speed * params.T) / Math.sqrt(1 - (speed / params.v0) ** 4);
  road.cars.forEach((c, i) => { c.x = i * (gap + CAR_LENGTH); c.v = speed; c.avgV = speed; });
  road.cars[n - 1].kind = 'you';
  road.userSpeed = speed;
  return road;
}

// Run many rings with different numbers of cars and measure the flow of each:
// the "fundamental diagram" of traffic.
export function sweepFlow(params, length = 230, counts = null) {
  counts ??= Array.from({ length: 16 }, (_, i) => 4 + i * 2);
  return counts.map(n => {
    const road = new Road({ n, length, params, seed: 7 + n });
    road.tapBrakes(0);
    road.advance(240);
    let flow = 0, k = 0;
    for (let t = 0; t < 60; t++) { road.advance(1); flow += road.flow; k++; }
    return { n, density: (n / length) * 1000, flow: flow / k };
  });
}
