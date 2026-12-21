#!/usr/bin/env node
// Downloads every file kept outside the repo (release assets, Internet Archive copies) and checks its sha256
// and size against files.yaml. Run weekly in CI and whenever a files.yaml changes.
//   node tools/verify-remote.mjs [--only brand/machine]
import crypto from 'node:crypto';
import { loadAll } from './lib/data.mjs';

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
let bad = 0;
let checked = 0;
for (const b of loadAll()) {
  for (const m of b.machines) {
    if (only && only !== `${b.id}/${m.id}`) continue;
    for (const f of m.files?.data.files || []) {
      if (!f.sha256 || f.status === 'removed') continue;
      for (const s of (f.storage || []).filter((x) => x.type === 'release' || x.type === 'ia')) {
        checked++;
        try {
          const res = await fetch(s.url, { redirect: 'follow', headers: { 'user-agent': 'PrinterDex-verify/1' } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const hash = crypto.createHash('sha256');
          let size = 0;
          for await (const chunk of res.body) {
            hash.update(chunk);
            size += chunk.length;
          }
          const sum = hash.digest('hex');
          if (sum !== f.sha256 || (f.size !== undefined && size !== f.size)) {
            bad++;
            console.log(`MISMATCH ${b.id}/${m.id} ${f.id} (${s.type}) ${s.url}: sha256 ${sum}, size ${size}`);
          } else console.log(`ok       ${b.id}/${m.id} ${f.id} (${s.type})`);
        } catch (e) {
          bad++;
          console.log(`FAILED   ${b.id}/${m.id} ${f.id} (${s.type}) ${s.url}: ${e.message}`);
        }
      }
    }
  }
}
console.log(`\n${checked} remote cop${checked === 1 ? 'y' : 'ies'} checked, ${bad} problem(s).`);
process.exit(bad ? 1 : 0);
