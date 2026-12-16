// The SEASIDE bridge: Pandora's `seaside` tool for PDA SEASIDE's inbound API. Offered once SEASIDE_TOKEN is saved in
// Config → Secrets; speaks as her outside-voiced character, listens for answers, asks SEASIDE for pictures and songs,
// with the same address and secret guards as http_request.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);

// a small SEASIDE inbound API
const BASE = 'http://127.0.0.1:15700';
const TOKEN = 'seaside-' + 'b2'.repeat(12);
const PNG = Buffer.from('fake-png-bytes').toString('base64');
const seen = [];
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

// a secret tied to other hosts doesn't go to SEASIDE
await E(() => { S.secretHosts = { ...(S.secretHosts || {}), SEASIDE_TOKEN: 'example.org' }; });
ok(await E(async () => { try { await seasideTool({ action: 'status' }); return false; } catch (e) { return /only goes to example\.org/.test(e.message); } }), 'a token tied to other hosts is never sent to SEASIDE');

await done();
