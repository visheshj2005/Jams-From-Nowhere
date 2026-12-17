// Wires each section of the page to its simulation and drawings.
import { Road, HUMAN, makePlatoon, sweepFlow } from './sim.js';
import { RingView, SpaceTimeView, LineRoadView, SpeedChart, FlowChart, kmh } from './views.js';

const $ = id => document.getElementById(id);
const SIM_SPEED = 1.5; // simulated seconds per real second on the ring tracks
const randomSeed = () => Math.floor(Math.random() * 1e9);
const randomCar = road => road.cars[Math.floor(Math.random() * road.cars.length)];

// A ring that has had time to jam: 22 human drivers, one brake tap, 90 seconds.
function jammedRing() {
  const road = new Road({ n: 22, params: HUMAN, seed: randomSeed() });
  road.tapBrakes(0);
  road.advance(90);
  return road;
}

// ---------- one animation loop for the whole page ----------
// Only widgets that are on screen get simulated and drawn, to save battery.
const widgets = [];
const byElement = new WeakMap();
const observer = new IntersectionObserver(entries => {
  for (const e of entries) byElement.get(e.target).visible = e.isIntersecting;
}, { rootMargin: '150px' });

function addWidget(el, w) {
  w.visible = false;
  byElement.set(el, w);
  observer.observe(el);
  widgets.push(w);
}

let last = performance.now();
requestAnimationFrame(function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); // cap, so a background tab doesn't jump ahead
  last = now;
  for (const w of widgets) if (w.visible) w.tick(dt);
  requestAnimationFrame(frame);
});

// Calls fn at most every `seconds` of real time (keeps numbers readable).
function throttle(seconds, fn) {
  let t = seconds;
  return dt => { t += dt; if (t >= seconds) { t = 0; fn(); } };
}

// ---------- quizzes ----------
for (const quiz of document.querySelectorAll('[data-quiz]')) {
  quiz.querySelectorAll('.opt').forEach(btn => btn.addEventListener('click', () => {
    if (quiz.classList.contains('done')) return;
    quiz.classList.add('done');
    quiz.querySelectorAll('.opt').forEach(o => { if (o.hasAttribute('data-correct')) o.classList.add('right'); });
    if (!btn.hasAttribute('data-correct')) btn.classList.add('wrong');
  }));
}

// ---------- hero: a jam forming by itself ----------
{
  const road = new Road({ n: 22, params: HUMAN, seed: randomSeed() });
  road.tapBrakes(0);
  road.advance(60); // start with a jam already on the track
  const view = new RingView($('hero-ring'), road);
  addWidget($('hero-ring'), { tick(dt) { road.advance(dt * SIM_SPEED); view.draw(); } });
}

// ---------- 1. perfect robots, until you tap the brakes ----------
{
  const road = new Road({ n: 22, params: { ...HUMAN, noise: 0 }, seed: randomSeed() });
  const view = new RingView($('ring1'), road, { onCarClick: car => road.tapBrakes(car.id) });
  addWidget($('ring1'), { tick(dt) { road.advance(dt * SIM_SPEED); view.draw(); } });
  $('ring1-tap').addEventListener('click', () => road.tapBrakes(randomCar(road).id));
  $('ring1-reset').addEventListener('click', () => road.reset(22));
  $('ring1-wobble').addEventListener('change', e => { road.p.noise = e.target.checked ? HUMAN.noise : 0; });
}

// ---------- 2. the jam drives backwards ----------
{
  const road = new Road({ n: 22, params: HUMAN, seed: randomSeed() });
  road.tapBrakes(0);
  const ring = new RingView($('ring2'), road, { onCarClick: car => { ring.tracked = chart.tracked = car.id; } });
  const chart = new SpaceTimeView($('st2'), road);
  ring.tracked = chart.tracked = 0;
  // Fill the chart with the last ~45 s of history, so the reader sees the pattern straight away.
  const prefill = () => { for (let i = 0; i < 150; i++) { road.advance(0.3); chart.record(0.3); } };
  prefill();
  addWidget($('ring2'), {
    tick(dt) { road.advance(dt * SIM_SPEED); chart.record(dt * SIM_SPEED); ring.draw(); }
  });
  $('ring2-tap').addEventListener('click', () => road.tapBrakes(randomCar(road).id));
  $('ring2-reset').addEventListener('click', () => { road.reset(22); road.tapBrakes(0); chart.clear(); prefill(); });
}

