// A small DOMParser for the host: enough of the browser's for her Atelier's notes importer (app/modules/notes_import.js)
// to read HTML (Google Keep's .html, Apple Notes exporters, web clippings) and Word's XML (.docx) on the host, which has
// no browser. It reads leniently, as a browser does: unclosed paragraphs and list items close themselves, void elements
// (br, img, input…) have no end tag, a script's or style's text is kept as text, and entities are decoded. XML keeps its
// namespaces (w:p is { localName: 'p', namespaceURI: Word's }), so getElementsByTagNameNS and getAttributeNS answer.
//
// What it has: nodeType, nodeValue, nodeName, tagName, localName, prefix, namespaceURI, childNodes, children,
// parentNode, parentElement, textContent, getAttribute, getAttributeNS, hasAttribute, checked (an input's), remove(),
// getElementsByTagName, getElementsByTagNameNS, querySelector(All) with tag lists ("script,style"), [attr] and
// [attr=value], and ":scope > …"; a document's body. Nothing runs: it only reads.
'use strict';

const XHTML = 'http://www.w3.org/1999/xhtml';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']);
// opening one of these closes an open <p> first (as the HTML parser does)
const CLOSES_P = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', trade: '™', euro: '€', deg: '°', times: '×' };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m; } catch { return m; } }
  const v = NAMED[e.toLowerCase()]; return v !== undefined && /;$/.test(m) ? v : v !== undefined && ['amp', 'lt', 'gt', 'quot', 'nbsp'].includes(e.toLowerCase()) ? v : m;
});

class Node {
  constructor(type) { this.nodeType = type; this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  get firstChild() { return this.childNodes[0] || null; }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  remove() { const p = this.parentNode; if (!p) return; const i = p.childNodes.indexOf(this); if (i >= 0) p.childNodes.splice(i, 1); this.parentNode = null; }
  appendChild(n) { if (n.parentNode) n.remove(); n.parentNode = this; this.childNodes.push(n); return n; }
  *_all() { for (const c of this.childNodes) { if (c.nodeType === 1) { yield c; yield* c._all(); } } }
  getElementsByTagName(name) { const want = String(name); const html = this._html; return [...this._all()].filter((e) => want === '*' || (html ? e.localName === want.toLowerCase() : e.tagName === want)); }
  getElementsByTagNameNS(ns, local) { return [...this._all()].filter((e) => (ns === '*' || e.namespaceURI === ns) && (local === '*' || e.localName === local)); }
  querySelectorAll(sel) { return select(this, sel); }
  querySelector(sel) { return select(this, sel)[0] || null; }
}
class Text extends Node {
  constructor(v, type = 3) { super(type); this.nodeValue = v; }
  get nodeName() { return this.nodeType === 3 ? '#text' : '#comment'; }
  get textContent() { return this.nodeType === 3 ? this.nodeValue : ''; }
  get data() { return this.nodeValue; }
}
class Element extends Node {
  constructor(qname, html) {
    super(1); this._html = html; this.attrs = [];
    const i = qname.indexOf(':');
    this.prefix = !html && i > 0 ? qname.slice(0, i) : null;
    this.localName = html ? qname.toLowerCase() : i > 0 ? qname.slice(i + 1) : qname;
    this.tagName = html ? qname.toUpperCase() : qname;
    this.namespaceURI = html ? XHTML : null;
  }
  get nodeName() { return this.tagName; }
  get id() { return this.getAttribute('id') || ''; }
  get className() { return this.getAttribute('class') || ''; }
  get checked() { return this.hasAttribute('checked'); }
  get innerHTML() { return this.textContent; }
  _attr(name) { const n = this._html ? String(name).toLowerCase() : String(name); return this.attrs.find((a) => a.name === n) || null; }
  getAttribute(name) { const a = this._attr(name); return a ? a.value : null; }
  hasAttribute(name) { return !!this._attr(name); }
  getAttributeNS(ns, local) { const a = this.attrs.find((x) => x.local === local && (x.ns || null) === (ns || null)); return a ? a.value : null; }
  getAttributeNames() { return this.attrs.map((a) => a.name); }
}
class Document extends Node {
  constructor(html) { super(9); this._html = html; }
  get nodeName() { return '#document'; }
  get documentElement() { return this.children[0] || null; }
  get body() { return this._html ? this.getElementsByTagName('body')[0] || null : null; }
  get head() { return this._html ? this.getElementsByTagName('head')[0] || null : null; }
}

// ---- selectors: "a, b", "tag", "tag[attr]", "tag[attr=value]", ":scope > tag…" ----
function simple(s) {
  const m = /^([a-zA-Z*][\w:-]*)?((?:\[[^\]]+\])*)$/.exec(s.trim());
  if (!m) throw new Error(`the host's reader doesn't know the selector "${s}"`);
  const tag = (m[1] || '*').toLowerCase();
  const attrs = [...(m[2] || '').matchAll(/\[\s*([\w:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*)))?\s*\]/g)].map((a) => ({ name: a[1], value: a[2] ?? a[3] ?? a[4] }));
  return (e) => (tag === '*' || e.localName.toLowerCase() === tag || e.tagName.toLowerCase() === tag) && attrs.every((a) => (a.value === undefined ? e.hasAttribute(a.name) : e.getAttribute(a.name) === a.value));
}
function select(root, sel) {
  const out = new Set();
  for (const part of String(sel).split(',')) {
    const p = part.trim(); if (!p) continue;
    const scoped = /^:scope\s*>\s*(.+)$/.exec(p);
    if (scoped) { const f = simple(scoped[1]); for (const c of root.children) if (f(c)) out.add(c); continue; }
    if (/\s|>/.test(p)) throw new Error(`the host's reader doesn't know the selector "${p}"`);
    const f = simple(p); for (const e of root._all()) if (f(e)) out.add(e);
  }
  // in document order
  return [...root._all()].filter((e) => out.has(e));
}

