// Emberline Circuit — the game itself.
// A state machine (title → countdown → race → results, with pause), the
// race rules (laps, positions, finish), the particles and tyre marks, and
// the debug hooks the playtest probe drives through. The renderer draws
// whatever this state says; nothing here draws a pixel.

import {
  VIEW_W,
  VIEW_H,
  WORLD_W,
  WORLD_H,
  RACE_LAPS,
  CARS,
  TRACKS,
  CAMERA,
  COUNTDOWN_STEP_MS,
  GRID_SPACING_X,
  GRID_SPACING_Y,
  GRID_BACK_OFFSET,
  PARTICLE_CAP,
  MARK_CAP,
} from './config.js';
import { Track } from './track.js';
import { Car, collideCars } from './car.js';
import { RivalDriver } from './rivals.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Renderer } from './render.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

const canvas = document.getElementById('game');
document.body.classList.remove('nojs');

// The active circuit: Emberline by default, Mirrorline when the title
// screen picks it. `track` is a `let` because switching circuits swaps
// the whole Track — the renderer, the game state and the debug hooks all
// read it through useTrack, never a stale copy.
let track = new Track(TRACKS[0].points);
const renderer = new Renderer(canvas, track);
const input = new Input(canvas);
const sound = new Sound();
input.onFirstGesture = () => sound.ensure();

// ---- game state ----
const game = {
  screen: 'title',
  track,
  raceLaps: RACE_LAPS,
  selectedTrack: 0,
  cars: [],
  player: null,
  drivers: [],
  selectedCar: 0,
  raceTime: 0,
  countdownT: 0,
  countdownStep: 0,
  paused: false,
  muted: false,
  banner: null,
  driftFlash: 0,
  driftActive: false,
  driftStart: 0,
  driftPopup: null,
  overtake: null,
  overtakeCount: 0,
  prevPlayerPos: 4,
  lastOvertakeAt: -99,
  shake: 0,
  finishAt: null,
  // The camera: overview (whole circuit) on the title and results screens,
  // a zoomed follow view in the race. Main owns the target; the renderer
  // only applies it.
  cam: {
    scale: Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H),
    cx: WORLD_W / 2,
    cy: WORLD_H / 2,
  },
  particles: [],
  marks: [],
  results: null,
  carCards: [],
  startButton: { x: 480, y: 580, w: 320, h: 60 },
  resultButtons: [],
};

// Title-screen car cards: four across, computed once.
{
  const cw = 280;
  const ch = 290;
  const gap = 20;
  const x0 = (VIEW_W - (cw * 4 + gap * 3)) / 2;
  CARS.forEach((def, i) => {
    game.carCards.push({ index: i, def, x: x0 + i * (cw + gap), y: 250, w: cw, h: ch });
  });
  game.resultButtons = [
    { label: 'RACE AGAIN', primary: true, x: 380, y: 590, w: 260, h: 56 },
    { label: 'CHANGE CAR', primary: false, x: 640, y: 590, w: 260, h: 56 },
  ];
  // Title-screen circuit pills, between the car cards and START RACE.
  const pillW = 176;
  const pillGap = 16;
  const pillX0 = (VIEW_W - (pillW * TRACKS.length + pillGap * (TRACKS.length - 1))) / 2;
  game.trackPills = TRACKS.map((t, i) => ({
    index: i,
    label: t.name.toUpperCase(),
    x: pillX0 + i * (pillW + pillGap),
    y: 542,
    w: pillW,
    h: 26,
  }));
}

// Switch circuits from the title screen (or the probe): rebuild the track,
// re-point the renderer and the game state at it, and re-park the grid.
function useTrack(i) {
  const next = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
  if (next === game.selectedTrack && game.track === track) return;
  game.selectedTrack = next;
  track = new Track(TRACKS[next].points);
  renderer.track = track;
  game.track = track;
  if (game.screen === 'title') buildCars();
}

