import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseIndex } from '../lib/autoindex.mjs';

const page = 'https://example.org/AO-101/calibration/';
const table = `<tr><td><a href="/AO-101/">Parent Directory</a></td><td>&nbsp;</td><td align="right">  - </td></tr>
<tr><td><a href="100cross.gco">100cross.gco</a></td><td align="right">2012-05-02 14:58  </td><td align="right">232K</td><td>&nbsp;</td></tr>
<tr><td><a href="SHA1SUM">SHA1SUM</a></td><td align="right">2012-11-28 19:41  </td><td align="right">339 </td><td>&nbsp;</td></tr>
<tr><td><a href="sub/">sub/</a></td><td align="right">2012-11-28 19:41  </td><td align="right">  - </td></tr>
<tr><td><a href="?C=N;O=D">Name</a></td></tr>`;
const pre = `<pre><a href="../">../</a>
<a href="firmware.hex">firmware.hex</a>                                    04-Mar-2019 10:00    1.5M
<a href="notes.txt">notes.txt</a>               2019-03-04 10:00   1.5M
</pre>`;

test('autoindex table rows: files, sizes, subfolders; parent and sort links skipped', () => {
  const e = parseIndex(table, page);
  assert.deepEqual(e.map((x) => x.url.slice(page.length)), ['100cross.gco', 'SHA1SUM', 'sub/']);
  assert.equal(e[0].size, 232 * 1024);
  assert.equal(e[0].exact, false);
  assert.equal(e[1].size, 339);
  assert.equal(e[1].exact, true);
  assert.equal(e[2].dir, true);
});

test('autoindex <pre> lines with ISO dates', () => {
  const e = parseIndex(pre, page);
  assert.equal(e.find((x) => x.url.endsWith('notes.txt')).size, Math.round(1.5 * 1024 * 1024));
  assert.equal(e.find((x) => x.url.endsWith('firmware.hex')).size, Math.round(1.5 * 1024 * 1024)); // nginx date style
});

test('manifest: hashes new files, keeps unchanged rows, marks listed/missing/changed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdx-m-'));
  try {
    const tree = path.join(dir, 't');
    fs.mkdirSync(tree);
    fs.writeFileSync(path.join(tree, 'a.txt'), 'a');
    fs.writeFileSync(path.join(tree, 'b.txt'), 'b');
    const out = path.join(dir, 'm.tsv');
    fs.writeFileSync(out, 'path\tsize\tsha256\tretrieved\tstatus\tmtime\nnever.bin\t10\t\t\tlisted\t\n');
    const run = () => execFileSync('node', [new URL('../manifest.mjs', import.meta.url).pathname, tree, out], { stdio: 'ignore' });
    run();
    fs.rmSync(path.join(tree, 'a.txt'));
    fs.writeFileSync(path.join(tree, 'b.txt'), 'bb');
    run();
    const rows = Object.fromEntries(fs.readFileSync(out, 'utf8').trim().split('\n').slice(1).map((l) => [l.split('\t')[0], l.split('\t')]));
    assert.equal(rows['never.bin'][4], 'listed');
    assert.equal(rows['a.txt'][4], 'missing');
    assert.equal(rows['b.txt'][4], 'changed');
    assert.match(rows['b.txt'][2], /^[0-9a-f]{64}$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('index links with HTML entities decode to real names', () => {
  const html = '<a href="BOM%20-Connectors%20&amp;%20PS.docx">BOM -Connectors &amp; PS.docx</a> 2020-05-05 12:09  33K';
  const [e] = parseIndex(html, 'https://download.lulzbot.com/KITTAZ/');
  assert.equal(decodeURIComponent(e.url), 'https://download.lulzbot.com/KITTAZ/BOM -Connectors & PS.docx');
});
