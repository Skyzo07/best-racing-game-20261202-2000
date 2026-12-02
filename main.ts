// Emberline Circuit — the hand-in program (Node 22, standard library only).
// The game is plain static files under game/ and its screenshots under
// screenshots/. This program copies both into the output directory the
// grader hands it (/output, or MAKEFUN_OUTPUT_DIR outside the grader) and
// writes /output/dossier.json with the kit's vendored library, so the judge
// reads the game exactly as it is handed in.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The caps the sealed scorer enforces: the dossier text budget, the
// screenshot count and size, and the game tree's file count, bytes and path
// lengths. buildDossier refuses anything over them; the report below lists
// every refusal instead of only the first.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(describeRefusals(outDir, err));
  process.exitCode = 1;
}

// ---- refusal reporting ----
// buildDossier stops at the first problem it meets. These helpers walk the
// same trees and list every problem, so one local run names them all.

type CapKey = 'max_files' | 'max_bytes' | 'path_max_bytes';

function countCap(root: 'game', key: CapKey): number | undefined {
  const table: Record<string, number | undefined> = {
    'game_max_files': caps.game_max_files,
    'game_max_bytes': caps.game_max_bytes,
    'game_path_max_bytes': caps.game_path_max_bytes,
  };
  return table[`${root}_${key}`];
}

function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function readDir(path: string, shown: string, found: string[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    found.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

function checkGameTree(dir: string, found: string[]): void {
  const tree = join(dir, 'game');
  const maxEntries = countCap('game', 'max_files') ?? Infinity;
  const maxBytes = countCap('game', 'max_bytes') ?? Infinity;
  const maxPath = countCap('game', 'path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  const num = (v: number): string => v.toLocaleString('en-US');
  if (!isDir(tree)) {
    found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return;
  }
  const files: { path: string; bytes: number }[] = [];
  const dirs: string[] = [];
  const longPaths: string[] = [];
  const perTop = new Map<string, number>();
  let entries = 0;
  const stack = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const at = rel === '' ? tree : join(tree, rel);
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const e of readDir(at, shown, found)) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPath) {
        longPaths.push(`dossier cap: game/${path} is a path of ${num(pathBytes)} bytes (max ${num(maxPath)})`);
      }
      entries++;
      const top = path.split('/')[0]!;
      const st = lstatSync(join(tree, path));
      if (st.isDirectory()) {
        dirs.push(path);
        stack.push(path);
      } else if (st.isFile()) {
        files.push({ path, bytes: st.size });
      } else {
        found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
      if (rel !== '') perTop.set(top, (perTop.get(top) ?? 0) + 1);
    }
  }
  found.push(...longPaths.slice(0, 5));
  if (longPaths.length > 5) {
    found.push(`dossier cap: ... and ${num(longPaths.length - 5)} more paths under game/ over ${num(maxPath)} bytes`);
  }
  if (entries > maxEntries) {
    const most = [...perTop.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${num(count)})`);
    found.push(`dossier cap: game/ has ${num(entries)} files and directories (max ${num(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
  }
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  if (total > maxBytes) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((f) => `game/${f.path} (${num(f.bytes)} bytes)`);
    found.push(`dossier cap: game/'s files come to ${num(total)} bytes (max ${num(maxBytes)}); the largest: ${largest.join(', ')}`);
  }
  const index = files.find((f) => f.path === 'index.html');
  if (dirs.includes('index.html')) {
    found.push('dossier: game/index.html is a directory, not the page');
  } else if (index === undefined) {
    found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    found.push(`dossier cap: game/index.html is ${num(index.bytes)} bytes (max ${num(INDEX_HTML_MAX_BYTES)})`);
  }
}

function checkShots(dir: string, found: string[]): void {
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const num = (v: number): string => v.toLocaleString('en-US');
  if (!isDir(shotsDir)) {
    found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return;
  }
  const shots = readDir(shotsDir, 'screenshots/', found)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length === 0) {
    found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  }
  if (shots.length > maxShots) {
    found.push(`dossier cap: screenshots/ has ${num(shots.length)} files (max ${num(maxShots)}): ${shots.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      found.push(`dossier cap: screenshots/${name} is ${num(bytes)} bytes (max ${num(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
    }
  }
}

// Every refusal, one line each, then buildDossier's own words.
function describeRefusals(dir: string, err: Error): string {
  let found: string[] = [];
  try {
    checkGameTree(dir, found);
    checkShots(dir, found);
  } catch {
    // A file went away mid-walk; buildDossier's own words still apply.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
