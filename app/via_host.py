# Her web requests go through her host when it's connected (her brief "web requests through the host", 2026-12-02).
# A browser page can't read most sites (CORS), can't reach most of the house's own network and can't open raw sockets;
# her host can. When a connected tool server offers host_fetch (her home host's /mcp), web_fetch, web_search's backends
# and http_request hand it the request and read its answer as if they had fetched it themselves. With no host, or with
# S.webViaHost = false, they fetch in the browser as before. In someone else's chat the host reads only the open
# internet (outside_only). Run last by build.py.

VIA_HOST = r"""/* ---------- her web requests through her host (app/via_host.py) ---------- */
function hostFetchServer() {
  if (S.webViaHost === false || typeof MCP === 'undefined') return null;
  for (const srv of MCP.servers.values()) if (srv.state === 'connected' && (srv.tools || []).some(t => t.name === 'host_fetch')) return srv;
  return null;
}
async function hostOrFetch(url, init = {}) {
  const srv = hostFetchServer();
  return srv ? hostFetchVia(srv, url, init) : fetch(url, init);
}
async function hostFetchVia(srv, url, init = {}) {
  const others = !!((typeof vecScope === 'function' && vecScope()) || (typeof dcScope === 'function' && dcScope()));
  const h = init.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : { ...(init.headers || {}) };
  const body = init.body == null ? undefined : String(init.body);
  const r = await srv.client.request('tools/call', { name: 'host_fetch', arguments: { url: String(url), method: init.method || 'GET', headers: h, ...(body !== undefined ? { body } : {}), redirect: init.redirect === 'manual' ? 'manual' : 'follow', outside_only: others, ...(init.timeoutMs ? { timeout: Math.ceil(init.timeoutMs / 1000) } : {}) } }, { timeoutMs: (init.timeoutMs || 120000) + 10000 });
  const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  if (r?.isError) throw new Error(text || 'your host could not fetch that');
  const j = JSON.parse(text);
  const bytes = Uint8Array.from(atob(j.base64 || ''), c => c.charCodeAt(0));
  const empty = j.status === 204 || j.status === 205 || j.status === 304 || (init.method || 'GET').toUpperCase() === 'HEAD';
  const res = new Response(empty ? null : bytes, { status: j.status, statusText: j.statusText || '', headers: j.headers || {} });
  Object.defineProperty(res, 'url', { value: j.url || String(url) });
  return res;
}
Object.assign(window, { hostOrFetch, hostFetchServer, hostFetchVia }); // (for tests: tests/via_host_test.mjs)
"""

rep("async function httpRequest(args) {", VIA_HOST + "async function httpRequest(args) {")
rep("try { r = await fetch(url, { method, headers, body, signal: ctrl.signal,", "try { r = await hostOrFetch(url, { method, headers, body, signal: ctrl.signal, timeoutMs: timeout,")   # her own timeout, kept through the host too

# web_fetch and web_search: every fetch inside them goes the same way
def via_host_in(fn_start):
    global s
    i = s.find(fn_start)
    if i < 0: sys.exit(f'MISSING: {fn_start!r}')
    ends = [k for k in (s.find('\nasync function ', i + 10), s.find('\nfunction ', i + 10)) if k > 0]
    j = min(ends)
    body = s[i:j]
    if 'await fetch(' not in body: sys.exit(f'NO FETCH IN: {fn_start!r}')
    s = s[:i] + body.replace('await fetch(', 'await hostOrFetch(') + s[j:]

via_host_in('async function webFetch(')
via_host_in('async function webSearch(')
