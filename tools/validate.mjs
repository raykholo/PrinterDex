#!/usr/bin/env node
// PrinterDex data validation: schemas, cross-references, checksums, licences, image sizes, personal data.
// Usage: node tools/validate.mjs        (exits 1 on any error; prints GitHub annotations under Actions)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { ROOT, BRANDS_DIR, loadAll, readYaml, rel } from './lib/data.mjs';

export const LIMITS = {
  modelBytes: 50 * 1024 * 1024, // .sc models: GitHub warns above 50 MB
  repoFileBytes: 20 * 1024 * 1024, // bigger files go to release assets (SPEC §6)
  imageBytes: 1.5 * 1024 * 1024,
};
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
// Private infrastructure that must never be published: tailnet hosts and local home paths.
const PRIVATE = /\b[\w-]+\.ts\.net\b|\/(?:var\/)?home\/[\w.-]+|\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/;
const TEXT_EXT = /\.(ya?ml|json|txt|cfg|md|csv|tsv|gcode|ini|h)$/i;

export function makeAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const dir = path.join(ROOT, 'schema');
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.schema.json'))) {
    ajv.addSchema(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  }
  return ajv;
}

export function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function walk(dir, out = []) {
  for (const n of fs.readdirSync(dir)) {
    if (n.startsWith('.')) continue;
    const p = path.join(dir, n);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** Collects every source id a fact-bearing object refers to. */
function factRefs(obj, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  if (Array.isArray(obj)) {
    obj.forEach((x) => factRefs(x, out));
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'sources' && Array.isArray(v) && v.every((x) => typeof x === 'string')) out.push(...v);
    else if (k !== 'sources') factRefs(v, out);
  }
  return out;
}

export function validate({ brands = loadAll(), checkFiles = true } = {}) {
  const ajv = makeAjv();
  const errors = [];
  const warnings = [];
  const err = (file, msg) => errors.push({ file: rel(file), msg });
  const warn = (file, msg) => warnings.push({ file: rel(file), msg });

  const check = (schemaId, data, file) => {
    const v = ajv.getSchema(`https://printerdex.org/schema/${schemaId}.schema.json`);
    if (!v(data)) for (const e of v.errors) err(file, `${e.instancePath || '/'} ${e.message}${e.params?.additionalProperty ? `: ${e.params.additionalProperty}` : ''}`);
  };

  // Photos (machine or brand): each one exists, says where it came from, and every image in photos/ is listed.
  const checkPhotos = (ph, dir, sources) => {
    check('photos', ph.data, ph.file);
    const listed = new Set();
    for (const p of ph.data.photos || []) {
      listed.add(p.file);
      if (!fs.existsSync(path.join(dir, 'photos', p.file))) err(ph.file, `photo ${p.file} does not exist`);
      if (p.source && !sources.has(p.source)) err(ph.file, `unknown source "${p.source}"`);
      if (!p.origin_url && !p.credit) err(ph.file, `photo ${p.file} needs origin_url (where it came from) or credit (who took it)`);
    }
    for (const f of fs.readdirSync(path.join(dir, 'photos'))) if (/\.(jpe?g|png|webp|gif|avif)$/i.test(f) && !listed.has(f)) err(ph.file, `${f} is in photos/ but not in photos.yaml`);
  };

  checkFieldsDictionary(err);

  const machineIndex = new Set();
  for (const b of brands) for (const m of b.machines) machineIndex.add(`${b.id}/${m.id}`);

  for (const b of brands) {
    if (!b.data) {
      err(path.join(b.dir, 'brand.yaml'), 'missing brand.yaml');
      continue;
    }
    check('brand', b.data, b.file);
    if (b.data.id !== b.id) err(b.file, `id "${b.data.id}" must match the folder name "${b.id}"`);
    const brandSources = new Set((b.data.sources || []).map((s) => s.id));
    dupes((b.data.sources || []).map((s) => s.id)).forEach((d) => err(b.file, `duplicate source id "${d}"`));
    for (const ref of factRefs({ ...b.data, sources: undefined })) {
      if (!brandSources.has(ref)) err(b.file, `unknown source "${ref}"`);
    }
    for (const f of b.data.family || []) {
      if (f.machine && !machineIndex.has(`${b.id}/${f.machine}`)) err(b.file, `family entry "${f.name}" names machine "${f.machine}", which has no folder`);
    }
    for (const m of b.machines) {
      if (!(b.data.family || []).some((f) => f.machine === m.id)) warn(b.file, `machine "${m.id}" is not listed in family`);
    }
    // Series: when a brand has them, every model belongs to exactly one that exists.
    const seriesIds = new Set((b.data.series || []).map((x) => x.id));
    dupes((b.data.series || []).map((x) => x.id)).forEach((d) => err(b.file, `duplicate series id "${d}"`));
    for (const f of b.data.family || []) {
      if (f.series && !seriesIds.has(f.series)) err(b.file, `family entry "${f.name}" names series "${f.series}", which is not in series`);
      if (seriesIds.size && !f.series) err(b.file, `family entry "${f.name}" has no series`);
    }
    for (const x of b.data.series || []) if (!(b.data.family || []).some((f) => f.series === x.id)) warn(b.file, `series "${x.id}" has no models`);
    if (b.data.cover && !b.machines.some((m) => m.id === b.data.cover)) err(b.file, `cover "${b.data.cover}" is not a machine of this brand`);
    if (b.photos) checkPhotos(b.photos, b.dir, new Set());
    if (b.data.mirror && !fs.existsSync(path.join(ROOT, b.data.mirror.manifest))) err(b.file, `mirror manifest ${b.data.mirror.manifest} does not exist`);
    if (b.data.logo && !fs.existsSync(path.join(b.dir, b.data.logo))) err(b.file, `logo ${b.data.logo} does not exist`);

    for (const m of b.machines) validateMachine(b, m, { check, err, warn, checkFiles, machineIndex, checkPhotos });
  }

  // Personal data and image sizes across the whole data tree.
  if (fs.existsSync(BRANDS_DIR)) {
    for (const p of walk(BRANDS_DIR)) {
      if (/\.ya?ml$/.test(p)) {
        const lines = fs.readFileSync(p, 'utf8').split('\n');
        lines.forEach((line, i) => {
          const m = line.match(EMAIL);
          if (m) err(p, `line ${i + 1}: looks like an email address (${m[0]}). No personal data in the archive.`);
          const wb = line.match(/web\.archive\.org\/web\/(\d{1,13})(?:id_|im_)?\//);
          if (wb) err(p, `line ${i + 1}: Wayback timestamp ${wb[1]} is not a capture; it redirects to the nearest one, so the date can be wrong. Use the full 14-digit timestamp of the capture you read.`);
        });
      }
      if (TEXT_EXT.test(p) && fs.statSync(p).size < 5 * 1024 * 1024) {
        const m = fs.readFileSync(p, 'utf8').match(PRIVATE);
        if (m) err(p, `contains "${m[0]}", which looks like a private host, IP address or local path. Remove it before archiving.`);
      }
      if (IMAGE_EXT.test(p)) {
        const size = fs.statSync(p).size;
        if (size > LIMITS.imageBytes) err(p, `image is ${(size / 1048576).toFixed(1)} MB; the limit is ${LIMITS.imageBytes / 1048576} MB. Resize it.`);
      }
      const size = fs.statSync(p).size;
      const limit = p.endsWith('.sc') ? LIMITS.modelBytes : LIMITS.repoFileBytes;
      // Renders that tools/render-cad.mjs put next to a model are git-ignored, so the repo limit isn't theirs.
      const generated = /\/model\/[^/]+\.(step|png)$/.test(p) && fs.existsSync(p.replace(/\.\w+$/, '.sc'));
      if (size > limit && !generated) err(p, `${(size / 1048576).toFixed(0)} MB is over the ${limit / 1048576} MB repo limit. Store it as a release asset (SPEC §6).`);
    }
  }
  return { errors, warnings };
}

/** schema/fields.yaml must label exactly the fact fields the machine schema defines. */
function checkFieldsDictionary(err) {
  const file = path.join(ROOT, 'schema', 'fields.yaml');
  const fields = readYaml(file);
  const machine = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', 'machine.schema.json'), 'utf8'));
  for (const group of ['specs', 'electronics']) {
    const inSchema = Object.keys(machine.properties[group].properties);
    const inFields = Object.keys(fields[group] || {});
    for (const k of inSchema) if (!inFields.includes(k)) err(file, `${group}.${k} is in the machine schema but has no label`);
    for (const k of inFields) if (!inSchema.includes(k)) err(file, `${group}.${k} has a label but is not in the machine schema`);
  }
  for (const k of machine.properties.kinematics.enum) if (!fields.kinematics?.[k]) err(file, `kinematics.${k} has no label`);
  for (const k of ['released', 'discontinued', 'price', 'kinematics', 'frame']) if (!fields.identity?.[k]) err(file, `identity.${k} has no label`);
}

function dupes(list) {
  const seen = new Set();
  const out = new Set();
  for (const x of list) (seen.has(x) ? out : seen).add(x);
  return [...out];
}

function validateMachine(b, m, { check, err, warn, checkFiles, machineIndex, checkPhotos }) {
  const d = m.data;
  check('machine', d, m.file);
  if (d.id !== m.id) err(m.file, `id "${d.id}" must match the folder name "${m.id}"`);
  if (d.brand !== b.id) err(m.file, `brand "${d.brand}" must match the brand folder "${b.id}"`);
  if (b.data && typeof d.name === 'string' && d.name.toLowerCase().startsWith(b.data.name.toLowerCase() + ' ')) err(m.file, `name "${d.name}" repeats the brand; pages show "${b.data.name} ${d.name}". Use "${d.name.slice(b.data.name.length + 1)}".`);
  const sourceIds = (d.sources || []).map((s) => s.id);
  dupes(sourceIds).forEach((x) => err(m.file, `duplicate source id "${x}"`));
  const sources = new Set(sourceIds);
  for (const ref of factRefs({ ...d, sources: undefined })) if (!sources.has(ref)) err(m.file, `unknown source "${ref}"`);
  for (const k of ['predecessor', 'successor']) if (d[k] && !machineIndex.has(`${b.id}/${d[k]}`)) err(m.file, `${k} "${d[k]}" has no machine folder in ${b.id}`);
  if (d.drawing && !fs.existsSync(path.join(m.dir, d.drawing))) err(m.file, `drawing ${d.drawing} does not exist`);
  else if (d.drawing && /\.svg$/.test(d.drawing) && !/<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(fs.readFileSync(path.join(m.dir, d.drawing), 'utf8'))) err(m.file, `drawing ${d.drawing} needs xmlns="http://www.w3.org/2000/svg" on <svg>, or it won't load as an image`);
  // CAD models: every version's file exists, every .sc in model/ is listed, and references resolve.
  const versions = d.model?.versions || [];
  dupes(versions.map((v) => v.id)).forEach((x) => err(m.file, `duplicate model version id "${x}"`));
  dupes(versions.map((v) => v.file)).forEach((x) => err(m.file, `two model versions use ${x}`));
  const variantIds = new Set((d.variants || []).map((v) => v.id));
  for (const v of versions) {
    if (v.file && !fs.existsSync(path.join(m.dir, v.file))) err(m.file, `model ${v.file} does not exist`);
    for (const x of v.variants || []) if (!variantIds.has(x)) err(m.file, `model version "${v.id}": unknown variant "${x}"`);
    if (v.based_on) {
      const src = (m.files?.data.files || []).find((f) => f.id === v.based_on);
      if (!src) err(m.file, `model version "${v.id}": based_on "${v.based_on}" is not in files.yaml`);
      else if (/^CC-BY-SA/.test(src.licence) && !/^CC-BY-SA/.test(v.licence || '')) err(m.file, `model version "${v.id}": made from ${src.licence} CAD, so its licence must be CC-BY-SA too, not ${v.licence}`);
    }
    if (v.kind === 'factory' && !v.based_on) err(m.file, `model version "${v.id}": a factory model needs based_on, the maker's CAD file in files.yaml`);
  }
  const modelDir = path.join(m.dir, 'model');
  if (fs.existsSync(modelDir)) for (const f of fs.readdirSync(modelDir)) if (f.endsWith('.sc') && !versions.some((v) => v.file === `model/${f}`)) err(m.file, `model/${f} is not listed in model.versions`);

  // Files
  const fileIds = new Set();
  const listedPaths = new Set();
  if (m.files) {
    check('files', m.files.data, m.files.file);
    const list = m.files.data.files || [];
    dupes(list.map((f) => f.id)).forEach((x) => err(m.files.file, `duplicate file id "${x}"`));
    for (const f of list) {
      fileIds.add(f.id);
      for (const s of f.storage || []) {
        if (s.type !== 'repo') continue;
        const p = path.join(m.dir, s.path);
        listedPaths.add(path.normalize(p));
        if (!fs.existsSync(p)) {
          err(m.files.file, `file "${f.id}": ${s.path} does not exist`);
          continue;
        }
        if (!checkFiles) continue;
        const size = fs.statSync(p).size;
        if (f.size !== undefined && f.size !== size) err(m.files.file, `file "${f.id}": size is ${size}, files.yaml says ${f.size}`);
        if (f.sha256) {
          const sum = sha256File(p);
          if (sum !== f.sha256) err(m.files.file, `file "${f.id}": sha256 is ${sum}, files.yaml says ${f.sha256}`);
        } else err(m.files.file, `file "${f.id}" is stored in the repo but has no sha256`);
      }
      if (f.status === 'archived' && !(f.storage || []).some((s) => s.type !== 'origin')) err(m.files.file, `file "${f.id}" is "archived" but has no copy of ours (repo, release, ia or git-mirror)`);
    }
  }
  const filesDir = path.join(m.dir, 'files');
  if (fs.existsSync(filesDir)) {
    for (const p of walk(filesDir)) if (!listedPaths.has(path.normalize(p))) err(p, 'this file is not listed in files.yaml (every archived file needs its licence and checksum)');
  }
  if (d.firmware) for (const fw of Object.values(d.firmware)) if (fw.rollback_file && !fileIds.has(fw.rollback_file)) err(m.file, `rollback_file "${fw.rollback_file}" is not in files.yaml`);

  // A page describes the stock machine and its mods, never one owner's machine and its state.
  if (fs.existsSync(path.join(m.dir, 'units'))) err(path.join(m.dir, 'units'), 'units/ is not part of PrinterDex: cite what a stock machine measured as a "measured" source instead');
  // Mods
  for (const mod of m.mods) {
    check('mod', mod.data, mod.file);
    if (`${mod.data.id}.yaml` !== path.basename(mod.file) && `${mod.data.id}.yml` !== path.basename(mod.file)) err(mod.file, `id "${mod.data.id}" must match the file name`);
    for (const f of mod.data.files || []) if (!fileIds.has(f)) err(mod.file, `file "${f}" is not in files.yaml`);
  }
  // Photos
  if (m.photos) checkPhotos(m.photos, m.dir, sources);
  const unsourced = countFacts(d).needs;
  if (unsourced) warn(m.file, `${unsourced} fact(s) need a source`);
}

export function countFacts(d) {
  let total = 0;
  let needs = 0;
  const visit = (group) => {
    for (const f of Object.values(group || {})) {
      if (!f || typeof f !== 'object' || !('confidence' in f)) continue;
      total++;
      if (f.confidence === 'needs-source') needs++;
    }
  };
  visit(d.specs);
  visit(d.electronics);
  visit({ released: d.released, price: d.price, discontinued: d.discontinued });
  return { total, needs, sourced: total - needs };
}

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  let result;
  try {
    result = validate();
  } catch (e) {
    console.error(`${e.file ? rel(e.file) + ': ' : ''}${e.message}`);
    process.exit(1);
  }
  const gh = !!process.env.GITHUB_ACTIONS;
  for (const w of result.warnings) console.log(gh ? `::warning file=${w.file}::${w.msg}` : `warning  ${w.file}: ${w.msg}`);
  for (const e of result.errors) console.log(gh ? `::error file=${e.file}::${e.msg}` : `error    ${e.file}: ${e.msg}`);
  const brands = loadAll();
  const machines = brands.reduce((n, b) => n + b.machines.length, 0);
  console.log(`\n${result.errors.length} error(s), ${result.warnings.length} warning(s) in ${brands.length} brand(s), ${machines} machine(s).`);
  process.exit(result.errors.length ? 1 : 0);
}
