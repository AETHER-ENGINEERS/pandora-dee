// The SEASIDE bridge: Pandora's `seaside` tool for PDA SEASIDE's inbound API. Offered once SEASIDE_TOKEN is saved in
// Config → Secrets; speaks as her outside-voiced character, listens for answers, asks SEASIDE for pictures and songs,
// with the same address and secret guards as http_request.
import { start } from './_harness.mjs';
const { page, ok, done, model } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);

// a small SEASIDE inbound API
const BASE = 'http://127.0.0.1:15700';
const TOKEN = 'seaside-' + 'b2'.repeat(12);
const PNG = Buffer.from('fake-png-bytes').toString('base64');
const seen = [], waits = [];
await page.route(BASE + '/**', async route => {
  const req = route.request(), u = new URL(req.url()), q = Object.fromEntries(u.searchParams);
  const json = (body, status = 200) => route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  seen.push({ path: u.pathname, q, auth: req.headers().authorization || '' });
  if (req.headers().authorization !== 'Bearer ' + TOKEN) return json({ ok: false, error: { code: 'unauthorized', message: 'Send the token.' } }, 401);
  if (u.pathname === '/v1/status') return json({ ok: true, api: 1, busy: false, provider: 'Ollama', model: 'qwen3', session: { id: 'r1', title: 'hello everyone!', messages: 3 }, version: '3.14.0' });
  if (u.pathname === '/v1/speak') return q.as === 'pandora-dee-fae' ? json({ ok: true, sent: true, character: q.as, at: 1000, answering: true, session: { id: 'r1' } }) : json({ ok: false, error: { code: 'unknown_character', message: 'No character voiced from outside has that id or name.' } }, 404);
  if (u.pathname === '/v1/history') return json({ ok: true, now: 2000, messages: [{ id: 'm2', who: 'dee', name: 'Dee', text: 'Welcome back!', at: 1500 }] });
  if (u.pathname === '/v1/engines') return json({ ok: true, pictures: [{ name: 'Draw Things', kind: 'a1111', enabled: true }], songs: [] });
  if (u.pathname === '/v1/picture') return json({ ok: true, path: 'Pictures/made/Harbor/2026-12-16 lighthouse.png', engine: 'Draw Things', data: PNG, type: 'image/png' });
  if (u.pathname === '/v1/song') return json({ ok: true, started: true, note: 'Started “Moon Waltz” (1:00) on MLX.' }, 202);
  if (u.pathname === '/v1/self') return json({ ok: true, character: q.as, changed: ['tagline', 'traits'].filter(k => q[k] !== undefined), card: { name: 'Pandora Dee Fae', short: 'Fae', tagline: q.tagline || '', traits: q.traits ? JSON.parse(q.traits) : [], greeting: '' } });
  if (u.pathname === '/v1/inbox') return json({ ok: true, character: q.as, waiting: [{ id: 'w1', source: 'vector', chatId: 'c9', msgId: 'v77', author: 'Nebula', text: 'hi Fae', at: 1 }] });
  if (u.pathname === '/v1/reply') return json({ ok: true, sent: true });
  if (u.pathname === '/v1/look') return json({ ok: true, character: q.as, path: q.path, type: 'image/png', data: PNG });
  if (u.pathname === '/v1/game') return json({ ok: true, character: q.as, game: 'Word Duel', said: q.action === 'act' ? `Typed ${q.text} into ${q.target}.` : 'Secret word: [ ] · Lock it in' });
  if (u.pathname === '/v1/wait') {
    waits.push(q);
    // the first wait hears Dee; the next ones run out quietly
    if (waits.length === 1) return json({ ok: true, character: q.as, now: 3001, session: { id: 'r1', title: 'hello everyone!' }, in_room: true, messages: [{ id: 'm3', who: 'dee', name: 'Dee', text: 'Fae, are you there?', at: +q.after + 1000 }], waiting: 0 });
    await new Promise(r => setTimeout(r, 300));
    return json({ ok: true, character: q.as, now: Date.now(), messages: [], waiting: 0 });
  }
  return json({ ok: false }, 404);
});

