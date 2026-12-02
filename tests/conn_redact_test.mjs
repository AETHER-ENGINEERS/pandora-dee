// Connection details stay out of sight in her Atelier (app/conn_redact.py, her brief of 2026-12-02): home addresses,
// URL logins and user folders never show in the model chip, hints or errors; public hosts stay; the Settings field keeps
// what was typed. Synthetic and documentation addresses only.
import fs from 'node:fs';
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

const r = await E(() => ({
  lan: hideAddr('could not reach http://192.168.50.7:11434/api/chat (timeout)'),
  tail: hideAddr('try http://box.tail1234.ts.net:11434 or 100.101.102.103:7860'),
  local: hideAddr('localhost:11434 refused; so did mac-mini.local:11434'),
  v6: hideAddr('the tailnet one is [fd7a:115c:a1e0::9]:11434'),
  login: hideAddr('https://ana:hunter2pass@api.example.com/v1 said 401'),
  user: hideAddr('saved in C:\\Users\\SomePerson\\notes and /home/someone/notes'),
  pub: hideAddr('ollama.com said: rate limited at https://ollama.com/api/chat'),
  labelHome: addrLabel('http://192.168.50.7:11434'),
  labelPub: addrLabel('https://ollama.com'),
  homeYes: isHomeAddr('http://10.0.0.5:11434'), homeNo: isHomeAddr('https://api.example.com'),
}));
ok(!/192\.168|11434\/api/.test(r.lan) && /your home network/.test(r.lan), 'a LAN address in an error is hidden: ' + r.lan);
ok(!/ts\.net|100\.101/.test(r.tail), 'tailnet names and addresses are hidden: ' + r.tail);
ok(!/localhost|mac-mini\.local/.test(r.local), 'this computer and .local names are hidden: ' + r.local);
ok(!/fd7a/.test(r.v6), 'a private IPv6 address is hidden: ' + r.v6);
ok(!/ana|hunter2pass/.test(r.login) && /api\.example\.com/.test(r.login), 'a login inside a URL is taken out, the public host stays: ' + r.login);
ok(!/SomePerson|someone/.test(r.user), "a user's own folder name is hidden: " + r.user);
ok(r.pub === 'ollama.com said: rate limited at https://ollama.com/api/chat', 'public hosts are left as they are');
ok(r.labelHome === 'your home network' && r.labelPub === 'ollama.com' && r.homeYes && !r.homeNo, 'labels: home is "your home network", a public host by name');

ok(await E(() => chipAddr('http://192.168.50.7:11434') === 'HOME' && chipAddr('https://ollama.com') === 'ollama.com'), 'the model chip says HOME for a home Ollama, a public host by name');

// the built page: every place that printed the raw address now goes through the helpers
const html = fs.readFileSync(process.env.JV_WEB, 'utf8');
const raw = ['`Ollama at ${S.host || DEFAULTS.host}`', '`the second Ollama at ${S.host2}`', 'new URL(S.host || DEFAULTS.host).host}${client._lib', 'Could not reach Ollama at ${S.host}.', '`Ollama at <span class="mono text-cy">${esc(host)}</span>`'];
ok(raw.every((r) => !html.includes(r)) && /lastConnErr = new Error\(hideAddr\(/.test(html) && /hint = hideAddr\(hint\); body\.appendChild\(errorEl\(hint\)\)/.test(html), 'the chip, its tooltip, the boot check, the hints, connection errors and turn errors all hide the address');

await done();
