# Pages that need JavaScript (app shells, like gitworkshop.dev), read rendered (2026-12-02). When her web_fetch gets
# back what looks like an empty shell (almost no text, or a page asking for JavaScript) and her host is connected, she
# asks her host to read it in its own browser, with its scripts (host_fetch render; host/host_fetch.cjs). That only works
# while the keeper has her host's browser on; otherwise she's told why and keeps what she got. In someone else's chat,
# the open internet only, as ever. Run last by build.py (after app/via_host.py).

RENDER = r"""
/* ---------- pages that need JavaScript, read rendered in her host's browser (app/render_pages.py) ---------- */
function pageLooksEmpty(text) {
  const t = String(text || '').replace(/^(Title|URL Source|Markdown Content|Published Time):.*$/gim, '').replace(/\s+/g, ' ').trim();
  return t.length < 400 || (t.length < 4000 && /enable javascript|requires javascript|you need to enable|javascript is (disabled|required)|<noscript|loading\s*(\.\.\.|…)/i.test(t));
}
const webFetchPlain = webFetch;
webFetch = async function (url) {
  const out = await webFetchPlain(url);
  const srv = typeof hostFetchServer === 'function' ? hostFetchServer() : null;
  if (!srv || !pageLooksEmpty(out)) return out;
  try {
    const others = !!((typeof vecScope === 'function' && vecScope()) || (typeof dcScope === 'function' && dcScope()));
    const r = await srv.client.request('tools/call', { name: 'host_fetch', arguments: { url: String(url), render: true, outside_only: others } }, { timeoutMs: 60000 });
    const text = (r?.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    if (r?.isError) return `${out}\n\n(This looks like a page that needs JavaScript. ${text.replace(/^Not fetched:\s*/, '')})`;
    const j = JSON.parse(text);
    return truncateHead(`(read rendered in your host's browser)\n${new TextDecoder().decode(Uint8Array.from(atob(j.base64 || ''), c => c.charCodeAt(0)))}`);
  } catch (e) { return out; }
};
Object.assign(window, { pageLooksEmpty, webFetchRendered: (u) => webFetch(u) }); // (for tests: tests/render_pages_test.mjs)
"""

i = s.find('async function webFetch(')
if i < 0: sys.exit('MISSING: async function webFetch(')
ends = [k for k in (s.find('\nasync function ', i + 10), s.find('\nfunction ', i + 10)) if k > 0]
j = min(ends)
s = s[:j] + '\n' + RENDER + s[j:]
