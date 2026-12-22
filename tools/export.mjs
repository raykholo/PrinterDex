#!/usr/bin/env node
// Exports the YAML data under brands/ as the PrinterDex JSON API, version 1.
//
//   node tools/export.mjs [OUT]          default OUT = build/api/v1
//
// The API is the only thing a UI reads. Its shape is fixed by schema/api/v1/*.schema.json, and every export is
// validated against it, so the UI and the data can change independently. Breaking changes mean a new version
// directory (v2) published next to v1, never an edit of v1's shape.
//
// Environment (all optional):
//   PRINTERDEX_SITE_URL   public base URL the API is served under, e.g. https://example.github.io/PrinterDex
//                         (absolute URLs such as the SolidCraft "open" link need it)
//   PRINTERDEX_REPO_URL   e.g. https://github.com/raykholo/PrinterDex (edit and issue links)
//   PRINTERDEX_BRANCH     default main
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, loadAll, readYaml, gitHistory, gitFolderHistory, rel } from './lib/data.mjs';
import { validate, makeAjv, countFacts } from './validate.mjs';

export const API_VERSION = 1;
const SOLIDCRAFT_APP = 'https://docs.solidcraft.io/app/';

const env = (k, d = '') => (process.env[k] || d).replace(/\/+$/, '');

