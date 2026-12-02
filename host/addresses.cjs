// The host's own addresses, as a paired device can reach it: at home and on the tailnet. A window keeps them all and
// tries them in order, so talking with her works the same at home and away (host/API.md, "Her host's addresses").
//
// The host only says what it listens on (each server's own address, and for one listening on every address, this
// computer's own home and tailnet addresses), plus the addresses the person named themselves (Tailscale Serve's HTTPS
// address, say). It never guesses an outside address, and never lists one: an address that is neither home nor the
// tailnet is left out, even when the host listens on it.
//
// Tailscale, for the Harbor and Setup: whether it is on this computer, its tailnet addresses, and whether the host is
// already served there (read-only: `tailscale status --json` and `tailscale serve status --json`; nothing is installed
// or changed here).
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { placeOf } = require('./places.cjs');

const KIND = { lan: 'home', tailnet: 'tailnet', 'this machine': 'this machine' };
const RANK = { home: 0, tailnet: 1, named: 2, 'this machine': 3 };

const hostPart = (a) => (a.includes(':') ? `[${a}]` : a);
const linkLocal = (a) => /^169\.254\./.test(a) || /^fe[89ab][0-9a-f]:/i.test(a);

/** Where an address someone named would reach: home, tailnet, this machine, named (a name: home or away, unknown), or elsewhere. */
function kindOfUrl(url, extra = []) {
  let u; try { u = new URL(String(url)); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost') return 'this machine';
  if (/\.ts\.net$/.test(h)) return 'tailnet';
  const p = placeOf(h, extra);
  if (p !== 'elsewhere') return KIND[p];
  // a bare name (the-host, the-host.local, the-host.lan, the-host.home.arpa) is the house's own naming
  if (!h.includes('.') || /\.(local|lan|home\.arpa|internal)$/.test(h)) return 'named';
  return 'elsewhere';
}

/**
 * A named address the person adds by hand: http(s), no path, query or credentials. Plain HTTP only at home, on the
 * tailnet or on this machine (or a bare house name); anything else must be HTTPS, and an outside one is refused.
 * → { url } or { error }
 */
function checkNamed(url, extra = []) {
  let u; try { u = new URL(String(url || '').trim()); } catch { return { error: 'That isn\'t an address: like https://the-host.tailnet-name.ts.net or http://100.64.0.1:8741.' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: 'An address here starts with http:// or https://.' };
  if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== '/')) return { error: 'Just the address, with no path, query or name and password in it.' };
  const kind = kindOfUrl(u.href, extra);
  if (kind === 'elsewhere') return { error: 'That address is outside the house\'s network and the tailnet. Her host isn\'t put on the open internet: use the tailnet (tailscale serve) instead.' };
  return { url: u.origin, kind };
}

/**
 * The host's addresses for one resident's servers. listening: [{ address, port }] (what the servers are bound to);
 * named: [url] (the person's own); from: the asking device's place ('this machine' sees this computer's own too).
 * → [{ url, kind: 'home' | 'tailnet' | 'named' | 'this machine' }], home first, then the tailnet, then named ones.
 */
function ownAddresses({ listening = [], named = [], extra = [], from = 'elsewhere', interfaces } = {}) {
  const nics = () => Object.values(interfaces || os.networkInterfaces()).flat().filter(Boolean);
  const out = []; const seen = new Set();
  const add = (url, kind, order) => { if (!seen.has(url)) { seen.add(url); out.push({ url, kind, order }); } };
  let n = 0;
  for (const l of listening) {
    if (!l || !l.port) continue;
    const any4 = l.address === '0.0.0.0', any6 = l.address === '::';
    const addrs = any4 || any6
      ? nics().filter((i) => (any6 ? true : i.family === 'IPv4' || i.family === 4)).map((i) => i.address)
      : [l.address];
    for (const a of addrs) {
      if (!a || linkLocal(a)) continue;
      const k = KIND[placeOf(a, extra)];
      if (!k) continue; // outside: never listed
      add(`http://${hostPart(a.replace(/^::ffff:/i, ''))}:${l.port}`, k, n++);
    }
  }
  for (const u of named) { const c = checkNamed(u, extra); if (c.url) add(c.url, c.kind, n++); }
  return out
    .filter((x) => x.kind !== 'this machine' || from === 'this machine')
    .sort((a, b) => (RANK[a.kind] - RANK[b.kind]) || (a.order - b.order))
    .map(({ url, kind }) => ({ url, kind }));
}

