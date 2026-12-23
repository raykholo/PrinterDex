#!/usr/bin/env node
// Stores identical files of a mirror once: duplicates (same sha256 in the manifests) become hard links to one
// copy. Every path stays readable. Each pair is compared byte by byte first, and a name is swapped atomically.
// Linked files share one modification time; the manifest keeps each file's own (see tools/manifest.mjs).
//   node tools/dedupe-mirror.mjs <manifest.tsv> <dir> [<manifest.tsv> <dir>]... [--dry-run]
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2).filter((a) => a !== '--dry-run');
const dry = process.argv.includes('--dry-run');
if (!args.length || args.length % 2) {
  console.error('usage: dedupe-mirror.mjs <manifest.tsv> <dir> [...] [--dry-run]');
  process.exit(2);
}
const MAX_LINKS = 60000; // ext4 allows 65,000 names per file
const A = Buffer.allocUnsafe(1 << 20);
const B = Buffer.allocUnsafe(1 << 20);
function same(a, b) {
  const fa = fs.openSync(a, 'r');
  const fb = fs.openSync(b, 'r');
  try {
    for (;;) {
      const n = fs.readSync(fa, A, 0, A.length, null);
      let m = 0;
      while (m < n) {
        const k = fs.readSync(fb, B, m, n - m, null);
        if (!k) return false;
        m += k;
      }
      if (!n) return fs.readSync(fb, B, 0, 1, null) === 0;
      if (A.compare(B, 0, n, 0, n) !== 0) return false;
    }
  } finally {
    fs.closeSync(fa);
    fs.closeSync(fb);
  }
}

const groups = new Map();
for (let i = 0; i < args.length; i += 2) {
  for (const line of fs.readFileSync(args[i], 'utf8').split('\n').slice(1)) {
    const [p, size, sha, , status] = line.split('\t');
    if (status !== 'ok' || !(Number(size) > 0) || !/^[0-9a-f]{64}$/.test(sha)) continue;
    if (!groups.has(sha)) groups.set(sha, []);
    groups.get(sha).push({ file: path.join(args[i + 1], p), size: Number(size) });
  }
}
const n = { linked: 0, already: 0, differ: 0, missing: 0, freed: 0 };
// Largest savings first, so stopping early still helps.
const todo = [...groups.values()].filter((g) => g.length > 1).sort((x, y) => y[0].size * (y.length - 1) - x[0].size * (x.length - 1));
let last = Date.now();
for (const g of todo) {
  let keep = null;
  for (const { file, size } of g) {
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!st?.isFile() || st.size !== size) {
      n.missing++;
      continue;
    }
    if (!keep || keep.nlink >= MAX_LINKS) {
      keep = { file, ino: st.ino, dev: st.dev, nlink: st.nlink };
      continue;
    }
    if (st.ino === keep.ino && st.dev === keep.dev) {
      n.already++;
      continue;
    }
    if (st.dev !== keep.dev || !same(keep.file, file)) {
      n.differ++;
      console.log(`NOT LINKED (differs from the manifest or on another disk): ${file}`);
      continue;
    }
    if (!dry) {
      const tmp = `${file}.dedupe-tmp`;
      fs.rmSync(tmp, { force: true });
      fs.linkSync(keep.file, tmp);
      fs.renameSync(tmp, file);
    }
    keep.nlink++;
    n.linked++;
    if (st.nlink === 1) n.freed += size;
    if (Date.now() - last > 30000) {
      last = Date.now();
      console.log(`… ${n.linked} linked, ${(n.freed / 1e9).toFixed(1)} GB freed`);
    }
  }
}
console.log(`${dry ? 'would link' : 'linked'} ${n.linked}, already linked ${n.already}, differ ${n.differ}, missing ${n.missing}, ${(n.freed / 1e9).toFixed(1)} GB freed`);
process.exit(n.differ ? 1 : 0);
