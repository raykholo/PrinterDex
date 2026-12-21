// Loads every brand, machine, file list, mod and photo list under brands/.
// Shared by the validator (tools/validate.mjs) and the site build (site/src/lib/data.ts).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BRANDS_DIR = path.join(ROOT, 'brands');

const isDir = (p) => fs.existsSync(p) && fs.statSync(p).isDirectory();
const listDirs = (p) => (isDir(p) ? fs.readdirSync(p).filter((n) => !n.startsWith('.') && isDir(path.join(p, n))).sort() : []);

export function readYaml(file) {
  const text = fs.readFileSync(file, 'utf8');
  const doc = YAML.parseDocument(text, { prettyErrors: true });
  if (doc.errors.length) {
    const e = new Error(doc.errors.map((x) => x.message).join('\n'));
    e.file = file;
    throw e;
  }
  return doc.toJS();
}

function readYamlDir(dir) {
  if (!isDir(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /\.ya?ml$/.test(n))
    .sort()
    .map((n) => ({ file: path.join(dir, n), data: readYaml(path.join(dir, n)) }));
}

const rel = (p) => path.relative(ROOT, p);

/** Every data file with its parsed content and the schema it must match. */
export function loadAll() {
  const brands = [];
  for (const brandId of listDirs(BRANDS_DIR)) {
    const dir = path.join(BRANDS_DIR, brandId);
    const brandFile = path.join(dir, 'brand.yaml');
    const brand = {
      id: brandId,
      dir,
      file: brandFile,
      data: fs.existsSync(brandFile) ? readYaml(brandFile) : null,
      photos: fs.existsSync(path.join(dir, 'photos', 'photos.yaml')) ? { file: path.join(dir, 'photos', 'photos.yaml'), data: readYaml(path.join(dir, 'photos', 'photos.yaml')) } : null,
      machines: [],
    };
    for (const machineId of listDirs(dir)) {
      const mdir = path.join(dir, machineId);
      const mfile = path.join(mdir, 'machine.yaml');
      if (!fs.existsSync(mfile)) continue;
      const filesFile = path.join(mdir, 'files.yaml');
      const photosFile = path.join(mdir, 'photos', 'photos.yaml');
      brand.machines.push({
        id: machineId,
        brand: brandId,
        dir: mdir,
        file: mfile,
        data: readYaml(mfile),
        files: fs.existsSync(filesFile) ? { file: filesFile, data: readYaml(filesFile) } : null,
        photos: fs.existsSync(photosFile) ? { file: photosFile, data: readYaml(photosFile) } : null,
        mods: readYamlDir(path.join(mdir, 'mods')),
      });
    }
    brands.push(brand);
  }
  return brands;
}

/** Commits that touched a path, newest first. Empty outside a git checkout or in a shallow clone. */
export function gitHistory(p, limit = 50) {
  try {
    const out = execFileSync(
      'git',
      ['log', `-n${limit}`, '--follow', '--format=%H%x1f%an%x1f%aI%x1f%s', '--', rel(p)],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return out
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, author, date, subject] = line.split('\x1f');
        return { hash, author, date, subject };
      });
  } catch {
    return [];
  }
}

/** History of a whole folder (no --follow, which takes one file). */
export function gitFolderHistory(dir, limit = 50) {
  try {
    const out = execFileSync('git', ['log', `-n${limit}`, '--format=%H%x1f%an%x1f%aI%x1f%s', '--', rel(dir)], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, author, date, subject] = line.split('\x1f');
        return { hash, author, date, subject };
      });
  } catch {
    return [];
  }
}

export { rel };
