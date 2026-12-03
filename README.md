[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Skyzo07/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Skyzo07/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

# Emberline Circuit

A top-down desert grand prix for the [best racing game bounty](https://make.fun/c/best-racing-game-20261202-2000): three laps around a dusk circuit with a hairpin that punishes late braking, S-curves that reward commitment, and three rivals who stay on your tail for the whole race. Pick one of four cars — each with its own silhouette and handling — and one of three circuits, and beat the field to the flag. The start line has a gantry and waving checkered flags; grandstands full of crowd and sponsor billboards line the road; a live position tower shows the gap to every car ahead; and every overtake flashes on screen.

Built for the make.fun best-racing-game competition (entry: Emberline Circuit).

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open http://localhost:8080). No network, no build step: static files only.

| Key | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `←` `→` / `A` `D` | Steer |
| `SPACE` | Handbrake — break the tail loose and drift |
| `1`–`4` or click | Pick a car on the title screen |
| `T` or click | Pick a circuit: Emberline, Mirrorline or Dunebreak |
| `ENTER` or click `START RACE` | Start the race |
| `R` | Restart the race |
| `P` / `Esc` | Pause |
| `M` | Sound on / off |

## The race

Measured headlessly (Playwright, real keyboard/mouse): a full 3-lap race
runs 73 s with a 22.6 s best lap, the field inside 4.6 s at the flag, and
zero console errors or network requests. The player — who starts last —
took five places on the way to P3, each one flashing OVERTAKE! on screen.
Mirrorline races in 73 s with a 1.5 s spread; Dunebreak, the short third
circuit, in 70 s with a 2.9 s spread.

- **The circuits** — three, on the title screen. Emberline: a long start straight, a fast turn 1, a tight top-right hairpin, S-curves across the top, a big left sweeper, and a final corner back onto the straight. Mirrorline is Emberline mirrored left-to-right, so every corner bites the other way and rewards a different car. Dunebreak is a new shape: a long straight, a hairpin, a diagonal middle straight, a kink and a big sweeper, on a shorter, punchier lap. Red-and-white curbs mark every corner, tyre walls guard the exits, and a minimap in the corner always shows the whole track and where every car is.
- **The cars** — Comet (balanced), Dune Fox (quick off the line, sticks in the curves), Vortex GT (fastest on the straights, loosest in the corners), Sprocket (steady open-wheeler). Top speed, acceleration and grip all differ, and so does the way each one slides.
- **The racing** — a 3-2-1 light start from a wide shot of the whole circuit that swoops in at GO, 3 laps, live positions with the gap to the car ahead, lap and best-lap times, a race timer, a speed readout, and a progress bar for the whole field. Rivals follow the racing line, brake for the corners, recover quickly when they run wide, and rubber-band just enough to keep the field close. Run wide into the sand and you slow down; scrape the runoff wall and you spark — and the frame shakes. Drift through a corner and the tyres leave marks, smoke trails, and the points pop up over the car. Past 170 km/h the view pulls back and speed lines streak the screen edges. Take a place and the screen flashes OVERTAKE!
- **The finish** — cross the line under the gantry after lap 3 for the results table: positions, best laps, times and gaps, and your drift score.

## Sound

Engine hum, tyre skid, countdown beeps and a finish fanfare, all synthesized live with WebAudio. Nothing is loaded from the network; `M` silences it.

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the output and writes `dossier.json` with the kit's `vendor/makefun-game.ts`.
- `game/index.html`, `game/style.css` — the page.
- `game/src/config.js` — the circuits' shapes, the four cars, the tuning.
- `game/src/track.js` — the spline centreline, lap and progress math, the desert dressing: grandstands, billboards, tyre walls.
- `game/src/car.js` — arcade physics: grip, drift, sand, wall, car-to-car bumps.
- `game/src/rivals.js` — the three AI drivers: racing line, corner braking, off-track recovery, rubber band.
- `game/src/input.js` — keyboard and mouse.
- `game/src/audio.js` — synthesized sound.
- `game/src/render.js` — canvas drawing: desert, track, gantry and flags, cars, particles, HUD, position tower, minimap, screens.
- `game/src/main.js` — the game loop and race rules.
- `screenshots/` — four real renders of the game: a wheel-to-wheel duel, a hairpin drift, the finish, the results.
- `serve.ts` — a tiny static server for local playtesting.

## License

MIT. See [LICENSE](LICENSE).