// Grid slots: two rows of two behind the start line, facing down the
// straight. The player always takes the back row — overtaking is the game.
function gridSlots() {
  const pose = track.startPose();
  const tx = Math.cos(pose.angle);
  const ty = Math.sin(pose.angle);
  const nx = -ty;
  const ny = tx;
  const slots = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const back = GRID_BACK_OFFSET + row * GRID_SPACING_X;
      const side = (col === 0 ? -1 : 1) * (GRID_SPACING_Y / 2);
      slots.push({
        x: pose.x - tx * back + nx * side,
        y: pose.y - ty * back + ny * side,
        angle: pose.angle,
      });
    }
  }
  return slots;
}

function buildCars() {
  const slots = gridSlots();
  const defs = CARS.map((d, i) => d);
  // Player's pick goes to the back row (slots 2 and 3); rivals fill the rest.
  const order = [1, 0, 3, 2];
  const chosen = defs[game.selectedCar];
  const rivalDefs = defs.filter((d) => d !== chosen);
  const cars = [];
  const drivers = [];
  // Slot order: front row first, so the player starts last.
  const grid = [rivalDefs[0], rivalDefs[1], rivalDefs[2], chosen];
  grid.forEach((def, i) => {
    const slot = slots[order[i]];
    const car = new Car(def, slot.x, slot.y, slot.angle);
    cars.push(car);
    if (def !== chosen) drivers.push(new RivalDriver(car, drivers.length));
  });
  game.cars = cars;
  game.player = cars.find((c) => c.def === chosen);
  game.drivers = drivers;
  game.particles = [];
  game.marks = [];
  game.raceTime = 0;
  game.countdownT = 0;
  game.countdownStep = 0;
  game.banner = null;
  game.driftFlash = 0;
  game.driftActive = false;
  game.driftPopup = null;
  game.overtake = null;
  game.overtakeCount = 0;
  game.prevPlayerPos = 4;
  game.lastOvertakeAt = -99;
  game.shake = 0;
  game.finishAt = null;
  game.results = null;
  // Every car starts just behind the line with the mid-lap flag clear, so
  // the first crossing starts lap 1 instead of finishing one.
  for (const car of cars) {
    car.seenMid = false;
    car.sortKey = 0;
    const near = track.nearest(car.x, car.y, 0);
    car.index = near.index;
  }
}

function startRace() {
  buildCars();
  game.screen = 'countdown';
  sound.ensure();
}

function showBanner(text, sub, color, seconds = 1.6) {
  game.banner = { text, sub: sub || '', color: color || '#ffd23e', until: game.raceTime + seconds };
}

function sortKeyOf(car) {
  if (car.finished) return RACE_LAPS * track.length + (10000 - car.finishTime);
  return track.raceDistance(car.lap, car.index);
}

function updatePositions() {
  const sorted = [...game.cars].sort((a, b) => sortKeyOf(b) - sortKeyOf(a));
  sorted.forEach((car, i) => {
    car.position = i + 1;
    car.sortKey = sortKeyOf(car);
    car.progress = car.finished
      ? RACE_LAPS * track.length
      : track.raceDistance(car.lap, car.index);
  });
  // The gap to the car ahead, in seconds — the position tower's numbers,
  // and the overtake flash's trigger. Progress, not sortKey: a finished
  // car's sortKey carries a synthetic bonus that would read as a 25 s gap
  // to a rival a car-length behind it at the flag.
  sorted.forEach((car, i) => {
    car.gapAhead = i === 0 ? 0 : (sorted[i - 1].progress - car.progress) / Math.max(60, Math.abs(car.speed));
  });
  const leader = sorted[0];
  const p = game.player;
  p.gapToLeader =
    leader === p ? 0 : (leader.sortKey - p.sortKey) / Math.max(60, Math.abs(p.speed));
  // A position gained reads in the frame for a second — but never more
  // than once every three seconds, so a wheel-to-wheel swap does not spam.
  if (game.screen === 'race' && p.position < game.prevPlayerPos) {
    if (game.raceTime - game.lastOvertakeAt > 3) {
      game.overtake = { text: `P${p.position} — OVERTAKE!`, until: game.raceTime + 1.2 };
      game.overtakeCount += 1;
      game.lastOvertakeAt = game.raceTime;
    }
  }
  game.prevPlayerPos = p.position;
}

