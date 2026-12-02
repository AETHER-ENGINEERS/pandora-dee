// Her embeddings tool on the host (host/embeddings.cjs): her Atelier's own VECTOR MEMORY code, with her own SQLite and
// sqlite-vec, over her real files: her own collections, search by meaning and words, the vault's notes, compare and
// status, in the same index file her Atelier keeps. A synthetic home and a stand-in embedding model; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createEmbeddings, embedSource } = require(path.join(ROOT, 'host', 'embeddings.cjs'));
const { createNotes } = require(path.join(ROOT, 'host', 'notes.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-embeddings-'));
const home = path.join(tmp, 'home');
const put = (vp, t) => { const f = path.join(home, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const DB = path.join(home, 'Pandora', '.index', 'vectors.db');

// a stand-in embedding model: eight numbers per text, from its words' first letters (enough to rank by)
const vec = (t) => { const v = new Array(8).fill(0); for (const w of String(t).toLowerCase().split(/[^a-z]+/)) if (w) v[w.charCodeAt(0) % 8] += 1; return v; };
let refuse = 0; const sent = [];
const fetchStand = async (url, init) => {
  sent.push({ url, auth: init.headers.Authorization });
  if (refuse === 500) return new Response(JSON.stringify({ error: 'internal trouble at gpu-box-7 from-the-server' }), { status: 500 });
  if (refuse === 404) return new Response(JSON.stringify({ error: 'model "nomic-x" not found, try pulling it first' }), { status: 404 });
  const b = JSON.parse(init.body); return new Response(JSON.stringify({ embeddings: b.input.map(vec) }), { status: 200 });
};

try {
  put('/Pandora/Memory.md', '## Garden\n- Ferns like shade\n- Lilacs like sun\n');
  put('/Pandora/Journal/Journal 2026-11-30.md', '## A walk\nWe walked past the ferns by the creek today. #journal\n');
  put('/Garden/Ferns.md', '# Ferns\nFerns grow in damp shady places under the trees in the garden.\n');
  put('/Keys/nsec.md', 'made-up secret words that must never be indexed');
  let writing = null;
  const settingsNow = { embedOn: true, embedModel: 'stand-in', embedHost: 'http://embed.test:11434' };
  const notes = createNotes({ root: home, isHers: (vp) => /^\/Keys\//.test(vp), herDir: () => 'Pandora' });
  const make = (page) => createEmbeddings({
    root: home, notes, page, settings: () => settingsNow, secrets: () => ({ embedKey: 'made-up-embed-key' }),
    isHers: (vp) => /^\/Keys\//.test(vp), mayWrite: () => writing, fetch: fetchStand,
  });
  const E = make(path.join(tmp, 'no-page.html'));
  ok(E && E.from === 'module' && E.def.function.name === 'embeddings', 'without a built page, her Atelier’s own module; the tool is hers by name');
  const pageSrc = embedSource(path.join(tmp, 'no-page.html')).src;
  fs.writeFileSync(path.join(tmp, 'page.html'), '<script>\n' + pageSrc + '\n/* =====================================================================\n   UI WIRING\n*/\n</script>');
  ok(embedSource(path.join(tmp, 'page.html')).from === 'page', 'with a built page, the page’s own section is used');

  let r = await E.run({ action: 'status' });
  ok(/^sqlite-vec v0\.1\.\d+ on SQLite 3\.\d+\.\d+\. Embedding model: stand-in/.test(r) && /embed\.test/.test(r), 'status: her sqlite-vec and SQLite, her embedding model and where it is: ' + r.split('\n')[0]);
  r = await E.run({ action: 'add', collection: 'research', texts: ['Moss grows on north walls', 'Rust parsers need tests'] });
  ok(r === 'Stored 2 texts in "research".', 'add: texts in a collection of her own');
  ok(sent.length && sent.every((x) => x.url === 'http://embed.test:11434/api/embed' && x.auth === 'Bearer made-up-embed-key'), 'her embedding model, at her address, with her key (added by the host)');
  r = await E.run({ action: 'search', query: 'moss on walls', collection: 'research' });
  ok(/^1\. \[research\] Moss grows on north walls .*keyword match/.test(r), 'search: the nearest first, by meaning and words');
  r = await E.run({ action: 'add', collection: 'memory', text: 'x' }).catch((e) => 'threw: ' + e.message);
  ok(/filled automatically/.test(r), 'memory, journal and notes are kept by her files, not added to by hand');
  r = await E.run({ action: 'index' });
  ok(/^Indexed the vault: 1 new/.test(r) && /"notes" holds 1 passages/.test(r), 'index: her notes (not her Memory.md, not her Journal, not her keys)');
  r = await E.run({ action: 'search', query: 'ferns shade' });
  ok(/\[memory\] Ferns like shade/.test(r) && /\[journal · Journal 2026-11-30\]/.test(r) && /\[notes · Ferns › Ferns\]/.test(r) && !/secret words/.test(r), 'search everywhere: her memories, her journal and her notes, never her keys');
  r = await E.run({ action: 'compare', a: 'moss', b: 'moss' });
  ok(/^Cosine similarity 1\.000/.test(r), 'compare: two texts');
  r = await E.run({ action: 'remove', collection: 'research' });
  ok(r === 'Removed 2 texts.', 'remove: a whole collection');
  ok(fs.existsSync(DB) && fs.readFileSync(DB).subarray(0, 15).toString() === 'SQLite format 3', 'the index is a real SQLite file in her vault, where her Atelier keeps it');

  // her Atelier writes the same file: the host opens it again
  const E2 = make(path.join(tmp, 'page.html'));
  await E2.run({ action: 'add', collection: 'atelier', text: 'Written from a window of hers' });
  r = await E.run({ action: 'search', query: 'window', collection: 'atelier' });
  ok(/Written from a window of hers/.test(r), 'what her Atelier wrote to the file is found on the host');

  // a window writing her vault: the index waits, and what she adds still counts
  writing = 'An Atelier window is writing her vault right now: try again in a moment.';
  const before = fs.statSync(DB).mtimeMs;
  r = await E.run({ action: 'add', collection: 'later', text: 'Kept until the vault is free' });
  ok(r.startsWith('Stored 1 text') && fs.statSync(DB).mtimeMs === before, 'while a window writes her vault the file is left alone');
  writing = null;
  await E.run({ action: 'add', collection: 'later', text: 'And one more' });
  r = await E.run({ action: 'status' });
  ok(/- later: 2 texts/.test(r), 'and saved once the vault is free');

  // what her model's server says stays on the host
  refuse = 500;
  r = await E.run({ action: 'compare', a: 'one', b: 'two' }).catch((e) => 'threw: ' + e.message);
  ok(/HTTP 500/.test(r) && !/gpu-box|from-the-server/.test(r), 'a refusal: the status only, never what the server said');
  refuse = 404;
  r = await E.run({ action: 'compare', a: 'one', b: 'two' }).catch((e) => 'threw: ' + e.message);
  ok(/not installed/.test(r) && !/try pulling/.test(r), 'a model not installed: her Atelier’s own words, nothing of the server’s');
  refuse = 0;
  settingsNow.embedOn = false;
  r = await E.run({ action: 'search', query: 'ferns' }).catch((e) => 'threw: ' + e.message);
  ok(/switched off/.test(r), 'with embeddings switched off it says so');

  const hh = fs.readFileSync(path.join(ROOT, 'host', 'home_host.cjs'), 'utf8');
  ok(/createEmbeddings\(/.test(hh) && /loop\.addTools\(\[\{ def: embeddings\.def/.test(hh), 'the host gives her loop the tool');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
