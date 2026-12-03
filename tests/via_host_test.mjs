// Her web requests through her host (host/host_fetch.cjs, app/via_host.py). The host makes the request a browser can't
// (a tiny local server stands in for a site), refuses home addresses for someone else's chat, and its answer reads in
// her Atelier as an ordinary fetch response. With no host connected, the Atelier fetches as before. Synthetic only.
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { start } from './_harness.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const { hostFetch } = require(path.join(ROOT, 'host', 'host_fetch.cjs'));
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

// ---- the host side, against a tiny server (no CORS headers at all: a browser couldn't read it) ----
const srv = http.createServer((req, res) => {
  if (req.url === '/hop') { res.writeHead(302, { Location: '/page' }); return res.end(); }
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => { res.writeHead(200, { 'Content-Type': 'text/plain', 'X-Seen-Method': req.method }); res.end(req.method === 'POST' ? 'got ' + body : 'gig listings for the north'); });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
try {
  const a = await hostFetch({ url: base + '/page' });
  ok(a.status === 200 && Buffer.from(a.base64, 'base64').toString() === 'gig listings for the north' && a.headers['content-type'] === 'text/plain', 'the host reads a page with no CORS headers (a browser could not)');
  const b = await hostFetch({ url: base + '/hop' });
  ok(b.status === 200 && /\/page$/.test(b.url), 'redirects are followed, and the final address comes back');
  const c = await hostFetch({ url: base + '/form', method: 'POST', body: 'name=fae', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  ok(Buffer.from(c.base64, 'base64').toString() === 'got name=fae' && c.headers['x-seen-method'] === 'POST', 'a POST with a body goes as sent');
  let refused = false; try { await hostFetch({ url: base + '/page', outside_only: true }); } catch (e) { refused = /home network|open internet/.test(e.message); }
  ok(refused, "for someone else's chat, a home address is refused (open internet only)");
  let bad = false; try { await hostFetch({ url: 'file:///etc/passwd' }); } catch { bad = true; }
  ok(bad, 'only http and https');
} finally { srv.close(); }

// ---- the Atelier side: the host's answer reads as an ordinary fetch response ----
const asRes = await E(async () => {
  const fake = { client: { request: async (m, p) => ({ content: [{ type: 'text', text: JSON.stringify({ status: 201, statusText: 'Created', url: 'https://example.org/final', headers: { 'content-type': 'application/json' }, base64: btoa('{"ok":true}') }) }], _sent: p }) } };
  let sent = null; fake.client.request = ((orig) => async (m, p) => { sent = p; return orig(m, p); })(fake.client.request);
  const r = await hostFetchVia(fake, 'https://example.org/start', { method: 'POST', headers: { 'X-A': '1' }, body: 'x=1' });
  return { status: r.status, url: r.url, ct: r.headers.get('content-type'), json: await r.json(), sent: sent && sent.arguments };
});
ok(asRes.status === 201 && asRes.url === 'https://example.org/final' && asRes.ct === 'application/json' && asRes.json.ok === true, 'the host\'s answer becomes a normal response: status, final address, headers, body');
ok(asRes.sent && asRes.sent.name === undefined && asRes.sent.url === 'https://example.org/start' && asRes.sent.method === 'POST' && asRes.sent.body === 'x=1' && asRes.sent.headers['X-A'] === '1' && asRes.sent.outside_only === false, 'the request goes to the host as she made it: ' + JSON.stringify(asRes.sent));
const errored = await E(async () => { try { await hostFetchVia({ client: { request: async () => ({ isError: true, content: [{ type: 'text', text: 'Not fetched: timeout' }] }) } }, 'https://example.org'); return false; } catch (e) { return /timeout/.test(e.message); } });
ok(errored, "the host's refusal or failure comes back as an error she can read");
ok(await E(() => hostFetchServer() === null), 'with no host connected, nothing routes: the browser fetches as before');
const timed = await E(async () => {
  let sent = null, opts = null;
  const fake = { client: { request: async (m, p, o) => { sent = p.arguments; opts = o; return { content: [{ type: 'text', text: JSON.stringify({ status: 200, headers: {}, base64: '' }) }] }; } } };
  await hostFetchVia(fake, 'https://example.org', { timeoutMs: 30000 });
  return { timeout: sent.timeout, wait: opts.timeoutMs };
});
ok(timed.timeout === 30 && timed.wait === 40000, 'her own http_request timeout goes to the host too: ' + JSON.stringify(timed));

await done();