export function buildApi({ brands = loadAll(), siteUrl = env('PRINTERDEX_SITE_URL'), repoUrl = env('PRINTERDEX_REPO_URL'), branch = env('PRINTERDEX_BRANCH', 'main'), history = true } = {}) {
  const fields = readYaml(path.join(ROOT, 'schema', 'fields.yaml'));
  const generated = new Date().toISOString();
  const apiBase = siteUrl ? `${siteUrl}/api/v${API_VERSION}` : '';
  // Paths in the API are relative to the API root (…/api/v1/). `assets/…` holds copies of repo-stored files.
  const assetPath = (absPath) => `assets/${rel(absPath).split(path.sep).join('/')}`;
  const absolute = (relPath) => (apiBase ? `${apiBase}/${relPath}` : null);
  const editUrl = (absPath) => (repoUrl ? `${repoUrl}/edit/${branch}/${rel(absPath)}` : null);
  const blobUrl = (absPath) => (repoUrl ? `${repoUrl}/blob/${branch}/${rel(absPath)}` : null);
  const hist = (p, folder) => (history ? (folder ? gitFolderHistory(p) : gitHistory(p)) : []).map((c) => ({ ...c, url: repoUrl ? `${repoUrl}/commit/${c.hash}` : null }));

  const assets = []; // [absPath, apiRelativePath]
  const addAsset = (abs) => {
    const p = assetPath(abs);
    assets.push([abs, p]);
    return p;
  };

  // A card picture: the photo and everything needed to credit it.
  // Manufacturer photos publish no credit or source (Ray, 2026-12-21); the repo keeps origin_url for takedowns.
  const picture = (ph) => (ph ? { src: ph.src, alt: ph.alt || ph.caption, caption: ph.caption, licence: ph.licence ?? null, licence_url: ph.licence_url ?? null, credit: ph.credit ?? null, origin_url: ph.origin_url ?? null } : null);
  const photoList = (photosDoc, dir) =>
    (photosDoc?.data.photos || []).map((ph) => {
      const out = { ...ph, src: addAsset(path.join(dir, 'photos', ph.file)), stock: ph.stock !== false, background: ph.background || 'scene' };
      if (ph.manufacturer) for (const k of ['licence', 'licence_url', 'credit', 'origin_url', 'source', 'manufacturer']) delete out[k];
      return out;
    });

  const out = { files: new Map() };
  const put = (p, data) => out.files.set(p, data);

  const brandSummaries = [];
  const machineSummaries = [];
  const allFiles = [];
  const allMods = [];

  for (const b of brands) {
    const bd = b.data;
    const machines = [];
    for (const m of b.machines) {
      const md = m.data;
      const key = `${b.id}/${m.id}`;
      const counts = countFacts(md);
      const files = (m.files?.data.files || []).map((f) => {
        const repo = (f.storage || []).find((s) => s.type === 'repo');
        const download = repo ? addAsset(path.join(m.dir, repo.path)) : null;
        const file = {
          ...f,
          machine: key,
          download,
          download_url: download ? absolute(download) : (f.storage || []).find((s) => s.type === 'release' || s.type === 'ia')?.url || null,
        };
        allFiles.push(file);
        return file;
      });
      const mods = m.mods.map((x) => {
        const mod = { ...x.data, machine: key, edit_url: editUrl(x.file) };
        allMods.push(mod);
        return mod;
      });
      const photos = photoList(m.photos, m.dir);
      let model = md.model ? { ...md.model } : { status: 'wanted' };
      if (model.versions) {
        model.versions = model.versions.map(({ file, ...v }) => {
          const abs = path.join(m.dir, file);
          const download = addAsset(abs);
          const url = absolute(download);
          const out = { ...v, download, open_url: url ? `${SOLIDCRAFT_APP}?open=${encodeURIComponent(url)}` : null, embed_url: url ? `${SOLIDCRAFT_APP}?embed&open=${encodeURIComponent(url)}` : null };
          // Rendered next to the .sc by tools/render-cad.mjs.
          const made = (ext) => abs.replace(/\.sc$/, `.${ext}`);
          if (fs.existsSync(made('png'))) out.preview = addAsset(made('png'));
          if (fs.existsSync(made('step'))) out.exports = { step: addAsset(made('step')) };
          return out;
        });
        // The first version is the main one; its links are also on the model itself.
        for (const k of ['download', 'open_url', 'embed_url', 'preview', 'exports']) if (model.versions[0][k] !== undefined) model[k] = model.versions[0][k];
      }
      const drawing = md.drawing ? addAsset(path.join(m.dir, md.drawing)) : null;
      const archived = files.filter((f) => f.status === 'archived').length;
      const health = {
        facts_total: counts.total,
        facts_sourced: counts.sourced,
        files_archived: archived,
        files_total: files.length,
        model: model.status,
        score: score(counts, archived, files.length, model.status),
      };
      const summary = {
        key,
        id: m.id,
        brand: b.id,
        brand_name: bd.name,
        name: md.name,
        full_name: `${bd.name} ${md.name}`,
        tagline: md.tagline || null,
        summary: md.summary,
        released: md.released || null,
        discontinued: md.discontinued || null,
        kinematics: md.kinematics,
        build_volume: md.specs?.build_volume || null,
        flags: md.flags || {},
        model_status: model.status,
        drawing,
        picture: picture(photos.find((p) => p.stock && p.background === 'plain')),
        thumbnail: photos.find((p) => p.stock && p.background === 'plain')?.src || model.preview || drawing,
        health,
        url: `machines/${key}.json`,
        added: history ? (gitFolderHistory(m.dir).at(-1)?.date ?? null) : null,
      };
      machineSummaries.push(summary);
      machines.push(summary);
      put(`machines/${key}.json`, {
        api_version: API_VERSION,
        generated,
        ...summary,
        aliases: md.aliases || [],
        variants: md.variants || [],
        price: md.price || null,
        predecessor: md.predecessor ? `${b.id}/${md.predecessor}` : null,
        successor: md.successor ? `${b.id}/${md.successor}` : null,
        successor_note: md.successor_note || null,
        frame: md.frame || null,
        key_facts: md.key_facts || [],
        specs: md.specs || {},
        electronics: md.electronics || {},
        electronics_note: md.electronics_note || null,
        firmware: md.firmware || {},
        workflow: md.workflow || [],
        workflow_note: md.workflow_note || null,
        model,
        files,
        mods,
        photos,
        sources: md.sources || [],
        brand_info: { id: b.id, name: bd.name, accent: bd.accent, accent_dark: bd.accent_dark || bd.accent, status: bd.status, family: bd.family || [] },
        history: hist(m.dir, true),
        edit_url: editUrl(m.file),
        data_url: blobUrl(m.file),
      });
    }
    const years = machines.map((x) => yearOf(x.released)).filter(Boolean);
    // Family: every model, with its year filled from the machine page when the list has none.
    const family = (bd.family || []).map((f) => {
      const ms = f.machine ? machines.find((x) => x.id === f.machine) : null;
      const year = f.years ? Number(f.years.slice(0, 4)) : yearOf(ms?.released) ?? null;
      return { ...f, years: f.years || (year ? String(year) : null), year, series: f.series || null, machine: f.machine ? `${b.id}/${f.machine}` : null, picture: ms?.picture || null, thumbnail: ms?.thumbnail || null };
    });
    // Series in display order, each sorted by year (unknown last), then by name with numbers in numeric order.
    const byYearName = (a, z) => (a.year ?? 9999) - (z.year ?? 9999) || a.name.localeCompare(z.name, 'en', { numeric: true });
    const series = (bd.series || []).map((x) => ({ id: x.id, name: x.name, group: x.group || x.name, summary: x.summary || null, models: family.filter((f) => f.series === x.id).sort(byYearName) }));
    const brandPhotos = photoList(b.photos, b.dir);
    const coverMachine = bd.cover ? machines.find((x) => x.id === bd.cover) : family.map((f) => f.machine && machines.find((x) => x.key === f.machine)).find((x) => x?.picture);
    const bsum = {
      id: b.id,
      name: bd.name,
      summary: bd.summary,
      kind: bd.kind || 'company',
      status: bd.status,
      accent: bd.accent,
      accent_dark: bd.accent_dark || bd.accent,
      founded: bd.founded || null,
      closed: bd.closed || null,
      machine_count: machines.length,
      family_count: (bd.family || []).length,
      years: years.length ? [Math.min(...years), Math.max(...years)] : null,
      logo: bd.logo ? addAsset(path.join(b.dir, bd.logo)) : null,
      picture: picture(brandPhotos.find((p) => p.stock && p.background === 'plain')) || coverMachine?.picture || null,
      url: `brands/${b.id}.json`,
    };
    brandSummaries.push(bsum);
    put(`brands/${b.id}.json`, {
      api_version: API_VERSION,
      generated,
      ...bsum,
      aliases: bd.aliases || [],
      country: bd.country || null,
      city: bd.city || null,
      founders: bd.founders || null,
      successor: bd.successor || null,
      story: bd.story || '',
      links: bd.links || [],
      community_repos: bd.community_repos || [],
      family,
      series,
      photos: brandPhotos,
      machines,
      mirror: bd.mirror || null,
      maintainers: bd.maintainers || [],
      sources: bd.sources || [],
      history: hist(b.file, false),
      edit_url: editUrl(b.file),
    });
  }

  const counts = {
    brands: brandSummaries.length,
    machines: machineSummaries.length,
    files: allFiles.length,
    files_archived: allFiles.filter((f) => f.status === 'archived').length,
    mods: allMods.length,
    family_models: brandSummaries.reduce((n, b) => n + b.family_count, 0),
  };
  put('index.json', {
    api_version: API_VERSION,
    generated,
    site_url: siteUrl || null,
    repo_url: repoUrl || null,
    counts,
    fields,
    brands: brandSummaries,
    machines: machineSummaries,
    endpoints: {
      brand: 'brands/{brand}.json',
      machine: 'machines/{brand}/{machine}.json',
      files: 'files.json',
      mods: 'mods.json',
      timeline: 'timeline.json',
      compare: 'compare.json',
      search: 'search.json',
      schema: 'schema/',
    },
  });
  put('files.json', { api_version: API_VERSION, generated, files: allFiles });
  put('mods.json', { api_version: API_VERSION, generated, mods: allMods });
  put('timeline.json', {
    api_version: API_VERSION,
    generated,
    events: [
      ...brandSummaries.flatMap((b) => [
        b.founded && yearOf(b.founded) ? { year: yearOf(b.founded), date: String(b.founded.value), type: 'brand-founded', brand: b.id, label: `${b.name} founded`, confidence: b.founded.confidence } : null,
        b.closed && yearOf(b.closed) ? { year: yearOf(b.closed), date: String(b.closed.value), type: 'brand-closed', brand: b.id, label: `${b.name} closed`, confidence: b.closed.confidence } : null,
      ]),
      ...machineSummaries.map((m) => (yearOf(m.released) ? { year: yearOf(m.released), date: String(m.released.value), type: 'machine-released', brand: m.brand, machine: m.key, label: m.full_name, confidence: m.released.confidence } : null)),
    ]
      .filter(Boolean)
      .sort((a, b) => a.year - b.year || a.date.localeCompare(b.date)),
  });
  // Compare: every comparable field of every machine, flattened, so a UI can build tables without loading
  // each machine document.
  const cmpKeys = Object.fromEntries(['specs', 'electronics', 'identity'].map((g) => [g, Object.entries(fields[g]).filter(([, v]) => v.compare).map(([k]) => k)]));
  put('compare.json', {
    api_version: API_VERSION,
    generated,
    fields: cmpKeys,
    machines: brands.flatMap((b) =>
      b.machines.map((m) => {
        const md = m.data;
        const identity = {
          released: md.released || null,
          discontinued: md.discontinued || null,
          price: md.price || null,
          // Plain values, not facts: the machine schema keeps them unsourced.
          kinematics: { value: md.kinematics, display: fields.kinematics[md.kinematics] },
          frame: md.frame ? { value: md.frame, display: md.frame } : null,
        };
        const pick = (group, keys) => Object.fromEntries(keys.map((k) => [k, group?.[k] || null]));
        return {
          key: `${b.id}/${m.id}`,
          full_name: `${b.data.name} ${md.name}`,
          specs: pick(md.specs, cmpKeys.specs),
          electronics: pick(md.electronics, cmpKeys.electronics),
          identity: pick(identity, cmpKeys.identity),
        };
      }),
    ),
  });
  put('search.json', {
    api_version: API_VERSION,
    generated,
    entries: [
      ...brandSummaries.map((b) => ({ type: 'brand', key: b.id, title: b.name, text: [b.summary, ...(brands.find((x) => x.id === b.id).data.aliases || [])].join(' '), url: b.url })),
      ...machineSummaries.map((m) => {
        const md = brands.find((x) => x.id === m.brand).machines.find((x) => x.id === m.id).data;
        return { type: 'machine', key: m.key, title: m.full_name, text: [m.summary, ...(md.aliases || []), md.electronics?.mainboard?.value].filter(Boolean).join(' '), url: m.url };
      }),
      ...allFiles.map((f) => ({ type: 'file', key: `${f.machine}#${f.id}`, title: f.name, text: `${f.description} ${f.kind} ${f.licence}`, url: `machines/${f.machine}.json` })),
      ...allMods.map((x) => ({ type: 'mod', key: `${x.machine}#${x.id}`, title: x.title, text: `${x.summary} ${x.author}`, url: `machines/${x.machine}.json` })),
    ],
  });
  return { files: out.files, assets };
}

