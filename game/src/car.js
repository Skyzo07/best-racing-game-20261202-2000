// Emberline Circuit — the cars' bodies and how they move.
// Arcade physics with a real drift model: a car's velocity is split into
// forward and sideways parts every step. Grip kills the sideways part —
// unless the driver is handbraking or steering hard at speed, in which case
// the tail steps out, the tyres smoke, and the marks stay on the road.

import { PHYSICS } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class Car {
  constructor(def, x, y, angle) {
    this.def = def;
    this.name = def.name;
    this.driver = def.driver;
    this.color = def.color;
    this.dark = def.dark;
    this.roof = def.roof;
    this.shape = def.shape;
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.vx = 0;
    this.vy = 0;
    this.steer = 0; // -1..1, smoothed
    this.speed = 0; // forward speed, px/s
    this.slip = 0; // sideways speed, px/s — the drift readout
    this.drifting = false;
    this.offTrack = false;
    this.scraping = false;
    this.lap = 0;
    this.index = 0; // nearest centreline sample
    this.progress = 0; // race distance: lap * lapLength + arc
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.driftScore = 0;
    this.position = 4;
    this.gapToLeader = 0;
    this.gapAhead = 0;
    this.distanceDriven = 0;
  }

  get topSpeedPx() {
    return this.def.topSpeed / PHYSICS.kmhPerPx;
  }

  get kmh() {
    return Math.abs(this.speed) * PHYSICS.kmhPerPx;
  }

  reset(x, y, angle) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.vx = 0;
    this.vy = 0;
    this.steer = 0;
    this.speed = 0;
    this.slip = 0;
    this.drifting = false;
    this.offTrack = false;
    this.scraping = false;
    this.lap = 0;
    this.index = 0;
    this.progress = 0;
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lapStart = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.driftScore = 0;
    this.position = 4;
    this.gapToLeader = 0;
    this.gapAhead = 0;
    this.distanceDriven = 0;
  }

  // One physics step. `drive` is { throttle: 0..1, brake: 0..1,
  // steer: -1..1, handbrake: bool }. `surface` is 'road' | 'sand' | 'wall'.
  // Returns events the game turns into particles and sound.
  step(drive, surface, dt) {
    const events = { smoke: false, sparks: false, dust: false };
    const fx = Math.cos(this.angle);
    const fy = Math.sin(this.angle);
    // Split velocity into forward and sideways parts, in the car's frame.
    let forward = this.vx * fx + this.vy * fy;
    let lateral = -this.vx * fy + this.vy * fx;

    // Steering: full lock at low speed, less as the car gets faster, and
    // the wheel itself takes a moment to turn — no instant direction flips.
    const speedFactor =
      PHYSICS.steerAtSpeed +
      (1 - PHYSICS.steerAtSpeed) * Math.max(0, 1 - Math.abs(forward) / this.topSpeedPx);
    const steerTarget = clamp(drive.steer, -1, 1);
    const steerRate = 6 * dt;
    this.steer += clamp(steerTarget - this.steer, -steerRate, steerRate);
    const wantDrift = drive.handbrake || (Math.abs(this.steer) > 0.82 && Math.abs(forward) > 300);
    // A sliding car still answers the wheel, but lazily: full lock while
    // drifting would spin it, so the yaw rate is damped to hold the slide.
    const yawDamp = wantDrift ? 0.55 : 1;
    this.angle += this.steer * PHYSICS.steerRate * yawDamp * speedFactor * clamp(Math.abs(forward) / 140, 0, 1) * dt * Math.sign(forward || 1);

    // Re-split after the heading changed, then apply the forces.
    const nfx = Math.cos(this.angle);
    const nfy = Math.sin(this.angle);
    forward = this.vx * nfx + this.vy * nfy;
    lateral = -this.vx * nfy + this.vy * nfx;

    // Engine and brakes, scaled by the car's personality.
    if (drive.throttle > 0) {
      const top = this.topSpeedPx * (surface === 'sand' ? PHYSICS.offTrackTop : 1);
      if (forward < top) {
        forward += PHYSICS.engineForce * this.def.accel * drive.throttle * dt * (1 - Math.max(0, forward) / (top * 1.15));
      }
    }
    if (drive.brake > 0) {
      if (forward > 12) forward -= PHYSICS.brakeForce * drive.brake * dt;
      else forward -= PHYSICS.engineForce * 0.55 * drive.brake * dt; // reverse
      if (forward < -PHYSICS.reverseTop) forward = -PHYSICS.reverseTop;
    }

    // Drag: rolling resistance plus air drag that grows with speed.
    const drag = PHYSICS.rollingDrag + PHYSICS.drag * Math.abs(forward) * 0.12;
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), drag * dt);
    if (surface === 'sand') {
      forward -= Math.sign(forward) * Math.min(Math.abs(forward), PHYSICS.offTrackDrag * 90 * dt);
      events.dust = Math.abs(forward) > 60;
    }

    // Grip: the sideways velocity decays toward zero. A drifting car keeps
    // much more of it, which is exactly what a drift looks like.
    const grip = wantDrift
      ? drive.handbrake
        ? PHYSICS.handbrakeGrip
        : PHYSICS.driftGrip
      : PHYSICS.gripLateral * this.def.grip;
    lateral -= lateral * Math.min(1, grip * dt);
    this.slip = lateral;
    this.drifting = wantDrift && Math.abs(lateral) > 55 && Math.abs(forward) > 200;
    if (this.drifting) events.smoke = true;

    // Recompose the velocity from the car's frame.
    this.vx = nfx * forward - nfy * lateral;
    this.vy = nfy * forward + nfx * lateral;
    this.speed = forward;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.distanceDriven += Math.abs(forward) * dt;

    if (this.drifting) {
      // A drifted metre is worth 1.2 points; 50 world px read as a metre.
      this.driftScore += Math.abs(forward) * dt * 0.02 * 1.2;
    }

    this.offTrack = surface !== 'road';
    this.scraping = false;
    return events;
  }

  // The soft wall at the edge of the runoff: push the car back toward the
  // road and scrub speed, with sparks if it arrived quickly.
  hitWall(near) {
    const px = this.x - near[0];
    const py = this.y - near[1];
    const d = Math.hypot(px, py) || 1;
    const nx = px / d;
    const ny = py / d;
    const into = this.vx * nx + this.vy * ny;
    if (into > 0) {
      this.vx -= nx * into * (1 + PHYSICS.wallBounce);
      this.vy -= ny * into * (1 + PHYSICS.wallBounce);
      this.scraping = Math.abs(into) > 120;
      return this.scraping;
    }
    return false;
  }
}

// Two cars bumping: push them apart and trade a little of the closing speed
// so a nudge reads as a nudge instead of a ghost pass-through.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PHYSICS.collisionRadius * 2;
  if (d >= min || d === 0) return false;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = (min - d) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const push = -rel * 0.45;
    a.vx -= nx * push;
    a.vy -= ny * push;
    b.vx += nx * push;
    b.vy += ny * push;
  }
  return true;
}
