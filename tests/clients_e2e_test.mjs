// Any client against a real home host (host/home_host.cjs) with a stand-in model: the client pairs with the PIN the
// host shows, says something, follows her turn (her tool, its result, her answer) to its end, and unpairs. Synthetic
// home, made-up key values only.
//
//   node tests/clients_e2e_test.mjs [--snapshot <file.png>] -- <the client's command…>
//
// The client's command takes the same options on every platform (pandora-dee on Linux and macOS, the Android client's
// Check on a JVM): --profile, --host, --pair <PIN>, --device, --say <text> --check, --unpair. Its profiles go in a
// scratch folder (PANDORA_DEE_CONFIG), its key in a file there (PANDORA_DEE_KEYSTORE=file).
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
if (dash < 0 || dash === argv.length - 1) { console.error('Usage: node tests/clients_e2e_test.mjs [--snapshot <file.png>] -- <client command…>'); process.exit(2); }
const own = argv.slice(0, dash); const cmd = argv.slice(dash + 1);
const more = own.includes('--more'); // a client with files, editing, branching and her settings from its command line
const lend = own.includes('--lend'); // a client that lends her its device tool from its command line (--lend, --yes, --give)
const snapshot = own.includes('--snapshot') ? path.resolve(own[own.indexOf('--snapshot') + 1]) : null;

const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-clients-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
fs.writeFileSync(path.join(HOME, 'Inbox.md'), '- water the ferns\n');
const env = { ...process.env, PANDORA_DEE_CONFIG: path.join(tmp, 'profiles'), PANDORA_DEE_KEYSTORE: 'file' };

// a stand-in model: reads her inbox when asked about it, else says back what it was told
const model = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
    if (req.url.endsWith('/models')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'stand-in' }] })); }
    const msgs = (JSON.parse(body || '{}').messages || []); const last = msgs.at(-1) || {};
    const say = (content, tc) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content, ...(tc ? { tool_calls: tc } : {}) } }] })); };
    if (last.role === 'tool') return say(`Your inbox says: ${String(last.content).trim()}`);
    // "phone: {…}": she calls the device tool a window lends her, with those arguments
    const ph = /^phone: (\{.*\})$/.exec(String(last.content || ''));
    if (ph && last.role === 'user') return say('One moment.', [{ id: 'd1', type: 'function', function: { name: 'desktop', arguments: ph[1] } }]);
    if (/inbox/i.test(String(last.content))) return say('Let me look.', [{ id: 'c1', type: 'function', function: { name: 'read', arguments: JSON.stringify({ path: '/Inbox.md' }) } }]);
    return say(`You said: ${String(last.content)}`);
  });
});
await new Promise((r) => model.listen(0, '127.0.0.1', r));

const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
// her host at a second address too (a second port here stands in for the tailnet's, beside home's)
const AWAY = await new Promise((r) => { const s = host.listenAlso('fae', 0, '127.0.0.1', () => r(s)); });
const AWAY_BASE = `http://127.0.0.1:${AWAY.address().port}`;
const fae = host.resident('fae');
fae.models.set({ brain: 'host', providers: { standin: { kind: 'openai', label: 'Stand-in', base: `http://127.0.0.1:${model.address().port}/v1`, enabled: true } }, roles: { chat: { provider: 'standin', model: 'stand-in' } } }, 'test');
const release = fae.nap.connect({ device: 'test', page: 'test' });
fae.startRuntime({ brain: 'host', schedulesMs: 3600000 });

