#!/usr/bin/env node
// Reads a PrinterDex issue (made from one of the .github/ISSUE_TEMPLATE forms) and writes the bot's reply:
// the fields it parsed, what is still missing, and for a new machine a draft machine.yaml checked against
// the schema. The workflow .github/workflows/issue-bot.yml posts it as one comment it keeps updated.
//
//   node tools/issue-check.mjs EVENT.json            (a GitHub "issues" event payload)
//   node tools/issue-check.mjs --body FILE --label new-machine
import fs from 'node:fs';
import YAML from 'yaml';
import { makeAjv } from './validate.mjs';
import { loadAll } from './lib/data.mjs';

export const MARKER = '<!-- printerdex-issue-bot -->';

/** Splits an issue-form body into { "Label": "value" }. Empty answers become ''. */
export function parseForm(body) {
  const out = {};
  const parts = (body || '').replace(/\r\n/g, '\n').split(/^### /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    const label = (nl === -1 ? part : part.slice(0, nl)).trim();
    let value = nl === -1 ? '' : part.slice(nl + 1).trim();
    if (value === '_No response_' || value === 'None') value = '';
    out[label] = value;
  }
  return out;
}

const slug = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

const KINEMATICS = {
  'Cartesian, bed on Y': 'cartesian-bed-y',
  'Cartesian, bed on Z': 'cartesian-bed-z',
  CoreXY: 'corexy',
  'H-bot': 'hbot',
  Delta: 'delta',
  Polar: 'polar',
  SCARA: 'scara',
  'Belt (infinite Z)': 'belt',
  Other: 'other',
};

const URL_RE = /https?:\/\/[^\s)>\]]+/g;

/** What each form needs before a pull request makes sense, and what helps. */
export const RULES = {
  'new-machine': {
    required: ['Brand', 'Model', 'Kinematics', 'Sources'],
    wanted: ['Released', 'Build volume (mm)', 'Other stock specs', 'Files you have', 'Photos'],
  },
  'new-brand': { required: ['Name', 'Kind', 'Status', 'Sources'], wanted: ['Country and city', 'Founded / closed', 'Founders', 'Models', 'Links'] },
  'fix-fact': { required: ['Page', 'Field', 'Correct value', 'Source'], wanted: ['What the page says now'] },
  'add-files': { required: ['Machine', 'Files', 'Licence', 'Where it came from'], wanted: ['Verified against'] },
  'add-unit': { required: ['Machine', 'Condition'], wanted: ['Board revision', 'Firmware found on it', 'What you measured', 'Photos'] },
  'add-mod': { required: ['Machine', 'Mod name', 'Author', 'Type', 'Can it be undone?', 'What it does'], wanted: ['How to go back to stock', 'Steps', 'Links and files'] },
};

export function draftMachine(f) {
  const brand = slug(f.Brand);
  const id = slug(f.Model);
  const urls = [...new Set((f.Sources || '').match(URL_RE) || [])];
  const sources = urls.map((url, i) => ({ id: `s${i + 1}`, title: new URL(url).hostname.replace(/^www\./, ''), url, kind: 'community' }));
  const srcRefs = sources.length ? sources.map((s) => s.id) : undefined;
  const fact = (value, extra = {}) => ({ value, confidence: srcRefs ? 'sourced' : 'needs-source', ...(srcRefs ? { sources: srcRefs } : {}), note: 'From the issue; check which source says this.', ...extra });
  const m = {
    id,
    brand,
    name: f.Model?.trim(),
    ...(f['Other names'] ? { aliases: f['Other names'].split(',').map((s) => s.trim()).filter(Boolean) } : {}),
    summary: `TODO: two or three sentences on the ${f.Brand} ${f.Model} as it shipped.`,
    kinematics: KINEMATICS[f.Kinematics] || 'other',
    specs: {},
    model: { status: 'wanted' },
    sources: sources.length ? sources : [{ id: 's1', title: 'TODO: a source', kind: 'community' }],
  };
  const year = (f.Released || '').match(/\d{4}(-\d{2})?/);
  if (year) m.released = fact(year[1] ? year[0] : Number(year[0]));
  const bv = (f['Build volume (mm)'] || '').match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  if (bv) m.specs.build_volume = fact({ x: +bv[1], y: +bv[2], z: +bv[3] }, { display: `${bv[1]} × ${bv[2]} × ${bv[3]} mm`, unit: 'mm' });
  return { path: `brands/${brand}/${id}/machine.yaml`, data: m };
}

