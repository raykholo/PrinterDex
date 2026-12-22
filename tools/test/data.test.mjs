// node --test tools/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validate } from '../validate.mjs';
import { buildApi, checkApi } from '../export.mjs';
import { loadAll } from '../lib/data.mjs';

const clone = (x) => structuredClone(x);
const printrbot = () => clone(loadAll().filter((b) => b.id === 'printrbot'));

test('the repo data validates with no errors', () => {
  const { errors } = validate();
  assert.deepEqual(errors, []);
});

test('an unknown source id is an error', () => {
  const brands = printrbot();
  brands[0].machines.find((m) => m.id === 'simple-pro').data.specs.bed.sources = ['nope'];
  const { errors } = validate({ brands, checkFiles: false });
  assert.ok(errors.some((e) => /unknown source "nope"/.test(e.msg)), JSON.stringify(errors));
});

test('a sourced fact without sources is an error', () => {
  const brands = printrbot();
  brands[0].machines.find((m) => m.id === 'simple-pro').data.specs.bed = { value: 'Heated', confidence: 'sourced' };
  const { errors } = validate({ brands, checkFiles: false });
  assert.ok(errors.some((e) => /specs\/bed/.test(e.msg)), JSON.stringify(errors));
});

test('a disputed fact needs competing values', () => {
  const brands = printrbot();
  brands[0].machines.find((m) => m.id === 'simple-pro').data.price = { confidence: 'disputed', sources: [] };
  const { errors } = validate({ brands, checkFiles: false });
  assert.ok(errors.some((e) => /\/price/.test(e.msg)), JSON.stringify(errors));
});

test('a wrong checksum is caught', () => {
  const brands = printrbot();
  const m = brands[0].machines.find((x) => x.id === 'simple-pro');
  m.files.data.files.find((f) => f.id === 'g2core-170411').sha256 = '0'.repeat(64);
  const { errors } = validate({ brands });
  assert.ok(errors.some((e) => /sha256 is db6aeb59/.test(e.msg)), JSON.stringify(errors));
});

test('an email address in a data file is an error', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdx-'));
  try {
    const brands = printrbot();
    brands[0].machines.find((m) => m.id === 'simple-pro').mods[0].data.author = 'someone@example.com';
    const { errors } = validate({ brands, checkFiles: false });
    assert.ok(errors.some((e) => /author/.test(e.msg)), JSON.stringify(errors));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a units/ folder is an error: pages describe the stock machine, not one owner\'s unit', () => {
  const brands = printrbot();
  const m = brands[0].machines.find((x) => x.id === 'simple-pro');
  fs.mkdirSync(path.join(m.dir, 'units'), { recursive: true });
  try {
    const { errors } = validate({ brands, checkFiles: false });
    assert.ok(errors.some((e) => /units\//.test(e.msg)), JSON.stringify(errors));
  } finally {
    fs.rmSync(path.join(m.dir, 'units'), { recursive: true, force: true });
  }
});

test('the export matches the v1 API contract', () => {
  const api = buildApi({ history: false, siteUrl: 'https://example.org/pdx', repoUrl: 'https://github.com/example/PrinterDex' });
  assert.deepEqual(checkApi(api.files), []);
  const index = api.files.get('index.json');
  assert.equal(index.api_version, 1);
  assert.ok(index.machines.some((m) => m.key === 'printrbot/simple-pro'));
  const sp = api.files.get('machines/printrbot/simple-pro.json');
  assert.equal(sp.files.find((f) => f.id === 'g2core-170411').download_url, 'https://example.org/pdx/api/v1/assets/brands/printrbot/simple-pro/files/G2core170411.bin');
  assert.equal(sp.edit_url, 'https://github.com/example/PrinterDex/edit/main/brands/printrbot/simple-pro/machine.yaml');
});

test('the API never exposes local filesystem paths', () => {
  const api = buildApi({ history: false });
  const text = JSON.stringify([...api.files.values()]);
  assert.ok(!text.includes(os.homedir()), 'home directory leaked into the API');
  assert.ok(!/"(dir|file)":"\//.test(text));
});

test('the UI reads only the API, never the YAML data', () => {
  const dir = new URL('../../ui/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    assert.ok(!/\.ya?ml\b|\.\.\/brands|schema\/fields/.test(text), `ui/${f} refers to the YAML data; it must use api/v1/ only`);
  }
});

test('model versions: missing files, unknown variants and dropped share-alike are errors', () => {
  const brands = printrbot();
  const play = brands[0].machines.find((m) => m.id === 'play');
  const v = { id: 'factory', kind: 'factory', name: 'Factory CAD', file: 'model/nope.sc', summary: 'x', based_on: 'play-step', licence: 'CC-BY-4.0', variants: ['nope'] };
  play.data.model = { status: 'done', versions: [v, { ...v, file: 'model/nope-2.sc' }] };
  const { errors } = validate({ brands, checkFiles: false });
  for (const re of [/model\/nope\.sc does not exist/, /unknown variant "nope"/, /must be CC-BY-SA too/, /duplicate model version id/]) assert.ok(errors.some((e) => re.test(e.msg)), `${re} in ${JSON.stringify(errors)}`);
});

test('a done model needs at least one version', () => {
  const brands = printrbot();
  brands[0].machines.find((m) => m.id === 'play').data.model = { status: 'done' };
  const { errors } = validate({ brands, checkFiles: false });
  assert.ok(errors.some((e) => /versions/.test(e.msg)), JSON.stringify(errors));
});
