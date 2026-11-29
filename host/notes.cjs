// Her notes and her memory, on the host: the same as her Atelier's (app/modules/vault_core.js, app/modules/memory.js),
// over the real files in her home.
//   notes: [[wiki links]] (with |alias and #heading), markdown links to .md files, backlinks, #tags, ranked search, and a
//          vault overview (note count, folders, tags, most-linked notes)
//   memory: her Memory.md, one fact per line under its sections: save (no duplicates, dated), search (Memory.md and her
//          Journal), forget (up to three lines at a time), list
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const isNote = (p) => /\.(md|markdown)$/i.test(p);
const base = (p) => p.split('/').pop();
const noteName = (p) => base(p).replace(/\.(md|markdown)$/i, '');
const parent = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
const nameKey = (s) => noteName(s).toLowerCase().replace(/[\s_\-]+/g, ' ').trim();
const WIKI_RE = /\[\[([^\[\]\n|#]+)(#[^\[\]\n|]*)?(?:\|([^\[\]\n]+))?\]\]/g;
const TAG_RE = /(^|[\s(\[,;])#([A-Za-z][\w\/-]*)/g;
const stripCode = (md) => String(md).replace(/^(```|~~~)[\s\S]*?^\1/gm, ' ').replace(/`[^`\n]*`/g, ' ').replace(/\$\$[\s\S]*?\$\$/g, ' ').replace(/\$(?!\s)[^$\n]+?\$/g, ' ');
const normVp = (p, dir = '/') => {
  const parts = []; for (const s of (String(p).startsWith('/') ? p : dir + '/' + p).split('/')) { if (!s || s === '.') continue; if (s === '..') parts.pop(); else parts.push(s); }
  return '/' + parts.join('/');
};

/**
 * opts: { root (her home), isHers(vp) → true for her own key files, herDir() → 'Pandora' | 'Jade' | '' }
 */
function createNotes(opts) {
  const root = path.resolve(opts.root);
  const hidden = (vp) => !!(opts.isHers && opts.isHers(vp));
  const full = (vp) => path.join(root, ...vp.split('/').filter(Boolean));
  const parsed = new Map(); // vp → { sig, wiki, md, tags, words }

  function allNotes() {
    const out = []; let n = 0;
    (function walk(dir, vdir) {
      let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        if (n++ > 20000 || e.name.startsWith('.') || e.isSymbolicLink() || e.name === 'node_modules') continue;
        const vp = (vdir === '/' ? '' : vdir) + '/' + e.name;
        if (e.isDirectory()) { if (!/^\/(?:pandora|jade)\/skills$/i.test(vp)) walk(path.join(dir, e.name), vp); }
        else if (isNote(vp) && !hidden(vp)) out.push(vp);
      }
    })(root, '/');
    return out.sort((a, b) => a.localeCompare(b));
  }
  const read = (vp) => { try { return fs.readFileSync(full(vp), 'utf8'); } catch { return null; } };
  function parse(vp) {
    let st; try { st = fs.statSync(full(vp)); } catch { return { wiki: [], md: [], tags: new Set(), words: 0 }; }
    const sig = `${st.size}:${st.mtimeMs}`; const was = parsed.get(vp); if (was && was.sig === sig) return was;
    const text = read(vp) || ''; const body = stripCode(text); const wiki = [], md = [], tags = new Set();
    for (const m of body.matchAll(WIKI_RE)) { if (body[m.index - 1] === '!' && /\.\w{2,5}$/.test(m[1].trim()) && !isNote(m[1].trim())) continue; wiki.push(m[1]); }
    for (const m of body.matchAll(/\]\(([^)\s]+\.(?:md|markdown))(?:#[^)]*)?\)/gi)) { if (/^[a-z][a-z0-9+.-]*:/i.test(m[1])) continue; let t; try { t = decodeURIComponent(m[1]); } catch { t = m[1]; } md.push(t); }
    for (const m of body.matchAll(TAG_RE)) { const tag = m[2].replace(/[\/-]+$/, '').toLowerCase(); if (tag) tags.add(tag); }
    const e = { sig, wiki, md, tags, words: (text.match(/\S+/g) || []).length }; parsed.set(vp, e); return e;
  }
  /** A link's target to a note's vault path, or null: next to the linking note first, then the shortest path. */
  const lookups = new WeakMap(); // notes array → { set, byBase, byKey }, built once per index
  function lookup(notes) {
    let L = lookups.get(notes);
    if (!L) {
      L = { set: new Set(notes), byBase: new Map(), byKey: new Map() };
      for (const p of notes) {
        const b = base(p).toLowerCase(), k = nameKey(p);
        if (!L.byBase.has(b)) L.byBase.set(b, []); L.byBase.get(b).push(p);
        if (k) { if (!L.byKey.has(k)) L.byKey.set(k, []); L.byKey.get(k).push(p); }
      }
      lookups.set(notes, L);
    }
    return L;
  }
  function resolve(target, from, notes = allNotes()) {
    let t = String(target ?? '').trim().replace(/\\/g, '/'); if (!t) return null;
    if (!isNote(t)) t += '.md';
    const L = lookup(notes); const dir = from ? parent(from) : '/';
    for (const c of [normVp(t, dir), normVp(t, '/')]) if (L.set.has(c)) return c;
    const lc = t.toLowerCase(), b = lc.split('/').pop();
    let hits = lc.includes('/') ? (L.byBase.get(b) || []).filter((p) => p.toLowerCase().endsWith('/' + lc.replace(/^\/+/, ''))) : [];
    if (!hits.length) hits = L.byBase.get(b) || [];
    if (!hits.length) { const k = nameKey(b); if (k) hits = L.byKey.get(k) || []; }
    hits = hits.slice();
    if (!hits.length) return null;
    hits.sort((x, y) => (parent(y) === dir) - (parent(x) === dir) || x.length - y.length || x.localeCompare(y));
    return hits[0];
  }
  function index() {
    const notes = allNotes(); const idx = { notes, out: new Map(), back: new Map(), tags: new Map(), missing: new Map(), words: 0 };
    for (const p of notes) idx.back.set(p, new Set());
    for (const p of notes) {
      const e = parse(p); const out = new Set(), miss = new Set();
      for (const t of e.wiki) { const r = resolve(t, p, notes); if (r) { if (r !== p) out.add(r); } else miss.add(t.trim()); }
      for (const t of e.md) { const r = resolve(t, p, notes); if (r && r !== p) out.add(r); }
      for (const r of out) idx.back.get(r).add(p);
      idx.out.set(p, out); idx.missing.set(p, miss);
      for (const tag of e.tags) { if (!idx.tags.has(tag)) idx.tags.set(tag, new Set()); idx.tags.get(tag).add(p); }
      idx.words += e.words;
    }
    for (const k of parsed.keys()) if (!idx.back.has(k)) parsed.delete(k);
    return idx;
  }
  const linkName = (p, notes) => (resolve(noteName(p), null, notes) === p ? noteName(p) : p.replace(/^\//, '').replace(/\.(md|markdown)$/i, ''));

  function search(query, limit = 20) {
    const q = String(query ?? '').trim(); if (!q) return [];
    const idx = index(); const cand = [];
    const tagQ = /^#[\w\/-]+$/.test(q) ? q.slice(1).toLowerCase() : null;
    const terms = tagQ ? [] : q.toLowerCase().split(/\s+/).filter(Boolean);
    let tagHit = null; if (tagQ) { tagHit = new Set(); for (const [t, st] of idx.tags) if (t === tagQ || t.startsWith(tagQ + '/')) for (const p of st) tagHit.add(p); }
    for (const p of idx.notes) {
      if (tagQ && !tagHit.has(p)) continue;
      const text = read(p); if (text == null) continue; const lc = text.toLowerCase();
      const name = noteName(p).toLowerCase(), pl = p.toLowerCase();
      if (!tagQ && !terms.every((t) => lc.includes(t) || pl.includes(t))) continue;
      let score = 0, first = -1;
      for (const t of terms) {
        if (name === t) score += 30; else if (name.includes(t)) score += 12;
        let i = -1, c = 0; while ((i = lc.indexOf(t, i + 1)) >= 0 && c < 60) { if (first < 0 || i < first) first = i; c++; }
        score += c;
      }
      if (tagQ) { first = lc.indexOf('#' + tagQ); score = 1; }
      score += Math.min(5, idx.back.get(p).size) * 0.5;
      const s = Math.max(0, (first < 0 ? 0 : first) - 50);
      cand.push({ path: p, score, snippet: (s ? '…' : '') + text.slice(s, s + 190).replace(/\s+/g, ' ').trim() + (text.length > s + 190 ? '…' : '') });
    }
    cand.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
    return cand.slice(0, limit).map((c) => ({ ...c, link: linkName(c.path, idx.notes) }));
  }
  /** notes_search, as her Atelier's: ranked results, #tag lists, or the vault overview on an empty query. */
  function notesSearch({ query, limit } = {}) {
    const q = String(query || '').trim();
    if (!q) {
      const idx = index(); const folders = {};
      for (const p of idx.notes) { const d = parent(p); folders[d] = (folders[d] || 0) + 1; }
      const top = [...idx.back].sort((a, b) => b[1].size - a[1].size).slice(0, 8).filter((x) => x[1].size).map(([p, s]) => `${noteName(p)} (${s.size})`);
      let links = 0; for (const s of idx.out.values()) links += s.size;
      return `${idx.notes.length} notes, ${links} links, ${idx.words} words.\nFolders: ${Object.entries(folders).map(([d, n]) => `${d} (${n})`).join(', ') || 'none'}\nTags: ${[...idx.tags].map(([t, s]) => `#${t} (${s.size})`).join(', ') || 'none'}\nMost linked: ${top.join(', ') || 'none'}\nNotes:\n${idx.notes.slice(0, 200).join('\n')}${idx.notes.length > 200 ? `\n… ${idx.notes.length - 200} more` : ''}`;
    }
    const res = search(q, Math.max(1, Math.min(+limit || 10, 30)));
    return res.length ? res.map((r) => `${r.path}  →  [[${r.link}]]\n  ${r.snippet}`).join('\n') : `No notes match "${q}".`;
  }

  /** The line in `from` that links to `to`, for a backlink's context (her Atelier's linkContext). */
  function linkContext(from, to, notes) {
    const t = (read(from) || '').replace(/^(```|~~~)[\s\S]*?^\1/gm, ''); const name = base(to).toLowerCase();
    for (const raw of t.split('\n')) {
      const line = raw.replace(/`[^`\n]*`/g, '');
      for (const m of line.matchAll(WIKI_RE)) if (resolve(m[1], from, notes) === to) return line.trim();
      if (line.toLowerCase().includes(name) && /\]\(/.test(line)) return line.trim();
    }
    return '';
  }
  /** note_links, as her Atelier's: backlinks (with the line that links), outgoing links, unresolved [[links]], tags. */
  function noteLinks({ note, path: p } = {}) {
    const a = String(note || p || '').trim(); const idx = index();
    const asPath = normVp(a.replace(/\\/g, '/'));
    const at = idx.notes.includes(asPath) ? asPath : resolve(a, null, idx.notes);
    if (!at) throw new Error(`No note named "${a}". Use notes_search to find it.`);
    const back = [...idx.back.get(at)], out = [...idx.out.get(at)], miss = [...idx.missing.get(at)];
    const tags = [...idx.tags].filter(([, s]) => s.has(at)).map(([t]) => '#' + t).sort();
    return `${at}  ([[${linkName(at, idx.notes)}]])\nBacklinks (${back.length}):\n${back.map((q) => `- ${q}: ${linkContext(q, at, idx.notes).slice(0, 160)}`).join('\n') || '- none'}\nOutgoing (${out.length}):\n${out.map((q) => '- ' + q).join('\n') || '- none'}\nUnresolved (${miss.length}):\n${miss.map((m) => `- [[${m}]]`).join('\n') || '- none'}\nTags: ${tags.join(' ') || 'none'}`;
  }

  // ---- her memory ----
  const SECTIONS = { about: 'Who I work with', preferences: 'How they like things', projects: 'Projects & people', notes: 'Notes to self', learned: 'Learned from chats' };
  const LEGACY = { 'Who I work with': 'About you', 'How they like things': 'Preferences' };
  const memKey = (s) => String(s).toLowerCase().replace(/\(\d{4}-\d{2}-\d{2}\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const dir = () => { const d = opts.herDir ? opts.herDir() : ''; return d ? '/' + d : ''; };
  const memVp = () => `${dir()}/Memory.md`;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function memText() { return read(memVp()); }
  function memWrite(t) { const f = full(memVp()); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
  function memLines() {
    const t = memText(); if (t == null) return [];
    let sec = ''; const out = [];
    for (const line of t.split('\n')) {
      const h = /^##\s+(.+)/.exec(line); if (h) { sec = h[1].trim(); continue; }
      const b = /^\s*[-*]\s+(.+)/.exec(line); if (b && b[1].trim()) out.push({ sec, text: b[1].trim(), line });
    }
    return out;
  }
  function memSave(text, section) {
    text = String(text || '').replace(/\s+/g, ' ').replace(/^[-*]\s+/, '').trim();
    if (!text) throw new Error('Nothing to remember: give the fact as text.');
    const k = memKey(text);
    const dup = memLines().find((m) => { const mk = memKey(m.text); return mk === k || (k.length > 12 && (mk.includes(k) || (k.includes(mk) && mk.length > 12))); });
    if (dup) return `Already remembered: "${dup.text}"`;
    const sec = String(section || '').toLowerCase();
    const head = SECTIONS[sec] || Object.values(SECTIONS).find((h) => h.toLowerCase() === sec) || SECTIONS.notes;
    const lines = (memText() ?? '# Memory\n').split('\n');
    const heads = [head, LEGACY[head]].filter(Boolean).map((h) => h.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&'));
    let i = lines.findIndex((l) => new RegExp('^##\\s+(' + heads.join('|') + ')\\s*$', 'i').test(l));
    if (i < 0) { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push('', '## ' + head); i = lines.length - 1; }
    let j = i + 1; while (j < lines.length && !/^##\s/.test(lines[j])) j++;
    while (j > i + 1 && !lines[j - 1].trim()) j--;
    lines.splice(j, 0, `- ${text} (${today()})`);
    memWrite(lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n*$/, '\n'));
    return `Saved to memory under "${head}": ${text}`;
  }
  function memForget(text) {
    const k = memKey(text || ''); if (!k) throw new Error('Say what to forget: the text, or part of it.');
    const hits = memLines().filter((m) => memKey(m.text).includes(k));
    if (!hits.length) throw new Error(`Nothing in memory matches "${text}". Use action "list" to see what is there.`);
    if (hits.length > 3) throw new Error(`${hits.length} memories match "${text}"; be more specific:\n${hits.map((h) => '- ' + h.text).join('\n')}`);
    const drop = new Set(hits.map((h) => h.line));
    memWrite(memText().split('\n').filter((l) => !drop.has(l)).join('\n'));
    return `Forgot ${hits.length}: ${hits.map((h) => '"' + h.text + '"').join(', ')}`;
  }
  function memSearch(query, limit = 15) {
    const terms = memKey(query || '').split(' ').filter((t) => t.length > 1);
    const jdir = `${dir()}/Journal`; const res = [];
    let journal = []; try { journal = fs.readdirSync(full(jdir)).filter(isNote).sort().reverse().map((n) => `${jdir}/${n}`); } catch { /* no journal yet */ }
    for (const f of [memVp(), ...journal]) {
      if (hidden(f)) continue; const t = read(f); if (t == null) continue; let head = '';
      for (const line of t.split('\n')) {
        if (/^#{1,3}\s/.test(line)) { head = line.replace(/^#+\s*/, ''); continue; }
        if (!line.trim()) continue;
        const lk = memKey(line); const score = terms.length ? terms.filter((x) => lk.includes(x)).length : 1;
        if (score) res.push({ f, head, line: line.trim(), score: score + (f === memVp() ? 0.5 : 0) });
      }
    }
    res.sort((a, b) => b.score - a.score);
    const r = res.slice(0, limit);
    return r.length ? r.map((x) => `${x.f === memVp() ? 'memory' : noteName(x.f)}${x.head && x.f !== memVp() ? ' · ' + x.head : ''}: ${x.line.slice(0, 300)}`).join('\n') : 'Nothing found in memory or the journal. Try notes_search for the rest of the vault.';
  }
  /** memory, as her Atelier's: save, search, forget, list. (read and append, the host's first two, still work.) */
  function memory(args = {}, mayWrite = () => {}) {
    const a = String(args.action || '').toLowerCase();
    if (a === 'save' || a === 'remember' || a === 'add') { mayWrite(); return memSave(args.text ?? args.fact ?? args.content, args.section); }
    if (a === 'forget' || a === 'remove' || a === 'delete') { mayWrite(); return memForget(args.text ?? args.query); }
    if (a === 'search' || a === 'recall') return memSearch(args.text ?? args.query ?? '');
    if (a === 'append') {
      mayWrite(); const t = String(args.text || '').trim(); if (!t) throw new Error('Nothing to add.');
      const was = memText() ?? ''; memWrite(was + (was && !was.endsWith('\n') ? '\n' : '') + t + '\n'); return 'Added to your Memory.md.';
    }
    if (a === 'list' || a === 'read' || !a) { const t = memText(); return t == null ? '(no Memory.md yet)' : t || '(empty)'; }
    throw new Error(`There is no "${a}" for memory: use save, search, forget or list.`);
  }

  return { index, resolve, search, notesSearch, noteLinks, memory, noteName, allNotes, memLines, memVp, journalDir: () => `${dir()}/Journal`, read };
}

module.exports = { createNotes };