export function report({ body, labels }) {
  const form = parseForm(body);
  const kind = Object.keys(RULES).find((k) => labels.includes(k));
  const lines = [MARKER];
  if (!kind) {
    lines.push('This issue was not made from a PrinterDex form, so there is nothing for the bot to check.');
    return { text: lines.join('\n'), ready: false };
  }
  const rule = RULES[kind];
  const missing = rule.required.filter((k) => !form[k]);
  const wanted = rule.wanted.filter((k) => !form[k]);
  const sourcesText = form.Sources || form.Source || '';
  const nUrls = (sourcesText.match(URL_RE) || []).length;

  lines.push(`**PrinterDex bot** · form: \`${kind}\``, '');
  lines.push('| Field | Parsed |', '|---|---|');
  for (const [k, v] of Object.entries(form)) {
    if (/^Checks$|^Stock\?$/.test(k)) continue;
    const shown = v ? v.split('\n')[0].slice(0, 90).replace(/\|/g, '\\|') + (v.includes('\n') || v.length > 90 ? ' …' : '') : '—';
    lines.push(`| ${k} | ${shown} |`);
  }
  lines.push('');
  if (missing.length) lines.push(`**Still needed before a pull request:** ${missing.join(', ')}.`);
  if (wanted.length) lines.push(`**Would help:** ${wanted.join(', ')}.`);
  if ((form.Sources !== undefined || form.Source !== undefined) && nUrls === 0 && !/measur|my unit|manual/i.test(sourcesText)) {
    lines.push('**Sources:** no link found. A fact without a source is shown as "needs source".');
  }

  const brands = loadAll();
  if (kind === 'new-machine' && form.Brand && form.Model) {
    const draft = draftMachine(form);
    const brand = brands.find((b) => b.id === draft.data.brand);
    if (!brand) lines.push(`\n**Brand:** \`${draft.data.brand}\` is not in the archive yet, so a New brand issue is needed too.`);
    else if (brand.machines.some((m) => m.id === draft.data.id)) lines.push(`\n**Already archived:** \`${draft.path}\` exists. Is this a variant, or a fix to that page?`);
    const ajv = makeAjv();
    const v = ajv.getSchema('https://printerdex.org/schema/machine.schema.json');
    const ok = v(draft.data);
    lines.push('', `<details><summary>Draft <code>${draft.path}</code> (${ok ? 'passes the schema' : 'schema problems: ' + v.errors.length})</summary>`, '', '```yaml', YAML.stringify(draft.data).trim(), '```', '', '</details>');
  }
  if (kind === 'fix-fact' && form.Page) {
    const key = form.Page.match(/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/);
    const found = key && brands.find((b) => b.id === key[1])?.machines.find((m) => m.id === key[2]);
    lines.push('', found ? `Data file: \`brands/${key[1]}/${key[2]}/machine.yaml\`.` : 'Could not match **Page** to a machine; use the form `brand/machine`, e.g. `printrbot/simple-pro`.');
  }
  const ready = missing.length === 0;
  lines.push('', ready ? '✅ Everything required is here. A maintainer (or you) can open the pull request.' : 'Edit the issue to fill these in; this comment updates itself.');
  return { text: lines.join('\n'), ready, kind, missing };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  let body;
  let labels = [];
  if (args[0] === '--body') {
    body = fs.readFileSync(args[1], 'utf8');
    labels = args.includes('--label') ? [args[args.indexOf('--label') + 1]] : [];
  } else {
    const ev = JSON.parse(fs.readFileSync(args[0] || process.env.GITHUB_EVENT_PATH, 'utf8'));
    body = ev.issue.body;
    labels = ev.issue.labels.map((l) => (typeof l === 'string' ? l : l.name));
  }
  const r = report({ body, labels });
  process.stdout.write(r.text + '\n');
}
