// Emberline Circuit — the rival drivers.
// Each rival steers at a point on the racing line ahead of its nose, brakes
// when the corner coming up is tighter than its courage, and gets a small
// pace swing from the rubber band: a rival far ahead of the player eases
// off, one far behind digs in. The field stays a race, not a procession.

import { AI } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class RivalDriver {
  constructor(car, skillIndex) {
    this.car = car;
    this.skill = AI.skill[skillIndex % AI.skill.length];
    this.wander = (skillIndex * 37) % 29; // a personal offset off the line
    this.wobblePhase = skillIndex * 2.1;
    this.time = 0;
  }

  // Decide throttle, brake and steering for this step. `player` is the
  // human car, used only for the rubber band.
  drive(track, player, dt) {
    this.time += dt;
    const car = this.car;
    const speed = Math.abs(car.speed);

    // Off the road, the race waits: steer for the asphalt just ahead
    // instead of the far racing line, so a wide corner exit costs a tenth
    // of a second instead of a crawl through the sand at 40% pace. (The
    // old code only did this once the car had nearly stopped, so a rival
    // could wallow at 50 km/h for a whole sector — Mirrorline's S-curves
    // and sweeper kept two rivals out there for seconds at a time.)
    if (car.offTrack) {
      const home = track.pointAhead(car.index, 160);
      const wantHome = Math.atan2(home[1] - car.y, home[0] - car.x);
      return {
        throttle: 0.8,
        brake: 0,
        steer: clamp(angleDiff(wantHome, car.angle) * 2.4, -1, 1),
        handbrake: false,
      };
    }

    let look = AI.lookaheadBase + speed * AI.lookaheadPerSpeed;
    // A tight corner ahead shortens the look: aiming 800 px past a
    // hairpin cuts the corner and runs the car wide off the outside.
    const cornerNear = track.curvatureAhead(car.index, look * 0.8);
    look = look * (1 - 0.45 * cornerNear);

    // The aim point: the centreline ahead, shifted sideways by this
    // driver's wandering line so rivals don't stack up single file.
    const sway =
      Math.sin(this.time * 0.45 + this.wobblePhase) * track.halfWidth * 0.21;
    const aim = track.pointAhead(car.index, look);
    const near = track.nearest(aim[0], aim[1], car.index);
    const side = clamp(this.wander + sway, -track.halfWidth * 0.55, track.halfWidth * 0.55);
    const tx = near.tangent[0];
    const ty = near.tangent[1];
    const ax = aim[0] - ty * side;
    const ay = aim[1] + tx * side;
    const wantAngle = Math.atan2(ay - car.y, ax - car.x);
    const steer = clamp(angleDiff(wantAngle, car.angle) * 2.4, -1, 1);

    // Corner ahead: brake early when the road tightens, coast through the
    // medium stuff, flat out on the straights.
    const tight = track.curvatureAhead(car.index, look * 0.8);
    const tighter = track.curvatureAhead(car.index, look * 1.5);
    const corner = Math.max(tight, tighter * 0.85);

    // Rubber band: the gap to the player in metres of race distance.
    const gap = player ? player.progress - car.progress : 0;
    const band = clamp(gap * 0.00012, -AI.rubberBand, AI.rubberBand);
    const pace = this.skill * (1 + band);

    // Target speed for the corner ahead: a hairpin wants ~90 km/h, a
    // sweeper ~170, a straight whatever the car has.
    const cornerTop = 560 - corner * 340; // px/s
    let target = Math.min(car.topSpeedPx * pace, cornerTop * (0.9 + 0.1 * pace));
    if (car.offTrack) target = Math.min(target, car.topSpeedPx * 0.4);

    let throttle = 0;
    let brake = 0;
    if (speed < target) throttle = 1;
    else if (speed > target + 40) brake = 1;
    else if (corner > AI.brakeCorner && speed > cornerTop * 0.8) brake = 0.7;

    return { throttle, brake, steer, handbrake: false };
  }
}
