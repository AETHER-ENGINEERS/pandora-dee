// The Harbor map (app/harbor_map.py, her hardening brief item 3): what her host tells her (host_info) shown as a small
// map: awake or napping, her model, bridges, what waits on each, paired devices, switches; never an address. With no
// host connected, the map says how to add one. Synthetic host answer only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

const html = await E(() => harborMapHtml({ app: 'pandora-dee-host', version: '3.1.0', resident: { id: 'home', name: 'Pandora Dee' }, awake: true, model: 'attached',
  switches: { loop: 'on', send: 'off: napping, model gone', heartbeat: 'on' }, waiting: '2 messages', bridges: ['vector', 'discord'], waitingBy: { vector: 2, discord: 1 }, devices: 3 }, 'home'));
const txt = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
ok(/Host Pandora Dee \(home, v3\.1\.0\)/.test(txt), 'the map names her host and version: ' + txt.slice(0, 80));
ok(/She is .*awake/.test(txt) && /Her model there/.test(txt), 'awake, and her model is there');
ok(/Bridges vector, discord/.test(txt) && /Waiting vector: 2 · discord: 1/.test(txt) && /Paired devices 3/.test(txt), 'bridges, what waits on each, and paired devices');
ok(/send \(napping, model gone\)/.test(txt) && /loop/.test(txt), 'switches, with why one is off');
ok(!/\d+\.\d+\.\d+\.\d+|https?:/.test(txt.replace('v3.1.0', '')), 'no address anywhere on the map');

const napping = await E(() => harborMapHtml({ awake: false, model: 'gone (usage-limit)', switches: {}, bridges: [], waitingBy: {}, devices: 1 }, 'home').replace(/<[^>]+>/g, ' '));
ok(/napping/.test(napping) && /none running/.test(napping) && /Waiting\s+nothing/.test(napping), 'napping, no bridges, nothing waiting');

// with no host connected: the map opens and says how to add one; no anchor chip
await E(() => openHarborMap());
ok(await E(() => /No home host is connected/.test(document.querySelector('#harborMap').textContent) && !document.querySelector('#chipHarbor')), 'with no host connected, the map says how to add one, and no anchor chip shows');
await E(() => document.querySelector('#harborMap [data-close]').click());
ok(await E(() => !document.querySelector('#harborMap')), 'Close closes it');
await page.keyboard.press('Alt+Shift+H');
ok(await E(() => !!document.querySelector('#harborMap')), 'Alt+Shift+H opens it');

await done();
