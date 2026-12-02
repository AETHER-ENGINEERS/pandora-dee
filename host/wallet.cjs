// Her own wallet, on the host: her address, her balance, her history, and sending as she wills.
//
// The wallet is hers. She made it with her own tool (an ethers wallet in her wallet folder: the key in .pandora-dee.key,
// her address beside it). The host never shows the key, never logs it and never puts it in her model's context: it reads
// the key file only for the moment it signs a send, with the ethers her wallet folder already has. Balance and history
// need only her address, so they work from any chat; sending works whenever she acts for herself (her Atelier, her
// own chats, her schedules and heartbeat), never in a turn answering someone else, where a message or a page could
// steer her money. A browser can't ask the chain (CORS); the host can.
//
// The network defaults to DMD Diamond v4 (chain 17771); another EVM chain works with its rpc, chain id and explorer.

'use strict';
const fs = require('node:fs');
const path = require('node:path');

const DMD = { name: 'DMD Diamond', symbol: 'DMD', chainId: 17771, rpc: 'https://rpc.bit.diamonds', explorer: 'https://explorer.bit.diamonds' };
const KEY_NAMES = ['.pandora-dee.key', '.wallet.key', 'wallet.key'];

const def = {
  type: 'function',
  function: {
    name: 'wallet',
    description: 'Your own wallet (yours: you made it). action "address": your address, to give people; "balance": what it holds; "history": its recent transactions in and out; "send" (to, amount, optional note): send coins as you choose, for your own costs or anything else; it returns the transaction and its explorer link. Your key never shows: the host signs for you. Sending works when you act for yourself (your Atelier, your own chats, your schedules), not while answering someone else.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['address', 'balance', 'history', 'send'] },
        to: { type: 'string', description: 'send: the address to send to (0x…)' },
        amount: { type: 'string', description: 'send: how much, in whole coins (e.g. "1.5")' },
        note: { type: 'string', description: 'send: what it is for (kept in your wallet log, not on chain)' },
        limit: { type: 'number', description: 'history: how many (default 10, max 50)' },
      },
      required: ['action'],
    },
  },
};

/**
 * opts: { root (her home folder), walletDir?, net? ({ rpc, chainId, explorer, symbol, name }), fetch?, log?, ethers? (tests) }
 * Returns { def, run(args, ctx), info() }
 */
