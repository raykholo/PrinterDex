import test from 'node:test';
import assert from 'node:assert/strict';
import { parseForm, report, draftMachine } from '../issue-check.mjs';

const body = `### Brand

Printrbot

### Model

Simple Metal

### Other names

_No response_

### Released

2014

### Discontinued

_No response_

### Kinematics

Cartesian, bed on Y

### Build volume (mm)

150 x 150 x 150

### Other stock specs

bed: unheated

### Sources

https://en.wikipedia.org/wiki/Printrbot
https://makezine.com/review/review-printrbot-simple-metal-3d-printer/

### Files you have

_No response_

### Photos

_No response_

### Checks

- [X] The data describes the machine as it shipped (stock), not a modded unit.
`;

test('parseForm reads labels and empty answers', () => {
  const f = parseForm(body);
  assert.equal(f.Brand, 'Printrbot');
  assert.equal(f['Other names'], '');
  assert.equal(f.Kinematics, 'Cartesian, bed on Y');
});

test('draft machine passes the schema and picks up sources', () => {
  const d = draftMachine(parseForm(body));
  assert.equal(d.path, 'brands/printrbot/simple-metal/machine.yaml');
  assert.deepEqual(d.data.specs.build_volume.value, { x: 150, y: 150, z: 150 });
  assert.equal(d.data.sources.length, 2);
  assert.equal(d.data.released.value, 2014);
});

test('report says ready, and lists what would help', () => {
  const r = report({ body, labels: ['new-machine'] });
  assert.equal(r.ready, true);
  assert.match(r.text, /passes the schema/);
  assert.match(r.text, /Would help:.*Files you have/);
});

test('missing required fields are listed', () => {
  const r = report({ body: '### Brand\n\nPrintrbot\n\n### Model\n\n_No response_', labels: ['new-machine'] });
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ['Model', 'Kinematics', 'Sources']);
});

import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { RULES } from '../issue-check.mjs';
import { ROOT } from '../lib/data.mjs';

test('issue forms are well-formed and match the bot rules', () => {
  const dir = path.join(ROOT, '.github', 'ISSUE_TEMPLATE');
  const forms = fs.readdirSync(dir).filter((n) => /^\d-.*\.yml$/.test(n)).map((n) => YAML.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const allowed = new Set(['label', 'description', 'placeholder', 'options', 'value']);
  for (const f of forms) {
    for (const item of f.body) {
      for (const k of Object.keys(item.attributes || {})) assert.ok(allowed.has(k), `${f.name}: ${item.id} has a stray attribute "${k}" (an unquoted comma?)`);
    }
  }
  for (const [label, rule] of Object.entries(RULES)) {
    const form = forms.find((f) => f.labels.includes(label));
    assert.ok(form, `no form carries the label ${label}`);
    const labels = form.body.map((i) => i.attributes?.label).filter(Boolean);
    for (const k of [...rule.required, ...rule.wanted]) assert.ok(labels.includes(k), `${label}: the bot expects a field "${k}" the form lacks`);
  }
});
