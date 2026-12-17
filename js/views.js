// Drawing code: turns a Road from sim.js into pictures on a <canvas>.
import { CAR_LENGTH } from './sim.js';

export const COLORS = {
  navy: '#1f1976', blue: '#2b70c9', sky: '#0099f3', light: '#d5efff',
  magenta: '#e11970', green: '#8fc55c', ink: '#191726', road: '#2e2b48'
};
const HEADING_FONT = '"Tilt Warp", system-ui, sans-serif';

// Speed (m/s) -> colour: magenta when stopped, orange when crawling, green when moving.
const STOPS = [[0, [225, 25, 112]], [2, [247, 150, 30]], [4.5, [143, 197, 92]]];
export function speedColor(v) {
  if (v >= STOPS.at(-1)[0]) return `rgb(${STOPS.at(-1)[1]})`;
  for (let i = 1; i < STOPS.length; i++) {
    if (v <= STOPS[i][0]) {
      const [v0, c0] = STOPS[i - 1], [v1, c1] = STOPS[i];
      const t = (v - v0) / (v1 - v0);
      return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * t))})`;
    }
  }
}

export const kmh = v => Math.round(v * 3.6);

// A canvas that fills its wrapper and stays sharp on high-DPI screens.
export class Surface {
  constructor(wrap) {
    this.wrap = wrap;
    this.canvas = wrap.querySelector('canvas') ?? wrap.appendChild(document.createElement('canvas'));
    this.ctx = this.canvas.getContext('2d');
    this.w = this.h = 0;
    new ResizeObserver(() => this.resize()).observe(wrap);
    this.resize();
  }
  // Clear in device pixels: clearing in CSS pixels can leave the last row half-cleared.
  wipe() {
    this.ctx.save();
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.restore();
  }
  resize() {
    const r = this.wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (!r.width || !r.height) return;
    if (r.width === this.w && r.height === this.h && dpr === this.dpr) return; // nothing changed, keep the drawing
    this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.onResize?.();
  }
}

function carShape(ctx, len, wid) {
  ctx.beginPath();
  ctx.roundRect(-len / 2, -wid / 2, len, wid, Math.min(3, wid / 3));
}

// The circular test track.
export class RingView extends Surface {
  constructor(wrap, road, { onCarClick, centerLabel = true } = {}) {
    super(wrap);
    this.road = road;
    this.tracked = null; // id of a car to mark
    this.centerLabel = centerLabel;
    if (onCarClick) {
      this.canvas.style.cursor = 'pointer';
      this.canvas.addEventListener('pointerdown', e => {
        const car = this.carAt(e.offsetX, e.offsetY);
        if (car) onCarClick(car);
      });
    }
  }
  geometry() {
    const R = Math.min(this.w, this.h) / 2 - Math.max(18, Math.min(this.w, this.h) * 0.07);
    const roadW = Math.max(18, R * 0.15);
    return { cx: this.w / 2, cy: this.h / 2, R, roadW };
  }
  angleOf(x) { return (x / this.road.length) * Math.PI * 2 - Math.PI / 2; }
  carAt(px, py) {
    const { cx, cy, R, roadW } = this.geometry();
    const dx = px - cx, dy = py - cy;
    if (Math.abs(Math.hypot(dx, dy) - R) > roadW * 1.6) return null;
    let best = null, bestD = Infinity;
    for (const c of this.road.cars) {
      const a = this.angleOf(c.x + CAR_LENGTH / 2);
      const d = Math.hypot(cx + R * Math.cos(a) - px, cy + R * Math.sin(a) - py);
      if (d < bestD) { bestD = d; best = c; }
    }
    return bestD < roadW * 1.8 ? best : null;
  }
  draw() {
    const { ctx, road } = this;
    if (!this.w) return;
    const { cx, cy, R, roadW } = this.geometry();
    this.wipe();
    // grass, road, edge lines
    ctx.lineWidth = roadW + 10; ctx.strokeStyle = '#bfe3a0';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = roadW; ctx.strokeStyle = COLORS.road; ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    const len = Math.max(7, (CAR_LENGTH / road.length) * Math.PI * 2 * R * 0.92);
    const wid = roadW * 0.58;
    for (const c of road.cars) {
      const a = this.angleOf(c.x + CAR_LENGTH / 2);
      ctx.save();
      ctx.translate(cx + R * Math.cos(a), cy + R * Math.sin(a));
      ctx.rotate(a + Math.PI / 2);
      if (c.brakeTimer > 0 || c.acc < -2.5) { // brake lights glow
        ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 10;
      }
      carShape(ctx, len, wid); // after the rotation, x points along the road
      ctx.fillStyle = speedColor(c.v); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.5; ctx.strokeStyle = COLORS.ink; ctx.stroke();
      if (c.kind === 'calm' || c.kind === 'you') {
        ctx.lineWidth = 3.5; ctx.strokeStyle = c.kind === 'you' ? COLORS.magenta : COLORS.sky;
        carShape(ctx, len + 7, wid + 7); ctx.stroke();
      }
      ctx.restore();
      if (c.kind === 'you' || c.id === this.tracked) {
        const lx = cx + (R + roadW / 2 + 14) * Math.cos(a), ly = cy + (R + roadW / 2 + 14) * Math.sin(a);
        ctx.font = `14px ${HEADING_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = c.kind === 'you' ? COLORS.magenta : COLORS.navy;
        ctx.fillText(c.kind === 'you' ? 'YOU' : '▲', lx, ly);
      }
    }
    if (this.centerLabel && R > 60) {
      ctx.fillStyle = COLORS.navy; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = `${Math.round(R * 0.36)}px ${HEADING_FONT}`;
      ctx.fillText(kmh(road.meanSpeed), cx, cy + R * 0.08);
      ctx.font = `600 ${Math.max(11, Math.round(R * 0.09))}px "Instrument Sans", system-ui, sans-serif`;
      ctx.fillStyle = COLORS.blue;
      ctx.fillText('km/h average', cx, cy + R * 0.25);
    }
  }
}

