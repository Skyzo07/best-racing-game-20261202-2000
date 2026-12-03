// Emberline Circuit — the track itself.
// A closed Catmull-Rom spline through the control points in config.js is
// sampled into a dense centreline. Everything about racing on it — where a
// car is along the lap, how tight the corner ahead is, whether a car is on
// the asphalt or in the sand — is answered from that centreline.

import {
  TRACK_POINTS,
  TRACK_HALF_WIDTH,
  RUNOFF,
  WORLD_W,
  WORLD_H,
} from './config.js';

// A tiny deterministic RNG so the desert dressing is the same every run.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline: 48 samples per span keeps the centreline smooth
// enough that the racing line and the lap math never feel stepped.
export function buildCentreline(points, perSpan = 48) {
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < perSpan; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / perSpan));
    }
  }
  return samples;
}

// Cumulative distance along the centreline, so a sample index converts to
// metres of lap and back.
export function buildArcLengths(samples) {
  const n = samples.length;
  const arc = new Array(n + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    arc[i + 1] = arc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return arc;
}

export class Track {
  // `points` is the circuit's centreline control points: Emberline by
  // default, Mirrorline when the title screen picks the mirrored circuit.
  constructor(points = TRACK_POINTS) {
    this.samples = buildCentreline(points);
    this.count = this.samples.length;
    this.arc = buildArcLengths(this.samples);
    this.length = this.arc[this.count];
    this.halfWidth = TRACK_HALF_WIDTH;
    this.runoff = RUNOFF;
    this.decor = this.placeDecor();
  }

  // Desert dressing: cacti, rocks and tyre stacks scattered outside the
  // asphalt, kept clear of the road so they never block a car — plus the
  // race-day structures: grandstands, billboards and tyre walls at fixed
  // fractions of the lap, pushed radially outward from the loop's centre
  // until they sit clear of every leg (the S-curves' legs run close, so a
  // blind offset could plant a billboard on the next straight — the
  // nearest() guard below is what keeps that from happening).
  placeDecor() {
    const rnd = mulberry32(20261202);
    const items = [];
    let guard = 0;
    while (items.length < 150 && guard < 6000) {
      guard++;
      const x = 60 + rnd() * (WORLD_W - 120);
      const y = 60 + rnd() * (WORLD_H - 120);
      const near = this.nearest(x, y);
      if (near.dist < this.halfWidth + 110) continue;
      const roll = rnd();
      items.push({
        x,
        y,
        kind: roll < 0.42 ? 'cactus' : roll < 0.78 ? 'rock' : 'tyres',
        size: 10 + rnd() * 16,
        spin: rnd() * Math.PI * 2,
      });
    }
    // A point a fraction of the way round the lap, pushed outward from the
    // loop's centre until it is clear of the road by `clear` px.
    const offRoad = (frac, offset, clear) => {
      const i = Math.floor(frac * this.count) % this.count;
      const pt = this.samples[i];
      const q = this.samples[(i + 1) % this.count];
      const ang = Math.atan2(q[1] - pt[1], q[0] - pt[0]);
      let dx = pt[0] - WORLD_W / 2;
      let dy = pt[1] - WORLD_H / 2;
      const dl = Math.hypot(dx, dy) || 1;
      dx /= dl;
      dy /= dl;
      let d = offset;
      let x = pt[0] + dx * d;
      let y = pt[1] + dy * d;
      for (let tries = 0; tries < 4 && this.nearest(x, y).dist < this.halfWidth + clear; tries++) {
        d += 130;
        x = pt[0] + dx * d;
        y = pt[1] + dy * d;
      }
      return { x, y, angle: ang };
    };
    // Grandstands: one beside the start straight (the crowd watches the
    // launch), one outside the hairpin (the crowd watches the braking).
    for (const frac of [0.03, 0.38]) {
      const p = offRoad(frac, this.halfWidth + 260, 90);
      items.push({ ...p, kind: 'grandstand', size: 30, spin: p.angle });
    }
    // Billboards around the lap, each facing the road it advertises to.
    const ads = [
      { frac: 0.14, text: 'EMBERLINE', color: '#e8442e' },
      { frac: 0.58, text: 'DESERT GP', color: '#1fa8a0' },
      { frac: 0.74, text: 'TURBO COLA', color: '#7b4fd0' },
      { frac: 0.9, text: 'DRIFT KING', color: '#f2a007' },
    ];
    for (const ad of ads) {
      const p = offRoad(ad.frac, this.halfWidth + 200, 80);
      items.push({ ...p, kind: 'billboard', text: ad.text, color: ad.color, size: 30, spin: p.angle });
    }
    // Tyre walls at corner exits: three stacks in a row, just off the road.
    for (const frac of [0.3, 0.47, 0.66, 0.82]) {
      const p = offRoad(frac, this.halfWidth + 55, 20);
      const ax = Math.cos(p.angle);
      const ay = Math.sin(p.angle);
      for (let k = -1; k <= 1; k++) {
        items.push({ x: p.x + ax * k * 55, y: p.y + ay * k * 55, kind: 'tyres', size: 16, spin: 0 });
      }
    }
    return items;
  }

  // Nearest centreline sample to a point, with the signed sideways distance.
  // The search starts from a hint index (the caller's last answer), so the
  // common case scans a small window instead of the whole lap.
  nearest(x, y, hint = 0) {
    const n = this.count;
    const pts = this.samples;
    let best = hint % n;
    let bestD2 = Infinity;
    const window = 90;
    for (let k = -window; k <= window; k++) {
      const i = (((hint + k) % n) + n) % n;
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    // If the hint was stale (a teleport, a reset), fall back to a full scan.
    if (bestD2 > 260 * 260) {
      for (let i = 0; i < n; i++) {
        const dx = pts[i][0] - x;
        const dy = pts[i][1] - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    }
    const p = pts[best];
    const q = pts[(best + 1) % n];
    const tx = q[0] - p[0];
    const ty = q[1] - p[1];
    const len = Math.hypot(tx, ty) || 1;
    // Signed sideways offset: positive is left of the direction of travel.
    const side = ((x - p[0]) * -ty + (y - p[1]) * tx) / len;
    return { index: best, dist: Math.sqrt(bestD2), side, tangent: [tx / len, ty / len] };
  }

  // Point on the centreline a given distance ahead of a sample index.
  pointAhead(index, metres) {
    const target = this.arc[index] + metres;
    const lapLen = this.length;
    let d = ((target % lapLen) + lapLen) % lapLen;
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.arc[mid] < d) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const a = this.samples[i];
    const b = this.samples[(i + 1) % this.count];
    const seg = this.arc[i + 1] - this.arc[i] || 1;
    const f = Math.min(1, Math.max(0, (d - this.arc[i]) / seg));
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  // How tight the road is a given distance ahead: 0 is straight, 1 is a
  // hairpin. The AI brakes on this; the HUD's corner warnings could too.
  // The probe distances are in world px, matched to this circuit's scale.
  curvatureAhead(index, metres) {
    const a = this.pointAhead(index, metres);
    const b = this.pointAhead(index, metres + 150);
    const c = this.pointAhead(index, metres + 300);
    const v1x = b[0] - a[0];
    const v1y = b[1] - a[1];
    const v2x = c[0] - b[0];
    const v2y = c[1] - b[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    return Math.min(1, Math.max(0, (1 - Math.min(1, Math.max(-1, dot))) * 4));
  }

  // Is a point on the asphalt, in the sand, or past the runoff wall?
  surfaceAt(x, y, hint = 0) {
    const near = this.nearest(x, y, hint);
    if (near.dist <= this.halfWidth) return { kind: 'road', near };
    if (near.dist <= this.halfWidth + this.runoff) return { kind: 'sand', near };
    return { kind: 'wall', near };
  }

  // Total race distance covered by a car at (lap, sample index): laps are
  // worth the whole lap length, so positions sort on one number.
  raceDistance(lap, index) {
    return lap * this.length + this.arc[index];
  }

  // The start line's pose: position on the centreline at sample 0, facing
  // along the tangent.
  startPose() {
    const p = this.samples[0];
    const q = this.samples[1];
    return {
      x: p[0],
      y: p[1],
      angle: Math.atan2(q[1] - p[1], q[0] - p[0]),
    };
  }
}
