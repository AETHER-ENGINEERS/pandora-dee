/* ---------- the page side: helpers injected into the browser page for each step ---------- */
const bsHasTarget = s => !!(s.css || s.text || s.xpath);
const bsHost = u => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
const bsHostOk = (u, allow) => !allow || !allow.length || allow.some(h => { h = String(h).toLowerCase().replace(/^\*\./, ''); const x = bsHost(u); return x === h || x.endsWith('.' + h); });
const bsDesc = s => s.css ? `css ${s.css}` : s.xpath ? `xpath ${s.xpath}` : s.text ? `text "${s.text}"` : '';

/* ---------- the page side: helpers injected into the browser page for each step ---------- */
function bsPageHelpers() {
  const vis = e => { const r = e.getBoundingClientRect(), st = getComputedStyle(e); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
  const INTER = 'a,button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=menuitem],[onclick]';
  const norm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
  const label = e => norm(e.getAttribute('aria-label') || (e.tagName === 'INPUT' && /^(submit|button|reset)$/i.test(e.type) ? e.value : '') || e.innerText || e.textContent || e.getAttribute('placeholder') || e.getAttribute('title') || e.value);
  function find(t) {
    let list = [];
    if (t.css) { try { list = [...document.querySelectorAll(t.css)]; } catch (e) { throw new Error('bad css selector: ' + t.css); } }
    else if (t.xpath) { const r = document.evaluate(t.xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null); for (let i = 0; i < r.snapshotLength; i++) { const n = r.snapshotItem(i); if (n.nodeType === 1) list.push(n); } }
    else if (t.text) {
      const w = norm(t.text), all = [...document.querySelectorAll('body *')].slice(0, 6000);
      let hit = all.filter(e => e.matches(INTER) && label(e) === w);
      if (!hit.length) hit = all.filter(e => { const x = norm(e.innerText); return x === w; });
      if (!hit.length && !t.exact) hit = all.filter(e => label(e).includes(w) && ![...e.children].some(c => label(c).includes(w)));
      list = hit.map(e => (e.closest(INTER) || e));
      list = list.filter((e, i) => list.indexOf(e) === i);
    }
    if (!t.hidden) list = list.filter(vis);
    return list;
  }
  function pick(t) { const l = find(t); if (t.unique && l.length > 1) throw new Error(`${l.length} elements match, expected exactly one`); return l[+t.nth || 0] || null; }
  function info(e) { return { tag: e.tagName.toLowerCase(), text: String(e.innerText || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 80) }; }
  function setVal(e, v) {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, 'value'); if (d && d.set) d.set.call(e, v); else e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function key(e, k) {
    const o = { key: k, code: k === 'Enter' ? 'Enter' : k, bubbles: true, cancelable: true };
    e.dispatchEvent(new KeyboardEvent('keydown', o)); e.dispatchEvent(new KeyboardEvent('keypress', o));
    if (k === 'Enter') { const f = e.form || e.closest && e.closest('form'); if (f && /^(input|select)$/i.test(e.tagName)) { try { f.requestSubmit ? f.requestSubmit() : f.submit(); } catch (x) {} } else if (e.tagName === 'BUTTON' || e.tagName === 'A') e.click(); }
    e.dispatchEvent(new KeyboardEvent('keyup', o));
  }
  return { find, pick, info, setVal, key, vis };
}
const BS_HELP_SRC = '(' + bsPageHelpers.toString() + ')()';
// run JavaScript in the page with the helpers as H; resolves to the value, throws the page's error
async function bsPage(body, ms = 20000) {
  const code = `(function(){try{var H=window.__jbsH||(window.__jbsH=${BS_HELP_SRC});var r=(function(H){${body}\n})(H);return JSON.stringify({ok:r===undefined?null:r})}catch(e){return JSON.stringify({error:String((e&&e.message)||e)})}})()`;
  const v = await brCall('eval', code, ms);
  if (v && typeof v === 'object' && v.error) throw new Error(v.error);
  if (v == null) throw new Error('the page is changing');
  let r; try { r = typeof v === 'string' ? JSON.parse(v) : v; } catch { throw new Error('the page did not answer'); }
  if (r.error) throw new Error(r.error);
  return r.ok;
}
const bsT = s => brJ({ css: s.css, text: s.text, xpath: s.xpath, nth: s.nth, hidden: s.hidden, unique: s.unique, exact: s.exact });
async function bsWaitTarget(s, secs) {                 // wait for the target to exist (visible, unless hidden:true), like a person looking at the page
  const end = Date.now() + secs * 1000; let n = 0;
  for (;;) { n = await bsPage(`return H.find(${bsT(s)}).length`); if (n > 0) return n; if (Date.now() > end) throw new Error(`nothing matched ${bsDesc(s)} within ${secs}s`); await wSleep(250); }
}

