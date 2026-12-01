// More of her Atelier's tools on the host, the second round: note_links (host/notes.cjs), decide (host/her_tools.cjs:
// Ollaya when she has it on, her own model when not), look (host/look.cjs: a picture from her vault, shown to her
// model in the next message) and bash (host/shell.cjs: her Atelier's own shell over her vault, with node in a sandbox
// process). A synthetic home, a stand-in model, a stand-in Ollaya; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createLoop } = require(path.join(ROOT, 'host', 'loop.cjs'));
const { createHerTools } = require(path.join(ROOT, 'host', 'her_tools.cjs'));
const { createModels } = require(path.join(ROOT, 'host', 'models.cjs'));
const { sizeOf } = require(path.join(ROOT, 'host', 'look.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-more-tools-'));
const home = path.join(tmp, 'home'); fs.mkdirSync(home);
const put = (vp, t) => { const f = path.join(home, ...vp.split('/').filter(Boolean)); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const get = (vp) => fs.readFileSync(path.join(home, ...vp.split('/').filter(Boolean)), 'utf8');
const has = (vp) => fs.existsSync(path.join(home, ...vp.split('/').filter(Boolean)));
// a tiny real PNG (2x3), and a GIF header (5x7)
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000002000000030806000000' + '9d74663a' + '0000000049454e44ae426082', 'hex');
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.from([5, 0, 7, 0, 0, 0, 0]), Buffer.from(';', 'latin1')]);

