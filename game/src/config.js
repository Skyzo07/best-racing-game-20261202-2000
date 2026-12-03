// Emberline Circuit — tuning, track shape and the four cars.
// One file holds every number a designer would tweak: the circuit's
// centreline, the cars' personalities, and the physics constants.

export const VIEW_W = 1280;
export const VIEW_H = 800;
// The world is much bigger than the screen: the camera follows the player
// (a zoomed view, so the cars read large), and the title and results
// screens pull back to show the whole circuit at once. Lap length is about
// 10,000 px, so a lap takes roughly half a minute at race pace.
export const WORLD_W = 4600;
export const WORLD_H = 2900;
export const RACE_LAPS = 3;

// The circuit, clockwise, as centreline control points — the same desert
// loop as the first sketch, scaled up so the corners have room to breathe.
// The start/finish straight is the bottom edge (points 0..1); the loop
// climbs the right side, bites a hairpin at the top-right, snakes through
// S-curves across the top, sweeps down the left side and hairpins back
// onto the straight. A Catmull-Rom spline through these points is the
// road the cars follow.
export const TRACK_POINTS = [
  [1870, 2155], // 0 start / finish, middle of the bottom straight
  [2995, 2155], // 1 bottom straight
  [3570, 2055], // 2 turn 1, turn-in
  [3845, 1680], // 3 turn 1, exit onto the right straight
  [3795, 1130], // 4 right straight
  [3595, 730], // 5 hairpin entry
  [3170, 580], // 6 hairpin apex, top-right
  [2695, 705], // 7 hairpin exit
  [2270, 480], // 8 top kink — the S-curves swing wide (340 px leg to leg)
  [1820, 820], // 9 S-curve, left flick — clear of the leg above and below
  [1420, 480], // 10 S-curve, right flick
  [1020, 755], // 11 sweeper entry
  [670, 1155], // 12 big left sweeper
  [595, 1630], // 13 left straight
  [700, 2000], // 14 final corner entry — a 90° turn onto the straight,
  [1150, 2140], // 15 final corner — never a second road beside the straight
];

export const TRACK_HALF_WIDTH = 130; // asphalt half-width in world px
export const RUNOFF = 375; // sand beyond the asphalt before the soft wall
export const START_INDEX = 0; // spline sample where the start line sits

// A third circuit, Dunebreak — a genuinely different shape, not a mirror:
// a long bottom straight, a tight top-right hairpin, a diagonal middle
// straight, a left kink and a big left sweeper back onto the straight. The
// lap is shorter (~8,300 px vs Emberline's ~10,000), so it races punchier:
// less time to recover from a bad hairpin, more laps in the same fight.
// Verified with entry-work/dunebreak-check.mjs: closest non-adjacent
// approach 1,002 px, so the lap math never snaps branches.
export const DUNE_POINTS = [
  [1870, 2155], // 0 start / finish, bottom straight
  [3050, 2155], // 1 bottom straight
  [3680, 1970], // 2 turn 1, turn-in
  [3960, 1400], // 3 right straight
  [3760, 780], // 4 hairpin entry
  [3150, 580], // 5 hairpin apex, top-right
  [2580, 760], // 6 hairpin exit
  [2100, 1150], // 7 diagonal, middle straight
  [1500, 1000], // 8 left kink
  [1050, 1350], // 9 sweeper entry
  [640, 1750], // 10 big left sweeper — clear of the straight below
  [780, 2080], // 11 final corner entry
  [1250, 2155], // 12 final corner — back onto the straight
];

// A second circuit for free: Emberline mirrored left-to-right. A mirror is
// an isometry, so the road keeps its length and never self-intersects —
// but every corner now bites the other way, so the two tracks drive
// differently and reward different cars. Same code path, new track to learn.
export const TRACKS = [
  { id: 'emberline', name: 'Emberline', points: TRACK_POINTS },
  {
    id: 'mirrorline',
    name: 'Mirrorline',
    points: TRACK_POINTS.map(([x, y]) => [WORLD_W - x, y]),
  },
  { id: 'dunebreak', name: 'Dunebreak', points: DUNE_POINTS },
];

