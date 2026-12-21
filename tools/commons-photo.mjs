#!/usr/bin/env node
// Adds a Wikimedia Commons photo to a machine or brand, with its licence, author and source page.
//
//   node tools/commons-photo.mjs <machine or brand dir> "File:Some photo.jpg" --caption "…" [--alt "…"]
//        [--plain] [--not-stock] [--width 1200] [--first]
//
// It downloads a resized copy (JPEG, ≤ 1.5 MB) into <dir>/photos/ and adds an entry to <dir>/photos/photos.yaml.
// Only free licences are accepted (CC0, public domain, CC BY, CC BY-SA); NC and ND licences are refused.
// --plain marks a catalog-style shot (white, light or seamless background); only those become card pictures.
// --first puts the photo first, which makes it the card picture.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { LIMITS } from './validate.mjs';

const UA = 'PrinterDexArchive/1.0 (https://github.com/raykholo/PrinterDex)';
const FREE = /^(CC0|Public domain|PD|CC BY(-SA)? \d\.\d|CC BY(-SA)?(\s|$)|CC BY(-SA)? \d\.\d [A-Za-z]+)/i;

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--not-stock') out.stock = false;
    else if (a === '--plain') out.plain = true;
    else if (a === '--first') out.first = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
    else out._.push(a);
  }
  return out;
}

const text = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

export async function commonsInfo(title, width) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  for (const [k, v] of Object.entries({ action: 'query', format: 'json', formatversion: 2, titles: title, prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: width })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`Commons API: HTTP ${r.status}`);
  const page = (await r.json()).query?.pages?.[0];
  const ii = page?.imageinfo?.[0];
  if (!ii) throw new Error(`${title}: not found on Commons`);
  const m = ii.extmetadata || {};
  return {
    title: page.title,
    page: ii.descriptionurl,
    url: ii.width > width ? ii.thumburl : ii.url,
    width: Math.min(ii.width, width),
    mime: ii.mime,
    licence: text(m.LicenseShortName?.value),
    licence_url: m.LicenseUrl?.value || null,
    credit: text(m.Artist?.value) || text(m.Credit?.value) || 'unknown',
    description: text(m.ImageDescription?.value),
  };
}

const slugify = (s) => s.replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function main() {
  const a = args(process.argv.slice(2));
  const [dir, title] = a._;
  if (!dir || !title || !a.caption) {
    console.error('usage: node tools/commons-photo.mjs <dir> "File:…" --caption "…" [--alt "…"] [--plain] [--not-stock] [--width 1200] [--first]');
    process.exit(2);
  }
  let width = Number(a.width || 1200);
  let info, bytes;
  for (;;) {
    info = await commonsInfo(title.startsWith('File:') ? title : `File:${title}`, width);
    if (!FREE.test(info.licence) || /\b(NC|ND)\b/.test(info.licence)) throw new Error(`${info.title}: licence "${info.licence}" is not free enough (need CC0, public domain, CC BY or CC BY-SA)`);
    if (!/^image\/(jpeg|png|webp)$/.test(info.mime)) throw new Error(`${info.title}: ${info.mime} is not a photo format`);
    const r = await fetch(info.url, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(`download: HTTP ${r.status}`);
    bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length <= Math.min(LIMITS.imageBytes, 600 * 1024) || width <= 480) break; // keep the repo light: ≤ 600 KB
    width = Math.round(width * 0.75);
  }
  const ext = info.mime === 'image/png' && !/thumb/.test(info.url) ? 'png' : info.url.match(/\.(jpe?g|png|webp)$/i)?.[1]?.toLowerCase().replace('jpeg', 'jpg') || 'jpg';
  const pdir = path.join(dir, 'photos');
  fs.mkdirSync(pdir, { recursive: true });
  const file = `${slugify(info.title)}.${ext}`;
  fs.writeFileSync(path.join(pdir, file), bytes);
  const yfile = path.join(pdir, 'photos.yaml');
  const doc = fs.existsSync(yfile) ? YAML.parse(fs.readFileSync(yfile, 'utf8')) : { photos: [] };
  doc.photos = doc.photos.filter((p) => p.file !== file);
  const entry = {
    file,
    background: a.plain ? 'plain' : 'scene',
    caption: a.caption,
    alt: a.alt || a.caption,
    licence: info.licence,
    ...(info.licence_url ? { licence_url: info.licence_url } : {}),
    credit: info.credit,
    origin_url: info.page,
    ...(a.stock === false ? { stock: false } : {}),
  };
  if (a.first) doc.photos.unshift(entry);
  else doc.photos.push(entry);
  fs.writeFileSync(yfile, YAML.stringify(doc, { lineWidth: 120 }));
  console.log(`${path.join(pdir, file)}  ${bytes.length} bytes, ${info.width} px wide, ${info.licence}, by ${info.credit}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