// A car crossed the start line forward after passing mid-lap: a lap done.
function checkLap(car) {
  const prev = car.prevIndex;
  const now = car.index;
  const n = track.count;
  if (prev === undefined) {
    car.prevIndex = now;
    return;
  }
  // Mid-lap only counts when the car passes the halfway mark driving
  // forward through it. The grid parks behind the line at an index past
  // halfway, so a plain "index > half" test would arm the lap before the
  // race even starts and the first crossing would time a one-second lap.
  // The step guard matters: the start-line wrap itself jumps from a high
  // index to a low one, and must not clear the flag it is about to use.
  const step = now - prev;
  if (step > 0 && step < n / 4 && prev < n / 2 && now >= n / 2) car.seenMid = true;
  if (step < 0 && step > -n / 4 && prev >= n / 2 && now < n / 2) car.seenMid = false;
  const crossedForward = prev > n - 120 && now < 120;
  const crossedBack = prev < 120 && now > n - 120;
  if (crossedForward && car.seenMid && !car.finished) {
    car.seenMid = false;
    car.lap += 1;
    const lapTime = game.raceTime - car.lapStart;
    car.lapStart = game.raceTime;
    car.lastLap = lapTime;
    car.lapTimes.push(lapTime);
    if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
    if (car === game.player) {
      if (car.lap < RACE_LAPS) {
        sound.lapChime();
        showBanner(car.lap === RACE_LAPS - 1 ? 'FINAL LAP' : `LAP ${car.lap + 1}`, car.lap === RACE_LAPS - 1 ? 'Make it count.' : '', '#ffd23e', 1.4);
      }
    }
    if (car.lap >= RACE_LAPS) {
      car.finished = true;
      car.finishTime = game.raceTime;
      if (car === game.player) {
        sound.finishFanfare();
        showBanner('FINISH!', '', '#7ee787', 1.6);
        // Let the moment land before the results table takes over.
        game.finishAt = game.raceTime;
      }
    }
  } else if (crossedBack && car.lap > 0) {
    car.lap -= 1;
    car.seenMid = false;
  }
  car.prevIndex = now;
}

function spawnParticle(kind, x, y, vx, vy, size, life) {
  if (game.particles.length >= PARTICLE_CAP) game.particles.shift();
  game.particles.push({ kind, x, y, vx, vy, size, life, maxLife: life });
}