function yearOf(fact) {
  if (!fact || fact.value === undefined || fact.value === null) return null;
  const m = String(fact.value).match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

// 0-100: facts sourced (60), files archived (20), CAD model (20).
function score(counts, archived, totalFiles, modelStatus) {
  const f = counts.total ? counts.sourced / counts.total : 0;
  const a = totalFiles ? archived / totalFiles : 0;
  const c = { done: 1, 'in-progress': 0.5 }[modelStatus] || 0;
  return Math.round(60 * f + 20 * a + 20 * c);
}

/** Validates an export against the API schemas. Returns a list of error strings. */
export function checkApi(files) {
  const ajv = makeAjv();
  const dir = path.join(ROOT, 'schema', 'api', `v${API_VERSION}`);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.schema.json'))) ajv.addSchema(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const id = (n) => `https://printerdex.org/schema/api/v${API_VERSION}/${n}.schema.json`;
  const errors = [];
  for (const [p, data] of files) {
    const which = p === 'index.json' ? 'index' : p.startsWith('brands/') ? 'brand' : p.startsWith('machines/') ? 'machine' : p.replace(/\.json$/, '');
    const v = ajv.getSchema(id(which));
    if (!v) {
      errors.push(`${p}: no API schema "${which}"`);
      continue;
    }
    if (!v(data)) for (const e of v.errors) errors.push(`${p}: ${e.instancePath || '/'} ${e.message}`);
  }
  return errors;
}

function writeOut(outDir, { files, assets }) {
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [p, data] of files) {
    const dest = path.join(outDir, p);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, JSON.stringify(data, null, 2) + '\n');
  }
  for (const [abs, p] of assets) {
    const dest = path.join(outDir, p);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
  }
  // Publish the schemas with the API so consumers can validate what they read.
  const sdir = path.join(outDir, 'schema');
  fs.mkdirSync(sdir, { recursive: true });
  for (const d of [path.join(ROOT, 'schema'), path.join(ROOT, 'schema', 'api', `v${API_VERSION}`)]) {
    for (const f of fs.readdirSync(d).filter((n) => n.endsWith('.json'))) fs.copyFileSync(path.join(d, f), path.join(sdir, f));
  }
  const digest = crypto.createHash('sha256');
  for (const [p, data] of [...files].sort(([a], [b]) => a.localeCompare(b))) digest.update(p).update(JSON.stringify({ ...data, generated: undefined, history: undefined }));
  return digest.digest('hex').slice(0, 12);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'build', 'api', `v${API_VERSION}`));
  const { errors } = validate();
  if (errors.length) {
    for (const e of errors) console.error(`error    ${e.file}: ${e.msg}`);
    console.error(`\nData has ${errors.length} error(s); run node tools/validate.mjs. Nothing exported.`);
    process.exit(1);
  }
  const api = buildApi();
  const apiErrors = checkApi(api.files);
  if (apiErrors.length) {
    for (const e of apiErrors) console.error(`api      ${e}`);
    console.error(`\nThe export breaks the v${API_VERSION} API contract (schema/api/v${API_VERSION}/). Nothing written.`);
    process.exit(1);
  }
  const tag = writeOut(outDir, api);
  console.log(`Exported ${api.files.size} documents and ${api.assets.length} assets to ${path.relative(process.cwd(), outDir) || '.'} (content ${tag}).`);
}
