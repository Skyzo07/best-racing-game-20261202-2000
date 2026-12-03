// Emberline Circuit — everything the eye sees.
// One canvas, two layers: a tiled desert floor (sand, speckles, cacti,
// rocks, tyre stacks) and the live layer — the track, tyre marks,
// particles, the four cars, the HUD and the minimap — drawn every frame.
//
// The camera has two moods. On the title and results screens it pulls back
// to an overview: the whole circuit fits the screen at once, so the
// track's shape is the first thing a screenshot says about the game. In
// the race it follows the player, zoomed in, looking a little way ahead
// down the road, so the cars read large and the speed reads in the frame.

import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, CAMERA } from './config.js';

function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.curvature = this.measureCurvature();
    // The camera: scale, and the world point at the screen's centre.
    this.view = {
      scale: Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H),
      cx: WORLD_W / 2,
      cy: WORLD_H / 2,
    };
    this.tile = this.paintTile();
  }

  setView(scale, cx, cy) {
    this.view.scale = scale;
    this.view.cx = cx;
    this.view.cy = cy;
  }

  // World point -> screen point under the current camera.
  w2sx(x) {
    return (x - this.view.cx) * this.view.scale + VIEW_W / 2;
  }
  w2sy(y) {
    return (y - this.view.cy) * this.view.scale + VIEW_H / 2;
  }
  // The world rectangle the screen currently shows (for culling).
  viewRect() {
    const s = this.view.scale;
    const w = VIEW_W / s;
    const h = VIEW_H / s;
    return {
      left: this.view.cx - w / 2,
      top: this.view.cy - h / 2,
      right: this.view.cx + w / 2,
      bottom: this.view.cy + h / 2,
      w,
      h,
    };
  }

  // How much the road turns at each centreline sample: the angle between
  // the tangents a few samples either side. Curbs are painted where this
  // is high; the AI reads the same shape through curvatureAhead().
  measureCurvature() {
    const pts = this.track.samples;
    const n = pts.length;
    const out = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 6 + n) % n];
      const b = pts[i];
      const c = pts[(i + 6) % n];
      const v1x = b[0] - a[0];
      const v1y = b[1] - a[1];
      const v2x = c[0] - b[0];
      const v2y = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      const dot = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      out[i] = 1 - dot;
    }
    return out;
  }

  // One desert tile, painted once and repeated across the world: warm sand
  // with speckles and a few darker patches, seeded so it never changes.
  paintTile() {
    const S = 640;
    const off = document.createElement('canvas');
    off.width = S;
    off.height = S;
    const c = off.getContext('2d');
    c.fillStyle = '#d29a52';
    c.fillRect(0, 0, S, S);
    let seed = 918273;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 900; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      c.fillStyle = rnd() < 0.5 ? 'rgba(120, 72, 25, 0.12)' : 'rgba(255, 225, 170, 0.12)';
      c.fillRect(x, y, 3, 3);
    }
    for (let i = 0; i < 7; i++) {
      c.fillStyle = 'rgba(160, 105, 45, 0.10)';
      c.beginPath();
      c.ellipse(rnd() * S, rnd() * S, 40 + rnd() * 90, 25 + rnd() * 50, rnd() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
    return off;
  }

  drawDesert(ctx) {
    const r = this.viewRect();
    const s = this.view.scale;
    const T = 640;
    // Tile the desert floor across the visible world.
    const x0 = Math.floor(r.left / T) * T;
    const y0 = Math.floor(r.top / T) * T;
    for (let ty = y0; ty < r.bottom + T; ty += T) {
      for (let tx = x0; tx < r.right + T; tx += T) {
        ctx.drawImage(this.tile, this.w2sx(tx), this.w2sy(ty), T * s, T * s);
      }
    }
    // The dressing, only where the camera can see it.
    for (const item of this.track.decor) {
      if (item.x < r.left - 80 || item.x > r.right + 80 || item.y < r.top - 80 || item.y > r.bottom + 80) continue;
      const x = this.w2sx(item.x);
      const y = this.w2sy(item.y);
      const sz = item.size * s;
      if (item.kind === 'grandstand') {
        // A stand full of race-day crowd: rows of coloured dots under a
        // striped roof, the long side parallel to the road it faces.
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(item.spin);
        const W = 190 * s;
        const D = 62 * s;
        ctx.fillStyle = '#5c3a22';
        ctx.fillRect(-W, -D, W * 2, D * 2);
        ctx.fillStyle = '#c93a2e';
        ctx.fillRect(-W, -D, W * 2, 16 * s);
        ctx.fillStyle = '#f5f2e8';
        for (let k = 0; k < 8; k++) ctx.fillRect(-W + k * (W * 2 / 8), -D, (W * 2 / 8) / 2, 16 * s);
        const palette = ['#f5ead2', '#e8442e', '#1fa8a0', '#ffd23e', '#7b4fd0', '#f2a007'];
        for (let row = 0; row < 5; row++) {
          for (let col = 0; col < 16; col++) {
            const seed = Math.sin((item.x * 0.37 + col * 12.9898 + row * 78.233) * 1.7) * 43758.5453;
            const frac = seed - Math.floor(seed);
            ctx.fillStyle = palette[Math.floor(frac * palette.length)];
            ctx.beginPath();
            ctx.arc(-W + 16 * s + col * ((W * 2 - 32 * s) / 15), -D + 28 * s + row * 10 * s, 3.2 * s, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
        continue;
      }
      if (item.kind === 'billboard') {
        // A sponsor board on a post, text kept screen-horizontal so it
        // always reads — the race-day colour the desert otherwise lacks.
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = '#3a2c1c';
        ctx.fillRect(-2 * s, 0, 4 * s, 42 * s);
        ctx.fillStyle = item.color;
        ctx.fillRect(-115 * s, -72 * s, 230 * s, 58 * s);
        ctx.strokeStyle = '#f5f2e8';
        ctx.lineWidth = 2;
        ctx.strokeRect(-115 * s, -72 * s, 230 * s, 58 * s);
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${26 * s}px "Trebuchet MS", Verdana, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(item.text, 0, -32 * s);
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(item.spin);
      if (item.kind === 'cactus') {
        ctx.fillStyle = '#3f7a3a';
        ctx.fillRect(-sz * 0.18, -sz, sz * 0.36, sz * 2);
        ctx.fillRect(-sz * 0.85, -sz * 0.45, sz * 0.32, sz * 0.22);
        ctx.fillRect(-sz * 0.85, -sz * 0.45, sz * 0.32, sz * 0.9);
        ctx.fillRect(sz * 0.55, -sz * 0.7, sz * 0.32, sz * 0.22);
        ctx.fillRect(sz * 0.55, -sz * 0.7, sz * 0.32, sz * 1.1);
        ctx.fillStyle = 'rgba(255, 240, 200, 0.25)';
        ctx.fillRect(-sz * 0.18, -sz, sz * 0.1, sz * 2);
      } else if (item.kind === 'rock') {
        ctx.fillStyle = '#8a6a4a';
        ctx.beginPath();
        ctx.moveTo(-sz, sz * 0.5);
        ctx.lineTo(-sz * 0.4, -sz * 0.6);
        ctx.lineTo(sz * 0.5, -sz * 0.4);
        ctx.lineTo(sz, sz * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 230, 190, 0.2)';
        ctx.beginPath();
        ctx.moveTo(-sz * 0.4, -sz * 0.6);
        ctx.lineTo(sz * 0.5, -sz * 0.4);
        ctx.lineTo(sz * 0.2, sz * 0.1);
        ctx.lineTo(-sz * 0.5, sz * 0.1);
        ctx.closePath();
        ctx.fill();
      } else {
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = k % 2 ? '#26262a' : '#313136';
          ctx.beginPath();
          ctx.arc(0, -k * sz * 0.28, sz * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#c9a05e';
          ctx.beginPath();
          ctx.arc(0, -k * sz * 0.28, sz * 0.28, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  traceCentreline(ctx) {
    const pts = this.track.samples;
    ctx.beginPath();
    ctx.moveTo(this.w2sx(pts[0][0]), this.w2sy(pts[0][1]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(this.w2sx(pts[i][0]), this.w2sy(pts[i][1]));
    ctx.closePath();
  }

  drawTrack(ctx) {
    // Curbs first, under the asphalt: dashed red/white rings only where
    // the road actually bends, so the corners read at a glance.
    const pts = this.track.samples;
    const n = pts.length;
    const s = this.view.scale;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let run = -1;
    for (let i = 0; i <= n; i++) {
      const idx = i % n;
      const bent = this.curvature[idx] > 0.012;
      if (bent && run === -1) run = idx;
      if ((!bent || i === n) && run !== -1) {
        const end = i === n ? n - 1 : idx - 1;
        ctx.beginPath();
        ctx.moveTo(this.w2sx(pts[run][0]), this.w2sy(pts[run][1]));
        for (let k = run + 1; k <= end; k++) ctx.lineTo(this.w2sx(pts[k % n][0]), this.w2sy(pts[k % n][1]));
        ctx.strokeStyle = '#d23c2a';
        ctx.lineWidth = (this.track.halfWidth * 2 + 24) * s;
        ctx.setLineDash([30, 30]);
        ctx.stroke();
        ctx.strokeStyle = '#f2ead8';
        ctx.setLineDash([30, 30]);
        ctx.lineDashOffset = 30;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineDashOffset = 0;
        run = -1;
      }
    }
    // Asphalt: a pale edge ring, then the dark surface.
    this.traceCentreline(ctx);
    ctx.strokeStyle = '#efe6cf';
    ctx.lineWidth = (this.track.halfWidth * 2 + 12) * s;
    ctx.stroke();
    this.traceCentreline(ctx);
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = this.track.halfWidth * 2 * s;
    ctx.stroke();
    // Centre dashes.
    this.traceCentreline(ctx);
    ctx.strokeStyle = 'rgba(240, 235, 215, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([36, 52]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Start line: a checkered band across the road at sample 0.
    const p = pts[0];
    const q = pts[1];
    const ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const cx = this.w2sx(p[0]);
    const cy = this.w2sy(p[1]);
    const half = this.track.halfWidth * s;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const cols = 8;
    const rows = 2;
    const cw = (half * 2) / cols;
    const ch = 9;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = (r + col) % 2 ? '#151515' : '#f5f2e8';
        ctx.fillRect(-half + col * cw, -ch + r * ch, cw, ch);
      }
    }
    ctx.restore();
    // Start gantry: a beam across the road just before the line, carrying
    // the circuit's name, and a waving checkered flag on a pole at each
    // end of the line — a finish line with a gantry over it means something.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = '#22242a';
    ctx.fillRect(-47, -half - 26, 26, (half + 26) * 2);
    ctx.fillStyle = '#ffd23e';
    ctx.fillRect(-47, -half - 26, 26, 5);
    ctx.fillRect(-47, half + 21, 26, 5);
    ctx.save();
    ctx.translate(-34, 0);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#f5f2e8';
    ctx.font = `bold ${20 * s}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EMBERLINE', 0, 7 * s);
    ctx.restore();
    // Flags: poles at both ends of the line, checkered cloth waving on
    // the race clock.
    const wave = Math.sin((this.animT || 0) * 6) * 4;
    for (const side of [-1, 1]) {
      const py = side * (half + 34);
      ctx.fillStyle = '#d8d2c2';
      ctx.beginPath();
      ctx.arc(0, py, 4, 0, Math.PI * 2);
      ctx.fill();
      for (let r2 = 0; r2 < 3; r2++) {
        for (let c2 = 0; c2 < 5; c2++) {
          ctx.fillStyle = (r2 + c2) % 2 ? '#151515' : '#f5f2e8';
          ctx.fillRect(6 + c2 * 6, py - 9 + r2 * 6 + (side < 0 ? -wave : wave) * (c2 / 4), 6, 6);
        }
      }
    }
    ctx.restore();
  }

  drawMarks(ctx, marks) {
    const s = this.view.scale;
    ctx.lineCap = 'round';
    for (const m of marks) {
      ctx.strokeStyle = `rgba(20, 16, 12, ${m.alpha})`;
      ctx.lineWidth = 10 * s;
      ctx.beginPath();
      ctx.moveTo(this.w2sx(m.x1), this.w2sy(m.y1));
      ctx.lineTo(this.w2sx(m.x2), this.w2sy(m.y2));
      ctx.stroke();
    }
  }

  drawParticles(ctx, particles) {
    const s = this.view.scale;
    for (const p of particles) {
      const life = p.life / p.maxLife;
      if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(225, 220, 210, ${0.34 * life})`;
        ctx.beginPath();
        ctx.arc(this.w2sx(p.x), this.w2sy(p.y), p.size * (1.6 - life * 0.6) * s, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(214, 164, 102, ${0.5 * life})`;
        ctx.beginPath();
        ctx.arc(this.w2sx(p.x), this.w2sy(p.y), p.size * (1.4 - life * 0.5) * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(255, 190, 80, ${life})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.w2sx(p.x), this.w2sy(p.y));
        ctx.lineTo(this.w2sx(p.x - p.vx * 0.03), this.w2sy(p.y - p.vy * 0.03));
        ctx.stroke();
      }
    }
  }

  drawCar(ctx, car, isPlayer) {
    const x = this.w2sx(car.x);
    const y = this.w2sy(car.y);
    const s = this.view.scale;
    ctx.save();
    ctx.translate(x, y);
    // Soft shadow, offset toward the low sun.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(3, 4, 24 * s, 13 * s, car.angle, 0, Math.PI * 2);
    ctx.fill();
    // The body is drawn in world units under a uniform scale, so the car
    // keeps its true size against the track.
    ctx.rotate(car.angle);
    ctx.scale(s, s);
    const L = 21; // half length
    const W = 11; // half width
    // Wheels.
    ctx.fillStyle = '#17181c';
    for (const [wx, wy] of [[-13, -11], [13, -11], [-13, 11], [13, 11]]) {
      ctx.fillRect(wx - 4.5, wy - 3, 9, 6);
    }
    // Body by silhouette: wedge, hatch, GT, open-wheeler.
    ctx.fillStyle = car.color;
    ctx.strokeStyle = car.dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (car.shape === 'wedge') {
      ctx.moveTo(L, 0);
      ctx.lineTo(8, -W);
      ctx.lineTo(-L + 4, -W + 1);
      ctx.lineTo(-L, -W + 5);
      ctx.lineTo(-L, W - 5);
      ctx.lineTo(-L + 4, W - 1);
      ctx.lineTo(8, W);
    } else if (car.shape === 'hatch') {
      ctx.moveTo(L - 4, -W + 2);
      ctx.quadraticCurveTo(L, 0, L - 4, W - 2);
      ctx.lineTo(-L + 6, W);
      ctx.quadraticCurveTo(-L - 2, 0, -L + 6, -W);
    } else if (car.shape === 'gt') {
      ctx.moveTo(L + 2, 0);
      ctx.lineTo(L - 6, -W + 1);
      ctx.lineTo(-L + 8, -W);
      ctx.lineTo(-L, -W + 4);
      ctx.lineTo(-L, W - 4);
      ctx.lineTo(-L + 8, W);
      ctx.lineTo(L - 6, W - 1);
    } else {
      // Open-wheeler: a narrow spine, the wheels out in the open.
      ctx.moveTo(L, 0);
      ctx.lineTo(6, -W + 4);
      ctx.lineTo(-L + 2, -W + 4);
      ctx.lineTo(-L + 2, W - 4);
      ctx.lineTo(6, W - 4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (car.shape === 'gt') {
      // Rear wing.
      ctx.fillStyle = car.dark;
      ctx.fillRect(-L - 2, -W - 3, 4, W * 2 + 6);
    }
    if (car.shape === 'open') {
      // Exposed front and rear wheels, wider than the spine.
      ctx.fillStyle = '#17181c';
      for (const [wx, wy] of [[-14, -13], [12, -13], [-14, 13], [12, 13]]) {
        ctx.beginPath();
        ctx.arc(wx, wy, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Windshield and roof, told apart by the roof colour.
    ctx.fillStyle = '#1d2733';
    ctx.beginPath();
    ctx.moveTo(4, -W + 3);
    ctx.lineTo(10, -W + 5);
    ctx.lineTo(10, W - 5);
    ctx.lineTo(4, W - 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = car.roof;
    ctx.beginPath();
    ctx.roundRect(-8, -W + 4, 12, W * 2 - 8, 3);
    ctx.fill();
    ctx.restore();
    // Name tag above the car, and a marker for the player.
    ctx.save();
    ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isPlayer ? '#ffffff' : 'rgba(255, 246, 230, 0.85)';
    ctx.fillText(car.driver, x, y - 26 * s);
    if (isPlayer) {
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(x, y - 34 * s);
      ctx.lineTo(x - 6, y - 42 * s);
      ctx.lineTo(x + 6, y - 42 * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Speed lines: short streaks at the screen's edges, along the car's
  // direction of travel, that fade in past 170 km/h — speed you can see
  // in the frame, with no sound and no extra asset.
  drawSpeedLines(ctx, g) {
    const p = g.player;
    if (g.screen !== 'race' || p.kmh < 170) return;
    const strength = Math.min(1, (p.kmh - 170) / 90);
    const spd = Math.hypot(p.vx, p.vy) || 1;
    const dx = p.vx / spd;
    const dy = p.vy / spd;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 246, 230, ${0.5 * strength})`;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      // A deterministic scatter per frame, so the streaks shimmer instead
      // of jumping: seeded on the race clock, not on Math.random.
      const seed = Math.sin((g.raceTime * 7 + i * 2.7) * 12.9898) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const edge = i % 4;
      const along = frac * (edge < 2 ? VIEW_W : VIEW_H);
      const inset = 14 + ((i * 53) % 46);
      let x;
      let y;
      if (edge === 0) {
        x = along;
        y = inset;
      } else if (edge === 1) {
        x = along;
        y = VIEW_H - inset;
      } else if (edge === 2) {
        x = inset;
        y = along;
      } else {
        x = VIEW_W - inset;
        y = along;
      }
      const len = 26 + strength * 42;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - dx * len, y - dy * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // The drift score, floating over the car while it slides and popping
  // once when the slide ends — the drift reads in the frame, not only in
  // the HUD's corner.
  drawDriftScore(ctx, g) {
    const p = g.player;
    const popup = g.driftPopup;
    if (g.screen !== 'race') return;
    ctx.save();
    ctx.textAlign = 'center';
    if (p.drifting) {
      const gain = Math.max(0, Math.round(p.driftScore - g.driftStart));
      ctx.fillStyle = '#ffd23e';
      ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`DRIFT +${gain}`, this.w2sx(p.x), this.w2sy(p.y) - 52);
    } else if (popup) {
      const fade = Math.min(1, (popup.until - g.raceTime) / 0.5);
      ctx.fillStyle = `rgba(255, 210, 62, ${fade})`;
      ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(popup.text, this.w2sx(popup.x), this.w2sy(popup.y) - 52);
    }
    ctx.restore();
  }

  // ---- HUD and screens (screen space) ----

  panel(ctx, x, y, w, h, alpha = 0.82) {
    ctx.fillStyle = `rgba(16, 12, 10, ${alpha})`;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 210, 62, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  drawMinimap(ctx, g) {
    // The whole circuit, shrunk into the bottom-right corner, with every
    // car a dot on it: the track's shape stays readable at any zoom.
    const bx = 1030;
    const by = 606;
    const bw = 234;
    const bh = 150;
    this.panel(ctx, bx, by, bw, bh, 0.78);
    const ms = Math.min((bw - 24) / WORLD_W, (bh - 24) / WORLD_H);
    const mx = bx + (bw - WORLD_W * ms) / 2;
    const my = by + (bh - WORLD_H * ms) / 2;
    const pts = this.track.samples;
    ctx.beginPath();
    ctx.moveTo(mx + pts[0][0] * ms, my + pts[0][1] * ms);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(mx + pts[i][0] * ms, my + pts[i][1] * ms);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(240, 235, 215, 0.55)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Start line tick.
    const p0 = pts[0];
    ctx.fillStyle = '#f5f2e8';
    ctx.fillRect(mx + p0[0] * ms - 4, my + p0[1] * ms - 2, 8, 4);
    for (const car of g.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(mx + car.x * ms, my + car.y * ms, car === g.player ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car === g.player) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#cbbd9d';
    ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('TRACK', bx + 10, by + 16);
  }

  drawHud(ctx, g) {
    const p = g.player;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap and position.
    this.panel(ctx, 16, 14, 196, 86);
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(p.lap + 1, g.raceLaps)}/${g.raceLaps}`, 30, 50);
    ctx.fillStyle = '#f5ead2';
    ctx.font = 'bold 22px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(`P${p.position}  of  4`, 30, 82);
    // Position tower: the live battle, with the gap to the car ahead —
    // the race's drama, readable in every screenshot, not just the table.
    const tower = [...g.cars].sort((a, b) => a.position - b.position);
    this.panel(ctx, 16, 112, 196, 34 + tower.length * 30);
    ctx.fillStyle = '#cbbd9d';
    ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FIELD', 30, 134);
    tower.forEach((car, i) => {
      const y = 160 + i * 30;
      ctx.fillStyle = car.color;
      ctx.fillRect(30, y - 11, 12, 12);
      ctx.fillStyle = car === p ? '#ffd23e' : '#f5ead2';
      ctx.font = (car === p ? 'bold ' : '') + '17px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`P${car.position} ${car.driver}`, 48, y);
      ctx.textAlign = 'right';
      ctx.fillText(car.position === 1 ? 'LEADER' : `+${car.gapAhead.toFixed(1)}`, 198, y);
      ctx.textAlign = 'left';
    });
    // Top-centre: race time, last and best laps.
    this.panel(ctx, 490, 14, 300, 86);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5ead2';
    ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(fmtTime(g.raceTime), 640, 50);
    ctx.font = '16px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = '#cbbd9d';
    ctx.fillText(`LAST ${fmtTime(p.lastLap)}   BEST ${fmtTime(p.bestLap)}`, 640, 80);
    // Top-right: speed.
    this.panel(ctx, 1068, 14, 196, 86);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(`${Math.round(p.kmh)}`, 1232, 58);
    ctx.fillStyle = '#cbbd9d';
    ctx.font = '16px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('km/h', 1248, 84);
    // Speed bar under the number.
    const frac = Math.min(1, p.kmh / 260);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(1082, 88, 168, 6);
    ctx.fillStyle = frac > 0.92 ? '#ff5a3c' : '#ffd23e';
    ctx.fillRect(1082, 88, 168 * frac, 6);
    // Bottom: race progress — every car a dot on one strip.
    this.panel(ctx, 390, 726, 500, 58);
    ctx.fillStyle = '#cbbd9d';
    ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RACE', 404, 762);
    const bx = 460;
    const bw = 400;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(bx, 756, bw, 5);
    for (const car of g.cars) {
      const f = Math.min(1, car.progress / (g.raceLaps * g.track.length));
      const dx = bx + f * bw;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(dx, 758.5, car === p ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
      if (car === p) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    this.drawMinimap(ctx, g);
    // Drift score, only while it is fresh.
    if (g.driftFlash > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = `rgba(255, 210, 62, ${Math.min(1, g.driftFlash)})`;
      ctx.font = 'bold 22px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`DRIFT  +${Math.round(p.driftScore)}`, 30, 740);
    }
    // Overtake flash: a position gained reads in the frame for a second.
    if (g.overtake && g.raceTime < g.overtake.until) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7ee787';
      ctx.font = 'bold 28px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(g.overtake.text, 640, 134);
    }
    // Off-track warning.
    if (p.offTrack && g.screen === 'race') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb03c';
      ctx.font = 'bold 20px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText('IN THE SAND — SLOW', 640, 700);
    }
    // Mute state, top-right corner.
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(245, 234, 210, 0.75)';
    ctx.font = '15px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(g.muted ? 'M — sound off' : 'M — sound on', 1248, 122);
  }

  drawCountdown(ctx, g) {
    const cx = 640;
    const cy = 300;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const lit = g.countdownStep > i;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(cx - 90 + i * 90, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (g.countdownStep >= 3) {
      ctx.fillStyle = '#7ee787';
      ctx.font = 'bold 72px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText('GO!', cx, cy + 130);
    } else {
      ctx.fillStyle = '#f5ead2';
      ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText('GET READY…', cx, cy + 110);
    }
  }

  drawMessage(ctx, text, sub, color = '#ffd23e') {
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.font = 'bold 54px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(text, 640, 320);
    if (sub) {
      ctx.fillStyle = '#f5ead2';
      ctx.font = '24px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(sub, 640, 362);
    }
  }

  drawTitle(ctx, g) {
    ctx.fillStyle = 'rgba(20, 10, 6, 0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 76px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('EMBERLINE', 640, 132);
    ctx.fillStyle = '#f5ead2';
    ctx.font = 'bold 44px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('C I R C U I T', 640, 182);
    ctx.fillStyle = '#e8b06a';
    ctx.font = '20px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('Three circuits. Four cars. Three laps — one hairpin that punishes late braking.', 640, 216);
    // Car cards.
    const cards = g.carCards;
    for (const card of cards) {
      const sel = card.index === g.selectedCar;
      ctx.fillStyle = sel ? 'rgba(255, 210, 62, 0.92)' : 'rgba(16, 12, 10, 0.85)';
      roundRect(ctx, card.x, card.y, card.w, card.h, 12);
      ctx.fill();
      ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255, 210, 62, 0.4)';
      ctx.lineWidth = sel ? 3 : 1.5;
      ctx.stroke();
      const def = card.def;
      ctx.fillStyle = sel ? '#17100c' : '#f5ead2';
      ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`${card.index + 1} · ${def.name}`, card.x + card.w / 2, card.y + 36);
      ctx.fillStyle = sel ? '#17100c' : '#cbbd9d';
      ctx.font = '15px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(def.driver, card.x + card.w / 2, card.y + 60);
      // A top-down sketch of the car, drawn at card scale.
      ctx.save();
      ctx.translate(card.x + card.w / 2, card.y + 108);
      ctx.rotate(Math.PI / 2);
      ctx.scale(1.5, 1.5);
      this.drawCarSketch(ctx, def);
      ctx.restore();
      // Stat bars: top speed, acceleration, grip.
      const stats = [
        ['TOP SPEED', def.topSpeed / 260],
        ['ACCEL', def.accel / 1.3],
        ['GRIP', def.grip / 1.15],
      ];
      stats.forEach(([label, frac], i) => {
        const by = card.y + 168 + i * 24;
        ctx.textAlign = 'left';
        ctx.fillStyle = sel ? 'rgba(23, 16, 12, 0.75)' : 'rgba(203, 189, 157, 0.9)';
        ctx.font = '12px "Trebuchet MS", Verdana, sans-serif';
        ctx.fillText(label, card.x + 18, by);
        ctx.fillStyle = sel ? 'rgba(23, 16, 12, 0.25)' : 'rgba(255,255,255,0.16)';
        ctx.fillRect(card.x + 92, by - 9, 118, 8);
        ctx.fillStyle = def.color;
        ctx.fillRect(card.x + 92, by - 9, 118 * Math.min(1, frac), 8);
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = sel ? '#17100c' : '#cbbd9d';
      ctx.font = 'italic 13px "Trebuchet MS", Verdana, sans-serif';
      const words = def.blurb.split(' ');
      const mid = Math.ceil(words.length / 2);
      ctx.fillText(words.slice(0, mid).join(' '), card.x + card.w / 2, card.y + 252);
      ctx.fillText(words.slice(mid).join(' '), card.x + card.w / 2, card.y + 270);
    }
    // Circuit pills: two tracks, one tap to switch. The picked one is gold.
    for (const pill of g.trackPills) {
      const sel = pill.index === g.selectedTrack;
      ctx.fillStyle = sel ? 'rgba(255, 210, 62, 0.92)' : 'rgba(16, 12, 10, 0.85)';
      roundRect(ctx, pill.x, pill.y, pill.w, pill.h, 13);
      ctx.fill();
      ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255, 210, 62, 0.4)';
      ctx.lineWidth = sel ? 2 : 1.5;
      ctx.stroke();
      ctx.fillStyle = sel ? '#17100c' : '#f5ead2';
      ctx.font = 'bold 14px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`TRACK · ${pill.label}`, pill.x + pill.w / 2, pill.y + 18);
    }
    // Start button.
    const b = g.startButton;
    ctx.fillStyle = '#e8442e';
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.strokeStyle = '#ffd23e';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('START RACE  ▶', b.x + b.w / 2, b.y + 40);
    ctx.fillStyle = '#cbbd9d';
    ctx.font = '17px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('W / ↑ accelerate · S / ↓ brake · ← → steer · SPACE handbrake · T track · R restart · P pause · M sound', 640, 752);
    ctx.fillText('Click a car or a track, or press 1–4 / T, then ENTER or click START RACE.', 640, 778);
  }

  // A small top-down car sketch for the title cards, reusing the shapes.
  drawCarSketch(ctx, def) {
    const L = 21;
    const W = 11;
    ctx.fillStyle = '#17181c';
    for (const [wx, wy] of [[-13, -11], [13, -11], [-13, 11], [13, 11]]) {
      ctx.fillRect(wx - 4.5, wy - 3, 9, 6);
    }
    ctx.fillStyle = def.color;
    ctx.beginPath();
    if (def.shape === 'wedge') {
      ctx.moveTo(L, 0);
      ctx.lineTo(8, -W);
      ctx.lineTo(-L + 4, -W + 1);
      ctx.lineTo(-L, W - 1);
      ctx.lineTo(8, W);
    } else if (def.shape === 'hatch') {
      ctx.moveTo(L - 4, -W + 2);
      ctx.quadraticCurveTo(L, 0, L - 4, W - 2);
      ctx.lineTo(-L + 6, W);
      ctx.lineTo(-L + 6, -W);
    } else if (def.shape === 'gt') {
      ctx.moveTo(L + 2, 0);
      ctx.lineTo(L - 6, -W + 1);
      ctx.lineTo(-L + 8, -W);
      ctx.lineTo(-L, W);
      ctx.lineTo(L - 6, W - 1);
    } else {
      ctx.moveTo(L, 0);
      ctx.lineTo(6, -W + 4);
      ctx.lineTo(-L + 2, -W + 4);
      ctx.lineTo(-L + 2, W - 4);
      ctx.lineTo(6, W - 4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d2733';
    ctx.fillRect(2, -W + 4, 8, W * 2 - 8);
    ctx.fillStyle = def.roof;
    ctx.fillRect(-8, -W + 5, 10, W * 2 - 10);
  }

  drawResults(ctx, g) {
    ctx.fillStyle = 'rgba(20, 10, 6, 0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const r = g.results;
    ctx.textAlign = 'center';
    ctx.fillStyle = r.playerWon ? '#7ee787' : '#ffd23e';
    ctx.font = 'bold 58px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(r.headline, 640, 118);
    ctx.fillStyle = '#f5ead2';
    ctx.font = '22px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(r.subline, 640, 156);
    // Table.
    const tx = 340;
    const tw = 600;
    this.panel(ctx, tx, 190, tw, 300, 0.88);
    ctx.font = 'bold 17px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = '#cbbd9d';
    ctx.textAlign = 'left';
    ctx.fillText('POS', tx + 24, 224);
    ctx.fillText('DRIVER', tx + 96, 224);
    ctx.fillText('CAR', tx + 250, 224);
    ctx.fillText('BEST LAP', tx + 380, 224);
    ctx.fillText('TIME / GAP', tx + 486, 224);
    ctx.strokeStyle = 'rgba(255, 210, 62, 0.4)';
    ctx.beginPath();
    ctx.moveTo(tx + 16, 238);
    ctx.lineTo(tx + tw - 16, 238);
    ctx.stroke();
    r.rows.forEach((row, i) => {
      const y = 272 + i * 52;
      const me = row.isPlayer;
      ctx.fillStyle = me ? '#ffd23e' : '#f5ead2';
      ctx.font = (me ? 'bold ' : '') + '21px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(`${row.pos}`, tx + 24, y);
      // The player's driver is already named YOU; other rows get the tag.
      ctx.fillText(row.driver + (me && row.driver !== 'YOU' ? '  (YOU)' : ''), tx + 96, y);
      ctx.fillText(row.car, tx + 250, y);
      ctx.fillText(fmtTime(row.bestLap), tx + 380, y);
      ctx.fillText(row.time, tx + 486, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8b06a';
    ctx.font = '19px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(`Your drift score: ${Math.round(r.driftScore)} pts  ·  Best lap ${fmtTime(r.bestLap)}`, 640, 524);
    // Buttons.
    for (const b of g.resultButtons) {
      ctx.fillStyle = b.primary ? '#e8442e' : 'rgba(16, 12, 10, 0.85)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 12);
      ctx.fill();
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + 34);
    }
    ctx.fillStyle = '#cbbd9d';
    ctx.font = '16px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('R — race again with this car · C — change car', 640, 690);
  }

  drawPaused(ctx) {
    ctx.fillStyle = 'rgba(20, 10, 6, 0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.drawMessage(ctx, 'PAUSED', 'P — resume · R — restart the race');
  }

  // The frame: desert, track, marks, particles, cars, then the HUD and
  // whichever screen sits on top. A wall scrape shakes the world layers
  // only — the HUD stays steady, so it never slides off the road.
  draw(g) {
    const ctx = this.ctx;
    this.animT = g.raceTime; // the flags wave on the race clock
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    if (g.shake > 0.02) {
      const s = g.shake * CAMERA.shakeMax;
      ctx.translate((Math.random() - 0.5) * 2 * s, (Math.random() - 0.5) * 2 * s);
    }
    this.drawDesert(ctx);
    this.drawTrack(ctx);
    this.drawMarks(ctx, g.marks);
    this.drawParticles(ctx, g.particles);
    const ordered = [...g.cars].sort((a, b) => a.y - b.y);
    for (const car of ordered) this.drawCar(ctx, car, car === g.player);
    this.drawDriftScore(ctx, g);
    ctx.restore();
    this.drawSpeedLines(ctx, g);
    // The results screen carries its own table over the whole circuit, so
    // the race HUD stays off it — no timer panel behind the headline.
    if (g.screen === 'race' || g.screen === 'countdown' || g.screen === 'paused') {
      this.drawHud(ctx, g);
    }
    if (g.screen === 'title') this.drawTitle(ctx, g);
    if (g.screen === 'countdown') this.drawCountdown(ctx, g);
    if (g.screen === 'race' && g.banner) {
      this.drawMessage(ctx, g.banner.text, g.banner.sub, g.banner.color);
    }
    if (g.screen === 'paused') this.drawPaused(ctx);
    if (g.screen === 'results') this.drawResults(ctx, g);
    // Dusk vignette, over everything but the screens' own panels.
    const v = ctx.createRadialGradient(640, 400, 320, 640, 400, 780);
    v.addColorStop(0, 'rgba(40, 16, 8, 0)');
    v.addColorStop(1, 'rgba(40, 16, 8, 0.28)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