function stepCar(car, drive, dt) {
  const surface = track.surfaceAt(car.x, car.y, car.index);
  const events = car.step(drive, surface.kind, dt);
  const near = track.nearest(car.x, car.y, car.index);
  car.index = near.index;
  if (surface.kind === 'wall') {
    const closest = track.samples[near.index];
    if (car.hitWall(closest)) {
      for (let i = 0; i < 6; i++) {
        spawnParticle('spark', car.x, car.y, (Math.random() - 0.5) * 300, (Math.random() - 0.5) * 300, 3, 0.35);
      }
    }
  }
  if (events.smoke) {
    const bx = car.x - Math.cos(car.angle) * 16;
    const by = car.y - Math.sin(car.angle) * 16;
    spawnParticle('smoke', bx + (Math.random() - 0.5) * 10, by + (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 9 + Math.random() * 6, 0.9);
    // Tyre marks from the rear wheels while the tail is out.
    const rx = Math.cos(car.angle);
    const ry = Math.sin(car.angle);
    const px = -ry;
    const py = rx;
    for (const side of [-1, 1]) {
      const wx = car.x - rx * 15 + px * side * 10;
      const wy = car.y - ry * 15 + py * side * 10;
      const prev = car['markPrev' + side];
      if (prev) {
        game.marks.push({ x1: prev[0], y1: prev[1], x2: wx, y2: wy, alpha: 0.5 });
        if (game.marks.length > MARK_CAP) game.marks.splice(0, game.marks.length - MARK_CAP);
      }
      car['markPrev' + side] = [wx, wy];
    }
  } else {
    car['markPrev-1'] = null;
    car['markPrev1'] = null;
  }
  if (events.dust) {
    spawnParticle('dust', car.x, car.y, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 8 + Math.random() * 6, 0.7);
  }
  return events;
}

function buildResults() {
  const sorted = [...game.cars].sort((a, b) => sortKeyOf(b) - sortKeyOf(a));
  const p = game.player;
  const rows = sorted.map((car, i) => {
    let time;
    if (car.finished) time = fmtTime(car.finishTime);
    else {
      // Projected gap: the distance left, at the pace the car is holding.
      const remaining = RACE_LAPS * track.length - car.sortKey;
      const pace = Math.max(80, Math.abs(car.speed));
      time = `+${(remaining / pace).toFixed(1)}s`;
    }
    return {
      pos: i + 1,
      driver: car.driver,
      car: car.name,
      bestLap: car.bestLap,
      time,
      isPlayer: car === p,
    };
  });
  const won = p.position === 1;
  return {
    playerWon: won,
    headline: won ? 'YOU WIN!' : `P${p.position} — SO CLOSE`,
    subline: won
      ? 'Emberline is yours. The desert remembers fast drivers.'
      : 'The hairpin is where races are won. Go again — brake earlier.',
    rows,
    driftScore: p.driftScore,
    bestLap: p.bestLap,
  };
}

// ---- debug hooks: the playtest probe stages real play through these ----
const debugDriver = new RivalDriver(game.player || new Car(CARS[0], 0, 0, 0), 0);
const api = {
  game,
  get track() {
    return track;
  },
  state() {
    const p = game.player;
    return {
      screen: game.screen,
      track: TRACKS[game.selectedTrack].id,
      trackName: TRACKS[game.selectedTrack].name,
      camScale: game.cam.scale,
      lap: p ? p.lap : 0,
      displayLap: p ? Math.min(p.lap + 1, RACE_LAPS) : 1,
      position: p ? p.position : 4,
      speedKmh: p ? Math.round(p.kmh) : 0,
      raceTime: game.raceTime,
      finished: p ? p.finished : false,
      bestLap: p ? p.bestLap : null,
      lastLap: p ? p.lastLap : null,
      driftScore: p ? Math.round(p.driftScore) : 0,
      offTrack: p ? p.offTrack : false,
      overtakes: game.overtakeCount,
      gaps: game.cars.map((c) => ({ driver: c.driver, pos: c.position, gap: +(c.gapAhead || 0).toFixed(2) })),
      decorKinds: [...new Set(track.decor.map((d) => d.kind))],
      cars: game.cars.map((c) => ({ driver: c.driver, lap: c.lap, pos: c.position, finished: c.finished })),
    };
  },
  startRun() {
    startRace();
  },
  selectCar(i) {
    game.selectedCar = clamp(i, 0, CARS.length - 1);
  },
  // Switch circuits (0 Emberline, 1 Mirrorline) — the probe's second-track race.
  selectTrack(i) {
    useTrack(i);
  },
  // Drive the player's car with the rival brain for `seconds` of game
  // time: the probe's full-race playthrough, through the same physics.
  // The live loop stands aside while this runs, so the two never step
  // the same frame twice.
  async debugDrive(seconds) {
    const steps = Math.round(seconds * 60);
    game.debugDriving = true;
    try {
      for (let i = 0; i < steps; i++) {
        if (game.screen !== 'race') break;
        debugDriver.car = game.player;
        const d = debugDriver.drive(track, game.player, 1 / 60);
        stepAll(d, 1 / 60);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      game.debugDriving = false;
    }
  },
  // Put the player a lap from the flag: lap 2, just before the line.
  setNearFinish() {
    const p = game.player;
    p.lap = RACE_LAPS - 1;
    const idx = track.count - 40;
    const pt = track.samples[idx];
    const q = track.samples[(idx + 1) % track.count];
    p.x = pt[0];
    p.y = pt[1];
    p.angle = Math.atan2(q[1] - pt[1], q[0] - pt[0]);
    p.vx = Math.cos(p.angle) * 300;
    p.vy = Math.sin(p.angle) * 300;
    p.index = idx;
    p.prevIndex = idx;
    p.seenMid = true;
    p.lapStart = game.raceTime;
  },
  // Stage a wheel-to-wheel duel for the cover shot: lap 2, start straight,
  // the player hunting the leader with two rivals on the tail — a real
  // render of the game's own code, with lap histories seeded from the
  // probe's measured laps (~23 s), the same honest staging as the other
  // shots. The straight, not the S-curves: at 195 km/h an unsteered car
  // leaves the road in half a second, and the cover must show a race, not
  // a car in the sand.
  stageDuel() {
    const p = game.player;
    const t = track;
    game.raceTime = 40.2;
    p.lap = 1;
    p.lapTimes = [23.1];
    p.bestLap = 22.68;
    p.lastLap = 23.1;
    p.lapStart = 17.1;
    p.driftScore = 64;
    // Player on the start straight (sample ~60), rolling at 195 km/h.
    const idx = 60;
    const pt = t.samples[idx];
    const q = t.samples[(idx + 1) % t.count];
    p.x = pt[0];
    p.y = pt[1];
    p.angle = Math.atan2(q[1] - pt[1], q[0] - pt[0]);
    p.vx = Math.cos(p.angle) * 464;
    p.vy = Math.sin(p.angle) * 464;
    p.index = idx;
    p.prevIndex = idx;
    p.seenMid = true;
    // The leader 70 px ahead, a car-length to the left; a third car 130 px
    // back on the tail; the fourth 260 px back — the whole field in one
    // frame, so the position tower reads a tight four-car battle.
    const rivals = game.cars.filter((c) => c !== p);
    const spots = [
      { ahead: 70, side: -28, best: 22.9 },
      { ahead: -130, side: 30, best: 23.4 },
      { ahead: -260, side: -30, best: 23.8 },
    ];
    rivals.slice(0, 3).forEach((car, k) => {
      const sp = spots[k];
      const a = t.pointAhead(idx, sp.ahead);
      const b = t.pointAhead(idx, sp.ahead + 10);
      const tx = b[0] - a[0];
      const ty = b[1] - a[1];
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      car.x = a[0] + nx * sp.side;
      car.y = a[1] + ny * sp.side;
      car.angle = Math.atan2(ty, tx);
      car.vx = Math.cos(car.angle) * 460;
      car.vy = Math.sin(car.angle) * 460;
      const near = t.nearest(car.x, car.y, 0);
      car.index = near.index;
      car.prevIndex = near.index;
      car.lap = 1;
      car.bestLap = sp.best;
      car.lastLap = sp.best;
      car.lapStart = 17.1;
      car.seenMid = true;
    });
    updatePositions();
  },
  teleport(x, y) {
    const p = game.player;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    const near = track.nearest(x, y, 0);
    p.index = near.index;
    p.prevIndex = near.index;
  },
  // Put the player on the road at a centreline sample, a sideways offset
  // off the centreline (positive is left of travel), rolling at a speed.
  // The probe stages drifts and sand runs with this.
  place(index, lateral, speedKmh) {
    const p = game.player;
    const i = (((index % track.count) + track.count) % track.count);
    const pt = track.samples[i];
    const q = track.samples[(i + 1) % track.count];
    const tx = q[0] - pt[0];
    const ty = q[1] - pt[1];
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;
    p.x = pt[0] + nx * lateral;
    p.y = pt[1] + ny * lateral;
    p.angle = Math.atan2(ty, tx);
    const sp = (speedKmh || 0) / 0.42;
    p.vx = Math.cos(p.angle) * sp;
    p.vy = Math.sin(p.angle) * sp;
    const near = track.nearest(p.x, p.y, 0);
    p.index = near.index;
    p.prevIndex = near.index;
  },
};
window.__emberline = api;

// One fixed step of the whole race: every car, collisions, laps, places.
function stepAll(playerDrive, dt) {
  game.raceTime += dt;
  const p = game.player;
  const pEvents = stepCar(p, playerDrive, dt);
  if (p.drifting) game.driftFlash = 1;
  // A wall scrape shakes the frame: the scrape reads without sound.
  if (p.scraping) game.shake = Math.min(1, game.shake + 0.5);
  game.shake = Math.max(0, game.shake - dt * 2.2);
  // A drift that ends with real points pops its score over the car, so the
  // drift reads in the frame instead of only in a corner of the HUD.
  if (p.drifting && !game.driftActive) {
    game.driftActive = true;
    game.driftStart = p.driftScore;
  }
  if (!p.drifting && game.driftActive) {
    game.driftActive = false;
    const gain = Math.round(p.driftScore - game.driftStart);
    if (gain >= 5) {
      game.driftPopup = { text: `+${gain} DRIFT`, x: p.x, y: p.y, until: game.raceTime + 1.1 };
    }
  }
  if (game.driftPopup && game.raceTime > game.driftPopup.until) game.driftPopup = null;
  for (const driver of game.drivers) {
    const car = driver.car;
    if (car.finished) {
      // A finished rival cruises on, slow, out of the way.
      stepCar(car, { throttle: 0.3, brake: 0, steer: 0, handbrake: false }, dt);
      continue;
    }
    const d = driver.drive(track, p, dt);
    stepCar(car, d, dt);
  }
  for (let i = 0; i < game.cars.length; i++) {
    for (let j = i + 1; j < game.cars.length; j++) {
      collideCars(game.cars[i], game.cars[j]);
    }
  }
  for (const car of game.cars) checkLap(car);
  updatePositions();
  // Particles age; marks fade.
  for (const pt of game.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
  for (const m of game.marks) m.alpha -= dt * 0.02;
  game.marks = game.marks.filter((m) => m.alpha > 0.03);
  game.driftFlash = Math.max(0, game.driftFlash - dt * 0.5);
  if (game.banner && game.raceTime > game.banner.until) game.banner = null;
  if (p.finished && game.screen === 'race' && game.finishAt !== null && game.finishAt !== undefined && game.raceTime > game.finishAt + 1.8) {
    game.results = buildResults();
    game.screen = 'results';
  }
  sound.update(p.kmh, p.slip, playerDrive.throttle);
}

// ---- per-frame input by screen ----
function updateTitle(dt) {
  const before = game.selectedCar;
  if (input.wasPressed('Digit1')) game.selectedCar = 0;
  if (input.wasPressed('Digit2')) game.selectedCar = 1;
  if (input.wasPressed('Digit3')) game.selectedCar = 2;
  if (input.wasPressed('Digit4')) game.selectedCar = 3;
  if (input.wasPressed('Enter')) startRace();
  if (input.wasPressed('KeyT')) {
    useTrack(game.selectedTrack + 1);
    sound.ensure();
    sound.beep(660, 0.07, 'sine', 0.1);
  }
  for (const card of game.carCards) {
    if (input.clickedIn(card)) {
      game.selectedCar = card.index;
      sound.ensure();
      sound.beep(740, 0.08, 'sine', 0.1);
    }
  }
  for (const pill of game.trackPills) {
    if (input.clickedIn(pill)) {
      useTrack(pill.index);
      sound.ensure();
      sound.beep(660, 0.07, 'sine', 0.1);
    }
  }
  // The grid on the title screen shows the picked car at the back; rebuild
  // it the moment the pick changes.
  if (game.selectedCar !== before) buildCars();
  if (input.clickedIn(game.startButton)) startRace();
  if (input.wasPressed('KeyM')) {
    game.muted = !game.muted;
    sound.setMuted(game.muted);
  }
}

function updateCountdown(dt) {
  const prev = game.countdownStep;
  game.countdownT += dt * 1000;
  game.countdownStep = Math.min(3, Math.floor(game.countdownT / COUNTDOWN_STEP_MS));
  if (game.countdownStep !== prev) {
    if (game.countdownStep < 3) sound.countdownTick();
    else {
      sound.goBeep();
      game.screen = 'race';
      game.raceTime = 0;
      for (const car of game.cars) car.lapStart = 0;
    }
  }
}

function updateRace(dt) {
  if (game.debugDriving) return; // the probe is driving; stand aside
  if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
    game.screen = 'paused';
    return;
  }
  if (input.wasPressed('KeyR')) {
    startRace();
    return;
  }
  const drive = input.drive();
  stepAll(drive, dt);
}

function updateResults() {
  if (input.wasPressed('KeyR')) {
    startRace();
    return;
  }
  if (input.wasPressed('KeyC')) {
    game.screen = 'title';
    buildCars();
    return;
  }
  if (input.clickedIn(game.resultButtons[0])) startRace();
  if (input.clickedIn(game.resultButtons[1])) {
    game.screen = 'title';
    buildCars();
  }
}

// The camera: overview on the title and results screens, a wide overview
// during the countdown (most of the circuit in one frame, the grid on the
// start straight), then a smooth swoop in to the follow-cam at GO — the
// scale glides instead of snapping, so the start feels like a start. At
// top speed the view pulls back a touch, and again when the player crosses
// the line, so the flag and the field behind it are in the frame.
function updateCamera(dt) {
  const cam = game.cam;
  if (game.screen === 'title' || game.screen === 'results') {
    cam.scale = Math.min(VIEW_W / WORLD_W, VIEW_H / WORLD_H);
    cam.cx = WORLD_W / 2;
    cam.cy = WORLD_H / 2;
    renderer.setView(cam.scale, cam.cx, cam.cy);
    return;
  }
  const p = game.player;
  if (game.screen === 'countdown') {
    // Snap to the wide shot at the start of the countdown, then hold it:
    // the cover shot is taken during the countdown, so the framing must
    // be settled, not still gliding in from the title overview.
    if (game.countdownT < 100) {
      cam.cx = CAMERA.overviewX;
      cam.cy = CAMERA.overviewY;
      cam.scale = CAMERA.overviewScale;
      renderer.setView(cam.scale, cam.cx, cam.cy);
      return;
    }
    const k = Math.min(1, CAMERA.smooth * dt);
    cam.cx += (CAMERA.overviewX - cam.cx) * k;
    cam.cy += (CAMERA.overviewY - cam.cy) * k;
    const ks = Math.min(1, CAMERA.zoomRate * dt);
    cam.scale += (CAMERA.overviewScale - cam.scale) * ks;
    renderer.setView(cam.scale, cam.cx, cam.cy);
    return;
  }
  const spd = Math.hypot(p.vx, p.vy);
  // Target scale: race view, a touch wider at top speed, wider still once
  // the player has finished, so the flag and the chasers stay visible.
  let targetScale = CAMERA.raceScale - Math.min(CAMERA.speedZoom, (p.kmh / 260) * CAMERA.speedZoom);
  if (p.finished) targetScale = CAMERA.finishScale;
  const ks = Math.min(1, CAMERA.zoomRate * dt);
  cam.scale += (targetScale - cam.scale) * ks;
  const s = cam.scale;
  const halfW = VIEW_W / (2 * s);
  const halfH = VIEW_H / (2 * s);
  const look = spd > 40 ? CAMERA.lookAhead : 0;
  const tx = clamp(p.x + (spd > 40 ? (p.vx / spd) * look : 0), halfW, WORLD_W - halfW);
  const ty = clamp(p.y + (spd > 40 ? (p.vy / spd) * look : 0), halfH, WORLD_H - halfH);
  const k = Math.min(1, CAMERA.smooth * dt);
  // Snap on the first frames after a start, glide after that.
  if (game.screen === 'countdown' && game.countdownT < 100) {
    cam.cx = tx;
    cam.cy = ty;
  } else {
    cam.cx += (tx - cam.cx) * k;
    cam.cy += (ty - cam.cy) * k;
  }
  renderer.setView(cam.scale, cam.cx, cam.cy);
}

// ---- the loop ----
buildCars();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  if (input.wasPressed('KeyM')) {
    game.muted = !game.muted;
    sound.setMuted(game.muted);
  }
  if (game.screen === 'title') updateTitle(dt);
  else if (game.screen === 'countdown') updateCountdown(dt);
  else if (game.screen === 'race') updateRace(dt);
  else if (game.screen === 'paused') {
    if (input.wasPressed('KeyP') || input.wasPressed('Escape')) game.screen = 'race';
    else if (input.wasPressed('KeyR')) startRace();
  } else if (game.screen === 'results') updateResults();
  updateCamera(dt);
  renderer.draw(game);
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
