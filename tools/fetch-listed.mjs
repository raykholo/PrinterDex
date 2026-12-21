#!/usr/bin/env node
// Downloads every file a listing manifest names (tools/list-remote.mjs) into a mirror folder, politely:
// one file at a time, a bandwidth cap, a pause between files, resumable (a partial file continues with an HTTP
// Range request; a file already present at the listed size is skipped). Run tools/manifest.mjs afterwards to
// fill in sha256 and mark rows "ok".
//
//   node tools/fetch-listed.mjs <manifest.tsv> <base url> <dest dir> [--rate 3] [--wait 200]
//
//   --rate   MB/s cap (default 3)        --wait   ms between files (default 200)
// The bytes stay in <dest dir>; only manifests go in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

const [manifest, baseArg, dest] = process.argv.slice(2);
if (!manifest || !baseArg || !dest) {
  console.error('usage: node tools/fetch-listed.mjs <manifest.tsv> <base url> <dest dir> [--rate MBps] [--wait ms]');
  process.exit(2);
}
const opt = (k, d) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : d);
const rate = opt('--rate', 3) * 1024 * 1024;
const wait = opt('--wait', 200);
const base = new URL(baseArg.endsWith('/') ? baseArg : baseArg + '/');
const UA = 'PrinterDex archive mirror (+https://github.com/raykholo/PrinterDex)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = fs
  .readFileSync(manifest, 'utf8')
  .split('\n')
  .slice(1)
  .filter(Boolean)
  .map((l) => l.split('\t'))
  .map(([p, size, , , status]) => ({ p, size: size === '' ? null : Number(size), status }))
  .filter((r) => r.status !== 'removed');

const total = rows.reduce((n, r) => n + (r.size || 0), 0);
let doneBytes = 0;
let fetched = 0;
let skipped = 0;
let failed = 0;
const t0 = Date.now();
const errLog = path.join(dest, '.fetch-errors.tsv');
fs.mkdirSync(dest, { recursive: true });

const urlFor = (p) => new URL(p.split('/').map(encodeURIComponent).join('/'), base);

async function fetchOne(r) {
  const out = path.join(dest, r.p);
  // A file only gets its final name once fully downloaded (it grows as <name>.part), so present means done.
  if (fs.existsSync(out)) return 'skip';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const part = out + '.part';
  const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
  const headers = { 'user-agent': UA, ...(have ? { range: `bytes=${have}-` } : {}) };
  const res = await fetch(urlFor(r.p), { headers });
  if (res.status === 416) {
    fs.renameSync(part, out);
    return 'ok';
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const append = have && res.status === 206;
  const ws = fs.createWriteStream(part, { flags: append ? 'a' : 'w' });
  let sent = 0;
  const start = Date.now();
  for await (const chunk of Readable.fromWeb(res.body)) {
    if (!ws.write(chunk)) await new Promise((r2) => ws.once('drain', r2));
    sent += chunk.length;
    doneBytes += chunk.length;
    const ahead = sent / rate - (Date.now() - start) / 1000;
    if (ahead > 0.05) await sleep(ahead * 1000);
  }
  await new Promise((r2, j) => ws.end((e) => (e ? j(e) : r2())));
  const lm = res.headers.get('last-modified');
  fs.renameSync(part, out);
  if (lm) {
    const t = new Date(lm);
    if (!isNaN(t)) fs.utimesSync(out, t, t);
  }
  return 'ok';
}

let last = 0;
for (const r of rows) {
  let tries = 0;
  for (;;) {
    try {
      const res = await fetchOne(r);
      if (res === 'skip') {
        skipped++;
        doneBytes += r.size || 0;
      } else fetched++;
      break;
    } catch (e) {
      if (++tries >= 4) {
        failed++;
        fs.appendFileSync(errLog, `${r.p}\t${e.message}\t${new Date().toISOString()}\n`);
        break;
      }
      await sleep(5000 * tries);
    }
  }
  if (Date.now() - last > 60_000) {
    last = Date.now();
    const s = (Date.now() - t0) / 1000;
    console.log(`${new Date().toISOString()} ${fetched + skipped + failed}/${rows.length} files, ${(doneBytes / 1e9).toFixed(1)}/${(total / 1e9).toFixed(1)} GB, ${fetched} fetched, ${skipped} present, ${failed} failed, ${(doneBytes / 1e6 / s).toFixed(1)} MB/s`);
  }
  await sleep(wait);
}
console.log(`done: ${fetched} fetched, ${skipped} already present, ${failed} failed (see ${errLog})`);