// Space–time diagram: time runs to the right, position around the ring runs upward.
// Each car leaves a trail of dots coloured by its speed.
export class SpaceTimeView extends Surface {
  constructor(wrap, road) {
    super(wrap);
    this.road = road;
    this.tracked = null;
    this.acc = 0;
  }
  onResize() { this.clear(); }
  clear() {
    const { ctx, canvas } = this;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  // Called with simulated seconds; adds a column every 0.3 s.
  record(dt) {
    if (!this.w) return;
    this.acc += dt;
    const { ctx, canvas, dpr } = this;
    // Work in whole device pixels: shifting by fractions blurs the old columns into grey smears.
    const step = Math.max(2, Math.round(3 * dpr));
    const W = canvas.width, H = canvas.height;
    while (this.acc >= 0.3) {
      this.acc -= 0.3;
      ctx.putImageData(ctx.getImageData(step, 0, W - step, H), 0, 0); // slide the picture left
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(W - step, 0, step, H);
      for (const c of this.road.cars) {
        const y = H - (c.x / this.road.length) * H;
        const big = c.id === this.tracked || c.kind !== 'human';
        const size = (big ? 4 : 2.4) * dpr;
        ctx.fillStyle = c.id === this.tracked ? COLORS.navy : speedColor(c.v);
        ctx.fillRect(W - step, Math.round(y - size / 2), step, Math.max(2, Math.round(size)));
      }
      ctx.restore();
    }
  }
}

// A straight road seen from above. The camera follows the line of cars.
export class LineRoadView extends Surface {
  constructor(wrap, road) {
    super(wrap);
    this.road = road;
    this.camX = null;
  }
  draw() {
    const { ctx, road } = this;
    if (!this.w) return;
    const first = road.cars[0].x, last = road.cars.at(-1).x + CAR_LENGTH;
    const target = (first + last) / 2;
    this.camX = this.camX == null ? target : this.camX + (target - this.camX) * 0.08;
    const span = Math.max(80, (last - first) * 1.25);
    const scale = this.w / span; // px per metre
    const toPx = x => this.w / 2 + (x - this.camX) * scale;
    const roadH = Math.min(this.h * 0.5, 46), y0 = this.h / 2 - roadH / 2;
    this.wipe();
    ctx.fillStyle = '#bfe3a0'; ctx.fillRect(0, y0 - 6, this.w, roadH + 12);
    ctx.fillStyle = COLORS.road; ctx.fillRect(0, y0, this.w, roadH);
    // lane dashes move with the road so you can feel the speed
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    const dash = 6, gapM = 6, period = dash + gapM;
    const startM = Math.floor((this.camX - span) / period) * period;
    for (let m = startM; m < this.camX + span; m += period) ctx.fillRect(toPx(m), this.h / 2 - 1, dash * scale, 2);
    road.cars.forEach((c, i) => {
      const x = toPx(c.x + CAR_LENGTH / 2);
      ctx.save(); ctx.translate(x, this.h / 2);
      if (c.acc < -1.5) { ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 12; }
      carShape(ctx, CAR_LENGTH * scale * 0.95, Math.max(4, Math.min(roadH * 0.55, CAR_LENGTH * scale * 0.6)));
      ctx.fillStyle = speedColor(c.v); ctx.fill(); ctx.shadowBlur = 0;
      ctx.lineWidth = c.kind === 'you' ? 3 : 1.5;
      ctx.strokeStyle = c.kind === 'you' ? COLORS.magenta : COLORS.ink; ctx.stroke();
      ctx.restore();
      ctx.font = `13px ${HEADING_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = c.kind === 'you' ? COLORS.magenta : COLORS.navy;
      const label = c.kind === 'you' ? 'YOU' : String(road.cars.length - i);
      ctx.fillText(label, x, y0 - 9);
    });
  }
}

// Speed of every car over the last `window` seconds, one line per car.
export class SpeedChart extends Surface {
  constructor(wrap, road, { window = 30, maxKmh = 30 } = {}) {
    super(wrap);
    this.road = road; this.window = window; this.maxKmh = maxKmh;
    this.history = []; // {t, speeds[]}
  }
  record() {
    const t = this.road.time;
    this.history.push({ t, v: this.road.cars.map(c => c.v) });
    while (this.history.length && this.history[0].t < t - this.window) this.history.shift();
  }
  draw() {
    const { ctx } = this;
    if (!this.w || !this.history.length) return;
    const pad = { l: 34, r: 10, t: 10, b: 24 };
    const W = this.w - pad.l - pad.r, H = this.h - pad.t - pad.b;
    const tEnd = this.road.time;
    const X = t => pad.l + W * (1 - (tEnd - t) / this.window);
    const Y = v => pad.t + H * (1 - Math.min(1, (v * 3.6) / this.maxKmh));
    this.wipe();
    ctx.font = '12px "Instrument Sans", system-ui, sans-serif'; ctx.fillStyle = COLORS.navy;
    ctx.strokeStyle = 'rgba(31,25,118,.15)'; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let k = 0; k <= this.maxKmh; k += 10) {
      ctx.beginPath(); ctx.moveTo(pad.l, Y(k / 3.6)); ctx.lineTo(pad.l + W, Y(k / 3.6)); ctx.stroke();
      ctx.fillText(k, pad.l - 6, Y(k / 3.6));
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(`last ${this.window} seconds  →  now`, pad.l + W / 2, pad.t + H + 6);
    const n = this.road.cars.length;
    // draw back-to-front so the front car's line sits on top
    for (let i = 0; i < n; i++) {
      const isLead = i === n - 1;
      const fade = 0.35 + 0.65 * (1 - i / (n - 1));
      ctx.strokeStyle = isLead ? COLORS.magenta : `rgba(31,25,118,${fade})`;
      ctx.lineWidth = isLead ? 3.5 : (i === 0 ? 3 : 1.5);
      ctx.beginPath();
      this.history.forEach((h, k) => k ? ctx.lineTo(X(h.t), Y(h.v[i])) : ctx.moveTo(X(h.t), Y(h.v[i])));
      ctx.stroke();
    }
  }
}

// Flow (cars per hour) against density (cars per km).
export class FlowChart extends Surface {
  constructor(wrap) {
    super(wrap);
    this.points = []; this.live = null;
    this.maxD = 160; this.maxF = 2500;
  }
  draw() {
    const { ctx } = this;
    if (!this.w) return;
    const pad = { l: 58, r: 12, t: 12, b: 38 };
    const W = this.w - pad.l - pad.r, H = this.h - pad.t - pad.b;
    const X = d => pad.l + (d / this.maxD) * W, Y = f => pad.t + H * (1 - f / this.maxF);
    this.wipe();
    ctx.font = '12px "Instrument Sans", system-ui, sans-serif'; ctx.fillStyle = COLORS.navy;
    ctx.strokeStyle = 'rgba(31,25,118,.15)'; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let f = 0; f <= this.maxF; f += 500) {
      ctx.beginPath(); ctx.moveTo(pad.l, Y(f)); ctx.lineTo(pad.l + W, Y(f)); ctx.stroke();
      ctx.fillText(f, pad.l - 6, Y(f));
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let d = 0; d <= this.maxD; d += 40) ctx.fillText(d, X(d), pad.t + H + 4);
    ctx.fillText('cars per km of road  →', pad.l + W / 2, pad.t + H + 20);
    ctx.save(); ctx.translate(12, pad.t + H / 2); ctx.rotate(-Math.PI / 2);
    ctx.textBaseline = 'middle'; ctx.fillText('cars per hour  →', 0, 0); ctx.restore();
    if (this.points.length) {
      ctx.strokeStyle = COLORS.blue; ctx.lineWidth = 3; ctx.beginPath();
      this.points.forEach((p, i) => i ? ctx.lineTo(X(p.density), Y(p.flow)) : ctx.moveTo(X(p.density), Y(p.flow)));
      ctx.stroke();
      ctx.fillStyle = COLORS.blue;
      for (const p of this.points) { ctx.beginPath(); ctx.arc(X(p.density), Y(p.flow), 3.5, 0, 7); ctx.fill(); }
    }
    if (this.live) {
      ctx.fillStyle = COLORS.magenta; ctx.strokeStyle = COLORS.navy; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(this.live.density), Y(Math.min(this.live.flow, this.maxF)), 7, 0, 7);
      ctx.fill(); ctx.stroke();
    }
  }
}
