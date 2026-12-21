#!/usr/bin/env node
// Checks every URL in the data (sources, links, origin URLs). Dead links are reported, not fatal, unless
// --strict. A dead source should get an archived_url (web.archive.org) rather than be deleted.
//   node tools/check-links.mjs [--strict] [--json out.json]
import fs from 'node:fs';
import { loadAll, rel } from './lib/data.mjs';

const urls = new Map(); // url -> [where]
const add = (url, where) => {
  if (!url || !/^https?:/.test(url)) return;
  if (!urls.has(url)) urls.set(url, []);
  urls.get(url).push(where);
};
const scan = (obj, where) => {
  if (Array.isArray(obj)) obj.forEach((x) => scan(x, where));
  else if (obj && typeof obj === 'object') {
    if (obj.alive === false) return; // known dead, kept for the record
    for (const [k, v] of Object.entries(obj)) {
      if (['url', 'origin_url', 'archived_url'].includes(k) && typeof v === 'string') add(v, where);
      else scan(v, where);
    }
  }
};
for (const b of loadAll()) {
  scan(b.data, rel(b.file));
  for (const m of b.machines) {
    scan(m.data, rel(m.file));
    if (m.files) scan(m.files.data, rel(m.files.file));
    m.mods.forEach((x) => scan(x.data, rel(x.file)));
  }
}

async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const ctl = AbortSignal.timeout(20000);
      const res = await fetch(url, { method, redirect: 'follow', signal: ctl, headers: { 'user-agent': 'Mozilla/5.0 (PrinterDex link check)' } });
      if (res.ok) return { ok: true, status: res.status };
      if (method === 'GET') return { ok: false, status: res.status };
    } catch (e) {
      if (method === 'GET') return { ok: false, status: e.name === 'TimeoutError' ? 'timeout' : e.message };
    }
  }
}

const list = [...urls.keys()];
const results = [];
const pool = 8;
for (let i = 0; i < list.length; i += pool) {
  const batch = await Promise.all(list.slice(i, i + pool).map(async (u) => ({ url: u, where: urls.get(u), ...(await check(u)) })));
  results.push(...batch);
}
const dead = results.filter((r) => !r.ok);
for (const r of dead) console.log(`dead ${r.status}  ${r.url}\n       in ${[...new Set(r.where)].join(', ')}`);
console.log(`\n${results.length} URL(s) checked, ${dead.length} dead.`);
if (process.argv.includes('--json')) fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(results, null, 2));
process.exit(dead.length && process.argv.includes('--strict') ? 1 : 0);