// ---------- 3. a line of cars: you drive the front one ----------
{
  const CRUISE = 5; // m/s, about 18 km/h
  let road = makePlatoon(10, CRUISE);
  const view = new LineRoadView($('line3'), road);
  const chart = new SpeedChart($('chart3'), road, { window: 30, maxKmh: 25 });
  const readout = $('line3-readout');
  let event = null; // what happened since the last time you braked

  const record = throttle(0.1, () => chart.record());
  addWidget($('line3'), {
    tick(dt) {
      road.advance(dt);
      record(dt);
      if (event) track();
      view.draw(); chart.draw();
    }
  });

  function track() {
    const lead = road.cars.at(-1), back = road.cars[0];
    if (lead.v < event.leadMin) { event.leadMin = lead.v; event.leadMinT = road.time; }
    if (back.v < event.backMin) { event.backMin = back.v; event.backMinT = road.time; }
    const backRecovered = event.backMin < CRUISE * 0.5 && back.v > CRUISE * 0.8;
    if (event.released != null && (backRecovered || road.time - event.released > 30)) {
      const lag = event.backMinT - event.leadMinT;
      readout.textContent = `You braked for ${(event.released - event.start).toFixed(1)} s and slowed to ` +
        `${kmh(event.leadMin)} km/h. Car 10 slowed to ${kmh(event.backMin)} km/h, ` +
        `${lag.toFixed(1)} s after you did. It was back to normal ${(road.time - event.released).toFixed(0)} s after you let go of the brake.`;
      event = null;
    } else if (event.released != null) {
      readout.textContent = `You're back up to ${kmh(lead.v)} km/h… but look at car 10: ${kmh(back.v)} km/h.`;
    }
  }

  const brake = on => {
    if (on === road.userBrake) return;
    road.userBrake = on;
    $('line3-brake').setAttribute('aria-pressed', String(on));
    if (on) {
      event = { start: road.time, released: null, leadMin: Infinity, backMin: Infinity, leadMinT: 0, backMinT: 0 };
      readout.textContent = 'Braking…';
    } else if (event) {
      event.released = road.time;
    }
  };
  const btn = $('line3-brake');
  btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); brake(true); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(type, () => brake(false));
  btn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); brake(true); } });
  btn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') brake(false); });
  btn.addEventListener('contextmenu', e => e.preventDefault()); // long-press on phones

  $('line3-reset').addEventListener('click', () => {
    road = makePlatoon(10, CRUISE);
    view.road = chart.road = road;
    view.camX = null; chart.history = []; event = null;
    readout.textContent = 'Waiting for you to brake…';
  });
}

// ---------- 4. the tipping point ----------
{
  const road = new Road({ n: 22, params: HUMAN, seed: randomSeed() });
  const ring = new RingView($('ring4'), road, { onCarClick: car => road.tapBrakes(car.id) });
  const flow = new FlowChart($('flow4'));
  let smoothFlow = road.flow;
  const stats = throttle(0.5, () => {
    $('s4-speed').textContent = kmh(road.meanSpeed);
    $('s4-flow').textContent = Math.round(smoothFlow / 10) * 10;
    $('s4-stops').textContent = road.stopsPerMinute;
  });
  addWidget($('ring4'), {
    tick(dt) {
      road.advance(dt * SIM_SPEED);
      smoothFlow += (road.flow - smoothFlow) * Math.min(1, dt / 4);
      flow.live = { density: (road.cars.length / road.length) * 1000, flow: smoothFlow };
      stats(dt); ring.draw(); flow.draw();
    }
  });

  const wobbleName = w => (w === 0 ? 'none' : w < 0.2 ? 'low' : w < 0.4 ? 'medium' : 'high');
  const sliders = {
    n4: v => { road.setCount(v); return v; },
    t4: v => { road.p.T = v; return `${v.toFixed(1)} s`; },
    w4: v => { road.p.noise = v; return wobbleName(v); }
  };
  for (const [id, apply] of Object.entries(sliders)) {
    $(id).addEventListener('input', e => { $(`${id}-out`).textContent = apply(Number(e.target.value)); });
  }
  $('ring4-tap').addEventListener('click', () => road.tapBrakes(randomCar(road).id));

  $('flow4-run').addEventListener('click', async e => {
    const btn = e.currentTarget, status = $('flow4-status');
    btn.disabled = true;
    flow.points = [];
    const counts = Array.from({ length: 16 }, (_, i) => 4 + i * 2);
    for (const n of counts) {
      status.textContent = `Simulating a track with ${n} cars…`;
      await new Promise(r => setTimeout(r)); // let the page redraw between runs
      flow.points.push(...sweepFlow({ ...road.p }, road.length, [n]));
      flow.draw();
    }
    const best = flow.points.reduce((a, b) => (b.flow > a.flow ? b : a));
    status.textContent = `Most cars per hour with ${best.n} cars on the track (${Math.round(best.density)} per km). ` +
      'More cars than that, and fewer get through.';
    btn.disabled = false;
    btn.textContent = 'Run it again';
  });
}

