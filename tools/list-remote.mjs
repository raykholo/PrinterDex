#!/usr/bin/env node
// Lists a web server's files from its directory index pages (Apache/nginx autoindex), without downloading them,
// into a manifest with status "listed". This measures a mirror before it starts; tools/manifest.mjs then fills in
// sha256 as files land. Polite: one request at a time, a pause between requests, resumable via a state file.
//   node tools/list-remote.mjs https://download.lulzbot.com/ mirrors/lulzbot/manifest-download.lulzbot.com.tsv [--wait 1000] [--max-dirs N]
import fs from 'node:fs';
import path from 'node:path';
import { parseIndex } from './lib/autoindex.mjs';

const [root, out] = process.argv.slice(2);
if (!root || !out) {
  console.error('usage: node tools/list-remote.mjs URL OUT.tsv [--wait ms] [--max-dirs N]');
  process.exit(2);
}
const opt = (k, d) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : d);
const wait = opt('--wait', 1000);
const maxDirs = opt('--max-dirs', Infinity);
const base = new URL(root.endsWith('/') ? root : root + '/');
const statePath = out + '.state.json';
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { queue: [base.href], done: [], files: {} };
const done = new Set(state.done);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let dirs = 0;
while (state.queue.length && dirs < maxDirs) {
  const dir = state.queue.shift();
  if (done.has(dir)) continue;
  try {
    const res = await fetch(dir, { headers: { 'user-agent': 'PrinterDex archive listing (+https://github.com/raykholo/PrinterDex)' } });
    if (res.ok && (res.headers.get('content-type') || '').includes('html')) {
      for (const e of parseIndex(await res.text(), dir)) {
        if (e.dir) {
          if (!done.has(e.url)) state.queue.push(e.url);
        } else {
          state.files[decodeURIComponent(e.url.slice(base.href.length))] = { size: e.size, exact: e.exact };
        }
      }
    } else console.error(`skip ${dir}: HTTP ${res.status}`);
  } catch (e) {
    console.error(`skip ${dir}: ${e.message}`);
    state.queue.push(dir); // retry later
  }
  done.add(dir);
  state.done = [...done];
  dirs++;
  if (dirs % 25 === 0) {
    fs.writeFileSync(statePath, JSON.stringify(state));
    console.error(`… ${dirs} folders, ${Object.keys(state.files).length} files, ${state.queue.length} folders queued`);
  }
  await sleep(wait);
}
fs.writeFileSync(statePath, JSON.stringify(state));

// Merge into the manifest without touching rows that already have a checksum.
const rows = new Map();
if (fs.existsSync(out)) for (const line of fs.readFileSync(out, 'utf8').split('\n').slice(1)) if (line) rows.set(line.split('\t')[0], line);
for (const [p, f] of Object.entries(state.files)) if (!rows.has(p)) rows.set(p, [p, f.size ?? '', '', '', 'listed', ''].join('\t'));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, ['path\tsize\tsha256\tretrieved\tstatus\tmtime', ...[...rows.keys()].sort().map((k) => rows.get(k))].join('\n') + '\n');
const total = Object.values(state.files).reduce((n, f) => n + (f.size || 0), 0);
console.log(`${Object.keys(state.files).length} files, about ${(total / 1e9).toFixed(1)} GB (index sizes are rounded), ${state.queue.length} folders still queued. Manifest: ${out}`);
if (!state.queue.length) fs.rmSync(statePath);
