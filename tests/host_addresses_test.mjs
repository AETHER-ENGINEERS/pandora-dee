// Her host's addresses, home and away (host/addresses.cjs, host/home_host.cjs, host/harbor.cjs): what a paired device is
// told (home first, then the tailnet, then the keeper's named ones; never an outside one), what an address added by hand
// may be, the keeper's list kept in the host's state, and the Harbor's lighthouse routes. Synthetic network interfaces
// and documentation addresses only; Tailscale itself is not asked (cli: false).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { ownAddresses, checkNamed, kindOfUrl, namedStore, tailnetHere } = require(path.join(ROOT, 'host', 'addresses.cjs'));
const { createHomeHost } = require(path.join(ROOT, 'host', 'home_host.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-addresses-'));

// a made-up computer: home Wi-Fi, a tailnet, a link-local one, and a public one it must never list
const NICS = {
  wifi: [{ address: '192.168.50.7', family: 'IPv4' }, { address: 'fe80::1', family: 'IPv6' }],
  tailscale0: [{ address: '100.64.0.9', family: 'IPv4' }, { address: 'fd7a:115c:a1e0::9', family: 'IPv6' }],
  wan: [{ address: '203.0.113.5', family: 'IPv4' }],
  lo: [{ address: '127.0.0.1', family: 'IPv4' }],
};

