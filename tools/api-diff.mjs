#!/usr/bin/env node
// Compares two API exports and prints, in Markdown, what a pull request changes in the data: machines and
// brands added or removed, and every fact whose value, confidence or sources changed. CI posts it on the PR,
// which is the data repo's "preview".
//   node tools/api-diff.mjs BASE_DIR HEAD_DIR
import fs from 'node:fs';
import path from 'node:path';

const [baseDir, headDir] = process.argv.slice(2);
const load = (dir, p) => {
  const f = path.join(dir, p);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
};
const show = (f) => {
  if (f === null || f === undefined) return '—';
  if (typeof f !== 'object') return String(f);
  const v = f.display ?? (f.values ? f.values.map((x) => x.display ?? JSON.stringify(x.value)).join(' / ') : typeof f.value === 'object' ? JSON.stringify(f.value) : f.value ?? '');
  return `${v}${f.confidence ? ` _(${f.confidence})_` : ''}`;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function diff(base, head) {
  const out = [];
  const bi = base || { machines: [], brands: [] };
  const keys = (i) => new Set(i.machines.map((m) => m.key));
  const bk = keys(bi);
  const hk = keys(head);
  const brandIds = (i) => new Set(i.brands.map((b) => b.id));
  for (const id of brandIds(head)) if (!brandIds(bi).has(id)) out.push(`- **New brand:** ${id}`);
  for (const id of brandIds(bi)) if (!brandIds(head).has(id)) out.push(`- **Removed brand:** ${id}`);
  for (const k of hk) if (!bk.has(k)) out.push(`- **New machine:** ${head.machines.find((m) => m.key === k).full_name} (\`${k}\`)`);
  for (const k of bk) if (!hk.has(k)) out.push(`- **Removed machine:** \`${k}\``);
  return out;
}
const bi = load(baseDir, 'index.json');
const hi = load(headDir, 'index.json');
const lines = ['<!-- printerdex-api-diff -->', '### Data changes in this pull request', ''];
lines.push(...diff(bi, hi));
const rows = [];
for (const m of hi.machines) {
  const a = load(baseDir, m.url);
  const b = load(headDir, m.url);
  if (!a) continue;
  for (const group of ['specs', 'electronics']) {
    const ks = new Set([...Object.keys(a[group] || {}), ...Object.keys(b[group] || {})]);
    for (const k of ks) if (!same(a[group]?.[k], b[group]?.[k])) rows.push(`| ${m.full_name} | ${group}.${k} | ${show(a[group]?.[k])} | ${show(b[group]?.[k])} |`);
  }
  for (const k of ['released', 'discontinued', 'price', 'summary', 'kinematics', 'frame']) if (!same(a[k], b[k])) rows.push(`| ${m.full_name} | ${k} | ${show(a[k])} | ${show(b[k])} |`);
  for (const k of ['files', 'mods', 'units', 'sources', 'photos']) {
    const n = (x) => (x[k] || []).length;
    if (!same(a[k], b[k])) rows.push(`| ${m.full_name} | ${k} | ${n(a)} | ${n(b)}${n(a) === n(b) ? ' (edited)' : ''} |`);
  }
  if (a.health.score !== b.health.score) rows.push(`| ${m.full_name} | page health | ${a.health.score} | ${b.health.score} |`);
}
for (const br of hi.brands) {
  const a = load(baseDir, br.url);
  const b = load(headDir, br.url);
  if (!a) continue;
  for (const k of ['summary', 'status', 'founded', 'closed', 'city', 'country', 'founders', 'successor', 'story', 'family', 'links'])
    if (!same(a[k], b[k])) rows.push(`| ${br.name} (brand) | ${k} | ${k === 'family' || k === 'links' ? (a[k] || []).length : show(a[k])} | ${k === 'family' || k === 'links' ? (b[k] || []).length : show(b[k])} |`);
}
if (rows.length) lines.push('', '| Page | Field | Before | After |', '|---|---|---|---|', ...rows);
if (lines.length === 3) lines.push('No data changes (code, docs or tooling only).');
lines.push('', `Archive after this PR: ${hi.counts.brands} brands, ${hi.counts.machines} machines, ${hi.counts.files_archived}/${hi.counts.files} files archived, ${hi.counts.mods} mods.`);
console.log(lines.join('\n'));