try {
  put('/Pandora/SOUL.md', '# SOUL\nA made-up stand-in.\n');
  put('/Garden/Ferns.md', '# Ferns\nFerns like shade. #garden\nSee [[Lilacs]] and [[Moss Wall]].\n```\n[[Not A Link]]\n```\n');
  put('/Garden/Lilacs.md', '# Lilacs\nLilacs like sun. #garden #bloom\nBack to [[Ferns]].\n');
  put('/Inbox.md', 'A fern came in the post: [the ferns](Garden/Ferns.md)\n');
  put('/Keys/nsec.md', 'made-up secret');
  fs.writeFileSync(path.join(home, 'Garden', 'leaf.png'), PNG);
  fs.writeFileSync(path.join(home, 'Garden', 'pot.gif'), GIF);
  put('/Garden/sketch.svg', '<svg/>'); put('/Garden/walk.mp4', 'not really a video');
  fs.writeFileSync(path.join(home, 'Garden', 'huge.jpg'), Buffer.alloc(6 * 1024 * 1024, 1));

  let readOnly = '';
  const asked = [];
  let answer = () => ({ message: { role: 'assistant', content: 'ok' } });
  const loop = createLoop({
    fetch: async () => { throw new Error('no network in this test'); }, // her Python's first fetch, offline here
    root: home, isHers: (vp) => /^\/Keys\//.test(vp), mayWrite: () => readOnly || null,
    chat: async (role, req) => { asked.push(req); return answer(req); },
  });
  const T = (name, args) => loop.callTool(name, args, { scope: { role: 'owner' }, views: [] });
  const defs = Object.fromEntries(loop.allToolDefs().map((d) => [d.function.name, d.function]));

  // ---------- note_links ----------
  ok(defs.note_links && defs.note_links.parameters.required.join() === 'note', 'note_links is one of her tools on the host, as in her Atelier');
  let r = await T('note_links', { note: 'Ferns' });
  ok(r.startsWith('/Garden/Ferns.md  ([[Ferns]])'), 'it names the note and the link to it');
  ok(/Backlinks \(2\):\n- \/Garden\/Lilacs\.md: Back to \[\[Ferns\]\]\.\n- \/Inbox\.md: A fern came in the post: \[the ferns\]\(Garden\/Ferns\.md\)/.test(r), 'backlinks, each with the line that links (wiki and markdown links)');
  ok(/Outgoing \(1\):\n- \/Garden\/Lilacs\.md/.test(r) && /Unresolved \(1\):\n- \[\[Moss Wall\]\]/.test(r) && !/Not A Link/.test(r), 'outgoing links, and links to notes not made yet (not the ones in code)');
  ok(/Tags: #garden$/.test(r), 'and its tags');
  r = await T('note_links', { note: '/Garden/Lilacs.md' });
  ok(/^\/Garden\/Lilacs\.md/.test(r) && /Tags: #bloom #garden/.test(r), 'a path works as well as a name');
  r = await T('note_links', { note: 'Tulips' });
  ok(/No note named "Tulips"\. Use notes_search/.test(r), 'a note that is not there says so');
  r = await T('note_links', { note: '/Keys/nsec.md' });
  ok(/No note named/.test(r), 'her key files are not notes');

  // ---------- look ----------
  ok(defs.look && 'path' in defs.look.parameters.properties && 'paths' in defs.look.parameters.properties, 'look is one of her tools on the host');
  ok(String(sizeOf(PNG)) === '2,3' && String(sizeOf(GIF)) === '5,7', 'the host reads a picture\'s size from its header');
  let views = [];
  r = JSON.parse(await loop.callTool('look', { paths: ['/Garden/leaf.png', '/Garden/pot.gif'] }, { scope: { role: 'owner' }, views }));
  ok(r.shown === 2 && r.items[0].size === '2x3' && /next message/.test(r.note) && views.length === 2 && views[0].b64 === PNG.toString('base64') && views[1].mime === 'image/gif', 'a picture from her vault is read for her to see, with its size');
  views = [];
  r = JSON.parse(await loop.callTool('look', { path: '/Garden' }, { scope: { role: 'owner' }, views }));
  ok(r.shown === 0 && r.items[0].folder === '/Garden' && r.items[0].images.map((x) => x.path).join() === '/Garden/huge.jpg,/Garden/leaf.png,/Garden/pot.gif,/Garden/sketch.svg,/Garden/walk.mp4', 'a folder lists its pictures and videos');
  r = JSON.parse(await loop.callTool('look', { paths: ['/Garden/sketch.svg', '/Garden/walk.mp4', '/Garden/huge.jpg', '/Garden/Ferns.md', '/Nope.png'] }, { scope: { role: 'owner' }, views }));
  const errs = (r.errors || []).join('\n');
  ok(r.shown === 0 && /sketch\.svg: the host can show PNG, JPEG, GIF and WebP/.test(errs) && /walk\.mp4: video frames need a window/.test(errs) && /huge\.jpg: 6 MB is more than the host can show/.test(errs) && /Ferns\.md: not an image/.test(errs) && /Nope\.png: not in the vault/.test(errs), 'what the host can\'t show yet, it says plainly: SVG, video, pictures over 5 MB');
  fs.writeFileSync(path.join(home, 'Keys', 'face.png'), PNG);
  r = JSON.parse(await loop.callTool('look', { path: '/Keys/face.png' }, { scope: { role: 'owner' }, views }));
  ok(r.shown === 0 && /own keys/.test(r.errors.join()), 'never a picture among her keys');
  // in a turn: the picture goes to her model in the next message, and isn't kept in her chat's record
  let round = 0; asked.length = 0;
  answer = () => (++round === 1 ? { message: { role: 'assistant', content: '' }, tool_calls: [{ id: 'c1', function: { name: 'look', arguments: { path: '/Garden/leaf.png' } } }] } : { content: 'A green leaf.' });
  const steps = [];
  const t1 = await loop.turn({ messages: [{ role: 'user', content: 'look at my leaf' }], onStep: (m) => steps.push(m), scope: { role: 'owner' } });
  const sent = asked[1] && asked[1].messages; const pic = sent && sent[sent.length - 1];
  ok(t1.content === 'A green leaf.' && pic && pic.role === 'user' && /\[Images you asked to see: leaf\.png\]/.test(pic.content) && pic.images[0] === PNG.toString('base64') && pic.imageTypes[0] === 'image/png', 'in a turn, the picture reaches her model in the next message, as in her Atelier');
  ok(!steps.some((m) => m.images), 'and the picture itself is not kept in her chat');

  // pictures to each kind of provider: Ollama as they are, OpenAI-style as image parts, AICord words only
  const bodies = [];
  const models = createModels({
    settings: { get: () => ({ models: { roles: { chat: { provider: 'llamacpp', model: 'm1', fallbacks: [] } } } }) }, secretsFile: path.join(tmp, 'keys.json'),
    fetchImpl: async (url, init) => { bodies.push({ url: String(url), body: JSON.parse(init.body) }); return { ok: true, status: 200, text: async () => (String(url).includes('/api/chat') ? JSON.stringify({ message: { content: 'seen' } }) : JSON.stringify({ choices: [{ message: { content: 'seen' } }] })) }; },
  });
  const withPic = [{ role: 'user', content: '[Images you asked to see: leaf.png]', images: ['QUJD'], imageTypes: ['image/png'] }];
  await models.chat('chat', { messages: withPic });
  let b = bodies.pop().body.messages[0];
  ok(Array.isArray(b.content) && b.content[0].text === '[Images you asked to see: leaf.png]' && b.content[1].image_url.url === 'data:image/png;base64,QUJD' && !('images' in b) && !('imageTypes' in b), 'an OpenAI-style provider gets the picture as an image part');
  const models2 = createModels({
    settings: { get: () => ({ models: { roles: { chat: { provider: 'local', model: 'm1', fallbacks: [] } } } }) }, secretsFile: path.join(tmp, 'keys.json'),
    fetchImpl: async (url, init) => { bodies.push({ url: String(url), body: JSON.parse(init.body) }); return { ok: true, status: 200, text: async () => JSON.stringify({ message: { content: 'seen' } }) }; },
  });
  await models2.chat('chat', { messages: withPic });
  b = bodies.pop().body.messages[0];
  ok(b.images[0] === 'QUJD' && !('imageTypes' in b) && typeof b.content === 'string', 'Ollama gets it as it is (images)');

  // ---------- decide ----------
  let ollayaUp = true; const ollayaAsked = [];
  const S = { ollayaOn: true, ollayaHost: 'http://ollaya.example', ollayaModel: 'laya' };
  let modelSays = '{"answer": "bug", "confidence": 0.8}';
  const her = createHerTools({
    state: { dbGet: () => ({ value: undefined }), dbSet() {}, lsAll: () => ({ values: {} }), lsSet() {} },
    settings: () => S, ollayaKey: () => '', log() {},
    chat: async () => ({ content: modelSays }),
    fetch: async (url, init) => {
      ollayaAsked.push({ url: String(url), body: JSON.parse(init.body) });
      if (!ollayaUp) throw new Error('made-up connection text: ECONNREFUSED 10.9.9.9');
      return { ok: true, status: 200, json: async () => ({ model: 'laya', answers: { q: { choice: 'bug', confidence: 0.91, probabilities: { bug: 0.91, feature: 0.09 } } } }) };
    },
  });
  const D = (a) => her.find((t) => t.def.function.name === 'decide').run(a);
  ok(her.some((t) => t.def.function.name === 'decide'), 'decide is one of her tools on the host, as in her Atelier');
  r = await D({ state: 'TypeError at line 4', question: 'Bug or feature?', type: 'choice', options: ['bug', 'feature'] });
  const q = ollayaAsked[0];
  ok(q.url === 'http://ollaya.example/v1/systemone' && q.body.model === 'laya' && q.body.questions.q.type === 'choice' && q.body.questions.q.criteria.join() === 'bug,feature', 'with Ollaya on, the host asks Ollaya as her Atelier does');
  ok(/^choice: bug \| confidence 0\.910\nprobabilities: bug 0\.910, feature 0\.090\nmodel: laya$/.test(r), 'and answers in her Atelier\'s words');
  ollayaUp = false;
  r = await D({ state: 'TypeError', question: 'Bug or feature?', type: 'choice', options: ['bug', 'feature'] });
  ok(/^choice: bug \| confidence 0\.800\nby: your chat model \(Ollaya is not answering/.test(r) && !/ECONNREFUSED|10\.9\.9\.9/.test(r), 'when Ollaya does not answer, her own model decides, saying so, without the connection\'s own text');
  S.ollayaOn = false;
  modelSays = 'Sure! {"answer": true, "confidence": 0.7}';
  r = await D({ state: '12 passed, 0 failed', question: 'Is this a pass?', type: 'yesno' });
  ok(/^answer: true \| confidence 0\.700\nby: your chat model \(Ollaya is off\)$/.test(r), 'with Ollaya off, her own model decides a yes or no');
  modelSays = '{"answer": 2}';
  r = await D({ state: 'disk 97% full', question: 'How urgent?', type: 'score', options: ['fine', 'soon', 'now'] });
  ok(/^score: 2 \(now\)/.test(r), 'and a score, by its level');
  modelSays = '{"answer": "maybe"}';
  let e = ''; try { await D({ state: 'x', question: 'Which?', type: 'choice', options: ['a', 'b'] }); } catch (x) { e = x.message; }
  ok(/not one of the options \(a, b\)/.test(e), 'an answer that is not one of the options is refused');
  e = ''; try { await D({ state: 'x', question: 'Which?', type: 'choice', options: ['only'] }); } catch (x) { e = x.message; }
  ok(/needs at least 2 options/.test(e), 'a choice needs two options, as in her Atelier');

  // ---------- bash ----------
  const B = (command, timeout) => T('bash', { command, ...(timeout ? { timeout } : {}) });
  ok(defs.bash && defs.bash.parameters.required.join() === 'command', 'bash is one of her tools on the host');
  r = await B('ls /Garden');
  // her Atelier's BusyBox build lists without sorting, as it does there
  ok(r.split('\n').filter(Boolean).sort().join() === 'Ferns.md,Lilacs.md,huge.jpg,leaf.png,pot.gif,sketch.svg,walk.mp4', 'ls lists her vault');
  r = await B('cat /Garden/Ferns.md | grep -n shade');
  ok(r.trim() === '2:Ferns like shade. #garden', 'pipes and grep');
  r = await B('echo "new leaf" > /Notes/new.md');
  ok(/\/Notes: No such file or directory/.test(r) && !has('/Notes/new.md'), 'a redirect into a folder that is not there says so, as in her Atelier');
  r = await B('mkdir -p /Notes && echo "new leaf" > /Notes/new.md && cat /Notes/new.md');
  ok(r.trim() === 'new leaf' && get('/Notes/new.md') === 'new leaf\n', 'mkdir -p, then a redirect, writes a real file in her home');
  r = await B('sed -i s/sun/moon/ /Garden/Lilacs.md && grep moon /Garden/Lilacs.md');
  ok(/Lilacs like moon/.test(r) && /moon/.test(get('/Garden/Lilacs.md')), 'sed -i changes the real file');
  r = await B('find / -name "*.md" | sort');
  // (BusyBox sees /Jade as her /Pandora, so old paths still work, as in her Atelier)
  ok(r.trim().split('\n').join() === '/Garden/Ferns.md,/Garden/Lilacs.md,/Inbox.md,/Jade/SOUL.md,/Notes/new.md,/Pandora/SOUL.md' && !has('/Jade'), 'find walks her vault, never into her keys');
  r = await B('search fern');
  ok(/^\/Garden\/Ferns\.md\n/.test(r), 'search: her notes, ranked');
  r = await B('tags');
  ok(/#garden\t2/.test(r) && /#bloom\t1/.test(r), 'tags');
  r = await B('links Ferns');
  ok(/-> \/Garden\/Lilacs\.md/.test(r) && /-> \[\[Moss Wall\]\] \(missing\)/.test(r) && /<- \/Garden\/Lilacs\.md/.test(r), 'links');
  r = await B('backlinks Ferns');
  ok(r.trim().split('\n').sort().join() === '/Garden/Lilacs.md,/Inbox.md', 'backlinks');
  r = await B('cat /Keys/nsec.md');
  ok(/No such file or directory/.test(r) && !/made-up secret/.test(r) && /exited with code 1/.test(r), 'her key files are never read (her shell doesn\'t see them)');
  r = await B('ls /Keys; rm -r /Keys; mv /Keys /Elsewhere; echo x > /Keys/nsec.md');
  ok(/rm: \/Keys: holds one of your own keys: the host never removes it/.test(r) && /mv: \/Keys: holds one of your own keys/.test(r) && /one of your own keys: the host never writes it/.test(r) && get('/Keys/nsec.md') === 'made-up secret', 'or removed, moved or written over');
  r = await B('cat ../../etc/hosts; cat /../outside.txt');
  ok(!/localhost/.test(r) && /No such file/.test(r), 'and a path never leaves her home');
  r = await B('python -c "print(1)"');
  ok(/python: could not download MicroPython 1\.27\.0/.test(r) && /needs internet once/.test(r) && /code 1\b/.test(r), 'python is there (her Atelier\'s MicroPython): offline before its first fetch, it says so plainly (host_atelier_tools_test runs it)');
  r = await B('open Ferns');
  ok(/needs a window of yours/.test(r), 'open needs a window of hers, and says so');
  readOnly = 'An Atelier window is writing her vault right now: try again in a moment.';
  r = await B('echo nope > /Inbox.md; touch /Garden/Ferns.md');
  ok(/writing her vault right now/.test(r) && /A fern came/.test(get('/Inbox.md')), 'a change asks the host first, as her other tools do');
  readOnly = '';

  // node: her Atelier's own node sandbox, in a process of its own
  put('/lib/twice.js', 'module.exports = (x) => x * 2;');
  put('/count.js', 'const fs = require("fs"); const twice = require("./lib/twice.js"); const n = fs.readdirSync("/Garden").filter((f) => f.endsWith(".md")).length; console.log("notes", n, "twice", twice(n)); fs.writeFileSync("/Notes/count.txt", String(n));');
  r = await B('node /count.js');
  ok(r.trim() === 'notes 2 twice 4' && get('/Notes/count.txt') === '2', 'node runs a script on her vault files, with local modules, and its writes land in her home');
  r = await B('node -e "require(\'fs\').writeFileSync(\'/Keys/nsec.md\', \'over\')"');
  ok(/could not save \/Keys\/nsec\.md/.test(r) && get('/Keys/nsec.md') === 'made-up secret', 'what node writes goes through her vault\'s checks: never over her keys');
  r = await B('node -e "console.log(Object.keys(require(\'fs\').readdirSync(\'/Keys\')).length)"');
  ok(!/nsec/.test(r), 'and node never sees her keys');
  r = await B('node -e "const g = this.constructor.constructor(\'return process\')(); console.log(g.version)"');
  ok(/Code generation from strings disallowed/.test(r) && !/v\d+\.\d+/.test(r), 'a script can\'t reach the sandbox process\'s own Node (no code from strings outside its own realm)');
  r = await B('node -e "require(\'child_process\')"');
  ok(/child_process is not available/.test(r) && !/[A-Za-z]:\\|\/host\//.test(r), 'no child processes, and an error trace carries no file of the host\'s');
  r = await B('node -e "while (true) {}"', 2);
  ok(/node: killed after 2s timeout|timed out after 2s/.test(r), 'a script that never ends is stopped at its timeout');

  // ---------- for anyone but her person, none of these ----------
  for (const name of ['bash', 'look', 'note_links']) {
    r = await loop.callTool(name, { command: 'ls', path: '/Garden/leaf.png', note: 'Ferns' }, { scope: { role: 'public' }, views: [] });
    ok(/^Not in this chat/.test(r), `in a chat with someone else, ${name} stays hers`);
  }
} catch (x) {
  fail.push('FAIL threw: ' + (x && x.stack || x));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
