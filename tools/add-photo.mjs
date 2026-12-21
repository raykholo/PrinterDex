#!/usr/bin/env node
// Adds a photo from a URL or a local file to a machine or brand, with its licence and credit.
// For Wikimedia Commons use tools/commons-photo.mjs, which reads the licence and author for you.
//
//   node tools/add-photo.mjs <machine or brand dir> <url or file> --caption "…" --licence "CC BY-SA 4.0"
//        --credit "…" [--origin-url <page or file URL>] [--licence-url <url>] [--alt "…"] [--plain] [--not-stock] [--first]
//        [--manufacturer]   a maker's catalog photo: no free licence needed; no credit or source is published
//
// The copy is resized to at most 1200 px wide, re-encoded as JPEG and stripped of metadata (EXIF, GPS), so it
// stays small and carries nothing personal. --plain marks a catalog-style shot (only those become card pictures). Needs ImageMagick (`magick`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import YAML from 'yaml';
import { LIMITS } from './validate.mjs';

const UA = 'PrinterDexArchive/1.0 (https://github.com/raykholo/PrinterDex)';
// For --plain shots: turn a near-white studio background pure white (flood from the edges, 3% tolerance).
const WHITEN = ['-bordercolor', 'white', '-border', '1', '-fuzz', '3%', '-fill', 'white', '-draw', 'color 0,0 floodfill', '-shave', '1x1', '-fuzz', '0'];
const NOT_FREE = /\b(NC|ND)\b|all rights reserved|non-?commercial|no-?deriv/i;

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--not-stock') out.stock = false;
    else if (a === '--plain') out.plain = true;
    else if (a === '--manufacturer') out.manufacturer = true;
    else if (a === '--first') out.first = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
    else out._.push(a);
  }
  return out;
}

const slugify = (s) => s.toLowerCase().replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function main() {
  const a = args(process.argv.slice(2));
  const [dir, src] = a._;
  if (a.manufacturer) {
    a.licence ||= 'Manufacturer photo';
    a.credit ||= 'manufacturer';
  }
  if (!dir || !src || !a.caption || !a.licence || !a.credit) {
    console.error('usage: node tools/add-photo.mjs <dir> <url or file> --caption "…" --licence "…" --credit "…" [--origin-url …] [--licence-url …] [--alt "…"] [--plain] [--not-stock] [--first]');
    process.exit(2);
  }
  if (!a.manufacturer && NOT_FREE.test(a.licence)) throw new Error(`licence "${a.licence}" is not free enough (need CC0, public domain, CC BY or CC BY-SA)`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdx-photo-'));
  try {
    let input = src;
    if (/^https?:\/\//.test(src)) {
      const r = await fetch(src, { headers: { 'User-Agent': UA } });
      if (!r.ok) throw new Error(`download: HTTP ${r.status}`);
      input = path.join(tmp, 'in');
      fs.writeFileSync(input, Buffer.from(await r.arrayBuffer()));
    }
    const base = slugify(a.name || path.basename(new URL(src, 'file:///').pathname));
    const pdir = path.join(dir, 'photos');
    fs.mkdirSync(pdir, { recursive: true });
    const file = `${base}.jpg`;
    const outPath = path.join(pdir, file);
    for (const [w, q] of [[1200, 82], [1000, 78], [800, 74]]) {
      execFileSync('magick', [`${input}[0]`, '-auto-orient', '-strip', '-background', 'white', '-alpha', 'remove', '-alpha', 'off', ...(a.plain ? WHITEN : []), '-resize', `${w}x${w}>`, '-quality', String(q), '-sampling-factor', '4:2:0', outPath]);
      if (fs.statSync(outPath).size <= Math.min(LIMITS.imageBytes, 600 * 1024)) break;
    }
    const yfile = path.join(pdir, 'photos.yaml');
    const doc = fs.existsSync(yfile) ? YAML.parse(fs.readFileSync(yfile, 'utf8')) : { photos: [] };
    doc.photos = doc.photos.filter((p) => p.file !== file);
    const entry = {
      file,
      background: a.plain ? 'plain' : 'scene',
      caption: a.caption,
      alt: a.alt || a.caption,
      licence: a.licence,
      ...(a['licence-url'] ? { licence_url: a['licence-url'] } : {}),
      credit: a.credit,
      ...(a['origin-url'] || /^https?:/.test(src) ? { origin_url: a['origin-url'] || src } : {}),
      ...(a.stock === false ? { stock: false } : {}),
      ...(a.manufacturer ? { manufacturer: true } : {}),
    };
    if (a.first) doc.photos.unshift(entry);
    else doc.photos.push(entry);
    fs.writeFileSync(yfile, YAML.stringify(doc, { lineWidth: 120 }));
    console.log(`${outPath}  ${fs.statSync(outPath).size} bytes, ${a.licence}, by ${a.credit}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