// ---- reading ----
const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
function parse(text, html) {
  const doc = new Document(html);
  const src = String(text ?? '');
  let cur = doc, i = 0;
  const stack = () => { const s = []; for (let n = cur; n && n !== doc; n = n.parentNode) s.push(n); return s; };
  const closeTo = (name) => { // pop to the nearest open element of that name (if one is open)
    const s = stack(); const at = s.findIndex((e) => (html ? e.localName === name : e.tagName === name));
    if (at < 0) return false; cur = s[at].parentNode; return true;
  };
  const text$ = (t) => { if (!t) return; const v = decode(t); const last = cur.childNodes[cur.childNodes.length - 1]; if (last && last.nodeType === 3) last.nodeValue += v; else cur.appendChild(new Text(v)); };
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { text$(src.slice(i)); break; }
    if (lt > i) text$(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); const end = e < 0 ? src.length : e + 3; cur.appendChild(new Text(src.slice(lt + 4, e < 0 ? src.length : e), 8)); i = end; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); const v = src.slice(lt + 9, e < 0 ? src.length : e); cur.appendChild(new Text(v)); i = e < 0 ? src.length : e + 3; continue; }
    if (src[lt + 1] === '!' || src[lt + 1] === '?') { const e = src.indexOf('>', lt); i = e < 0 ? src.length : e + 1; continue; }
    if (src[lt + 1] === '/') {
      const e = src.indexOf('>', lt); const name = src.slice(lt + 2, e < 0 ? src.length : e).trim();
      closeTo(html ? name.toLowerCase() : name); i = e < 0 ? src.length : e + 1; continue;
    }
    const m = /^<([A-Za-z_][\w:.-]*)/.exec(src.slice(lt, lt + 200));
    if (!m) { text$('<'); i = lt + 1; continue; }
    // the tag's end, past quoted attribute values
    let j = lt + m[0].length, q = null;
    for (; j < src.length; j++) { const ch = src[j]; if (q) { if (ch === q) q = null; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '>') break; }
    const inner = src.slice(lt + m[0].length, j); const selfClose = /\/\s*$/.test(inner);
    const el = new Element(m[1], html);
    for (const a of inner.replace(/\/\s*$/, '').matchAll(ATTR_RE)) {
      const name = html ? a[1].toLowerCase() : a[1]; const k = name.indexOf(':');
      el.attrs.push({ name, prefix: !html && k > 0 ? name.slice(0, k) : null, local: !html && k > 0 ? name.slice(k + 1) : name, value: decode(a[2] ?? a[3] ?? a[4] ?? ''), ns: null });
    }
    const tag = el.localName;
    if (html) {
      if (CLOSES_P.has(tag)) { const s = stack(); const p = s.findIndex((e) => e.localName === 'p'); const stop = s.findIndex((e) => ['li', 'td', 'th', 'div', 'blockquote', 'body'].includes(e.localName)); if (p >= 0 && (stop < 0 || p < stop)) cur = s[p].parentNode; }
      if (tag === 'li') { const s = stack(); const li = s.findIndex((e) => e.localName === 'li'); const list = s.findIndex((e) => e.localName === 'ul' || e.localName === 'ol'); if (li >= 0 && (list < 0 || li < list)) cur = s[li].parentNode; }
      if (tag === 'tr') { const s = stack(); const tr = s.findIndex((e) => e.localName === 'tr'); const t = s.findIndex((e) => e.localName === 'table'); if (tr >= 0 && (t < 0 || tr < t)) cur = s[tr].parentNode; }
      if (tag === 'td' || tag === 'th') { const s = stack(); const c = s.findIndex((e) => e.localName === 'td' || e.localName === 'th'); const tr = s.findIndex((e) => e.localName === 'tr'); if (c >= 0 && (tr < 0 || c < tr)) cur = s[c].parentNode; }
    }
    cur.appendChild(el);
    i = j + 1;
    if (selfClose || (html && VOID.has(tag))) continue;
    if (html && RAW.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, 'i'); const rest = src.slice(i); const e = close.exec(rest);
      const raw = e ? rest.slice(0, e.index) : rest;
      if (raw) el.appendChild(new Text(tag === 'textarea' || tag === 'title' ? decode(raw) : raw));
      i += e ? e.index + e[0].length : rest.length; continue;
    }
    cur = el;
  }
  if (html) wrapHtml(doc); else resolveNs(doc);
  return doc;
}
// an HTML document always has <html><head><body>: what came without them goes into the body
function wrapHtml(doc) {
  let root = doc.children.find((e) => e.localName === 'html');
  if (!root) { root = new Element('html', true); for (const c of [...doc.childNodes]) root.appendChild(c); doc.appendChild(root); }
  if (!root.children.some((e) => e.localName === 'body')) {
    const body = new Element('body', true);
    for (const c of [...root.childNodes]) if (!(c.nodeType === 1 && c.localName === 'head')) body.appendChild(c);
    root.appendChild(body);
  }
}
// XML: each element's and attribute's namespace, from the xmlns declarations around it
function resolveNs(doc) {
  (function walk(node, scope) {
    for (const e of node.children) {
      const s = { ...scope };
      for (const a of e.attrs) { if (a.name === 'xmlns') s[''] = a.value; else if (a.prefix === 'xmlns') s[a.local] = a.value; }
      e.namespaceURI = (e.prefix ? s[e.prefix] : s['']) || null;
      for (const a of e.attrs) a.ns = a.prefix === 'xml' ? XML_NS : a.prefix && a.prefix !== 'xmlns' ? s[a.prefix] || null : a.prefix === 'xmlns' || a.name === 'xmlns' ? 'http://www.w3.org/2000/xmlns/' : null;
      walk(e, s);
    }
  })(doc, { xml: XML_NS });
}

class DOMParser {
  parseFromString(text, type) {
    const t = String(type || 'text/html').toLowerCase();
    return parse(text, !(/xml/.test(t) && t !== 'application/xhtml+xml'));
  }
}

module.exports = { DOMParser, decode };
