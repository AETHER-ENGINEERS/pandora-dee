// Pages that need JavaScript, read rendered in her host's browser (host/host_fetch.cjs renderPage, app/render_pages.py).
// The host opens, waits, reads; only while its browser is on; for someone else's chat, the open internet only. Both
// sides tell an empty app shell from a page. With no host, her web_fetch gives back what it got. A stand-in browser and
// synthetic pages only.
import path from 'node:path';
import { createRequire } from 'node:module';
import { start } from './_harness.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const { renderPage, looksLikeShell } = require(path.join(ROOT, 'host', 'host_fetch.cjs'));
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

// ---- the host: open, wait, read; refused while its browser is off; open internet only for others' chats ----
const calls = [];
const browser = { tool: async (a) => { calls.push(a); return a.action === 'read' ? 'url: https://gitworkshop.dev/repo\ntitle: Repo\nREADME: real rendered words' : 'ok'; } };
const r = await renderPage({ url: 'https://gitworkshop.dev/repo' }, { browser, on: () => true });
ok(r.rendered && r.status === 200 && /real rendered words/.test(Buffer.from(r.base64, 'base64').toString()) && calls.map((c) => c.action).join() === 'open,wait,read', 'the host opens the page in its browser, waits, and reads it rendered');
let off = ''; try { await renderPage({ url: 'https://gitworkshop.dev/repo' }, { browser, on: () => false }); } catch (e) { off = e.message; }
ok(/browser is off/.test(off) && /Harbor/.test(off), "with the host's browser off, it says so (and where to turn it on)");
calls.length = 0; let home = ''; try { await renderPage({ url: 'http://192.168.1.10/admin', outside_only: true }, { browser, on: () => true }); } catch (e) { home = e.message; }
ok(/home network|open internet/.test(home) && calls.length === 0, "for someone else's chat, a home address is refused before the browser opens anything");

// ---- telling a shell from a page ----
ok(looksLikeShell('') && looksLikeShell('<div id="app"></div> Loading...') && looksLikeShell('Please enable JavaScript to use this app.') && !looksLikeShell('words '.repeat(200)), 'the host tells an empty shell (or a page asking for JavaScript) from a real page');
const pg = await E(() => [pageLooksEmpty('Title: x\nURL Source: https://a\nMarkdown Content:\nLoading…'), pageLooksEmpty('Title: x\nMarkdown Content:\n' + 'real text '.repeat(80))]);
ok(pg[0] === true && pg[1] === false, 'so does her Atelier, ignoring the reader\'s own header lines');

// ---- with no host, her web_fetch gives back what it got ----
await page.route('https://r.jina.ai/**', (rt) => rt.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'text/plain', body: 'Title: Repo\nMarkdown Content:\nLoading…' }));
const got = await E(() => webFetchRendered('https://gitworkshop.dev/repo'));
ok(/Loading/.test(got) && !/rendered in your host/.test(got), 'with no host connected, she keeps what the page gave (nothing breaks)');

await done();
