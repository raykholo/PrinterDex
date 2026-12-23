#!/usr/bin/env node
// Renders every version of every machine's SolidCraft model: model/<name>.png and .step, next to its .sc
// file. The export (tools/export.mjs) then publishes them. Generated files are git-ignored; CI makes
// them on every Pages build.
//   SOLIDCRAFT_CLI=/path/to/solidcraft-cli node tools/render-cad.mjs [--only brand/machine]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadAll } from './lib/data.mjs';

const cli = process.env.SOLIDCRAFT_CLI || 'solidcraft-cli';
process.env.SOLIDCRAFT_NO_TELEMETRY = '1'; // inherited by every CLI call below
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
try {
  execFileSync(cli, ['--help'], { stdio: 'ignore' });
} catch {
  console.log(`solidcraft-cli not found (${cli}); skipping CAD renders. CI installs it (see .github/workflows/pages.yml).`);
  process.exit(0);
}
const CACHE = path.join(import.meta.dirname, '..', '.cache', 'cad');
fs.mkdirSync(CACHE, { recursive: true });
const version = execFileSync(cli, ['--version'], { encoding: 'utf8' });
const used = new Set();
let n = 0;
let reused = 0;
let failed = 0;
for (const b of loadAll()) {
  for (const m of b.machines) {
    if (only && only !== `${b.id}/${m.id}`) continue;
    for (const v of m.data.model?.versions || []) {
      const sc = path.join(m.dir, v.file);
      const base = sc.replace(/\.sc$/, '');
      // A whole printer takes minutes to render, so results are kept by content: the .sc file and the CLI version.
      const key = crypto.createHash('sha256').update(version).update(fs.readFileSync(sc)).digest('hex');
      const kept = (ext) => path.join(CACHE, `${key}.${ext}`);
      used.add(`${key}.png`).add(`${key}.step`);
      try {
        if (!['png', 'step'].every((ext) => fs.existsSync(kept(ext)))) {
          execFileSync(cli, ['snapshot', '--in', sc, '--out', `${base}.png`, '--view', 'iso', '--width', '1600', '--height', '1100', '--no-grid', '--no-axes', '--transparent'], { stdio: ['ignore', 'ignore', 'inherit'] });
          execFileSync(cli, ['run', '--in', sc, '--out', `${base}.step`, '--quiet'], { stdio: 'inherit' });
          for (const ext of ['png', 'step']) fs.copyFileSync(`${base}.${ext}`, kept(ext));
          n++;
          console.log(`rendered ${b.id}/${m.id}: ${v.id}`);
        } else {
          for (const ext of ['png', 'step']) fs.copyFileSync(kept(ext), `${base}.${ext}`);
          reused++;
        }
      } catch (e) {
        failed++;
        console.log(`FAILED   ${b.id}/${m.id} ${v.id}: ${e.message}`);
      }
    }
  }
}
// Drop renders of models that changed or went away.
if (!only) for (const f of fs.readdirSync(CACHE)) if (!used.has(f)) fs.rmSync(path.join(CACHE, f));
console.log(`${n} model(s) rendered, ${reused} unchanged, ${failed} failed.`);
process.exit(failed ? 1 : 0);
