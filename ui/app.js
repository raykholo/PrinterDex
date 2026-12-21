// Placeholder UI. It reads ONLY the JSON API (api/v1/), never the YAML, so it can be thrown away and rebuilt
// without touching the data. Field labels come from index.json "fields".
const API = new URL('api/v1/', document.baseURI);
const cache = new Map();
const get = (p) => cache.get(p) || cache.set(p, fetch(new URL(p, API)).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${p}: HTTP ${r.status}`))))).get(p);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = document.getElementById('app');

function factText(f) {
  if (!f) return '—';
  if (f.values) return f.values.map((v) => esc(v.display ?? v.value)).join(' <span class="note">or</span> ');
  if (f.display) return esc(f.display);
  if (f.value === undefined) return `<span class="note">${esc(f.note || 'not recorded')}</span>`;
  if (typeof f.value === 'object') return esc(Object.values(f.value).join(' × ')) + (f.unit ? ` ${esc(f.unit)}` : '');
  return esc(f.value) + (f.unit ? ` ${esc(f.unit)}` : '');
}
function srcLinks(f, sources) {
  const ids = f?.values ? f.values.flatMap((v) => v.sources) : f?.sources || [];
  return [...new Set(ids)].map((id) => {
    const s = sources.find((x) => x.id === id);
    const n = sources.indexOf(s) + 1;
    return `<a class="src" href="#src-${esc(id)}" title="${esc(s?.title)}">[${n}]</a>`;
  }).join('');
}
function factRows(group, labels, sources, conf) {
  return Object.entries(labels)
    .filter(([k]) => group?.[k])
    .map(([k, l]) => {
      const f = group[k];
      return `<tr><td>${esc(l.label)}</td><td>${factText(f)}${f.note && f.value !== undefined ? `<div class="note">${esc(f.note)}</div>` : ''}</td><td><span class="c c-${f.confidence}">${esc(conf[f.confidence]?.label)}</span></td><td>${srcLinks(f, sources)}</td></tr>`;
    })
    .join('');
}
const table = (rows) => (rows ? `<table><thead><tr><th>Field</th><th>Value</th><th>Sure?</th><th>Sources</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="note">Nothing recorded yet.</p>');

async function home() {
  const idx = await get('index.json');
  const c = idx.counts;
  app.innerHTML = `<h1>3D Printer Archives</h1><p>${c.brands} brands · ${c.machines} machines with pages · ${c.family_models} models listed · ${c.files_archived} files archived · ${c.mods} mods</p>
  <h2>Brands</h2><div class="grid">${idx.brands.map((b) => `<a class="card" href="#/brand/${b.id}"><b>${esc(b.name)}</b><span>${esc(b.status)} · ${b.machine_count} machine pages</span></a>`).join('')}</div>
  <h2>Dead clouds</h2><div class="grid">${idx.machines.filter((m) => m.flags.cloud_dead).map(card).join('') || '<p class="note">None recorded.</p>'}</div>`;
}
const card = (m) => `<a class="card" href="#/m/${m.key}"><b>${esc(m.full_name)}</b><span>${esc(m.released?.display ?? m.released?.value ?? '')} · page health ${m.health.score}</span></a>`;

async function brand(id) {
  const [b, idx] = await Promise.all([get(`brands/${id}.json`), get('index.json')]);
  document.documentElement.style.setProperty('--accent', b.accent);
  const conf = idx.fields.confidence;
  const facts = { country: 'Country', city: 'City', founded: 'Founded', closed: 'Closed', founders: 'Founders', successor: 'Successor' };
  const rows = Object.entries(facts).filter(([k]) => b[k]).map(([k, l]) => `<tr><td>${l}</td><td>${factText(b[k])}</td><td><span class="c c-${b[k].confidence}">${esc(conf[b[k].confidence].label)}</span></td><td>${srcLinks(b[k], b.sources)}</td></tr>`).join('');
  app.innerHTML = `<p class="note"><a href="#/">Brands</a> / ${esc(b.name)}</p><h1>${esc(b.name)}</h1><span class="badge">${esc(b.status)}</span><p>${esc(b.summary)}</p>
  ${table(rows)}
  <h2>Every model</h2><div class="grid">${b.family.map((f) => (f.machine ? `<a class="card" href="#/m/${f.machine}"><b>${esc(f.name)}</b><span>${esc(f.years || '')}</span></a>` : `<div class="card"><b>${esc(f.name)}</b><span>${esc(f.years || '')} · page wanted</span></div>`)).join('')}</div>
  <h2>Story</h2>${b.story.split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}
  ${b.mirror ? `<h2>Mirror</h2><p>${esc(b.mirror.status)}: ${esc(b.mirror.note || '')}</p>` : ''}
  <h2>Links</h2><ul>${b.links.map((l) => `<li><a href="${esc(l.url)}">${esc(l.title)}</a></li>`).join('')}</ul>
  ${sourceList(b.sources)}`;
}
const sourceList = (sources) => (sources.length ? `<h2>Sources</h2><ol>${sources.map((s) => `<li id="src-${esc(s.id)}">${s.url ? `<a href="${esc(s.url)}">${esc(s.title)}</a>` : esc(s.title)}${s.archived_url ? ` (<a href="${esc(s.archived_url)}">archived</a>)` : ''} <span class="note">${esc(s.kind)}${s.date ? ', ' + esc(s.date) : ''}${s.note ? '. ' + esc(s.note) : ''}</span></li>`).join('')}</ol>` : '');

async function machine(key) {
  const [m, idx] = await Promise.all([get(`machines/${key}.json`), get('index.json')]);
  document.documentElement.style.setProperty('--accent', m.brand_info.accent);
  const F = idx.fields;
  const flags = m.flags;
  let drawing = '';
  if (m.model.preview) drawing = `<img src="${new URL(m.model.preview, API)}" alt="${esc(m.full_name)} model" style="max-width:560px;width:100%">`;
  else if (m.drawing) drawing = await fetch(new URL(m.drawing, API)).then((r) => r.text()).catch(() => '');
  const identity = { released: m.released, discontinued: m.discontinued, price: m.price };
  app.innerHTML = `<p class="note"><a href="#/">Brands</a> / <a href="#/brand/${m.brand}">${esc(m.brand_name)}</a> / ${esc(m.name)}</p>
  <h1>${esc(m.full_name)}</h1>
  <div><span class="badge">Shown as stock</span>${flags.maker_closed ? `<span class="badge dead">${esc(flags.maker_closed)}</span>` : ''}${flags.cloud_dead ? '<span class="badge">Cloud service offline</span>' : ''}${flags.open_hardware_note ? `<span class="badge">Open hardware: ${esc(flags.open_hardware_note)}</span>` : ''}</div>
  <p>${esc(m.summary)}</p>
  <div class="drawing">${drawing}</div>
  ${m.model.open_url ? `<p><a class="btn" href="${esc(m.model.open_url)}">Open in SolidCraft</a></p>` : `<p class="note">3D model: ${esc(m.model.status)}. ${esc(m.model.note || '')}</p>`}
  <h2>Stock specs</h2>${table(factRows(identity, F.identity, m.sources, F.confidence) + factRows(m.specs, F.specs, m.sources, F.confidence))}
  <p class="note">Kinematics: ${esc(F.kinematics[m.kinematics])}${m.frame ? ` · frame: ${esc(m.frame)}` : ''}</p>
  <h2>Electronics</h2>${table(factRows(m.electronics, F.electronics, m.sources, F.confidence))}
  ${m.workflow.length ? `<h2>Firmware &amp; software</h2><ol>${m.workflow.map((s) => `<li><b>${esc(s.step)}</b> ${s.alive ? '' : '<span class="dead">(offline now)</span>'}: ${esc(s.text)}</li>`).join('')}</ol><p class="note">${esc(m.workflow_note || '')}</p>` : ''}
  ${m.variants.length ? `<h2>Variants</h2><ul>${m.variants.map((v) => `<li><b>${esc(v.name)}</b>: ${esc(v.differences)}</li>`).join('')}</ul>` : ''}
  <h2>Files</h2>${m.files.length ? `<table><thead><tr><th>File</th><th>What</th><th>Licence</th><th>Status</th></tr></thead><tbody>${m.files.map((f) => `<tr><td>${f.download ? `<a href="${new URL(f.download, API)}">${esc(f.name)}</a>` : esc(f.name)}${f.sha256 ? `<div><code>sha256 ${f.sha256}</code></div>` : f.commit ? `<div><code>commit ${f.commit}</code></div>` : ''}</td><td>${esc(f.description)}</td><td>${esc(f.licence)}</td><td>${esc(f.status)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No files yet.</p>'}
  <h2>Mods</h2><p class="note">Everything above is stock. Changes live here.</p>${m.mods.length ? `<div class="grid">${m.mods.map((x) => `<div class="card"><span>${esc(x.type)} · ${x.reversible ? 'reversible' : 'not reversible'} · by ${esc(x.author)}</span><b>${esc(x.title)}</b><p>${esc(x.summary)}</p></div>`).join('')}</div>` : '<p class="note">No mods yet.</p>'}
  <h2>Page health</h2><p>${m.health.facts_sourced} of ${m.health.facts_total} facts sourced · ${m.health.files_archived} of ${m.health.files_total} files archived · ${m.health.units} documented unit(s) · model ${esc(m.health.model)} · score ${m.health.score}/100</p>
  ${sourceList(m.sources)}
  ${m.history.length ? `<h2>History</h2><ul>${m.history.map((c) => `<li>${esc(c.date.slice(0, 10))} · ${esc(c.subject)}</li>`).join('')}</ul>` : ''}
  ${m.edit_url ? `<p><a href="${esc(m.edit_url)}">Edit the data file</a></p>` : ''}`;
}

async function search(q) {
  const s = await get('search.json');
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = s.entries.filter((e) => terms.every((t) => `${e.title} ${e.text}`.toLowerCase().includes(t))).slice(0, 60);
  const href = (e) => (e.type === 'brand' ? `#/brand/${e.key}` : `#/m/${e.key.split('#')[0]}`);
  app.innerHTML = `<h1>Search: ${esc(q)}</h1>${hits.length ? `<div class="grid">${hits.map((e) => `<a class="card" href="${href(e)}"><span>${e.type}</span><b>${esc(e.title)}</b></a>`).join('')}</div>` : '<p>No matches.</p>'}`;
}

async function route() {
  const h = decodeURIComponent(location.hash.slice(1) || '/');
  document.documentElement.style.removeProperty('--accent');
  try {
    let m;
    if ((m = h.match(/^\/brand\/([a-z0-9-]+)$/))) await brand(m[1]);
    else if ((m = h.match(/^\/m\/([a-z0-9-]+\/[a-z0-9-]+)$/))) await machine(m[1]);
    else if ((m = h.match(/^\/search\/(.+)$/))) await search(m[1]);
    else await home();
  } catch (e) {
    app.innerHTML = `<p>Could not load that page: ${esc(e.message)}</p>`;
  }
  window.scrollTo(0, 0);
}
document.getElementById('search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = document.getElementById('q').value.trim();
  if (q) location.hash = `#/search/${encodeURIComponent(q)}`;
});
addEventListener('hashchange', route);
route();
