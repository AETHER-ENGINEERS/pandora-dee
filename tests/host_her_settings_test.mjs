// Her settings for her windows (host/home_host.cjs, host/API.md "Her settings"): the settings of hers that the host
// uses, read from anywhere and changed from home, one checked key at a time, the rest of her settings left as they are;
// and her switches and model, as a window shows them. A synthetic home and a test device; nothing real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(process.env.JV_WEB), '..');
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = []; const fail = [];
const ok = (c, m) => { (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-host-hersettings-'));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(path.join(HOME, 'Pandora'), { recursive: true });
fs.writeFileSync(path.join(HOME, 'Pandora', 'SOUL.md'), '# SOUL\n\nI am a made-up stand-in.\n');
const host = createHomeHost({ root: HOME, state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', napGraceMs: 600000 });
await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${host.server.address().port}`;
const fae = host.resident('fae');
const call = async (p, o = {}) => { const x = await fetch(BASE + p, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', ...(o.token ? { Authorization: 'Bearer ' + o.token } : {}), ...(o.headers || {}) }, body: o.body ? JSON.stringify(o.body) : undefined }); let j = null; try { j = await x.json(); } catch { j = null; } return { status: x.status, ...j }; };

try {
  fae.state.lsSet('settings', { model: 'her-own-model', abUrl: 'https://backups.example', journalOn: true, compactPct: 80 }, 'her Atelier', 'test');
  const tok = (await call('/host/pair', { method: 'POST', body: { pin: host.newPin(), name: 'a test window' } })).token;
  ok((await call('/host/her/settings')).status === 401, 'only her devices can see her settings');

  // ---------- read ----------
  let r = await call('/host/her/settings', { token: tok });
  ok(r.status === 200 && r.mayChange === true, 'her settings, and that this device (at home) may change them');
  ok(r.settings.journalOn === true && r.settings.compactPct === 80 && r.settings.storyOn === false && r.settings.toolRouter === 'off' && r.settings.embedOn === true && r.settings.embedModel === 'nomic-embed-text' && r.settings.engine === 'auto' && r.settings.compactAuto === true, 'the ones the host uses: hers where she set them, her Atelier\'s defaults where not');
  ok(!('model' in r.settings) && !('abUrl' in r.settings), 'only those: nothing else of hers');

  // ---------- change ----------
  r = await call('/host/her/settings', { method: 'PATCH', token: tok, body: { storyOn: true, toolRouter: 'auto', compactPct: 90, embedHost: 'http://embed.test:11434/' } });
  const after = fae.state.lsAll().values.settings;
  ok(r.status === 200 && r.settings.storyOn === true && r.settings.toolRouter === 'auto' && r.settings.compactPct === 90 && r.settings.embedHost === 'http://embed.test:11434', 'a change: kept, and what\'s there now comes back');
  ok(after.model === 'her-own-model' && after.abUrl === 'https://backups.example' && after.journalOn === true, 'the rest of her settings are left as they were');
  for (const [k, v, why] of [['toolRouter', 'sometimes', 'off, auto or on'], ['compactPct', 120, 'from 50 to 95'], ['compactPct', 85.5, 'whole number'], ['journalOn', 'yes', 'true or false'], ['embedHost', 'ftp://x', 'http or https'], ['embedModel', 'a model; rm -rf', 'model'], ['engine', 'python', 'auto, js or wasm']]) {
    r = await call('/host/her/settings', { method: 'PATCH', token: tok, body: { [k]: v } });
    ok(r.status === 400 && r.error.includes(why) && fae.state.lsAll().values.settings[k] !== v, `${k} = ${JSON.stringify(v)} is refused, saying what it takes`);
  }
  r = await call('/host/her/settings', { method: 'PATCH', token: tok, body: { model: 'something-else' } });
  ok(r.status === 400 && /isn’t one of the settings a window can change here/.test(r.error) && fae.state.lsAll().values.settings.model === 'her-own-model', 'a setting a window can\'t change here is refused');
  r = await call('/host/her/settings', { method: 'PATCH', token: tok, body: { storyOn: false, engine: 'oops' } });
  ok(r.status === 400 && fae.state.lsAll().values.settings.storyOn === true, 'one bad value and nothing in that change is kept');

  // ---------- from elsewhere: look, not change ----------
  // a proxy on the host's own machine passing on a far address (TEST-NET): the host counts that as elsewhere
  const afar = { 'X-Forwarded-For': '203.0.113.9' };
  r = await call('/host/her/settings', { token: tok, headers: afar });
  ok(r.status === 200 && r.mayChange === false && r.settings.storyOn === true, 'from elsewhere a window can see her settings, and is told it can\'t change them');
  r = await call('/host/her/settings', { method: 'PATCH', token: tok, body: { storyOn: false }, headers: afar });
  ok(r.status === 403 && /house's own network or the tailnet/.test(r.error) && fae.state.lsAll().values.settings.storyOn === true, 'and a change from there is refused, nothing changed');
  const ev = fs.readFileSync(path.join(tmp, 'state', 'events.jsonl'), 'utf8');
  ok(/her\.settings\.changed/.test(ev) && /"keys":\["storyOn","toolRouter","compactPct","embedHost"\]/.test(ev), 'the host\'s log says which settings changed, and by which device');

  // ---------- switches and model, as a window shows them ----------
  r = await call('/host/status', { token: tok });
  ok(r.switches && r.switches.heartbeat && typeof r.switches.heartbeat.name === 'string' && Array.isArray(r.switches.heartbeat.why) && r.you && r.you.mayChange === true && r.models && r.models.roles && r.models.roleNames, 'her switches (each with why it\'s off), her jobs\' models, and whether this device may change them');
  r = await call('/host/settings', { method: 'PATCH', token: tok, body: { switches: { heartbeat: false } } });
  ok(r.status === 200 && r.switches.heartbeat.wanted === false && /off/.test(r.switches.heartbeat.why.join()), 'a switch turned off from a window');
  r = await call('/host/settings', { method: 'PATCH', token: tok, body: { switches: { heartbeat: true } } });
  ok(r.switches.heartbeat.wanted === true, 'and on again');
} catch (e) {
  fail.push('FAIL threw: ' + (e && e.stack || e));
} finally {
  await host.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* windows */ }
}
for (const l of [...log, ...fail]) console.log(l);
console.log(fail.length ? `${fail.length} FAILED of ${log.length + fail.length}` : `ALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
