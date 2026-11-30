// A computer's own tools for her loop (host/devices.cjs, host/API.md "A device's own tools"): the Windows window offers
// desktop, her loop calls it, and its answer can bring a picture (shown to her model in the next message) and files
// (kept in her vault as attachments). A device stood in over plain HTTP, as the window speaks; a stand-in model;
// synthetic homes only.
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-desktop-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a1b2d1a90000000049454e44ae426082', 'hex').toString('base64');
const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();

let next = null; const seen = [];
const model = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] }));
    const j = JSON.parse(b || '{}'); seen.push(j); const last = j.messages.at(-1) || {};
    const say = (content, tc) => res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] }));
    const pics = Array.isArray(last.content) ? last.content.filter((p) => p.type === 'image_url').length : 0;
    if (pics) return say(`I see ${pics} picture(s) of your screen.`);
    if (last.role === 'tool') return say(`Done: ${String(last.content)}`);
    if (next) { const n = next; next = null; return say('', [{ id: 'c' + seen.length, type: 'function', function: { name: 'desktop', arguments: JSON.stringify(n) } }]); }
    say('Hello.');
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
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}), ...(o.page ? { 'X-Page': o.page } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };
const DEF = { type: 'function', function: { name: 'desktop', description: 'This Windows computer (test).', parameters: { type: 'object', properties: { action: { type: 'string' } }, required: ['action'] } } };

try {
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'Windows (test)' } })).token;
  const page = 'window-1';
  // ---------- the window offers desktop ----------
  let r = await call('/host/devices/offer', { method: 'PUT', token: tok, page, body: { tools: [DEF] } });
  ok(r.status === 200 && r.tools.join() === 'desktop', 'a Windows window offers desktop, and the host takes it');
  // the window answers her calls: whatever the test says to answer
  let answer = null; const asked = []; let stop = false;
  const device = (async () => {
    while (!stop) {
      const c = await call('/host/devices/next?wait=2000', { token: tok, page });
      if (!c.id) continue;
      asked.push(c);
      await call('/host/devices/result', { method: 'POST', token: tok, page, body: { id: c.id, ...answer(c) } });
    }
  })();
  const say = async (text) => { const t = await call('/host/chat', { method: 'POST', token: tok, body: { text } }); let d; for (let i = 0; i < 40; i++) { d = await call(`/host/chat/turn/${t.turn}?wait=3000`, { token: tok }); if (d.state !== 'running') break; } return d; };
  const defs = fae.loop().allToolDefs().map((d) => d.function);
  const desk = defs.find((f) => f.name === 'desktop');
  ok(desk && /On your devices: Windows \(test\)/.test(desk.description) && desk.parameters.properties.device, 'her loop is offered desktop, saying which device has it');

  // ---------- a notification: words back ----------
  answer = () => ({ ok: true, out: 'The notification is shown on this computer.' });
  next = { action: 'notify', title: 'Tea', body: 'The kettle is on' };
  let d = await say('remind me on my computer');
  ok(asked[0] && asked[0].tool === 'desktop' && asked[0].args.action === 'notify' && asked[0].args.title === 'Tea', 'her call reaches the window, with what she asked');
  ok(/Done: \(desktop, on Windows \(test\)\)\nThe notification is shown on this computer\./.test(d.reply), 'and the window\'s answer comes back to her');

  // ---------- the screen: a picture she sees ----------
  answer = () => ({ ok: true, out: 'The screen (1920×1080), as it is now.', images: [PNG], imageTypes: ['image/jpeg'] });
  next = { action: 'screenshot' };
  seen.length = 0;
  d = await say('look at my screen');
  ok(/I see 1 picture\(s\) of your screen/.test(d.reply), 'a picture the window sends is shown to her model in the next message');
  const toolMsg = seen.flatMap((x) => x.messages).find((m) => m.role === 'tool' && /The screen/.test(String(m.content)));
  ok(toolMsg && /The picture follows in the next message\./.test(toolMsg.content) && !String(toolMsg.content).includes(PNG.slice(0, 30)), 'her tool result says the picture follows, without the picture in it');
  const chat = fae.state.dbGet('session:' + d.chat).value;
  ok(!JSON.stringify(chat).includes(PNG.slice(0, 30)), 'the picture isn\'t kept in her chat');

  // ---------- pictures that aren't fit ----------
  answer = () => ({ ok: true, out: 'Here.', images: ['not base64 at all!!', PNG], imageTypes: ['image/png', 'image/svg+xml'] });
  next = { action: 'screenshot' }; seen.length = 0;
  d = await say('look again');
  ok(!/I see/.test(d.reply) && /Done: \(desktop/.test(d.reply), 'pictures that aren\'t base64, or not a kind a model takes, are left out');

  // ---------- files the person picked: kept in her vault ----------
  answer = () => ({ ok: true, out: 'They gave you: list.txt, leaf.png', files: [{ name: 'list.txt', type: 'text/plain', data: Buffer.from('peas\nbeans\n').toString('base64') }, { name: 'leaf.png', type: 'image/png', data: PNG }] });
  next = { action: 'pick_file', prompt: 'the seed list' };
  d = await say('give me the seed list from your computer');
  ok(fs.readFileSync(path.join(HOME, 'attachments', day, 'list.txt'), 'utf8') === 'peas\nbeans\n' && fs.existsSync(path.join(HOME, 'attachments', day, 'leaf.png')), 'files the window sends are kept in her vault, under /attachments/<day>/');
  ok(new RegExp(`Kept in your vault: /attachments/${day}/list\\.txt, /attachments/${day}/leaf\\.png`).test(d.reply), 'and she\'s told where');
  answer = () => ({ ok: true, out: 'They gave you: nsec1madeup.key', files: [{ name: 'nsec1madeup.key', data: Buffer.from('x').toString('base64') }] });
  next = { action: 'pick_file' };
  d = await say('give me that key file');
  ok(/The files it sent weren't kept: nsec1madeup\.key is named like one of her own key files/.test(d.reply) && !fs.readdirSync(path.join(HOME, 'attachments', day)).some((n) => /\.key$/.test(n)), 'a file named like one of her keys isn\'t kept, and she\'s told why');

  // ---------- the person says no ----------
  answer = () => ({ ok: false, out: 'They said no.' });
  next = { action: 'clipboard_read' };
  d = await say('what is on my clipboard?');
  ok(/Done: Not done on Windows \(test\): They said no\./.test(d.reply), 'when the person says no, she hears that');

  // ---------- only for her person ----------
  r = await fae.loop().callTool('desktop', { action: 'notify', title: 'x' }, { scope: { role: 'member' } });
  ok(/^Not in this chat/.test(r), 'desktop is only for her person and her own chats');

  // ---------- the window goes ----------
  stop = true; await call('/host/devices/bye', { method: 'POST', token: tok, page }); await device.catch(() => {});
  await sleep(100);
  ok(!fae.loop().allToolDefs().some((d) => d.function.name === 'desktop'), 'when the window stops lending it, desktop is gone from her tools');
  const ev = fs.readFileSync(path.join(tmp, 'state', 'events.jsonl'), 'utf8');
  ok(/devices\.call/.test(ev) && !ev.includes(PNG.slice(0, 30)) && !/peas/.test(ev), 'the host\'s log says a device was called, never what came back');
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
