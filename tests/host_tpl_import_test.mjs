// Around her tools, for her windows (host/PARITY.md): her live note scripts and templates (host/templates.cjs), notes
// from other apps brought into her vault (host/notes_import.cjs, with the host's small DOMParser, host/mini_dom.cjs),
// and in the Harbor her requests for the go-ahead and her admin log (host/bridge_tools.cjs, host/harbor.cjs). Her
// Atelier's own code from her built page, over a synthetic home; a paired test device and a test keeper; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const { DOMParser } = require(path.join(ROOT, 'host', 'mini_dom.cjs'));
const { findScripts } = require(path.join(ROOT, 'host', 'templates.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-tpl-import-'));
const HOME = path.join(tmp, 'home'), STATE = path.join(tmp, 'state');
const w = (vp, t) => { const f = path.join(HOME, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const rd = (vp) => { try { return fs.readFileSync(path.join(HOME, ...vp.split('/').filter(Boolean)), 'utf8'); } catch { return null; } };
const ls = (vp) => { try { return fs.readdirSync(path.join(HOME, ...vp.split('/').filter(Boolean))).sort(); } catch { return []; } };
w('/Pandora/SOUL.md', '# SOUL\n\nI am a made-up stand-in.\n');
w('/Pandora/keys/nsec.md', 'a made-up secret');
w('/Garden/Ferns.md', '---\ntags: [garden, shade]\nwater: 2\n---\n# Ferns\n\nFerns like shade. #garden\n\n- [ ] mist the ferns\n- [x] repot\n');
w('/Garden/Lilacs.md', '# Lilacs\n\nLilacs like sun. #garden\n\n- [ ] prune\n');
w('/Garden/Overview.md', [
  '# Overview', '', 'Plants: `$= dv.pages("#garden").length`', '',
  '```dataviewjs', 'dv.table(["Plant", "Water"], dv.pages("#garden").sort(p => p.file.name).map(p => [p.file.link, p.water ?? "-"]));', '```', '',
  '```js', 'not run: `$= 1 + 1`', '```', '',
  '```jade-js', 'dv.taskList(dv.pages("\\"Garden\\"").flatMap(p => p.file.tasks).filter(t => !t.completed));', 'console.log("looked at", dv.pages().length, "notes");', '```', '',
  '```dataviewjs', 'throw new Error("a made-up mistake");', '```', '',
  '```dataviewjs', 'require("fs").writeFileSync("/Garden/Weeds.md", "weeds");', '```', '',
].join('\n'));

// ---- a .zip, built here (stored entries) ----
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return (b) => { let c = -1; for (const x of b) c = t[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }; })();
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const nb = Buffer.from(name), d = Buffer.from(data), crc = CRC(d);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(nb.length, 26);
    parts.push(h, nb, d);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    dir.push(c, nb); off += 30 + nb.length + d.length;
  }
  const cd = Buffer.concat(dir); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const docx = zip({
  '[Content_Types].xml': '<?xml version="1.0"?><Types/>',
  'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>`
    + '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Seed list</w:t></w:r></w:p>'
    + '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Sow</w:t></w:r><w:r><w:t xml:space="preserve"> in &amp; spring</w:t></w:r></w:p>'
    + '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>basil</w:t></w:r></w:p>'
    + '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>thyme</w:t></w:r></w:p>'
    + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Plant</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Month</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:p><w:r><w:t>Basil</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>May</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'
    + '</w:body></w:document>',
});
const keep = zip({
  'Takeout/Keep/Shopping.json': JSON.stringify({ title: 'Shopping', textContent: '', listContent: [{ text: 'oat milk', isChecked: false }, { text: 'tea', isChecked: true }], labels: [{ name: 'home life' }], isPinned: true, isTrashed: false, isArchived: false, createdTimestampUsec: 1700000000000000, userEditedTimestampUsec: 1700000500000000, attachments: [{ filePath: 'leaf.png', mimetype: 'image/png' }] }),
  'Takeout/Keep/Shopping.html': '<html><body>the json is used instead</body></html>',
  'Takeout/Keep/leaf.png': PNG,
  'Takeout/Keep/Old.json': JSON.stringify({ title: 'Old', textContent: 'gone', isTrashed: true, userEditedTimestampUsec: 1 }),
  'Takeout/Keep/Labels.txt': 'home life\n',
});
const html = '<!DOCTYPE html><html><head><title>Clipped recipe</title><style>p{color:red}</style><script>alert(1)</script></head><body>'
  + '<h2>Soup &amp; bread</h2><p>Warm <b>soup</b>, <i>crusty</i> bread<br>and a <a href="https://example.test/r">link</a>.'
  + '<ul><li><input type="checkbox" checked> chop onions<li><input type="checkbox"> simmer</ul>'
  + '<table><tr><th>Step<th>Time<tr><td>boil<td>10 min</table><p>&#x2603; done</body></html>';