// Four cars, four silhouettes, four ways to drive the same circuit.
// topSpeed is in km/h as the HUD shows it; the physics converts it.
export const CARS = [
  {
    id: 'comet',
    name: 'Comet',
    driver: 'YOU',
    color: '#e8442e',
    dark: '#8f1f12',
    roof: '#ffd23e',
    shape: 'wedge',
    topSpeed: 238,
    accel: 1.0,
    grip: 1.0,
    blurb: 'Balanced. Forgiving in the hairpins, quick everywhere.',
  },
  {
    id: 'fox',
    name: 'Dune Fox',
    driver: 'MIRA',
    color: '#1fa8a0',
    dark: '#0d5c57',
    roof: '#e8f6f3',
    shape: 'hatch',
    topSpeed: 216,
    accel: 1.28,
    grip: 1.12,
    blurb: 'Launches off the line and sticks in the S-curves. Short legs on the straights.',
  },
  {
    id: 'vortex',
    name: 'Vortex GT',
    driver: 'VEX',
    color: '#7b4fd0',
    dark: '#452681',
    roof: '#cdb4f6',
    shape: 'gt',
    topSpeed: 258,
    accel: 0.88,
    grip: 0.84,
    blurb: 'The fastest thing here — if you can hold it through turn 1.',
  },
  {
    id: 'sprocket',
    name: 'Sprocket',
    driver: 'JUNO',
    color: '#f2a007',
    dark: '#9a6400',
    roof: '#fff3c4',
    shape: 'open',
    topSpeed: 228,
    accel: 1.06,
    grip: 0.95,
    blurb: 'An open-wheeler with a brave heart. Steady, honest, quick to forgive.',
  },
];

// Physics tuning. Speeds below are in world px per second; the HUD converts
// with KMH_PER_PX (1 px/s reads as 0.42 km/h, so a 238 km/h top speed is
// about 567 px/s — a full lap takes roughly 55–70 s).
export const PHYSICS = {
  kmhPerPx: 0.42,
  engineForce: 430, // px/s^2 at full throttle, scaled by the car's accel
  brakeForce: 720,
  reverseTop: 140, // px/s backwards
  drag: 0.32, // quadratic-ish drag coefficient, scaled by speed
  rollingDrag: 26,
  steerRate: 2.55, // rad/s at full lock, scaled down as speed rises
  steerAtSpeed: 0.45, // how much steering survives at top speed
  gripLateral: 7.5, // how fast sideways velocity is killed (per second)
  driftGrip: 2.1, // lateral grip while drifting / handbraking
  handbrakeGrip: 1.6,
  offTrackDrag: 2.6, // extra drag multiplier in the sand
  offTrackTop: 0.42, // speed cap in the sand, as a share of top speed
  wallBounce: 0.35, // speed kept after touching the runoff wall
  collisionRadius: 17,
};

export const AI = {
  lookaheadBase: 380, // px ahead on the racing line, grows with speed
  lookaheadPerSpeed: 0.9,
  brakeCorner: 0.62, // brake when the corner ahead is tighter than this
  // The rubber band is the field's glue: a rival far ahead of the player
  // eases off, one far behind digs in. 12% keeps the whole field inside a
  // few seconds for the full race instead of stringing out.
  rubberBand: 0.12, // target-speed swing by gap to the player (12%)
  skill: [0.995, 0.985, 0.98], // per-rival pace factor (rivals, in grid order)
  wobble: 0.05, // how much each rival wanders off the perfect line
};

export const COUNTDOWN_STEP_MS = 850;
export const DRIFT_SCORE_PER_M = 1.2;
export const PARTICLE_CAP = 420;
export const MARK_CAP = 900;

// Where the grid parks: two rows of two, a car-length behind the line.
export const GRID_SPACING_X = 110;
export const GRID_SPACING_Y = 120;
export const GRID_BACK_OFFSET = 110;

// The camera: how much of the world the race view shows, and how far
// ahead of the car it looks. The countdown holds a wide overview — most of
// the circuit in one frame, the grid on the start straight — and at GO it
// swoops in to the follow view, so the start feels like a start and the
// cover shot shows a track you can recognise, not one bend of it.
export const CAMERA = {
  raceScale: 0.8,
  lookAhead: 190,
  smooth: 4.5, // per second, how fast the camera catches the car
  overviewScale: 0.36, // countdown wide shot: the WHOLE circuit in one
  // frame, the grid on the start straight above the progress bar
  overviewX: 2300, // overview centre: the full loop fits with a margin
  overviewY: 1400,
  zoomRate: 1.4, // per second, how fast the scale glides after GO
  speedZoom: 0.08, // how much the view pulls back at top speed
  finishScale: 0.58, // pull back when the player crosses the line
  shakeMax: 7, // px of screen shake at full scrape
};
