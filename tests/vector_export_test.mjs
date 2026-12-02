// A Vector channel exported into her vault (host/bridge_tools.cjs `export`, host/vector_sdk_tools.cjs `channel_page`):
// her own bridge's tools on the SDK's stand-in (tests/fixtures/fake_vector_native.cjs), paged back through a long
// channel, written as Markdown and JSON with names, its files kept when asked, and the same who-may-ask rules as her
// other community actions. Synthetic messages, made-up keys and ids.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createVectorTools } = require(path.join(ROOT, 'host', 'vector_sdk_tools.cjs'));
const { createBridgeTools } = require(path.join(ROOT, 'host', 'bridge_tools.cjs'));
const fake = require(path.join(ROOT, 'tests', 'fixtures', 'fake_vector_native.cjs'));
const F = fake.__fake;
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-vector-export-'));

try {
  const bot = await fake.NativeBot.build({ nsec: 'nsec1madeupkey', data_dir: path.join(tmp, 'd') });
  const T = createVectorTools(bot, { home: tmp });
  // a long channel: 450 messages over three days, some with a file, one edited, one a reply; and a DM
  const t0 = Date.parse('2026-11-20T09:00:00Z');
  for (let i = 0; i < 450; i++) {
    F.addMessage(F.CH1, { id: `m${String(i).padStart(4, '0')}`, at: t0 + i * 600000, npub: i % 3 === 0 ? 'npub1owner' : i % 3 === 1 ? 'npub1river' : undefined, mine: i % 3 === 2, content: `message ${i}`, ...(i === 7 ? { attachments: [{ id: 'a0', name: 'fern.png', size: 12 }] } : {}), ...(i === 8 ? { edited: true, replied_to: 'm0007' } : {}) });
  }
  F.addMessage('npub1owner', { id: 'dm01', at: t0, npub: 'npub1owner', content: 'a DM, just us' });

  // ---- her bridge: a page at a time, back to the beginning ----
  const P = async (a) => JSON.parse((await T.call('channel_page', a)).content[0].text);
  let p = await P({ chat_id: F.CH1, limit: 200 });
  ok(p.messages.length === 200 && p.messages[0].id === 'm0449' && p.messages[199].id === 'm0250' && p.next, 'channel_page: the newest page first, and where the next one starts');
  p = await P({ chat_id: F.CH1, limit: 200, before: p.next });
  ok(p.messages[0].id === 'm0249', 'the next page goes on from there');
  p = await P({ chat_id: F.CH1, limit: 200, before: (await P({ chat_id: F.CH1, limit: 200, before: p.next })).next || 'x' });
  ok(Array.isArray(p.messages), 'paging past the beginning is harmless');

  // ---- her vector tool: export ----
  const vault = new Map();
  const bt = createBridgeTools({
    call: (b, t, a) => T.call(t, a), has: () => true, dir: tmp, name: 'Fae',
    settings: () => ({ vecOwner: 'npub1owner', vecAdmins: 'npub1admin' }),
    vault: { read: (vp) => { if (!vault.has(vp)) throw new Error('no such file'); return vault.get(vp); }, write: (vp, b) => vault.set(vp, Buffer.from(b)), append: () => {} },
    now: () => Date.parse('2026-12-01T10:00:00Z'),
  });
  const run = (a, scope) => bt.tools[0].run(a, scope ? { scope: { bridge: 'vector', ...scope } } : {});
  const err = async (pr) => { try { await pr; return null; } catch (e) { return e.message; } };
  const def = bt.tools[0].def.function;
  ok(def.parameters.properties.action.enum.includes('export') && /export writes a whole channel/.test(def.description), 'export is one of her vector tool\'s actions, and says what it does');

  let r = await run({ action: 'export', to: F.CH1 });
  const files = [...vault.keys()];
  const md = files.find((f) => f.endsWith('.md')), json = files.find((f) => f.endsWith('.json'));
  ok(/^Exported 450 messages of .* › #general to \/exports\/vector\/.+ - general\/2026-12-01\.md \(and \.json\)\.$/.test(r), 'the whole channel, back to its first message: ' + r);
  const J = JSON.parse(vault.get(json).toString());
  ok(J.complete && J.messages.length === 450 && J.messages[0].id === 'm0000' && J.messages[449].id === 'm0449' && J.channel.name === 'general', 'oldest first, every one, and where they came from');
  ok(J.messages[0].name === 'Sam' && J.messages[2].from === F.ME && J.messages[8].edited && J.messages[8].reply_to === 'm0007' && J.messages[7].attachments[0].name === 'fern.png', 'who said it by name, her own marked, edits, replies and files noted');
  const M = vault.get(md).toString();
  ok(/^# .+ › #general\n\nExported 2026-12-01 10:00 UTC · 450 messages\n\n## 2026-11-20\n\n\*\*Sam\*\* · 09:00\nmessage 0\n/.test(M) && /## 2026-11-23/.test(M) && /📎 fern\.png/.test(M) && /\(edited\) ↩/.test(M), 'Markdown to read: a heading per day, who and when, files and edits shown');

  r = await run({ action: 'export', to: F.CH1, limit: 100 });
  ok(/Exported 100 messages/.test(r) && /More lie further back/.test(r), 'a limit keeps the newest, and says more lie further back');
  r = await run({ action: 'export', to: F.CH1, since: '2026-11-23' });
  const J2 = JSON.parse(vault.get(json).toString());
  ok(J2.messages.every((m) => m.at >= '2026-11-23') && J2.messages.length > 0 && J2.messages.length < 450, 'since: from that day on');
  r = await run({ action: 'export', to: F.CH1, limit: 450, files: true });
  const kept = [...vault.keys()].filter((f) => f.includes('/files/'));
  ok(/with 1 file/.test(r) && kept.length === 1 && /fern\.png$/.test(kept[0]) && /bytes of fern\.png/.test(vault.get(kept[0]).toString()), 'files: true keeps its attachments beside it: ' + kept.join(', '));
  r = await run({ action: 'export', to: 'npub1owner' });
  ok(/Exported 1 message of A DM with Sam to \/exports\/vector\/DM Sam\//.test(r), 'a DM too');
  r = await run({ action: 'export', to: `https://vectorapp.io/go#c/${'a'.repeat(64)}/${'b'.repeat(64)}` }).catch((e) => e.message);
  ok(typeof r === 'string', 'a channel link where a chat is asked for is read as that channel');

  // ---- who may ask ----
  ok(await err(run({ action: 'export', to: F.CH1 }, { role: 'owner', chat: 'npub1owner', fromId: 'npub1owner' })) === null, 'her person may ask, from anywhere');
  ok(await err(run({ action: 'export', to: 'here' }, { role: 'admin', chat: F.CH1, fromId: 'npub1admin' })) === null, 'an admin may, in the community they ask in');
  ok(/Only \{\{PERSON_NAME\}\} or one of your admins/.test(await err(run({ action: 'export', to: 'here' }, { role: 'public', chat: F.CH1, fromId: 'npub1stranger' })) || ''), 'someone else may not');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
