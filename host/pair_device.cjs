// Pair an Atelier the host doesn't serve (her browser Atelier, opened from anywhere else) and keep its device key in a
// file, never on screen. A page the host serves pairs itself at /pair and keeps its key in its own storage; an Atelier
// elsewhere can't reach that storage, so it needs its key put in by hand: in her Atelier's tool-server settings (the
// host's /mcp) and its Vector or Discord bridge token (the host's /bridges/<name>/mcp). Copy it there, then delete the
// file. The key is the device's; forget the device in the Harbor to stop it.
//
//   node host/pair_device.cjs <PIN the host shows> [--name <device name>] [--file <where to keep it>] [--host <url>]
//
// Defaults: name "her-browser-atelier", file "host-device-key.txt" here, host http://127.0.0.1:8741.

'use strict';
const fs = require('node:fs');
const path = require('node:path');

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const pin = argv.find((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
if (!pin) {
  console.log('Usage: node host/pair_device.cjs <PIN the host shows> [--name <device name>] [--file <path>] [--host <url>]');
  process.exit(1);
}
const name = opt('name', 'her-browser-atelier');
const file = path.resolve(opt('file', 'host-device-key.txt'));
const host = String(opt('host', 'http://127.0.0.1:8741')).replace(/\/+$/, '');

(async () => {
  let r, j;
  try {
    r = await fetch(host + '/host/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: String(pin).trim(), name }) });
    j = await r.json().catch(() => ({}));
  } catch (e) { console.log(`The host at ${host} didn't answer (${e.message}). Is it running?`); process.exit(1); }
  if (!r.ok || !j.token) { console.log('Not paired:', j.error || `the host answered ${r.status}`); process.exit(1); }
  fs.writeFileSync(file, j.token + '\n', { mode: 0o600 });
  console.log(`Paired as "${name}". Its key is in ${file} (not shown here).`);
  console.log(`Put it in her Atelier's tool server (${host}/mcp) and bridge token (${host}/bridges/<name>/mcp), then delete the file.`);
})();
