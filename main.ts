// TAILWIND TITHE — make.fun entry point (Node 22, standard library only).
//
// The game itself lives in game/: plain static files a desktop browser loads
// offline (game/index.html plus its ES modules, no library, no network request).
// You are a mail pilot over 6 seeded island chains; every one of the 48 golden
// rings you thread banks a tailwind gust but steals climb from the next leg, so
// each ring is a choice — dive low for speed, or spend altitude to stay aloft —
// while 24 mail contracts, 12 crosswind fronts and 3 runway strips keep the
// route honest. This program hands the entry in: it copies game/ and
// screenshots/ from beside this file to /output and writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library.
//
// Play it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Hand in the game exactly as it sits in the repository — no build step, so what
// was play-tested is byte-for-byte what the judge's browser loads.
mkdirSync(outputDir, { recursive: true });
cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse (more than 4 screenshots or one over
// 256 KiB, more than 993 files in game/ or 48 MiB of game files in all, or a
// path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const shotCount = existsSync(join(here, 'screenshots')) ? readdirSync(join(here, 'screenshots')).length : 0;
  console.log(`Tailwind Tithe handed in: game/ + ${shotCount} screenshots copied to ${outputDir}, dossier.json ${dossier.byteLength} bytes.`);
  if (shotCount < 3) console.warn(`warning: only ${shotCount} screenshots — the bounty wants 3 or 4, first by name is the cover.`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // The grader keeps a run's output from you, so a local run is where refusals
  // are read before submitting: name the rule and the measured value, exit 1.
  console.error(`dossier refused: ${err.message}`);
  process.exitCode = 1;
}