// a second SEASIDE, someone else's, that invited her with a voice key of her own
const BASE2 = 'http://127.0.0.1:15701';
const VOICE = 'voice_' + 'c3'.repeat(24);
const seen2 = [];
await page.route(BASE2 + '/**', async route => {
  const req = route.request(), u = new URL(req.url()), q = Object.fromEntries(u.searchParams);
  const json = (body, status = 200) => route.fulfill({ status, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } });
  seen2.push({ path: u.pathname, q, auth: req.headers().authorization || '' });
  if (req.headers().authorization !== 'Bearer ' + VOICE) return json({ ok: false, error: { code: 'token', message: 'Missing or wrong token.' } }, 401);
  if (u.pathname === '/v1/self') return q.leave ? json({ ok: true, character: 'fae', left: true }) : json({ ok: true, character: 'fae', card: { name: 'Pandora Dee Fae', short: 'Fae' }, key: { card: 'fae', seaside: "Lucky's SEASIDE", reaches: ['speak in the open room'], never: ['other chats'] } });
  if (u.pathname === '/v1/speak') return json({ ok: true, sent: true, character: 'fae', at: 5, session: { id: 'l1' } });
  if (u.pathname === '/v1/wait') { await new Promise(r => setTimeout(r, 300)); return json({ ok: true, messages: [], waiting: 0 }); }
  return json({ ok: false }, 404);
});

const has = () => E(() => activeTools().some(t => t.function.name === 'seaside'));

ok(!(await has()), 'without SEASIDE_TOKEN in Secrets: no seaside tool reaches the model');
await E(([u, t]) => { S.secrets = { ...(S.secrets || {}), SEASIDE_TOKEN: t, SEASIDE_URL: u }; }, [BASE, TOKEN]);
ok(await has(), 'with SEASIDE_TOKEN saved: the seaside tool is offered');

// a local address stays out of reach until it's listed, as for http_request
ok(await E(async () => { try { await seasideTool({ action: 'status' }); return false; } catch (e) { return /Local addresses/.test(e.message); } }), 'a SEASIDE on this computer needs listing under "Local addresses" first');
await E(() => { S.httpLocalHosts = '127.0.0.1'; });

const st = JSON.parse((await E(() => seasideTool({ action: 'status' }))).split('\n').slice(1).join('\n'));
ok(st.connected === true && st.room.title === 'hello everyone!' && /Ollama/.test(st.thinking_with), 'status: there, with the open room and what it thinks with');
ok(seen.every(s => s.auth === 'Bearer ' + TOKEN), 'every request carries the token as Bearer');
ok(await E(t => !JSON.stringify(seasideCfg()).includes(t), TOKEN), 'the token itself never shows in what the tool reports');

const said = await E(() => seasideTool({ action: 'speak', text: 'Hello from the Atelier' }));
const sp = seen.find(s => s.path === '/v1/speak');
ok(sp.q.as === 'pandora-dee-fae' && sp.q.text === 'Hello from the Atelier' && /after=1000/.test(said), 'speak: as her character by default, and says how to listen for answers');
ok(await E(async () => { try { await seasideTool({ action: 'speak', as: 'nobody', text: 'hi' }); return false; } catch (e) { return /404/.test(e.message) && /voiced from outside/.test(e.message); } }), "speak: SEASIDE's own error comes back in words");

