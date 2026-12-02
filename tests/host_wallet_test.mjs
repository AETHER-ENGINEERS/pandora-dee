// Her own wallet on the host (host/wallet.cjs): address, balance and history from the chain, sending as she chooses
// when she acts for herself, never while answering someone else, and the key never in an answer or the log.
// A made-up wallet folder, a stand-in chain (fake fetch) and a stand-in signer: no real key, no real network.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createWallet } = require(path.join(ROOT, 'host', 'wallet.cjs'));
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-wallet-'));

const KEY = '0x' + '11'.repeat(32); // synthetic
const ADDR = '0x' + 'ab'.repeat(20);
const dir = path.join(tmp, 'Fae-library', 'Pandora', 'wallet');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, '.pandora-dee.key'), KEY);
fs.writeFileSync(path.join(dir, 'Pandora-Dee-DMD-address.txt'), ADDR + '\n');

const rpcCalls = [];
const fakeFetch = async (url, init) => {
  if (url.includes('/api/v2/addresses/')) return { ok: true, status: 200, json: async () => ({ items: [
    { hash: '0xin1', from: { hash: '0x' + 'cd'.repeat(20) }, to: { hash: ADDR }, value: '12300000000000000000', timestamp: '2026-11-04T03:14:43Z', status: 'ok' },
    { hash: '0xout1', from: { hash: ADDR }, to: { hash: '0x' + 'ef'.repeat(20) }, value: '500000000000000000', timestamp: '2026-12-02T10:00:00Z', status: 'ok' },
  ] }) };
  const body = JSON.parse(init.body); rpcCalls.push(body.method);
  if (body.method === 'eth_getBalance') return { json: async () => ({ result: '0x' + (12300000000000000000n).toString(16) }) };
  return { json: async () => ({ result: null }) };
};
const sentTx = [];
const fakeEthers = {
  JsonRpcProvider: class { constructor(rpc, n) { this.rpc = rpc; this.n = n; } },
  Wallet: class { constructor(k, p) { this.k = k; this.p = p; this.address = ADDR; } async sendTransaction(tx) { sentTx.push({ ...tx, key: this.k, chain: this.p && this.p.n && this.p.n.chainId }); return { hash: '0xsent1' }; } },
};
const events = [];
const w = createWallet({ root: tmp, fetch: fakeFetch, ethers: fakeEthers, log: (k, f) => events.push([k, f]) });
const all = [];
const call = async (a, ctx) => { const r = await w.run(a, ctx); all.push(JSON.stringify(r)); return r; };

try {
  ok((await call({ action: 'address' })).address === ADDR, 'address: read from her own address file');
  const b = await call({ action: 'balance' });
  ok(b.balance === '12.3' && b.symbol === 'DMD' && /chain 17771/.test(b.network), 'balance: 12.3 DMD, from the chain: ' + JSON.stringify(b));
  const h = await call({ action: 'history' });
  ok(h.transactions.length === 2 && h.transactions[0].direction === 'in' && h.transactions[0].amount === '12.3' && h.transactions[1].direction === 'out' && h.transactions[1].amount === '0.5' && /\/tx\/0xin1$/.test(h.transactions[0].link), 'history: in and out, amounts in coins, explorer links');

  const s = await call({ action: 'send', to: '0x' + 'ef'.repeat(20), amount: '1.25', note: 'session costs' });
  ok(s.hash === '0xsent1' && s.sent === '1.25' && sentTx.length === 1 && sentTx[0].value === 1250000000000000000n && sentTx[0].chain === 17771, 'send: signed by her key, the exact amount, on DMD: ' + JSON.stringify({ ...s }));
  const walletLog = fs.readFileSync(path.join(dir, 'wallet-log.jsonl'), 'utf8');
  ok(/session costs/.test(walletLog) && /0xsent1/.test(walletLog), 'each send goes in her wallet log, with what it was for');

  const refused = await call({ action: 'send', to: '0x' + 'ef'.repeat(20), amount: '5' }, { scope: { role: 'public' } });
  ok(typeof refused === 'string' && /^Not here/.test(refused) && sentTx.length === 1, "answering someone else, she can't send (no message or page can steer her money)");
  ok((await call({ action: 'balance' }, { scope: { role: 'public' } })).balance === '12.3', 'but her balance answers there too');
  ok(sentTx.length === 1 && (await call({ action: 'send', to: '0x' + 'ef'.repeat(20), amount: '1' }, { scope: { role: 'owner' } })).hash === '0xsent1', 'in her person\'s chat she sends');

  let bad = 0;
  for (const [a, why] of [[{ action: 'send', to: 'nope', amount: '1' }, 'address'], [{ action: 'send', to: ADDR, amount: '-1' }, 'amount'], [{ action: 'send', to: ADDR, amount: '1.0000000000000000001' }, 'amount']])
    try { await w.run(a); } catch (e) { if (new RegExp(why).test(e.message)) bad++; }
  ok(bad === 3, 'a wrong address or amount is refused before anything is signed');

  const seen = all.join('\n') + JSON.stringify(events) + walletLog;
  ok(!seen.includes(KEY.slice(2)), 'her key is in no answer, no log line and no wallet log');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
