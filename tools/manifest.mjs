#!/usr/bin/env node
// Builds or updates a mirror manifest: one TSV line per file with path, size, sha256, retrieved, status, mtime.
// Statuses: listed (seen in a listing, not fetched), ok, changed (differs from our earlier copy), missing, removed.
// Resumable: a file whose size and mtime haven't changed since the last run keeps its line, so re-running
// on a 300 GB tree only hashes what's new. Files that vanished are kept, marked "missing".
//   node tools/manifest.mjs MIRROR_DIR mirrors/<name>/manifest-<server>.tsv
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) {
  console.error('usage: node tools/manifest.mjs MIRROR_DIR OUT.tsv');
  process.exit(2);
}
const HEADER = ['path', 'size', 'sha256', 'retrieved', 'status', 'mtime'];
const old = new Map();
if (fs.existsSync(out)) {
  for (const line of fs.readFileSync(out, 'utf8').split('\n').slice(1)) {
    if (!line) continue;
    const [p, size, sha256, retrieved, status, mtime] = line.split('\t');
    old.set(p, { size: Number(size), sha256, retrieved, status, mtime });
  }
}
function* walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}
const hashFile = (p) =>
  new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });

const rows = new Map();
let hashed = 0;
let bytes = 0;
const today = new Date().toISOString().slice(0, 10);
for (const abs of walk(dir)) {
  const p = path.relative(dir, abs).split(path.sep).join('/');
  if (/\.(tmp|part)$/.test(p) || p.includes('/.wget') || p.startsWith('.fetch-')) continue;
  const st = fs.statSync(abs);
  const mtime = String(Math.floor(st.mtimeMs / 1000));
  const prev = old.get(p);
  // A hard-linked file (tools/dedupe-mirror.mjs) shares its mtime with its twins: its line keeps its own. A
  // downloaded replacement is a new file with one name, so it is hashed again.
  if (prev && prev.size === st.size && (prev.mtime === mtime || st.nlink > 1) && prev.sha256) {
    rows.set(p, { ...prev, status: prev.status === 'removed' ? 'removed' : 'ok' });
    continue;
  }
  const sha256 = await hashFile(abs);
  hashed++;
  bytes += st.size;
  // "changed": we held a different copy before, so upstream replaced the file.
  const status = prev?.sha256 && prev.sha256 !== sha256 ? 'changed' : 'ok';
  rows.set(p, { size: st.size, sha256, retrieved: prev?.sha256 === sha256 ? prev.retrieved : today, status, mtime });
  if (hashed % 500 === 0) console.error(`… ${hashed} files hashed (${(bytes / 1e9).toFixed(1)} GB)`);
}
// Not on disk: still "listed" if we never fetched it, otherwise "missing" (or "removed" after a takedown).
for (const [p, prev] of old) if (!rows.has(p)) rows.set(p, { ...prev, status: ['removed', 'listed'].includes(prev.status) ? prev.status : 'missing' });

const lines = [HEADER.join('\t')];
for (const p of [...rows.keys()].sort()) {
  const r = rows.get(p);
  lines.push([p, r.size, r.sha256, r.retrieved, r.status, r.mtime].join('\t'));
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
const total = [...rows.values()].reduce((n, r) => n + (['ok', 'changed'].includes(r.status) ? r.size : 0), 0);
console.log(`${rows.size} files (${(total / 1e9).toFixed(2)} GB) in ${out}; ${hashed} hashed this run.`);
