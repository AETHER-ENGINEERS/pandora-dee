// Her four core vault tools on the host, as full as her Atelier's (host/notes.cjs, host/loop.cjs): read pages through a
// large file, edit changes text found exactly once, memory saves, searches (her Journal too), forgets and lists, and
// notes_search ranks, finds #tags and gives an overview. The host's first shapes (edit find/replace, memory read/append)
// still work. A synthetic home and a stand-in model only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createLoop } = require(path.join(ROOT, 'host', 'loop.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-notes-tools-'));
const put = (vp, t) => { const f = path.join(tmp, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const get = (vp) => fs.readFileSync(path.join(tmp, ...vp.split('/').filter(Boolean)), 'utf8');

try {
  put('/Pandora/SOUL.md', '# SOUL\nA made-up stand-in.\n');
  put('/Pandora/Memory.md', '# Memory\n\n## Who I work with\n- Sam likes tea (2026-01-02)\n\n## Notes to self\n- Water the ferns\n');
  put('/Pandora/Journal/2026-11-20.md', '# 2026-11-20\n\n## Garden chat\nWe planned the fern shelf and the lilac pots.\n');
  put('/Pandora/skills/ferns/SKILL.md', 'fern fern fern fern fern'); // her skills are not notes
  put('/Garden/Ferns.md', '# Ferns\nFerns like shade. #garden #garden/shade\nSee [[Lilacs]] and [[Moss Wall]].\n');
  put('/Garden/Lilacs.md', '# Lilacs\nLilacs like sun, unlike ferns. #garden\nBack to [[Ferns]].\n');
  put('/Inbox.md', 'A fern came in the post. [Ferns](Garden/Ferns.md)\n');
  put('/Keys/nsec.md', 'fern secret');
  put('/Big.txt', Array.from({ length: 2500 }, (_, i) => `line ${i + 1}`).join('\n'));

  let readOnly = '';
  const loop = createLoop({
    root: tmp, isHers: (vp) => /^\/Keys\//.test(vp), mayWrite: () => readOnly || null,
    chat: async () => ({ message: { role: 'assistant', content: 'ok' } }),
  });
  const T = (name, args) => loop.callTool(name, args, { scope: { role: 'owner' } });
  const defs = Object.fromEntries(loop.allToolDefs().map((d) => [d.function.name, d.function]));

  // ---- read ----
  ok(defs.read.parameters.properties.offset && defs.read.parameters.properties.limit, 'read takes offset and limit, as in her Atelier');
  let r = await T('read', { path: '/Inbox.md' });
  ok(r === get('/Inbox.md'), 'a small file reads whole, as before');
  r = await T('read', { path: '/Big.txt' });
  ok(/^line 1\n/.test(r) && /line 2000\n\n\[500 more lines\. Use offset=2001 to go on\.\]$/.test(r), 'a large file reads 2000 lines and says where to go on');
  r = await T('read', { path: '/Big.txt', offset: 2001 });
  ok(/^line 2001\n/.test(r) && /line 2500$/.test(r) && !/more lines/.test(r), 'and offset reads the rest');
  r = await T('read', { path: '/Big.txt', offset: 10, limit: 3 });
  ok(/^line 10\nline 11\nline 12\n\n\[2488 more lines\. Use offset=13/.test(r), 'offset and limit read just the lines asked');
  r = await T('read', { path: '/Big.txt', offset: 9999 });
  ok(/2500 lines: nothing from line 9999/.test(r), 'past the end says how long the file is');
  r = await T('read', { path: '/Keys/nsec.md' });
  ok(/one of your own keys/.test(r) && !/secret/.test(r), 'her own key files still never read');

  // ---- edit ----
  ok(defs.edit.parameters.required.join() === 'path,oldText,newText', 'edit takes oldText and newText, as in her Atelier');
  r = await T('edit', { path: '/Garden/Ferns.md', oldText: 'Ferns like shade.', newText: 'Ferns like deep shade.' });
  ok(/Changed \/Garden\/Ferns\.md \(at line 2\)/.test(r) && /Ferns like deep shade\./.test(get('/Garden/Ferns.md')), 'edit changes text found once, and says the line');
  r = await T('edit', { path: '/Garden/Lilacs.md', oldText: 'like', newText: 'love' });
  ok(/2 times/.test(r) && !/love/.test(get('/Garden/Lilacs.md')), 'text found more than once changes nothing and asks for more of it');
  r = await T('edit', { path: '/Garden/Lilacs.md', oldText: 'tulips', newText: 'x' });
  ok(/not in \/Garden\/Lilacs\.md/.test(r), 'text not there says so');
  r = await T('edit', { path: '/Garden/Lilacs.md', oldText: 'Lilacs like sun', newText: '$& and $1 stay' });
  ok(/\$& and \$1 stay, unlike/.test(get('/Garden/Lilacs.md')), 'newText goes in as written ($ patterns are not replacement codes)');
  r = await T('edit', { path: '/Garden/Lilacs.md', find: '$& and $1 stay', replace: 'Lilacs like sun' });
  ok(/Changed/.test(r) && /Lilacs like sun, unlike/.test(get('/Garden/Lilacs.md')), 'the host\'s first shape (find, replace) still works');
  readOnly = 'Your vault is read-only on this host.';
  r = await T('edit', { path: '/Inbox.md', oldText: 'fern', newText: 'x' });
  ok(/read-only/.test(r) && /A fern/.test(get('/Inbox.md')), 'edit still asks the host whether she may write');
  readOnly = '';

  // ---- memory ----
  ok(defs.memory.parameters.properties.action.enum.join() === 'save,search,forget,list', 'memory: save, search, forget, list, as in her Atelier');
  r = await T('memory', { action: 'save', text: 'Sam waters the lilacs on Sundays', section: 'about' });
  let m = get('/Pandora/Memory.md');
  ok(/Saved to memory under "Who I work with"/.test(r) && /## Who I work with\n- Sam likes tea \(2026-01-02\)\n- Sam waters the lilacs on Sundays \(\d{4}-\d{2}-\d{2}\)\n\n## Notes to self/.test(m), 'save puts a dated line at the end of its section');
  r = await T('memory', { action: 'save', text: 'sam waters the lilacs on sundays!' });
  ok(/Already remembered/.test(r) && get('/Pandora/Memory.md') === m, 'the same fact twice is kept once');
  r = await T('memory', { action: 'save', text: 'The shelf is oak', section: 'projects' });
  ok(/\n## Projects & people\n- The shelf is oak/.test(get('/Pandora/Memory.md')), 'a section that is not there yet is added');
  r = await T('memory', { action: 'save', text: 'Moss needs mist' });
  ok(/## Notes to self\n- Water the ferns\n- Moss needs mist/.test(get('/Pandora/Memory.md')), 'notes to self unless she says');
  r = await T('memory', { action: 'search', text: 'lilac' });
  ok(/^memory: - Sam waters the lilacs/m.test(r) && /2026-11-20 · Garden chat: We planned the fern shelf and the lilac pots\./.test(r), 'search finds her memory first, then her journal');
  r = await T('memory', { action: 'search', text: 'zeppelin' });
  ok(/Nothing found in memory or the journal/.test(r), 'search with nothing found says so, and points to notes_search');
  r = await T('memory', { action: 'forget', text: 'oak' });
  ok(/Forgot 1: "The shelf is oak/.test(r) && !/oak/.test(get('/Pandora/Memory.md')), 'forget removes the line');
  r = await T('memory', { action: 'forget', text: 's' });
  ok(/memories match "s"; be more specific/.test(r), 'forget that matches more than three asks to be more specific');
  r = await T('memory', { action: 'list' });
  ok(r === get('/Pandora/Memory.md'), 'list gives all of her memory');
  r = await T('memory', { action: 'append', text: '- the host remembers too' });
  ok(/Added/.test(r) && /- the host remembers too\n$/.test(get('/Pandora/Memory.md')) && (await T('memory', { action: 'read' })) === get('/Pandora/Memory.md'), 'the host\'s first shape (read, append) still works');
  readOnly = 'Your vault is read-only on this host.';
  const before = get('/Pandora/Memory.md');
  r = await T('memory', { action: 'save', text: 'Something new to keep' });
  const r2 = await T('memory', { action: 'forget', text: 'tea' });
  ok(/read-only/.test(r) && /read-only/.test(r2) && get('/Pandora/Memory.md') === before, 'save and forget ask the host whether she may write; search and list do not need to');
  ok(/lilac/.test(await T('memory', { action: 'search', text: 'lilac' })), 'search works while her vault is read-only');
  readOnly = '';

  // ---- notes_search ----
  ok(!defs.notes_search.parameters.required.length && defs.notes_search.parameters.properties.limit, 'notes_search takes an empty query and a limit, as in her Atelier');
  r = await T('notes_search', { query: 'ferns' });
  const lines = r.split('\n').filter((l) => l.startsWith('/'));
  ok(lines[0] === '/Garden/Ferns.md  →  [[Ferns]]', 'a note named like the words comes first, with the link to it');
  ok(lines.some((l) => l.startsWith('/Garden/Lilacs.md')) && !/skills/.test(r) && !/Keys/.test(r), 'other notes with the words follow; her skills and her key files are not searched');
  r = await T('notes_search', { query: 'fern shade' });
  ok(r.split('\n').filter((l) => l.startsWith('/')).join() === '/Garden/Ferns.md  →  [[Ferns]]', 'every word must be there');
  r = await T('notes_search', { query: '#garden' });
  ok(/\/Garden\/Ferns\.md/.test(r) && /\/Garden\/Lilacs\.md/.test(r) && !/Inbox/.test(r), 'a #tag lists the notes with it');
  r = await T('notes_search', { query: '#garden/shade' });
  ok(/^\/Garden\/Ferns\.md/m.test(r) && !/^\/Garden\/Lilacs/m.test(r), 'a nested #tag finds just its own');
  r = await T('notes_search', { query: 'ferns', limit: 1 });
  ok(r.split('\n').filter((l) => l.startsWith('/')).length === 1, 'limit is honoured');
  r = await T('notes_search', { query: '' });
  ok(/^\d+ notes, 3 links, \d+ words\./.test(r) && /Folders: .*\/Garden \(2\)/.test(r) && /Tags: .*#garden \(2\).*#garden\/shade \(1\)/.test(r) && /Most linked: Ferns \(2\), Lilacs \(1\)/.test(r) && !/skills|Keys/.test(r), 'an empty query gives her vault overview: notes, links, folders, tags, the most linked');
  r = await T('notes_search', { query: 'zeppelin' });
  ok(r === 'No notes match "zeppelin".', 'nothing found says so');

  // ---- for anyone but her person, none of these ----
  r = await loop.callTool('memory', { action: 'list' }, { scope: { role: 'public' } });
  ok(/^Not in this chat/.test(r), 'in a chat with someone else, her memory stays hers');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