const host = createHomeHost({ root: HOME, state: STATE, id: 'fae', name: 'Fae (test)', napGraceMs: 600000, page: process.env.JV_WEB });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
const release = fae.nap.connect({ device: 't', page: 't' });
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };
const q = encodeURIComponent;

try {
  // ---------- the host's small DOMParser ----------
  const d = new DOMParser().parseFromString(html, 'text/html');
  ok(d.body && d.querySelectorAll('script,style,head,noscript').length === 3 && d.querySelectorAll('li').length === 2 && d.querySelectorAll('tr').length === 2, 'the host\'s reader: unclosed list items and table cells close themselves, and head, style and script are found');
  ok(d.querySelector('li').querySelector(':scope > input[type=checkbox]').checked === true && d.querySelectorAll('li')[1].querySelector(':scope > input[type=checkbox]').checked === false, 'a checkbox says whether it\'s ticked');
  ok(d.querySelector('h2').textContent === 'Soup & bread' && d.querySelector('a').getAttribute('href') === 'https://example.test/r' && d.querySelector('li').tagName === 'LI' && d.querySelector('li').parentElement.tagName === 'UL', 'entities are decoded, attributes read, and tags named as a browser names them');
  const x = new DOMParser().parseFromString(`<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr></w:p></w:body></w:document>`, 'application/xml');
  const ps = x.getElementsByTagNameNS(W, 'pStyle')[0];
  ok(x.getElementsByTagNameNS(W, 'body').length === 1 && ps.localName === 'pStyle' && ps.namespaceURI === W && ps.getAttributeNS(W, 'val') === 'Title' && x.getElementsByTagNameNS('*', 'p').length === 1, 'XML keeps its namespaces (getElementsByTagNameNS, getAttributeNS), as Word\'s files need');

  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;
  ok((await call('/host/vault/templates')).status === 401 && (await call('/host/vault/shown?path=' + q('/Garden/Overview.md'))).status === 401 && (await call('/host/vault/import', { method: 'POST', body: { files: [] } })).status === 401, 'templates, live scripts and importing are only for her paired devices');

  // ---------- templates ----------
  let r = await call('/host/vault/templates', { token: tok });
  ok(r.status === 200 && r.on === true && r.dir === '/Templates' && r.templates.length === 0, 'her templates folder (/Templates), empty at first');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { example: true } });
  ok(r.status === 200 && r.path === '/Templates/Daily note.md' && /tp\.date\.now/.test(rd('/Templates/Daily note.md')), 'her Atelier\'s example template goes in when asked');
  r = await call('/host/vault/templates', { token: tok });
  ok(r.templates.length === 1 && r.templates[0].name === 'Daily note' && r.templates[0].path === '/Templates/Daily note.md', 'and is listed by name');
  const today = new Date(); const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Journal/Seedtime.md', template: '/Templates/Daily note.md' } });
  ok(r.status === 200 && r.text.includes('# Seedtime') && r.text.includes(`created: ${ymd}`) && !r.text.includes('<%') && r.cursor > 0 && r.text.slice(r.cursor - 2, r.cursor) === '- ', `a template, rendered for the note it goes in: its title, today, and where the cursor goes (${r.status} ${r.error || ''})`);
  ok(r.text.includes('- [ ] mist the ferns') && r.text.includes('- [ ] prune') && !r.text.includes('repot'), 'its <%* %> code reads the vault through dv (the open tasks across it)');
  ok(rd('/Journal/Seedtime.md') === null, 'and nothing is written: the window puts it in its editor');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Garden/Ferns.md', text: 'Note <% tp.file.title %> in <% tp.file.folder(true) %>, water <% tp.frontmatter.water %>' } });
  ok(r.status === 200 && r.text === 'Note Ferns in /Garden, water 2' && r.cursor === -1, 'the <% %> tags already in a note run for it (its title, folder and front matter)');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Garden/Ferns.md', template: '/Garden/Lilacs.md' } });
  ok(r.status === 400 && /\/Templates/.test(r.error), 'a template is a note in her templates folder');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Garden/Ferns.md', text: '<% nope( %>' } });
  ok(r.status === 422 && /^Template error/.test(r.error), 'a broken template says so');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Garden/Ferns.md', text: '<%* require("fs").writeFileSync("/Garden/Weeds.md", "x") %>' } });
  ok((r.status === 200 || r.status === 422) && rd('/Garden/Weeds.md') === null, 'a template can\'t write files (her Atelier\'s sandbox: read-only, no network)');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/Garden/Ferns.md', text: '<% fs.readFileSync("/Pandora/keys/nsec.md", "utf8") %>' } });
  ok(r.status === 422 && !JSON.stringify(r).includes('made-up secret'), 'nor read one of her keys');
  r = await call('/host/vault/template', { method: 'POST', token: tok, body: { path: '/../outside.md', text: 'x' } });
  ok(r.status === 400, 'nor reach outside her vault');

  // ---------- live note scripts ----------
  const parts = findScripts(rd('/Garden/Overview.md'));
  ok(parts.filter((p) => p.t === 'block').length === 4, 'a note\'s scripts: its dataviewjs and jade-js blocks (a js block is left as it is)');
  r = await call('/host/vault/shown?path=' + q('/Garden/Overview.md'), { token: tok });
  ok(r.status === 200 && r.scripts === 5 && r.path === '/Garden/Overview.md' && r.mtime > 0, `the note as Read view shows it: five scripts ran (${r.status} ${r.error || r.scripts})`);
  ok(r.markdown.includes('Plants: 2'), 'an inline `$= expr` becomes its value');
  ok(r.markdown.includes('| Plant | Water |') && r.markdown.includes('| [[Ferns]] | 2 |') && r.markdown.includes('| [[Lilacs]] | - |'), 'dv.table becomes a Markdown table, with links to her notes');
  ok(r.markdown.includes('- [ ] mist the ferns') && r.markdown.includes('**Ferns**') && !r.markdown.includes('repot'), 'dv.taskList becomes her open tasks, by note');
  ok(/```\nlooked at \d+ notes\n```/.test(r.markdown), 'what a script logged is shown with it');
  ok(r.markdown.includes('> ⚠') && r.markdown.includes('a made-up mistake'), 'a script\'s error is shown where it was');
  ok(r.markdown.includes('```js\nnot run: `$= 1 + 1`\n```'), 'code in other fences is left as it is');
  ok(rd('/Garden/Weeds.md') === null, 'a live script can\'t write files');
  ok(!/dataviewjs|jade-js/.test(r.markdown), 'no script is left in what the window draws');
  r = await call('/host/vault/shown?path=' + q('/Garden/Ferns.md'), { token: tok });
  ok(r.scripts === 0 && r.markdown === rd('/Garden/Ferns.md'), 'a note without scripts comes as it is');
  r = await call('/host/vault/shown?path=' + q('/Pandora/keys/nsec.md'), { token: tok });
  ok(r.status === 404 && !JSON.stringify(r).includes('made-up secret'), 'never one of her keys');
  fae.state.lsSet('settings', { ...(fae.state.lsAll().values.settings || {}), tplOn: false }, 'test', 'host');
  r = await call('/host/vault/shown?path=' + q('/Garden/Overview.md'), { token: tok });
  ok(r.status === 200 && r.off === true && r.scripts === 0 && r.markdown === rd('/Garden/Overview.md'), 'with her live scripts switched off (tplOn), the note as it is');
  fae.state.lsSet('settings', { ...(fae.state.lsAll().values.settings || {}), tplOn: true }, 'test', 'host');

  // ---------- notes from other apps ----------
  const b64 = (b) => Buffer.from(b).toString('base64');
  r = await call('/host/vault/import', { method: 'POST', token: tok, body: { files: [
    { name: 'Garden plan.md', data: b64('# Garden plan\n\nbeds by the fence\n') },
    { name: 'C:\\Users\\someone\\Seeds.docx', data: b64(docx) },
    { name: 'takeout-2026.zip', data: b64(keep) },
    { name: 'Clipping.html', data: b64(html) },
    { name: 'Memo.sdocx', data: b64('x') },
    { name: 'Scan.pdf', data: b64('%PDF-1.4') },
  ] } });
  ok(r.status === 200 && r.leaves === 4 && r.trashed === 1 && r.apps.join() === 'Google Keep', `notes from other apps come in: four leaves, the Keep trash left out (${r.status} ${r.error || JSON.stringify(r.skipped)})`);
  ok(r.skipped.length === 2 && r.skipped.some((s) => /Samsung Notes' own format/.test(s)) && r.skipped.some((s) => /Scan\.pdf: PDFs are read in her Atelier/.test(s)), 'what can\'t come in says why (Samsung\'s own format; a PDF, in her Atelier for now)');
  ok(rd('/Imported/Garden plan.md') === '# Garden plan\n\nbeds by the fence\n', 'a Markdown note comes in as it is, in /Imported');
  const seeds = rd('/Imported/Seeds.md') || '';
  ok(seeds.includes('# Seed list') && seeds.includes('**Sow** in & spring') && seeds.includes('- basil\n- thyme') && seeds.includes('| Plant | Month |') && seeds.includes('| Basil | May |'), 'a Word file becomes Markdown: its heading, bold, list and table (only its name kept, never the folder it came from)');
  const shop = rd('/Imported/Google Keep/Shopping.md') || '';
  ok(shop.includes('source: Google Keep') && shop.includes('pinned: true') && shop.includes('- [ ] oat milk') && shop.includes('- [x] tea') && shop.includes('#home-life') && /!\[\[leaf\.png\]\]/.test(shop), `a Google Keep note: its checklist as tasks, its label as a sigil, its picture alongside (${ls('/Imported/Google Keep').join()})`);
  ok(ls('/attachments/images').includes('leaf.png') && ls('/Imported/Google Keep').join() === 'Shopping.md' && !ls('/Imported').includes('takeout-2026'), 'the picture is kept in her attachments; the trashed note and the label list stay out');
  const clip = rd('/Imported/Clipped recipe.md') || '';
  ok(clip.includes('## Soup & bread') && clip.includes('**soup**') && clip.includes('*crusty*') && clip.includes('[link](https://example.test/r)') && clip.includes('- [x] chop onions') && clip.includes('- [ ] simmer') && clip.includes('| boil | 10 min |') && clip.includes('☃ done') && !clip.includes('alert(1)') && !clip.includes('color:red'), 'an HTML page becomes Markdown: headings, bold, links, ticked boxes, a table; never its script or style');
  ok(r.report && /^\/Imported\/Import report /.test(r.report) && /4 leaves from Google Keep/.test(rd(r.report) || '') && r.into.includes('/Imported') && r.into.includes('/Imported/Google Keep'), 'and a short report beside them says what came in and what didn\'t');
  const again = await call('/host/vault/import', { method: 'POST', token: tok, body: { files: [{ name: 'Garden plan.md', data: b64('second') }] } });
  ok(again.status === 200 && rd('/Imported/Garden plan 2.md') === 'second' && rd('/Imported/Garden plan.md').startsWith('# Garden plan'), 'a second one by the same name is kept beside the first, never over it');
  r = await call('/host/vault/import', { method: 'POST', token: tok, body: { files: [] } });
  ok(r.status === 400, 'nothing to bring in says so');
  r = await call('/host/vault/import', { method: 'POST', token: tok, body: { files: [{ name: 'broken.zip', data: b64('not a zip') }] } });
  ok(r.status === 200 && r.leaves === 0 && /broken\.zip: not a zip file/.test(r.skipped[0] || ''), 'a broken zip says so');
  ok(!fs.readFileSync(path.join(STATE, 'events.jsonl'), 'utf8').includes('made-up secret'), 'the host\'s log never holds a key');

  // ---------- the Harbor: her requests for the go-ahead, and her admin log ----------
  const K = (await call('/host/harbor/keeper', { method: 'POST', body: { pin: host.newPin(), name: 'the host\'s screen' } })).token;
  const now = Date.now();
  fs.writeFileSync(path.join(STATE, 'approvals.json'), JSON.stringify([
    { id: 'a1b2c3', at: now - 60000, state: 'waiting', bridge: 'discord', action: 'ban', tool: 'ban', args: { guild_id: '1', user_id: '42', reason: 'spam' }, summary: 'ban 42 in the made-up server', from: 'Sol (one of your admins, on discord)', by: 'admin' },
    { id: 'd4e5f6', at: now - 30000, state: 'waiting', bridge: 'vector', action: 'delete_channel', tool: 'delete_channel', args: { community_id: 'c1', channel_id: 'ch9' }, summary: 'delete #old-news in the made-up community', by: 'home' },
  ]));
  fs.writeFileSync(path.join(STATE, 'admin-log.jsonl'), [
    { at: new Date(now - 90000).toISOString(), bridge: 'discord', action: 'create_channel', tool: 'create_channel', args: { guild_id: '1', name: 'garden-club', topic: 'a made-up topic' }, by: 'owner', from: 'the person (your person, on discord)', ok: true },
    { at: new Date(now - 80000).toISOString(), bridge: 'vector', action: 'send', tool: 'send_message', args: { chat_id: 'ch1', content: 'a made-up message she said' }, by: 'home', ok: true },
    'not json',
  ].map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
  let t = await fetch(`${BASE}/host/harbor/islands/fae/tend`, { headers: { Authorization: 'Bearer ' + K } }).then((x) => x.json());
  ok(t.approvals.filter((a) => a.state === 'waiting').map((a) => a.id).sort().join() === 'a1b2c3,d4e5f6' && t.approvals.find((a) => a.id === 'a1b2c3').from.startsWith('Sol'), 'the Harbor shows her requests waiting for the go-ahead, with who asked');
  ok(t.adminLog.length === 2 && t.adminLog[0].action === 'send' && t.adminLog[1].where.name === 'garden-club' && !JSON.stringify(t.adminLog).includes('made-up message') && !JSON.stringify(t.adminLog).includes('made-up topic'), 'and her admin log, newest first: the action and where, never what was said');
  const tend = (body, headers = {}) => fetch(`${BASE}/host/harbor/islands/fae/tend/approval`, { method: 'POST', headers: { Authorization: 'Bearer ' + K, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then(async (x) => ({ status: x.status, ...(await x.json()) }));
  r = await tend({ id: 'a1b2c3', answer: 'yes' }, { 'X-Forwarded-For': '192.168.1.20' });
  ok(r.status === 403, 'answering is done at the host itself');
  r = await tend({ id: 'a1b2c3', answer: 'maybe' });
  ok(r.status === 400, 'the answer is yes or no');
  r = await tend({ id: 'd4e5f6', answer: 'no' });
  ok(r.status === 200 && r.ok === true && /^Declined: delete #old-news/.test(r.text), 'the keeper declines one at the host: nothing is done');
  r = await tend({ id: 'a1b2c3', answer: 'yes' });
  ok(r.status === 200 && r.ok === false && /didn't go through: Her bridges are not running yet/.test(r.text), 'a yes runs the stored request itself (here no bridge is running, and it says so)');
  r = await tend({ id: 'd4e5f6', answer: 'yes' });
  ok(r.ok === false && /declined already/.test(r.text), 'an answered request can\'t be answered again');
  t = await fetch(`${BASE}/host/harbor/islands/fae/tend`, { headers: { Authorization: 'Bearer ' + K } }).then((x) => x.json());
  ok(t.approvals.find((a) => a.id === 'd4e5f6').state === 'declined' && t.approvals.find((a) => a.id === 'a1b2c3').state === 'failed' && !t.approvals.some((a) => a.state === 'waiting'), 'the Harbor shows how each went');
  ok(t.adminLog[0].state === 'failed' && t.adminLog[0].action === 'ban' && t.adminLog[1].state === 'declined' && t.adminLog.length === 4, 'and her admin log has both answers');
  const page = await fetch(`${BASE}/host/harbor`).then((x) => x.text());
  ok(page.includes('Her requests for your go-ahead') && page.includes('Her admin log') && page.includes('data-ap-yes') && page.includes('/tend/approval'), 'the Harbor page has both, at the campfire');
  r = await call('/host/approvals', { token: tok });
  ok(r.status === 200 && r.approvals.length === 2, 'her devices see the same requests as before');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  await sleep(50);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