// ---------- 5. you drive one car ----------
{
  let road, you;
  const ring = new RingView($('ring5'), null);
  const msg = $('s5-msg');
  const setup = () => {
    road = jammedRing();
    you = road.cars[0];
    you.kind = 'you';
    road.userSpeed = Number($('u5').value) / 3.6;
    ring.road = road;
  };
  setup();

  const stats = throttle(0.5, () => {
    const avg = road.meanSpeed * 3.6, mine = Number($('u5').value);
    $('s5-you').textContent = kmh(you.v);
    $('s5-speed').textContent = Math.round(avg);
    $('s5-stops').textContent = road.stopsPerMinute;
    msg.classList.remove('win');
    if (road.stopsPerMinute === 0 && road.speedSpread < 0.6 && avg > 5) {
      msg.textContent = '🎉 Jam gone! Nobody has stopped for a whole minute. You smoothed out the entire track.';
      msg.classList.add('win');
    } else if (mine < 4) {
      msg.textContent = "You're barely moving. Now you're the jam! Speed up a little.";
    } else if (mine > avg + 6) {
      msg.textContent = "You're racing into the back of the jam, then slamming on the brakes. Try going slower.";
    } else {
      msg.textContent = 'Good. Hold steady… the waves take a minute or so to die down.';
    }
  });
  addWidget($('ring5'), { tick(dt) { road.advance(dt * SIM_SPEED); stats(dt); ring.draw(); } });
  $('u5').addEventListener('input', e => {
    road.userSpeed = Number(e.target.value) / 3.6;
    $('u5-out').textContent = `${e.target.value} km/h`;
  });
  $('ring5-reset').addEventListener('click', () => {
    $('u5').value = 30; $('u5-out').textContent = '30 km/h';
    setup();
  });
}

// ---------- 6. calm cars ----------
{
  let road;
  const ring = new RingView($('ring6'), null);
  const msg = $('s6-msg');
  const applyCalm = () => {
    const k = Number($('c6').value);
    // Spread the calm cars evenly around the ring.
    const calm = new Set(Array.from({ length: k }, (_, j) => Math.floor((j * 22) / k)));
    for (const c of road.cars) c.kind = calm.has(c.id) ? 'calm' : 'human';
    $('c6-out').textContent = `${k} of 22`;
  };
  const setup = () => { road = jammedRing(); ring.road = road; applyCalm(); };
  setup();

  const stats = throttle(0.5, () => {
    const k = Number($('c6').value), stops = road.stopsPerMinute;
    $('s6-speed').textContent = kmh(road.meanSpeed);
    $('s6-stops').textContent = stops;
    msg.classList.toggle('win', k > 0 && stops === 0);
    msg.textContent = k === 0 ? 'All 22 drivers are human. Stop-and-go all the way round. Add a calm driver!'
      : stops === 0 ? `No stops for a whole minute! ${k} calm driver${k > 1 ? 's were' : ' was'} enough.`
      : 'The calm drivers are soaking up the waves… give it a minute.';
  });
  addWidget($('ring6'), { tick(dt) { road.advance(dt * SIM_SPEED); stats(dt); ring.draw(); } });
  $('c6').addEventListener('input', applyCalm);
  $('ring6-reset').addEventListener('click', setup);
}
