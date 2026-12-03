// Playing a Vector Mini App the way a person does (vector xdc_play, app/modules/xdc.js): the app from the message is
// installed and opened in her Atelier, linked to the session; she reads its screen and clicks and types by label or
// number; what the app sends goes to the other players (xdc_send), and their frames come into the app through her
// bridge's polling instead of becoming turns; leaving ends the link. A made-up app and a stand-in bridge only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

// a tiny game: a button that announces the start over the realtime channel, a name box, and what the others said
const APP = `<!doctype html><title>Trial Game</title><body><h1>The Trial</h1><p id="st">Waiting to begin.</p>
<input id="nm" placeholder="Your name"><button id="go">Begin the trial</button><ul id="log"></ul>
<script>
const ch = window.webxdc.joinRealtimeChannel();
ch.setListener((d) => { const li = document.createElement('li'); li.textContent = 'peer said: ' + new TextDecoder().decode(d); document.getElementById('log').appendChild(li); });
document.getElementById('go').addEventListener('click', () => { const n = document.getElementById('nm').value || 'someone'; ch.send(new TextEncoder().encode('k:host start ' + n)); document.getElementById('st').textContent = 'The trial has begun for ' + n + '.'; });
</script></body>`;

await E((html) => {
  const enc = new TextEncoder();
  const zip = zipStore({ 'index.html': enc.encode(html), 'manifest.toml': enc.encode('name = "Trial Game"\n') });
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  window.__xdcB64 = b64(zip instanceof Uint8Array ? zip : new Uint8Array(zip));
  window.__sent = []; window.__frames = [];
  S.vecOn = true; VEC.connected = true;
  VEC.client = { request: async (m, p) => {
    const t = (x) => ({ content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x) }] });
    switch (p.name) {
      case 'xdc_join': return t({ topic: 'topic-1', chat_id: 'chan-1', self_addr: 'me@vector' });
      case 'download_attachment': return t({ name: 'trial.xdc', extension: 'xdc', size: 100, base64: window.__xdcB64 });
      case 'xdc_send': window.__sent.push(p.arguments.text); return t('sent');
      case 'xdc_read': return t(window.__frames.splice(0));
      case 'get_new_messages': return t('[]'); case 'get_new_events': return t('[]');
      case 'list_communities': return t([{ community_id: 'comm-1', name: 'Test', channels: [{ channel_id: 'chan-1', name: 'games' }] }]);
      default: return t('ok ' + p.name);
    }
  } };
}, APP);
const vt = (a) => E(async (x) => { window.cur.vec = { chat_id: 'chan-1', is_group: true }; delete window.cur.vecScope; try { return String(await vectorTool(x)); } catch (e) { return 'ERR ' + e.message; } }, a);

let r = await vt({ action: 'xdc_play', message_id: 'msg-1' });
ok(/Playing Trial Game in your Atelier/.test(r) && /Waiting to begin/.test(r) && /button "Begin the trial"/.test(r), 'xdc_play installs the app from the message, opens it, and shows her its screen: ' + r.slice(0, 160));
ok(await E(() => !!document.querySelector('#xdcOverlay') && XDC.link && XDC.link.topic === 'topic-1'), 'the app is open in her Atelier, linked to the session');

r = await vt({ action: 'xdc_type', target: 'Your name', text: 'Fae' });
ok(/typed into "Your name"/.test(r) && /input "Your name" = "Fae"/.test(r), 'xdc_type: types into a box by its label, which keeps its name (what was typed shows beside it)');
r = await vt({ action: 'xdc_click', target: 'Begin the trial' });
ok(/clicked "Begin the trial"/.test(r) && /The trial has begun for Fae/.test(r), 'xdc_click: clicks a button by its label, and she sees the screen after');
ok((await E(() => window.__sent)).includes('k:host start Fae'), 'what the app sent went to the other players through xdc_send (from a real click in the app)');

// another player's frame, through her bridge's polling: into the app, not into a turn
await E(() => { window.__frames.push({ type: 'data', from: 'npub1otherplayer', text: 'k:peer joined' }); VEC.polling = false; VEC.q.length = 0; });
await E(() => vecPoll());
await page.waitForTimeout(400);
r = await vt({ action: 'xdc_screen' });
ok(/peer said: k:peer joined/.test(r), 'another player\'s frame reached the app');
ok(await E(() => !VEC.q.some((it) => it.kind === 'xdc')), 'and did not become a turn for her');

// by number too
const n = /\[(\d+)\] button "Begin the trial"/.exec(r)?.[1];
r = await vt({ action: 'xdc_click', n: Number(n) });
ok(/clicked "Begin the trial"/.test(r), 'xdc_click by number works too');

// playing the same message again reuses the install
const apps = await E(() => XDC.apps.filter((x) => x.origin === 'vector:msg-1').length);
await vt({ action: 'xdc_play', message_id: 'msg-1' });
ok(apps === 1 && await E(() => XDC.apps.filter((x) => x.origin === 'vector:msg-1').length === 1), 'the same shared app is installed once');

// leaving ends the link
await vt({ action: 'xdc_leave', topic: 'topic-1' });
ok(await E(() => XDC.link === null), 'xdc_leave ends the link');

await done();
