#!/usr/bin/env node
// Scaffolds a machine folder with a machine.yaml that already passes the schema.
//   npm run new-machine -- <brand> <machine-id> "<Model name>"
import fs from 'node:fs';
import path from 'node:path';
import { BRANDS_DIR } from './lib/data.mjs';

const [brand, id, name] = process.argv.slice(2);
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;
if (!brand || !id || !name || !slug.test(brand) || !slug.test(id)) {
  console.error('usage: npm run new-machine -- <brand> <machine-id> "<Model name>"   (ids: lowercase-with-dashes)');
  process.exit(2);
}
const bdir = path.join(BRANDS_DIR, brand);
if (!fs.existsSync(path.join(bdir, 'brand.yaml'))) {
  console.error(`brands/${brand}/brand.yaml does not exist. Add the brand first (copy brands/printrbot/brand.yaml).`);
  process.exit(1);
}
const dir = path.join(bdir, id);
if (fs.existsSync(dir)) {
  console.error(`brands/${brand}/${id} already exists.`);
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(
  path.join(dir, 'machine.yaml'),
  `# ${name}, as it shipped. Mods go in mods/*.yaml. See CONTRIBUTING.md and brands/printrbot/simple-pro/ for a full example.
id: ${id}
brand: ${brand}
name: ${name}
summary: >-
  TODO: two or three plain sentences on what this machine is and why it matters.
released:
  confidence: needs-source
kinematics: other   # cartesian-bed-y | cartesian-bed-z | corexy | hbot | delta | polar | scara | belt | other
specs:
  build_volume:
    confidence: needs-source
    # value: { x: 0, y: 0, z: 0 }
    # display: 0 × 0 × 0 mm
    # unit: mm
    # sources: [s1]
model:
  status: wanted
sources:
  - id: s1
    title: TODO the first source
    kind: manufacturer
    # url: https://web.archive.org/…
`,
);
console.log(`Created brands/${brand}/${id}/machine.yaml. Next: add it to family: in brands/${brand}/brand.yaml, fill in the facts, run npm run validate.`);