try {
  // ---- what a paired device is told ----
  let a = ownAddresses({ listening: [{ address: '0.0.0.0', port: 8741 }], interfaces: NICS, from: 'lan' });
  ok(a.map((x) => x.url).join(' ') === 'http://192.168.50.7:8741 http://100.64.0.9:8741' && a[0].kind === 'home' && a[1].kind === 'tailnet', 'listening everywhere: home first, then the tailnet: ' + JSON.stringify(a));
  ok(!a.some((x) => /203\.0\.113|fe80|127\.0\.0\.1/.test(x.url)), 'never an outside address, a link-local one, or this computer\'s own to another device');
  a = ownAddresses({ listening: [{ address: '0.0.0.0', port: 8741 }], interfaces: NICS, from: 'this machine' });
  ok(a.at(-1).url === 'http://127.0.0.1:8741' && a.at(-1).kind === 'this machine', 'a window on this computer also gets this computer\'s own, last');
  a = ownAddresses({ listening: [{ address: '::', port: 8741 }], interfaces: NICS, from: 'tailnet' });
  ok(a.some((x) => x.url === 'http://[fd7a:115c:a1e0::9]:8741' && x.kind === 'tailnet'), 'an IPv6 tailnet address is written as one');
  a = ownAddresses({ listening: [{ address: '192.168.50.7', port: 8741 }, { address: '100.64.0.9', port: 8741 }], named: ['https://the-host.tailnet-name.ts.net', 'https://example.com'], interfaces: NICS, from: 'lan' });
  ok(a.map((x) => x.kind).join() === 'home,tailnet,tailnet' && a[2].url === 'https://the-host.tailnet-name.ts.net', 'named by the keeper after the host\'s own; an outside one is dropped even when named');
  a = ownAddresses({ listening: [{ address: '203.0.113.5', port: 8741 }], interfaces: NICS, from: 'lan' });
  ok(a.length === 0, 'listening only outside: nothing is listed');

  // ---- an address added by hand ----
  ok(checkNamed('https://the-host.tailnet-name.ts.net/').url === 'https://the-host.tailnet-name.ts.net' && checkNamed('http://100.64.0.9:8741').kind === 'tailnet' && checkNamed('http://192.168.50.7:8741').kind === 'home', 'the tailnet\'s https name, a tailnet address, a home one');
  ok(checkNamed('http://the-host.local:8741').kind === 'named' && kindOfUrl('http://localhost:8741') === 'this machine', 'a house name is the person\'s own; localhost is this computer');
  ok(/outside the house/.test(checkNamed('https://example.com').error || '') && /outside the house/.test(checkNamed('http://203.0.113.5:8741').error || ''), 'an outside address is refused, with why (the tailnet instead)');
  ok(checkNamed('ftp://the-host').error && checkNamed('http://the-host/r/fae').error && checkNamed('http://user:pw@the-host').error && checkNamed('nonsense').error, 'only http or https, with nothing after the host');
  const store = namedStore(path.join(tmp, 'state-a'));
  store.add('https://the-host.tailnet-name.ts.net/'); store.add('https://the-host.tailnet-name.ts.net');
  let threw = ''; try { store.add('https://example.com'); } catch (e) { threw = e.message; }
  ok(store.list().length === 1 && /outside/.test(threw) && namedStore(path.join(tmp, 'state-a')).list()[0] === 'https://the-host.tailnet-name.ts.net', 'the keeper\'s list is kept in the host\'s state, once each, never an outside one');
  ok(store.remove('https://the-host.tailnet-name.ts.net') && store.list().length === 0, 'and forgotten on request');

  // ---- the tailnet, as the Harbor shows it ----
  let t = await tailnetHere({ port: 8741, listening: [{ address: '127.0.0.1', port: 8741 }], interfaces: NICS, cli: false });
  ok(t.installed && t.addresses.includes('100.64.0.9') && !t.listensThere && t.steps.serve === 'tailscale serve --bg 8741' && /--listen 100\.64\.0\.9/.test(t.steps.listen), 'a tailnet address on this computer: the serve step, and how to listen there too');
  t = await tailnetHere({ port: 8741, listening: [], interfaces: { lo: NICS.lo, wifi: NICS.wifi }, cli: false });
  ok(!t.installed && /isn't on this computer/.test(t.note) && /Nothing is installed/.test(t.note), 'no Tailscale here: it says so, and installs nothing');

  // ---- a real host: hello to a paired device, the Harbor's lighthouse ----
  fs.mkdirSync(path.join(tmp, 'home'));
  const host = createHomeHost({ root: path.join(tmp, 'home'), state: path.join(tmp, 'state'), id: 'fae', name: 'Fae (test)', tailscaleCli: false });
  await new Promise((r) => host.server.listen(0, '127.0.0.1', r));
  const B = `http://127.0.0.1:${host.server.address().port}`;
  const away = await new Promise((r) => { const s = host.listenAlso('fae', 0, '127.0.0.1', () => r(s)); });
  const B2 = `http://127.0.0.1:${away.address().port}`;
  const pair = await (await fetch(B + '/host/pair', { method: 'POST', body: JSON.stringify({ pin: host.newPin(), name: 'Window (test)' }) })).json();
  let h = await (await fetch(B + '/host/hello', { headers: { Authorization: 'Bearer ' + pair.token } })).json();
  ok(h.paired && h.addresses.map((x) => x.url).join() === `${B},${B2}`, 'a paired window is told every address her host listens on');
  h = await (await fetch(B + '/host/hello')).json();
  ok(!h.paired && !('addresses' in h), 'a device that isn\'t paired is told none');
  h = await (await fetch(B2 + '/host/hello', { headers: { Authorization: 'Bearer ' + pair.token } })).json();
  ok(h.paired && h.resident.id === 'fae', 'the same key works at her other address');
  const keeper = await (await fetch(B + '/host/harbor/keeper', { method: 'POST', body: JSON.stringify({ pin: host.newPin(), name: 'the host\'s screen' }) })).json();
  const K = { Authorization: 'Bearer ' + keeper.token, 'Content-Type': 'application/json' };
  let r = await fetch(B + '/host/harbor/away', { headers: K }); let j = await r.json();
  ok(r.status === 200 && j.addresses.length === 2 && j.tailnet && 'installed' in j.tailnet, 'the lighthouse shows her addresses and the tailnet');
  r = await fetch(B + '/host/harbor/away/address', { method: 'POST', headers: K, body: JSON.stringify({ url: 'https://the-host.tailnet-name.ts.net' }) }); j = await r.json();
  ok(r.status === 200 && j.named.includes('https://the-host.tailnet-name.ts.net'), 'the keeper adds an address of theirs');
  h = await (await fetch(B + '/host/hello', { headers: { Authorization: 'Bearer ' + pair.token } })).json();
  ok(h.addresses.some((x) => x.url === 'https://the-host.tailnet-name.ts.net' && x.kind === 'tailnet'), 'and her windows learn it on their next hello');
  r = await fetch(B + '/host/harbor/away/address', { method: 'POST', headers: K, body: JSON.stringify({ url: 'https://example.com' }) });
  ok(r.status === 400, 'an outside address is refused at the lighthouse too');
  r = await fetch(B + '/host/harbor/away/address', { method: 'POST', headers: K, body: JSON.stringify({ url: 'https://the-host.tailnet-name.ts.net', remove: true }) }); j = await r.json();
  ok(j.removed === true && j.named.length === 0, 'and forgets one on request');
  r = await fetch(B + '/host/harbor/away', { headers: { Authorization: 'Bearer ' + pair.token } });
  ok(r.status === 401, 'a window\'s key doesn\'t open the lighthouse: it\'s the keeper\'s');
  await host.close();
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
