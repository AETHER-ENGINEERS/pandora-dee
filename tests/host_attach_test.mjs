// Attachments in a message from her windows (host/attach.cjs, host/API.md "Her chats"): saved in her vault under
// /attachments/<day>/, text put in the message, pictures shown to her model, as her Atelier does (app/modules/attach.js).
// A synthetic home, a stand-in model and a test device; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-attach-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a1b2d1a90000000049454e44ae426082', 'hex');
const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const at = (vp) => path.join(HOME, ...vp.split('/').filter(Boolean));

const seen = [];
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const j = JSON.parse(b || '{}'); seen.push(j); const last = j.messages.at(-1) || {};
    const pics = Array.isArray(last.content) ? last.content.filter((p) => p.type === 'image_url').length : 0;
    const words = Array.isArray(last.content) ? last.content.filter((p) => p.type === 'text').map((p) => p.text).join('') : String(last.content);
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `I see ${pics} picture(s). ${words.split('\n')[0]}` } }] }));
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));
const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { s: { kind: 'openai', label: 'S', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 's', model: 's' } } }, 't');
const release = fae.nap.connect({ device: 't', page: 't' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };
const b64 = (x) => Buffer.from(x).toString('base64');
const msgs = (id) => (fae.state.dbGet('session:' + id).value || { messages: [] }).messages;

try {
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;
  const until = async (t) => { let d; for (let i = 0; i < 60; i++) { d = await call(`/host/chat/turn/${t.turn}?wait=3000`, { token: tok }); if (d.state !== 'running') break; } return d; };

  // ---------- a picture and a text file ----------
  seen.length = 0;
  let t = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'what is this?', files: [{ name: 'leaf.png', type: 'image/png', data: b64(PNG) }, { name: 'notes.txt', type: 'text/plain', data: b64('ferns like shade\nwater on Sundays\n') }] } });
  let d = await until(t);
  ok(t.status === 202 && d.state === 'done', 'a message with files starts her turn');
  ok(fs.readFileSync(at(`/attachments/${day}/leaf.png`)).equals(PNG) && fs.readFileSync(at(`/attachments/${day}/notes.txt`), 'utf8') === 'ferns like shade\nwater on Sundays\n', 'the files are saved in her vault, under /attachments/<day>/');
  const req = seen.find((x) => x.messages.some((m) => Array.isArray(m.content))) || { messages: [] };
  const last = req.messages.at(-1) || {};
  const parts = Array.isArray(last.content) ? last.content : [];
  ok(parts.some((p) => p.type === 'image_url' && /^data:image\/png;base64,/.test(p.image_url.url)) && /I see 1 picture/.test(d.reply), 'the picture is shown to her model with the message');
  const words = parts.filter((p) => p.type === 'text').map((p) => p.text).join('');
  ok(/^what is this\?\n\n\[Attached: 2 files, saved in the vault\]/.test(words) && new RegExp(`- /attachments/${day}/leaf\\.png \\(image/png, 70 B\\): attached as an image you can see`).test(words), 'the message tells her what came, in her Atelier\'s words');
  ok(new RegExp(`- /attachments/${day}/notes\\.txt \\(text/plain, 34 B\\):\\n\`\`\`txt\\nferns like shade\\nwater on Sundays\\n\\n\`\`\``).test(words), 'a text file\'s words are in the message');
  const m = msgs(t.chat)[0];
  ok(m.display === 'what is this?' && m.attachments.length === 2 && m.attachments[0].kind === 'image' && m.attachments[1].kind === 'text' && !('text' in m.attachments[1]) && /\[Attached: 2 files/.test(m._attBlock), 'the chat keeps what was said, and the files as names, paths and kinds (not their contents)');
  ok(!JSON.stringify(msgs(t.chat)).includes(b64(PNG).slice(0, 40)), 'the picture itself isn\'t kept in the chat: it\'s in her vault');
  const trace = fs.readFileSync(path.join(tmp, 'state', 'trace.jsonl'), 'utf8');
  ok(!trace.includes(b64(PNG).slice(0, 40)) && /\[1 picture\]/.test(trace), 'nor in the trace, which says how many pictures went');

  // ---------- files only; names that are there; what it can't show ----------
  t = await call('/host/chat', { method: 'POST', token: tok, body: { files: [{ name: 'leaf.png', type: 'image/png', data: b64(PNG) }, { name: 'plan.pdf', type: 'application/pdf', data: b64('%PDF-1.4 made-up') }, { name: 'drawing.svg', type: 'image/svg+xml', data: b64('<svg/>') }, { name: 'seed.bin', type: 'application/octet-stream', data: b64(Buffer.from([0, 1, 2, 0])) }] } });
  d = await until(t);
  const m2 = msgs(t.chat)[0];
  ok(/^Please look at the attached files\./.test(m2.content) && m2.display === `📎 leaf-2.png, plan.pdf, drawing.svg, seed.bin`, 'files alone: she\'s asked to look, and the chat shows the files');
  ok(fs.existsSync(at(`/attachments/${day}/leaf-2.png`)) && fs.readFileSync(at(`/attachments/${day}/leaf.png`)).equals(PNG), 'a file never goes over one that\'s there');
  ok(/plan\.pdf \(PDF, 16 B\): PDF \(its text isn’t read on the host yet/.test(m2.content) && /drawing\.svg \(image\/svg\+xml, 6 B\):\n```svg\n<svg\/>/.test(m2.content) && /seed\.bin \(application\/octet-stream, 4 B\): binary file/.test(m2.content), 'a PDF, an SVG (text) and anything else, each said plainly');
  ok(fae.state.dbGet('session:' + t.chat).value.title === '📎 leaf.png, plan.pdf, drawing.svg, seed.bin', 'a chat begun with files is named for them');

  // ---------- edit and retry keep what was attached ----------
  seen.length = 0;
  const c1 = msgs(t.chat).length ? t.chat : null;
  t = await call(`/host/chat/${c1}/retry`, { method: 'POST', token: tok }); d = await until(t);
  const m3 = msgs(c1);
  ok(m3.length === 2 && m3[0].attachments.length === 4 && /I see 1 picture/.test(d.reply), 'retry: the files go again with the message, the picture shown again');
  t = await call(`/host/chat/${c1}/edit`, { method: 'POST', token: tok, body: { at: 0, text: 'just the leaf, please' } }); d = await until(t);
  const m4 = msgs(c1)[0];
  ok(m4.display === 'just the leaf, please' && m4.attachments.length === 4 && /^just the leaf, please\n\n\[Attached: 4 files/.test(m4.content), 'edit: new words, the same files');

  // ---------- limits and her keys ----------
  let r = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'x', files: Array.from({ length: 11 }, (_, i) => ({ name: `f${i}.txt`, data: b64('x') })) } });
  ok(r.status === 400 && /10 files at most/.test(r.error), 'ten files at most in one message');
  r = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'x', files: [{ name: 'empty.txt', data: '' }] } });
  ok(r.status === 400 && /is empty/.test(r.error), 'an empty file says so');
  r = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'x', files: [{ name: '../../escape.txt', data: b64('x') }] } });
  await until(r);
  ok(!fs.existsSync(path.join(tmp, 'escape.txt')) && !fs.existsSync(path.join(HOME, 'escape.txt')) && fs.readdirSync(at(`/attachments/${day}`)).some((n) => /escape\.txt$/.test(n)), 'a file\'s name never takes it out of the attachments folder');
  r = await call('/host/chat', { method: 'POST', token: tok, body: { text: 'x', files: [{ name: 'nsec1secret.key', data: b64('x') }] } });
  ok(r.status === 400 && /named like one of her own key files/.test(r.error) && !fs.readdirSync(at(`/attachments/${day}`)).some((n) => /\.key$/.test(n)), 'nor onto a name that would be one of her key files: it says so');
  r = await call('/host/chat', { method: 'POST', token: tok, body: {} });
  ok(r.status === 400, 'a message of nothing says so');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  model.close();
  await sleep(50);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
