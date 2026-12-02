// Her Atelier's web requests, made by her host (her brief "web requests through the host", 2026-12-02).
//
// A browser page can only read sites that allow it (CORS), can't reach most of the house's own network, and can't see
// past a site that blocks cross-origin requests. Her host is a Node program, so none of that applies: her Atelier hands
// it a request (web_fetch, http_request, web_search's backends) and gets back the real status, headers and bytes, which
// it reads as if it had fetched them itself (app/via_host.py).
//
// In someone else's chat (outside_only) the host reads only the open internet, as her own host tools do there
// (host/outside_only.cjs): a link from a stranger can't look around the house. In her own chats the house is hers.
// Secrets her Atelier fills into a request ({{NAME}}) stay its business: the host only carries the request.

'use strict';
const { fetchOutside } = require('./outside_only.cjs');

const MAX_BYTES = 25 * 1048576;

const tool = {
  name: 'host_fetch',
  description: "Your host makes a web request for your Atelier, which a browser often can't (CORS, the house's own network, sites that block pages). Your web_fetch, http_request and web_search use it by themselves when your host is connected; call it yourself only for something they can't do. Returns { status, url, headers, base64, truncated }.",
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'http:// or https://' },
      method: { type: 'string', description: 'GET (default), POST, PUT, PATCH, DELETE, HEAD or OPTIONS' },
      headers: { type: 'object', description: 'request headers' },
      body: { type: 'string', description: 'request body (POST, PUT, PATCH)' },
      redirect: { type: 'string', enum: ['follow', 'manual'], description: 'follow redirects (default) or hand them back' },
      outside_only: { type: 'boolean', description: 'only the open internet (set for links in someone else\'s chat)' },
      timeout: { type: 'number', description: 'seconds, up to 120 (default 60)' },
    },
    required: ['url'],
  },
};

/** One request, made here. → { status, statusText, url, headers, base64, truncated } */
async function hostFetch(a = {}, { fetch: fetchFn = globalThis.fetch } = {}) {
  let u; try { u = new URL(String(a.url || '')); } catch { throw new Error('That is not an address.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Only http and https.');
  const method = String(a.method || 'GET').toUpperCase();
  if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method)) throw new Error(`unsupported method ${method}`);
  const headers = {}; for (const [k, v] of Object.entries(a.headers && typeof a.headers === 'object' ? a.headers : {})) headers[String(k)] = String(v);
  const body = a.body == null || a.body === '' || method === 'GET' || method === 'HEAD' ? undefined : String(a.body);
  const ms = Math.min(Math.max(1, Number(a.timeout) || 60), 120) * 1000;
  const init = { method, headers, body, signal: AbortSignal.timeout(ms) };
  const r = a.outside_only ? await fetchOutside(fetchFn, u.href, init) : await fetchFn(u.href, { ...init, redirect: a.redirect === 'manual' ? 'manual' : 'follow' });
  const buf = Buffer.from(method === 'HEAD' ? new ArrayBuffer(0) : await r.arrayBuffer());
  const out = {};
  if (r.headers && typeof r.headers.forEach === 'function') r.headers.forEach((v, k) => { out[k] = v; });
  return { status: r.status, statusText: r.statusText || '', url: r.url || u.href, headers: out, base64: buf.subarray(0, MAX_BYTES).toString('base64'), truncated: buf.length > MAX_BYTES };
}

module.exports = { hostFetch, tool };