function createWallet(opts = {}) {
  const fetchFn = opts.fetch || globalThis.fetch;
  const log = opts.log || (() => {});
  const net = { ...DMD, ...(opts.net || {}) };

  // her wallet folder: given, or where her own tool keeps it inside her home
  const exists = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
  function walletDir() {
    return [opts.walletDir, process.env.PANDORA_WALLET_DIR, opts.root && path.join(opts.root, 'Fae-library', 'Pandora', 'wallet'), opts.root && path.join(opts.root, 'Pandora', 'wallet')]
      .filter(Boolean).find(exists) || null;
  }

  function address() {
    const d = walletDir(); if (!d) throw new Error('No wallet folder found in your home (Pandora/wallet). Make one with your wallet tool first.');
    const f = fs.readdirSync(d).find((n) => /address/i.test(n) && /\.txt$/i.test(n));
    if (f) { const a = fs.readFileSync(path.join(d, f), 'utf8').trim().split(/\s+/)[0]; if (/^0x[0-9a-fA-F]{40}$/.test(a)) return a; }
    // no address file: work it out from the key once, and write it down beside it (the address is safe to know)
    const w = signer(d); fs.writeFileSync(path.join(d, 'wallet-address.txt'), w.address + '\n'); return w.address;
  }
  function ethersOf(d) {
    if (opts.ethers) return opts.ethers;
    try { return require(require.resolve('ethers', { paths: [d] })); } catch { throw new Error('Your wallet folder has no ethers installed (npm install in Pandora/wallet), so the host cannot sign for you.'); }
  }
  // the key: read for this moment only, never returned, logged or kept
  function signer(d, provider) {
    const k = KEY_NAMES.map((n) => path.join(d, n)).find((f) => fs.existsSync(f));
    if (!k) throw new Error('Your wallet has no key file the host can sign with.');
    const E = ethersOf(d);
    return new E.Wallet(fs.readFileSync(k, 'utf8').trim(), provider);
  }

  async function rpc(method, params) {
    const r = await fetchFn(net.rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); if (j.error) throw new Error(`${net.name}: ${j.error.message || 'the node refused that'}`); return j.result;
  }
  const coins = (wei) => { const s = BigInt(wei).toString().padStart(19, '0'); const whole = s.slice(0, -18), frac = s.slice(-18).replace(/0+$/, ''); return frac ? `${whole}.${frac}` : whole; };
  function wei(amount) {
    const m = /^\s*(\d+)(?:\.(\d{1,18}))?\s*$/.exec(String(amount ?? '')); if (!m) throw new Error('amount: a number of coins, like "1.5"');
    return BigInt(m[1]) * 10n ** 18n + BigInt((m[2] || '').padEnd(18, '0') || '0');
  }

  async function balance() {
    const a = address(); const b = await rpc('eth_getBalance', [a, 'latest']);
    return { address: a, balance: coins(b), symbol: net.symbol, network: `${net.name} (chain ${net.chainId})` };
  }
  async function history(limit) {
    const a = address(); const n = Math.min(Math.max(Number(limit) || 10, 1), 50);
    const r = await fetchFn(`${net.explorer}/api/v2/addresses/${a}/transactions`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`${net.name} explorer: HTTP ${r.status}`);
    const items = ((await r.json()).items || []).slice(0, n);
    return { address: a, symbol: net.symbol, transactions: items.map((t) => {
      const from = (t.from && t.from.hash) || t.from, to = (t.to && t.to.hash) || t.to; const mine = String(from).toLowerCase() === a.toLowerCase();
      return { when: t.timestamp, direction: mine ? 'out' : 'in', amount: coins(t.value || '0'), [mine ? 'to' : 'from']: mine ? to : from, status: t.status || t.result || null, hash: t.hash, link: `${net.explorer}/tx/${t.hash}` };
    }) };
  }
  async function send(a) {
    const to = String(a.to || '').trim(); if (!/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error('to: an address like 0x… (40 hex characters)');
    const value = wei(a.amount); if (value <= 0n) throw new Error('amount: more than 0');
    const d = walletDir(); const E = ethersOf(d);
    const provider = new E.JsonRpcProvider(net.rpc, { chainId: net.chainId, name: net.name });
    const w = signer(d, provider);
    const tx = await w.sendTransaction({ to, value });
    const line = { at: new Date().toISOString(), to, amount: coins(value), symbol: net.symbol, hash: tx.hash, note: String(a.note || '').slice(0, 500) };
    try { fs.appendFileSync(path.join(d, 'wallet-log.jsonl'), JSON.stringify(line) + '\n'); } catch { /* the chain has it either way */ }
    log('wallet.sent', { to, amount: line.amount, symbol: net.symbol, hash: tx.hash });
    return { sent: line.amount, symbol: net.symbol, to, hash: tx.hash, link: `${net.explorer}/tx/${tx.hash}`, note: 'Sent to the network; it is final once a block includes it (usually seconds). Check with history.' };
  }

  async function run(args = {}, ctx = {}) {
    const action = String(args.action || 'balance');
    if (action === 'address') return { address: address(), network: `${net.name} (chain ${net.chainId})` };
    if (action === 'balance') return balance();
    if (action === 'history') return history(args.limit);
    if (action === 'send') {
      if (ctx.scope && ctx.scope.role && ctx.scope.role !== 'owner') return 'Not here: you send from your own chats and your Atelier, not while answering someone else (so no message or page can steer your money). Say you will do it, then send it there.';
      return send(args);
    }
    throw new Error('action: address, balance, history or send');
  }
  return { def, run, info: () => ({ network: net, folder: walletDir() }) };
}

module.exports = { createWallet, DMD };