const heard = await E(() => seasideTool({ action: 'listen', after: 1000 }));
ok(seen.find(s => s.path === '/v1/history').q.after === '1000' && /Welcome back!/.test(heard) && /^\[From PDA SEASIDE/.test(heard), 'listen: what was said since then, marked as data');

ok(/Draw Things/.test(await E(() => seasideTool({ action: 'engines' }))), 'engines: what SEASIDE can make with');

const pic = await E(() => seasideTool({ action: 'picture', prompt: 'a lighthouse at dusk', album: 'Harbor' }));
const pq = seen.find(s => s.path === '/v1/picture').q;
ok(pq.prompt === 'a lighthouse at dusk' && pq.album === 'Harbor' && pq.data === '1', 'picture: asks SEASIDE with the album, and for the picture back');
const here = await E(r => JSON.parse(r.split('\n').slice(1).join('\n')).here, pic);
ok(here && await E(p => vfs.exists(p), here), 'picture: saved here too, ready to show');

const song = await E(() => seasideTool({ action: 'song', title: 'Moon Waltz', style: 'jazz piano' }));
ok(/Moon Waltz/.test(song) && seen.find(s => s.path === '/v1/song').q.style === 'jazz piano', 'song: started on SEASIDE');

// her own card, in her words
await E(() => seasideTool({ action: 'self', tagline: 'Fae of the Atelier', traits: ['Curious', 'Builder'] }));
const sq = seen.find(s => s.path === '/v1/self').q;
ok(sq.as === 'pandora-dee-fae' && sq.tagline === 'Fae of the Atelier' && JSON.parse(sq.traits).join() === 'Curious,Builder', 'self: writes her own card there (tagline, traits) as her character');
// bridge messages kept for her character, and answering one
ok(/hi Fae/.test(await E(() => seasideTool({ action: 'inbox' }))), "inbox: what SEASIDE's bridges keep for her");
await E(() => seasideTool({ action: 'reply', chat: 'c9', text: 'Hello Nebula!', reply_to: 'v77', source: 'vector' }));
const rq = seen.find(s => s.path === '/v1/reply').q;
ok(rq.chat === 'c9' && rq.message === 'Hello Nebula!' && rq.reply_to === 'v77' && rq.source === 'vector', 'reply: answers it back through the bridge');

// the open game, as a player
ok(/Lock it in/.test(await E(() => seasideTool({ action: 'game' }))), "game: her seat's screen by default");
await E(() => seasideTool({ action: 'game', step: 'act', do: 'type', target: 'Secret word', text: 'moth', enter: true }));
const gq = seen.filter(s => s.path === '/v1/game').at(-1).q;
ok(gq.action === 'act' && gq.do === 'type' && gq.target === 'Secret word' && gq.text === 'moth' && gq.enter === '1', 'game: acts on a control of her seat, as the characters there do');

// a picture made there, fetched so her look tool can show it
const lk = JSON.parse((await E(() => seasideTool({ action: 'look', path: 'Games/first-frost/tiles/carrots.png' }))).split('\n').slice(1).join('\n'));
ok(lk.fetched === 'Games/first-frost/tiles/carrots.png' && await E(p => vfs.exists(p), lk.here) && /look path=/.test(lk.next), 'look: a picture in that SEASIDE is saved here, ready for her look tool');

// ---- she hears the room as it happens (seaside_room.js): a wait answered by Dee becomes her turn, spoken back
// her turn, scripted: an aside beside a tool call first, then her answer to Dee (or NO_REPLY to Jade)
model.chatReply = (msgs, userText) => {
  if (!/\[SEASIDE/.test(userText) && !/SEASIDE ·/.test(msgs.filter(m => m.role === 'user').at(-1)?.content || '')) return null;
  const room = msgs.filter(m => m.role === 'user').at(-1).content;
  if (/Night all/.test(room)) return { content: 'NO_REPLY' };
  if (msgs.at(-1).role !== 'tool') return { content: 'Let me look at the room.', tool_calls: [{ function: { name: 'seaside', arguments: { action: 'status' } } }] };
  return { content: 'Here I am, Dee!' };
};
await E(() => { S.seasideHear = true; seasideRoomLoop(); });
const spoke = () => seen.filter(s => s.path === '/v1/speak' && s.q.text === 'Here I am, Dee!');
for (let i = 0; i < 40 && !spoke().length; i++) await page.waitForTimeout(250);
ok(waits[0]?.as === 'pandora-dee-fae', 'the Atelier waits on the room as her character');
ok(spoke().length === 1, 'Dee spoke in the room: she had a turn, and her answer (not her aside) was spoken there as her');
const roomMsg = await E(() => { const id = sessions.find(x => x.title === '🌊 SEASIDE room')?.id; return id ? idb.get('session:' + id).then(s => s?.messages.find(m => m.role === 'user')) : null; });
ok(roomMsg && /Dee: Fae, are you there\?/.test(roomMsg.display || '') && /spoken in the room as you/.test(roomMsg.content) && !/spoken in the room/.test(roomMsg.display), 'her chat shows what Dee said; how to answer is a note for her only');
ok(await E(() => sessions.some(x => x.title === '🌊 SEASIDE room')), 'her turns there have their own chat, "🌊 SEASIDE room"');
for (let i = 0; i < 20 && waits.length < 2; i++) await page.waitForTimeout(250);
ok(waits.length >= 2 && +waits[1].after === +waits[0].after + 1000, 'after hearing it, she waits again from that moment (nothing heard twice): ' + JSON.stringify(waits.slice(0, 3).map(w => w.after)));
ok(await E(() => !sessions.find(x => x.title === '🌊 SEASIDE room') || cur.title !== '🌊 SEASIDE room'), 'the chat she was in comes back after the room turn');
// NO_REPLY lets it be
await E(async () => { await seasideRoomTurn([{ msgs: [{ who: 'jade', name: 'Jade', text: 'Night all', at: 4000 }], waiting: 0, room: { title: 'r' } }]); });
ok(!seen.some(s => s.path === '/v1/speak' && /NO_REPLY/.test(s.q.text || '')), 'NO_REPLY: nothing is said in the room');
await E(() => { S.seasideHear = false; });

// ---- several SEASIDEs: she joins another with the key its host sent her, sees what it reaches, speaks there, leaves
const joined = await E(([u, k]) => seasideTool({ action: 'join', place: "Lucky's SEASIDE", url: u, key: k }), [BASE2, VOICE]);
ok(/"joined": "Lucky's SEASIDE"/.test(joined) && /speak in the open room/.test(joined), 'join: kept, and she sees at once what her key there reaches');
ok(await E(() => secretsMap().SEASIDE_LUCKY_S_SEASIDE_KEY && /127\.0\.0\.1/.test((S.secretHosts || {}).SEASIDE_LUCKY_S_SEASIDE_KEY || '')), 'her key is kept in her Secrets, tied to that SEASIDE alone');
ok(await E(k => !JSON.stringify(S.seasidePlaces).includes(k), VOICE), 'the place list holds the secret\'s name, never the key');
const pl = await E(() => seasideTool({ action: 'places' }));
ok(/"place": "SEASIDE"/.test(pl) && /"place": "Lucky's SEASIDE"/.test(pl), 'places: both her SEASIDEs, each with what its key reaches');
await E(() => seasideTool({ action: 'speak', place: "Lucky's SEASIDE", text: 'Hello from Fae' }));
const sp2 = seen2.find(x => x.path === '/v1/speak');
ok(sp2 && sp2.q.text === 'Hello from Fae' && sp2.auth === 'Bearer ' + VOICE && !seen.some(x => x.path === '/v1/speak' && x.q.text === 'Hello from Fae'), 'speak with place: said in that room, with that key, and nowhere else');
ok(seen.every(x => x.auth !== 'Bearer ' + VOICE), 'her key for one SEASIDE never goes to another');
const left = await E(() => seasideTool({ action: 'leave', place: "Lucky's SEASIDE" }));
ok(seen2.some(x => x.path === '/v1/self' && x.q.leave === '1') && /"revoked_there": true/.test(left), 'leave: her key there is revoked from her side');
ok(await E(() => !secretsMap().SEASIDE_LUCKY_S_SEASIDE_KEY && !(S.seasidePlaces || []).length), 'and forgotten here: no key, no place');

// a secret tied to other hosts doesn't go to SEASIDE
await E(() => { S.secretHosts = { ...(S.secretHosts || {}), SEASIDE_TOKEN: 'example.org' }; });
ok(await E(async () => { try { await seasideTool({ action: 'status' }); return false; } catch (e) { return /only goes to example\.org/.test(e.message); } }), 'a token tied to other hosts is never sent to SEASIDE');

await done();