/** The person's own named addresses, kept in the host's state folder (addresses.json). */
function namedStore(stateDir, extra = []) {
  const file = path.join(stateDir, 'addresses.json');
  let list = [];
  try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); list = Array.isArray(o.named) ? o.named.filter((u) => checkNamed(u, extra).url) : []; } catch { list = []; }
  const save = () => { fs.mkdirSync(stateDir, { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify({ named: list }, null, 1)); fs.renameSync(file + '.tmp', file); };
  return {
    list: () => list.slice(),
    add(url) { const c = checkNamed(url, extra); if (c.error) throw Object.assign(new Error(c.error), { status: 400 }); if (!list.includes(c.url)) { list.push(c.url); save(); } return c.url; },
    remove(url) { const c = checkNamed(url, extra); const before = list.length; list = list.filter((u) => u !== (c.url || url)); if (list.length !== before) save(); return list.length !== before; },
  };
}

// ---- Tailscale on this computer (read-only) ----
const CLI = process.platform === 'win32'
  ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'), 'tailscale.exe']
  : process.platform === 'darwin'
    ? ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale', 'tailscale']
    : ['/usr/bin/tailscale', '/usr/local/bin/tailscale', '/usr/sbin/tailscale', 'tailscale'];

function run(cmd, args, ms = 4000) {
  return new Promise((resolve) => {
    try { execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout) => resolve(err && !stdout ? null : String(stdout || ''))); }
    catch { resolve(null); }
  });
}

/**
 * What the Harbor and Setup show about the tailnet. port: the front's port; listening: as for ownAddresses.
 * opts.cli: a stand-in program (tests), or false to skip asking it.
 * → { installed, up, addresses: [ip], name, listensThere, serve: { on, url } | null, steps: { serve, listen }, note }
 */
async function tailnetHere({ port, listening = [], interfaces, cli } = {}) {
  const nics = Object.values(interfaces || os.networkInterfaces()).flat().filter(Boolean);
  const ips = nics.map((i) => i.address).filter((a) => placeOf(a) === 'tailnet');
  const listensThere = listening.some((l) => l && (l.address === '0.0.0.0' || l.address === '::' || ips.includes(l.address) || placeOf(l.address) === 'tailnet'));
  let program = null, status = null, serve = null;
  if (cli !== false) {
    for (const c of cli ? [cli] : CLI) {
      if (path.isAbsolute(c) && !fs.existsSync(c)) continue;
      const out = await run(c, ['status', '--json']);
      if (out == null) continue;
      program = c;
      try { status = JSON.parse(out); } catch { status = null; }
      break;
    }
    if (program) {
      const s = await run(program, ['serve', 'status', '--json']);
      try { serve = s ? JSON.parse(s) : null; } catch { serve = null; }
    }
  }
  const self = status && status.Self;
  const name = self && typeof self.DNSName === 'string' ? self.DNSName.replace(/\.$/, '') : null;
  const tsIps = self && Array.isArray(self.TailscaleIPs) ? self.TailscaleIPs : [];
  const all = [...new Set([...ips, ...tsIps.filter((a) => placeOf(a) === 'tailnet')])];
  // Tailscale Serve's own config: is something at 443 (or another port) handed to this host's port?
  let served = null;
  if (serve && serve.Web && typeof serve.Web === 'object') {
    for (const [hostPort, w] of Object.entries(serve.Web)) {
      for (const h of Object.values((w && w.Handlers) || {})) {
        const to = String((h && h.Proxy) || '');
        if (new RegExp(`:(${Number(port)})/?$`).test(to)) { const [hn, hp] = hostPort.split(':'); served = { on: true, url: `https://${hn}${hp && hp !== '443' ? ':' + hp : ''}` }; }
      }
    }
  }
  const up = !!(status ? status.BackendState === 'Running' : all.length);
  return {
    installed: !!program || all.length > 0,
    up,
    addresses: all,
    name,
    listensThere,
    serve: served || (program ? { on: false, url: null } : null),
    steps: {
      serve: `tailscale serve --bg ${Number(port) || 8741}`,
      listen: all.length ? `--listen ${all.find((a) => !a.includes(':')) || all[0]} (or --lan)` : '--lan',
    },
    note: !program && !all.length ? 'Tailscale isn\'t on this computer. It is free for a household: tailscale.com/download. Nothing is installed from here.' : null,
  };
}

module.exports = { ownAddresses, checkNamed, kindOfUrl, namedStore, tailnetHere };
