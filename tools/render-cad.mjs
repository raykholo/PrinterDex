#!/usr/bin/env node
// Renders every machine's SolidCraft model: model/preview.png, plus model/<name>.step and .3mf exports, next to
// the .sc file. The export (tools/export.mjs) then publishes them. Generated files are git-ignored; CI makes
// them on every Pages build.
//   SOLIDCRAFT_CLI=/path/to/solidcraft-cli node tools/render-cad.mjs [--only brand/machine]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadAll } from './lib/data.mjs';

const cli = process.env.SOLIDCRAFT_CLI || 'solidcraft-cli';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
try {
  execFileSync(cli, ['--help'], { stdio: 'ignore' });
} catch {
  console.log(`solidcraft-cli not found (${cli}); skipping CAD renders. CI installs it (see .github/workflows/pages.yml).`);
  process.exit(0);
}
let n = 0;
let failed = 0;
for (const b of loadAll()) {
  for (const m of b.machines) {
    const file = m.data.model?.file;
    if (!file || (only && only !== `${b.id}/${m.id}`)) continue;
    const sc = path.join(m.dir, file);
    const dir = path.dirname(sc);
    const base = sc.replace(/\.sc$/, '');
    try {
      execFileSync(cli, ['snapshot', '--in', sc, '--out', path.join(dir, 'preview.png'), '--view', 'iso', '--width', '1600', '--height', '1100', '--no-grid', '--no-axes', '--transparent'], { stdio: 'inherit' });
      execFileSync(cli, ['run', '--in', sc, '--out', `${base}.step`, '--out', `${base}.3mf`, '--quiet'], { stdio: 'inherit' });
      n++;
      console.log(`rendered ${b.id}/${m.id}: ${fs.readdirSync(dir).join(', ')}`);
    } catch (e) {
      failed++;
      console.log(`FAILED   ${b.id}/${m.id}: ${e.message}`);
    }
  }
}
console.log(`${n} model(s) rendered, ${failed} failed.`);
process.exit(failed ? 1 : 0);