// the client runs as its own process, while this one serves the host: so asynchronously
const run = (...args) => new Promise((resolve) => {
  const p = spawn(cmd[0], [...cmd.slice(1), ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const t = setTimeout(() => p.kill(), 120000);
  p.on('close', (code) => { clearTimeout(t); let json = null; try { json = JSON.parse(out.trim().split('\n').at(-1)); } catch { } resolve({ code, out, err, json }); });
});
const devices = () => fae.tend.view().devices.map((d) => d.name);

try {
  // ---------- pairing ----------
  let r = await run('--profile', 'e2e', '--host', BASE, '--pair', '000000', '--device', 'Client (test)');
  ok(r.code !== 0 && !devices().includes('Client (test)'), 'a wrong PIN pairs nothing, and the client says so');
  r = await run('--profile', 'e2e', '--host', BASE, '--pair', host.newPin(), '--device', 'Client (test)');
  ok(r.code === 0 && r.json && r.json.paired === true && r.json.resident === '' && r.json.name === 'Fae (test)', 'the client pairs with the PIN her host shows, and learns her name: ' + (r.err || r.out).trim().slice(0, 300));
  ok(devices().includes('Client (test)'), 'her host lists the client among her devices, by the name it was given');
  const kept = fs.readdirSync(path.join(tmp, 'profiles'), { recursive: true }).map(String);
  const allText = kept.filter((f) => fs.statSync(path.join(tmp, 'profiles', f)).isFile()).map((f) => fs.readFileSync(path.join(tmp, 'profiles', f), 'utf8')).join('\n');
  ok(!/"token"/.test(allText) && kept.some((f) => /e2e/.test(f)), 'its profile is kept under its own name, and the key is never written into the profile itself');
  if (process.platform !== 'win32') {
    const keyFile = kept.map((f) => path.join(tmp, 'profiles', f)).find((f) => path.basename(f) === 'key');
    ok(keyFile && (fs.statSync(keyFile).mode & 0o077) === 0, 'the key file, where no keyring can be had, is readable by this account only');
  }

  // ---------- talking with her ----------
  r = await run('--profile', 'e2e', '--say', 'What is in my inbox?', '--check');
  ok(r.code === 0 && r.json && r.json.state === 'done' && r.json.reply === 'Your inbox says: - water the ferns' && r.json.steps === 3, 'the client talks with her: her loop on the host reads her inbox with her tool and answers, and the client follows the turn to its end: ' + (r.err || r.out).trim().slice(0, 300));
  const chat = r.json && r.json.chat;
  const sess = chat && fae.state.dbGet('session:' + chat).value;
  ok(sess && sess.messages[0].via === 'Client (test)' && sess.messages.length === 4, 'the chat is kept on her host, in her Atelier\'s own shape, saying which device it came from');
  r = await run('--profile', 'e2e', '--say', 'Thank you', '--check', '--chat', chat);
  ok(r.code === 0 && r.json && r.json.chat === chat && r.json.reply === 'You said: Thank you' && r.json.messages === 6, 'the same chat goes on from the client');

  // ---------- files, editing, branching and her settings (a client that has them on its command line) ----------
  if (more) {
    const note = path.join(tmp, 'ferns.txt'); fs.writeFileSync(note, 'The ferns want water on Sundays.\n');
    r = await run('--profile', 'e2e', '--say', 'Here is a note', '--file', note, '--check', '--chat', chat);
    const s2 = fae.state.dbGet('session:' + chat).value; const um = s2 && s2.messages[6];
    ok(r.code === 0 && um && um.display === 'Here is a note' && (um.attachments || [])[0]?.name === 'ferns.txt' && /water on Sundays/.test(um.content), 'a file goes with a message: kept with it, and its words given to her: ' + (r.err || '').trim().slice(0, 200));
    const kept = String((um && (um.attachments || [])[0]?.path) || '');
    ok(/^\/attachments\/\d{4}-\d{2}-\d{2}\/ferns\.txt$/.test(kept) && fs.existsSync(path.join(HOME, ...kept.split('/').filter(Boolean))), 'and the file is saved in her vault, under /attachments/<day>/: ' + kept);
    r = await run('--profile', 'e2e', '--chat', chat, '--branch', '2');
    const branched = r.json && r.json.chat;
    ok(r.code === 0 && branched && branched !== chat && r.json.messages >= 2 && fae.state.dbGet('session:' + chat).value.messages.length === 8, 'a chat branches from a message: a new chat up to it, the first as it was');
    r = await run('--profile', 'e2e', '--chat', branched, '--edit', '0', '--say', 'What else is in my inbox?', '--check');
    const s3 = fae.state.dbGet('session:' + branched).value;
    ok(r.code === 0 && r.json.state === 'done' && s3.messages[0].content === 'What else is in my inbox?' && s3.messages.length === 4, 'a message is edited and she is asked again from there');
    r = await run('--profile', 'e2e', '--settings');
    ok(r.code === 0 && r.json && r.json.settings && typeof r.json.settings.journalOn === 'boolean', 'her settings the host uses can be read');
    r = await run('--profile', 'e2e', '--settings', '--set', 'knowledgeOn=true');
    ok(r.code === 0 && r.json && r.json.settings.knowledgeOn === true, 'and changed, from home');
  }

  // ---------- the device tool it lends her (a client that has it on its command line) ----------
  if (lend) {
    r = await run('--profile', 'e2e', '--lend', '--say', 'phone: {"action":"notify","title":"Tea","body":"The kettle is on"}', '--check');
    ok(r.code === 0 && r.json && /The notice is shown/.test(r.json.reply) && (r.json.lent || []).includes('notice: Tea / The kettle is on'), 'it lends her its desktop tool: her call reaches it, it shows the notice, and the answer comes back to her: ' + (r.err || JSON.stringify(r.json && r.json.reply) || '').slice(0, 200));
    r = await run('--profile', 'e2e', '--lend', '--say', 'phone: {"action":"clipboard_read"}', '--check');
    ok(r.code === 0 && /They said no/.test(r.json.reply) && (r.json.lent || []).some((x) => /^asked: read what's on your clipboard \(no\)$/.test(x)), 'reading the clipboard asks the person first, and a no stays a no');
    const give = path.join(tmp, 'moss.txt'); fs.writeFileSync(give, 'Moss likes the north wall.\n');
    r = await run('--profile', 'e2e', '--lend', '--yes', '--give', give, '--say', 'phone: {"action":"pick_file","prompt":"a note"}', '--check');
    const kept2 = fs.existsSync(path.join(HOME, 'attachments')) ? fs.readdirSync(path.join(HOME, 'attachments'), { recursive: true }).map(String) : [];
    ok(r.code === 0 && /They gave you: moss\.txt/.test(r.json.reply) && kept2.some((f) => /moss\.txt$/.test(f)), 'files the person picks for her are kept in her vault: ' + kept2.join(', '));
    r = await run('--profile', 'e2e', '--lend', '--say', 'phone: {"action":"open","url":"file:///etc/passwd"}', '--check');
    ok(r.code === 0 && /Only http and https links/.test(r.json.reply) && !(r.json.lent || []).some((x) => /^opened/.test(x)), 'only web links are opened');
  }

  // ---------- a picture of the window, where there's a screen (or a virtual one) ----------
  if (snapshot) {
    r = await run('--profile', 'e2e', '--snapshot', snapshot);
    ok(r.code === 0 && fs.existsSync(snapshot) && fs.statSync(snapshot).size > 2000, 'the window opens paired, shows her chats, draws itself and closes: ' + (r.err || '').trim().slice(0, 300));
  }

  // ---------- home and away: when one of her host's addresses stops answering, the client carries on at another ----------
  r = await run('--profile', 'e2e', '--check');
  ok(r.code === 0 && r.json && (r.json.addresses || []).includes(AWAY_BASE) && r.json.address === BASE, 'paired, the client learns her host\'s other address, and keeps using the first: ' + JSON.stringify(r.json && r.json.addresses));
  const homePort = host.server.address().port;
  await new Promise((done) => { if (host.server.closeAllConnections) host.server.closeAllConnections(); host.server.close(() => done()); });
  r = await run('--profile', 'e2e', '--say', 'Still there?', '--check');
  ok(r.code === 0 && r.json && r.json.reply === 'You said: Still there?' && r.json.address === AWAY_BASE, 'the first address stops answering (away from home): the client talks with her at the other one: ' + (r.err || '').trim().slice(0, 200));
  await new Promise((done) => host.server.listen(homePort, '127.0.0.1', done));
  r = await run('--profile', 'e2e', '--say', 'Home again', '--check');
  ok(r.code === 0 && r.json && r.json.address === BASE, 'and at the first again once it answers (back home)');

  // ---------- unpairing ----------
  r = await run('--profile', 'e2e', '--unpair');
  ok(r.code === 0 && !devices().includes('Client (test)'), 'the client unpairs itself: its key stops working, and it is gone from her devices');
  r = await run('--profile', 'e2e', '--say', 'hello?', '--check');
  ok(r.code !== 0, 'unpaired, it says nothing to her until it is paired again');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  release();
  await host.close();
  model.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
}
console.log(log.concat(fail).join('\n'));
console.log(`\n${log.length} passed, ${fail.length} failed`);
process.exit(fail.length ? 1 : 0);
