import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const tool = (name, ...a) => spawnSync('node', [path.join(import.meta.dirname, '..', name), ...a], { encoding: 'utf8' });

test('dedupe-mirror links identical files, leaves others alone, and the manifest keeps each date', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dedupe-'));
  try {
    const dir = path.join(root, 'm');
    const tsv = path.join(root, 'm.tsv');
    fs.mkdirSync(path.join(dir, 'b'), { recursive: true });
    const put = (f, text, t) => {
      fs.writeFileSync(path.join(dir, f), text);
      fs.utimesSync(path.join(dir, f), t, t);
    };
    put('a.txt', 'same bytes', 1000);
    put('b/a.txt', 'same bytes', 2000);
    put('c.txt', 'same bytes', 3000);
    put('d.txt', 'other byte', 4000);
    assert.equal(tool('manifest.mjs', dir, tsv).status, 0);
    const before = fs.readFileSync(tsv, 'utf8');
    // c.txt no longer holds what the manifest says: it must not be replaced.
    put('c.txt', 'changed !!', 3000);
    const r = tool('dedupe-mirror.mjs', tsv, dir);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /NOT LINKED.*c\.txt/);
    const ino = (f) => fs.statSync(path.join(dir, f)).ino;
    assert.equal(ino('a.txt'), ino('b/a.txt'));
    assert.notEqual(ino('a.txt'), ino('d.txt'));
    assert.equal(fs.readFileSync(path.join(dir, 'c.txt'), 'utf8'), 'changed !!');
    put('c.txt', 'same bytes', 3000);
    assert.equal(tool('manifest.mjs', dir, tsv).status, 0);
    assert.equal(fs.readFileSync(tsv, 'utf8'), before);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
