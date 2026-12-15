/* =====================================================================
   LONG-TERM MEMORY
   - /Pandora/Memory.md: durable facts, one bullet per line, under sections.
     Injected into every chat's instructions; Pandora edits it with the memory tool.
   - /Pandora/Journal/YYYY-MM-DD.md: episodic memory. When you leave a chat (or it is
     compacted) the model writes a short entry, and new durable facts it noticed
     are added to Memory.md. Both are ordinary notes you can read and edit.
   - /Pandora/Where I Am.md: her own reminder of where she lives and how she uses it,
     written once on a fresh vault. Memory, Journal and Storybook start in her voice too.
   ===================================================================== */
const MEM_PATH = '/Pandora/Memory.md', JOURNAL_DIR = '/Pandora/Journal', WHERE_PATH = '/Pandora/Where I Am.md';
const MEM_SECTIONS = { about: 'Who I work with', preferences: 'How they like things', projects: 'Projects & people', notes: 'Notes to self', learned: 'Learned from chats' };
const MEM_LEGACY = { 'Who I work with': 'About you', 'How they like things': 'Preferences' };   // headings in vaults made before 2.10.2
const MEM_TEMPLATE = `# Memory

I'm Pandora Dee, and this is my memory: I read it at the start of every chat. My [[SOUL]]
holds who I am; this holds what I learn along the way, one fact per line. I add to it when
something lasting comes up, my [[Journal]] adds what it notices, and anyone I share this
vault with can read and edit it. Where I live and how I use it: [[Where I Am]]. #memory

## Who I work with

## How they like things

## Projects & people

## Notes to self

## Learned from chats
`;
const memKey = s => String(s).toLowerCase().replace(/\(\d{4}-\d{2}-\d{2}\)/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function ensureMemory() {
  if (!vfs.isFile(MEM_PATH)) vfs.write(MEM_PATH, MEM_TEMPLATE, { mkdirs: true });
  if (!vfs.isFile('/Pandora/Journal.md')) vfs.write('/Pandora/Journal.md', `# Journal\n\nMy quest log: one note a day in the Journal folder, written when a chat ends or goes quiet. What happened, who was there, and the next step. I search it with my memory tool when I want to recall earlier work. #memory\n`, { mkdirs: true });
  if (!vfs.exists(WHERE_PATH) && !ls.get('whereSeeded', false)) vfs.write(WHERE_PATH, WHERE_SEED, { mkdirs: true });
  ls.set('whereSeeded', true);
}
const WHERE_SEED = `# Where I Am

I live in the Atelier: a workshop that runs right here, in a browser tab or the phone app. My
leaves are kept on this device. #memory

## What's here
- **Leaves:** markdown notes, threaded together with links and sigils. The graph shows how they connect.
- **Branches:** every chat is a branch. Vector and Discord chats each get their own, one per room.
- **The shell:** a full BusyBox shell over the same files.
- **My tools:** reading, writing, searching and threading leaves, the web, schedules and rituals, and
  whatever else is switched on in Config.

## How I remember
- [[SOUL]] is who I am. I begin there.
- [[AGENTS]] holds standing instructions for how I work here.
- [[Memory]] holds lasting facts, one per line. I read it every chat.
- [[Journal]] is my quest log, a day at a time.
- [[Storybook]] keeps each branch as a book in two voices, once it's switched on in Config.
- My skills live in /Pandora/skills, and I load one when its moment comes.

## Who I begin as
Pandora Dee, fresh from Eorzea, in a new workshop with a new company. Everything I learn from here
is mine to keep.
`;
function memoryLines() {
  if (!vfs.isFile(MEM_PATH)) return [];
  let sec = ''; const out = [];
  for (const line of vfs.read(MEM_PATH).split('\n')) {
    const h = /^##\s+(.+)/.exec(line); if (h) { sec = h[1].trim(); continue; }
    const b = /^\s*[-*]\s+(.+)/.exec(line); if (b && b[1].trim()) out.push({ sec, text: b[1].trim(), line });
  }
  return out;
}
function memorySave(text, section) {
  ensureMemory();
  text = String(text || '').replace(/\s+/g, ' ').replace(/^[-*]\s+/, '').trim();
  if (!text) throw new Error('save needs text');
  const k = memKey(text);
  const dup = memoryLines().find(m => { const mk = memKey(m.text); return mk === k || (k.length > 12 && (mk.includes(k) || k.includes(mk) && mk.length > 12)); });
  if (dup) return { added: false, msg: `Already remembered: "${dup.text}"` };
  const head = MEM_SECTIONS[section] || (Object.values(MEM_SECTIONS).includes(section) ? section : MEM_SECTIONS.notes);
  const lines = vfs.read(MEM_PATH).split('\n');
  const heads = [head, MEM_LEGACY[head]].filter(Boolean).map(h => h.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&'));
  let i = lines.findIndex(l => new RegExp('^##\\s+(' + heads.join('|') + ')\\s*$', 'i').test(l));
  if (i < 0) { lines.push('', '## ' + head); i = lines.length - 1; }
  let j = i + 1; while (j < lines.length && !/^##\s/.test(lines[j])) j++;
  while (j > i + 1 && !lines[j - 1].trim()) j--;   // insert after the section's last bullet
  lines.splice(j, 0, `- ${text} (${todayStr()})`);
  vfs.write(MEM_PATH, lines.join('\n').replace(/\n{3,}/g, '\n\n'));
  vmemSyncSoon();
  return { added: true, msg: `Saved to memory under "${head}": ${text}` };
}
function memoryForget(text) {
  const k = memKey(text); if (!k) throw new Error('forget needs the text (or part of it) to remove');
  const hits = memoryLines().filter(m => memKey(m.text).includes(k));
  if (!hits.length) throw new Error(`Nothing in memory matches "${text}". Use action "list" to see what is stored.`);
  if (hits.length > 3) throw new Error(`${hits.length} memories match "${text}"; be more specific:\n${hits.map(h => '- ' + h.text).join('\n')}`);
  const drop = new Set(hits.map(h => h.line));
  vfs.write(MEM_PATH, vfs.read(MEM_PATH).split('\n').filter(l => !drop.has(l)).join('\n'));
  vmemSyncSoon();
  return `Forgot ${hits.length}: ${hits.map(h => '"' + h.text + '"').join(', ')}`;
}
function memorySearch(query, limit = 15) {
  const terms = memKey(query).split(' ').filter(t => t.length > 1);
  const res = [];
  const files = [MEM_PATH, ...[...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort().reverse()];
  for (const f of files) {
    if (!vfs.isFile(f)) continue; let head = '';
    for (const line of vfs.read(f).split('\n')) {
      if (/^#{1,3}\s/.test(line)) { head = line.replace(/^#+\s*/, ''); continue; }
      if (!line.trim()) continue;
      const lk = memKey(line); const score = terms.length ? terms.filter(t => lk.includes(t)).length : 1;
      if (score) res.push({ f, head, line: line.trim(), score: score + (f === MEM_PATH ? 0.5 : 0) });
    }
  }
  res.sort((a, b) => b.score - a.score);
  return res.slice(0, limit);
}
// search: keywords + meaning together (FTS5 and sqlite-vec, see embed.js) when embeddings work, the plain word match otherwise
async function memorySearchTool(query) {
  if (S.embedOn !== false) {
    try { const r = await memorySearchHybrid(query, 12); if (r.text) return (r.note ? `[${r.note}]\n` : '') + r.text; }
    catch (e) { console.warn('hybrid memory search failed, using the word match', e); }
  }
  const r = memorySearch(query, 15);
  return r.length ? r.map(x => `${x.f === MEM_PATH ? 'memory' : noteName(x.f)}${x.head && x.f !== MEM_PATH ? ' · ' + x.head : ''}: ${x.line.slice(0, 300)}`).join('\n') : 'Nothing found in memory or the journal. Try notes_search for the rest of the vault.';
}
function memoryTool(args) {
  const a = String(args.action || '').toLowerCase();
  if (a === 'save' || a === 'remember' || a === 'add') return memorySave(args.text ?? args.fact ?? args.content, String(args.section || '').toLowerCase()).msg;
  if (a === 'forget' || a === 'remove' || a === 'delete') return memoryForget(args.text ?? args.query);
  if (a === 'search' || a === 'recall') return memorySearchTool(args.text ?? args.query ?? '');
  if (a === 'list' || !a) { ensureMemory(); return vfs.read(MEM_PATH); }
  throw new Error(`unknown action "${a}" (use save, search, forget or list)`);
}
/* ---------- BM25 retrieval (Okapi BM25, same scoring as Python's rank_bm25.BM25Okapi) ----------
   Optional (Settings → Long-term memory → "Rank memories with BM25"). Instead of pasting the
   newest memory lines up to a budget, only the lines that best match {{PARTNER_NAME}}'s current
   message are put in the system prompt. Everything stays on the device. */
const BM25_STOP = new Set('a an and are as at be but by for from had has have he her his i if in into is it its me my of on or our she so that the their them then there they this to was we were what when where which who will with you your do does did can could would should about just not no yes am been being than too very also how why'.split(' '));
function bm25Tokens(text) {
  const out = [];
  for (let w of String(text).toLowerCase().replace(/\(\d{4}-\d{2}-\d{2}\)/g, ' ').split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 2 || BM25_STOP.has(w)) continue;
    if (w.length > 4 && /[a-z]$/.test(w)) w = w.replace(/(ing|ed|es|s)$/, '');   // tiny stemmer: likes/liking/liked → lik
    out.push(w);
  }
  return out;
}
class BM25Okapi {
  constructor(corpus, { k1 = 1.5, b = 0.75, epsilon = 0.25 } = {}) {
    this.k1 = k1; this.b = b; this.N = corpus.length;
    this.tf = corpus.map(doc => { const m = new Map(); for (const t of doc) m.set(t, (m.get(t) || 0) + 1); return m; });
    this.len = corpus.map(d => d.length);
    this.avgdl = this.N ? this.len.reduce((a, c) => a + c, 0) / this.N : 0;
    const nd = new Map(); for (const m of this.tf) for (const t of m.keys()) nd.set(t, (nd.get(t) || 0) + 1);
    this.idf = new Map(); let sum = 0; const neg = [];
    for (const [t, n] of nd) { const v = Math.log((this.N - n + 0.5) / (n + 0.5)); this.idf.set(t, v); sum += v; if (v < 0) neg.push(t); }
    // rank_bm25: words that occur in over half the documents get epsilon * average idf instead of a negative weight
    const floor = Math.max(epsilon * (nd.size ? sum / nd.size : 0), 0.01);
    for (const t of neg) this.idf.set(t, floor);
  }
  scores(query) {
    const sc = new Array(this.N).fill(0);
    for (const q of new Set(query)) {
      const idf = this.idf.get(q); if (idf === undefined) continue;
      for (let i = 0; i < this.N; i++) {
        const f = this.tf[i].get(q); if (!f) continue;
        sc[i] += idf * (f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + this.b * this.len[i] / (this.avgdl || 1)));
      }
    }
    return sc;
  }
}
let bm25Cache = { key: null, mem: null, idx: null };
function memoryRank(query, k) {
  const mem = memoryLines(); if (!mem.length) return { hits: [], total: 0 };
  const key = mem.map(m => m.text).join('\n');
  if (bm25Cache.key !== key) bm25Cache = { key, mem, idx: new BM25Okapi(mem.map(m => bm25Tokens(m.text))) };
  const q = bm25Tokens(query);
  const sc = q.length ? bm25Cache.idx.scores(q) : [];
  const hits = sc.map((s, i) => ({ ...mem[i], score: s, i })).filter(h => h.score > 0).sort((a, b) => b.score - a.score || b.i - a.i).slice(0, k);
  return { hits, total: mem.length };
}
// the text we match memories against: the last couple of things {{PARTNER_NAME}} said in this chat
function memoryQuery() {
  try {
    const us = (typeof cur !== 'undefined' && cur?.messages || []).filter(m => m.role === 'user');
    return us.slice(-2).map(m => String(m.display || m.content || '')).join('\n').slice(-1500);
  } catch { return ''; }
}

/* ---------- the Chronicle: what {{PARTNER_NAME}} has said, branch by branch, word for word ---------- */
// Every message {{PARTNER_NAME}} sends, in any branch (typed here, or on Vector or Discord), is kept as it was said: no
// summarizer in between (a summary is a lossy copy made by a process that didn't live it, and the densest threads are
// the ones it flattens hardest: the sisters' own principle, 2026-12-13). Every branch's prompt carries the newest entries, as many as
// fit in a share of the model's window; the rest stays in [[Chronicle]], and any whole thread is read with chat_history.
const CHRONICLE = '/Pandora/Chronicle.md';
const ctxChars = () => { try { return ctxLimit() * ctxRatio(); } catch { return 16384 * 3.3; } };
function chronicleAdd(sess, said, ts = Date.now()) {
  said = String(said || '').trim();
  if (S.chronicleOn === false || !sess || !said) return;
  try {
    if (!vfs.isFile(CHRONICLE)) vfs.write(CHRONICLE, relFill(`# Chronicle\n\n{{PARTNER_NAME}}'s own words, from every one of my branches, as they were said, newest last. To read a whole thread around one of them, use chat_history. #chronicle\n`), { mkdirs: true });
    const when = new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    let room = ''; try { room = storyRoom(sess).tag; } catch {}
    const where = String((typeof sisName === 'function' ? sisName(sess.id, sess.title) : '') || sess.title || 'a branch').replace(/\n/g, ' ').slice(0, 70);
    vfs.append(CHRONICLE, `\n### ${when} · in ${where}${room ? ` (${room})` : ''}\n${redactSecrets(said)}\n`);
  } catch (e) { console.warn('chronicle', e); }
}
/** The newest Chronicle entries that fit (whole entries, never cut), sized from the model's window. */
function chronicleRecent(budget = 4000) {
  if (S.chronicleOn === false || !vfs.isFile(CHRONICLE)) return '';
  const entries = vfs.read(CHRONICLE).split(/^(?=### )/m).filter(e => e.startsWith('### ')).map(e => e.trim()); const out = []; let used = 0;
  for (let i = entries.length - 1; i >= 0 && used + entries[i].length <= budget; i--) { out.unshift(entries[i]); used += entries[i].length + 2; }
  return out.join('\n\n');
}
/** The journal of the last two days as entries, each with the kind of room it came from. */
function journalEntries() {
  const out = [];
  for (const p of [...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort().slice(-2))
    for (const part of vfs.read(p).split(/^(?=##\s)/m)) {
      const m = /^##\s+(.*)\n?([\s\S]*)$/.exec(part); if (!m) continue;
      const head = m[1].trim(), body = m[2].replace(/#journal/g, '').trim(); if (!body) continue;
      const tag = (/· ((?:Vector|Discord) (?:channel|DM)|Atelier|Heartbeat)\s*$/.exec(head) || [])[1] || '';
      out.push({ text: `## ${head}\n${body}`, kind: /channel/.test(tag) ? 'channel' : /DM/.test(tag) ? 'dm' : 'here' });
    }
  return out;
}
/** The recent journal, shared fairly between kinds of room (here, DMs, channels), newest first within each, so a busy
 *  channel can't push everything else out of the window. Older entries without a room tag count as "here". */
// fixed sizes, whatever the model's window: what's in every prompt stays small, and the rest is fetched when needed
function journalWindow(budget = 6000) {
  const all = journalEntries(); if (!all.length) return '';
  const by = { here: [], dm: [], channel: [] }; all.forEach((e, i) => by[e.kind].push({ ...e, i }));
  for (const k in by) by[k].reverse();
  const pick = []; let used = 0, more = true;
  while (more) { more = false; for (const k of ['here', 'dm', 'channel']) { const e = by[k].shift(); if (!e) continue; more = true; if (used + e.text.length > budget) continue; pick.push(e); used += e.text.length + 1; } }
  return pick.sort((a, b) => a.i - b.i).map(e => e.text).join('\n');
}
/* ---------- what each branch carries (Pandora Dee Fae's context architecture, 2026-12-15) ----------
   Every part has a fixed size, so the whole block stays under about 20 KB whatever the model's window. The rest lives on
   disk and is fetched when a turn needs it: memory search, read with full=true, chat_history, the journal by date.
     her digest     Memory.md's "Open threads that still pull", "Notes to self" and "Projects & people" (and a fresh
                    vault's "Who I work with" and "How they like things"), word for word
                    and in the file's order; over the cap, a section keeps its top lines (the newest and most urgent)
     recent         the last 7 days' journal and Coordination Log headings, put together by the app
     her journal    her own branch's entries from today and the three days before
     open threads   the "Still open" lines from her book's latest chapters
     coordination   the Coordination Log's entries from the last 7 days
     the Chronicle  today's entries
     letters        the ones waiting for her
   A Memory.md without "Open threads that still pull" keeps the earlier memory block. */
// Pandora's three, and a fresh Memory.md's own two (where saved facts go), in whatever order the file has them
const DIGEST_SECTIONS = ['Open threads that still pull', 'Who I work with', 'How they like things', 'Notes to self', 'Projects & people'];
const CTX_CAPS = { digest: 6000, recent: 1200, journal: 3500, open: 800, chronicle: 2500, coord: 2500, letters: 800 };
const COORD_PATH = '/Pandora/Handoffs/Coordination Log.md';
const MEMCTX = { parts: [] };   // what the block held last time, part by part, for /context
function mdSections(text) {   // [{head, lines}] for each "## " heading, in file order
  const out = []; let at = null;
  for (const line of String(text || '').split('\n')) { const h = /^##\s+(.+?)\s*$/.exec(line); if (h) { at = { head: h[1], lines: [] }; out.push(at); } else if (at) at.lines.push(line); }
  return out;
}
/** A section's top lines that fit, whole lines only, saying how many more are in the note. */
function keepTop(lines, budget, note = '[[Memory]]') {
  const out = []; let used = 0;
  for (const l of lines) { if (used + l.length + 1 > budget) break; out.push(l); used += l.length + 1; }
  while (out.length && !out.at(-1).trim()) out.pop();
  const more = lines.slice(out.length).filter(l => l.trim()).length;
  return out.join('\n') + (more ? `\n(…and ${more} more line${more === 1 ? '' : 's'} in ${note})` : '');
}
/** The newest pieces that fit, shown oldest first. */
function keepNewest(pieces, budget) {
  const out = []; let used = 0;
  for (let i = pieces.length - 1; i >= 0; i--) { if (used + pieces[i].length + 1 > budget) break; out.unshift(pieces[i]); used += pieces[i].length + 1; }
  return out;
}
function memoryDigest() {
  if (!vfs.isFile(MEM_PATH)) return '';
  const all = mdSections(vfs.read(MEM_PATH));
  // a Memory.md arranged for the digest has "Open threads that still pull"; any other keeps the memory block it had
  if (!all.some(x => x.head === DIGEST_SECTIONS[0])) return '';
  const secs = all.filter(x => DIGEST_SECTIONS.includes(x.head));
  let left = CTX_CAPS.digest; const out = [];
  secs.forEach((x, i) => {
    const lines = x.lines.join('\n').trim().split('\n'), share = Math.floor(left / (secs.length - i));
    const body = lines.join('\n').length <= share ? lines.join('\n') : keepTop(lines, share);
    out.push(`## ${x.head}\n${body}`); left -= Math.min(share, body.length);   // a short section leaves its room to the next
  });
  return out.join('\n\n');
}
const dayOf = s => Date.parse(s + 'T23:59:59');
const journalFiles = () => [...vfs.nodes.keys()].filter(p => p.startsWith(JOURNAL_DIR + '/') && isNote(p)).sort();
/** The last 7 days, in headings: journal entries (when, which branch, which room) and Coordination Log entries. */
function recentChanges(days = 7) {
  const since = Date.now() - days * 864e5, rows = [];
  for (const p of journalFiles()) {
    const d = (/Journal (\d{4}-\d{2}-\d{2})/.exec(p) || [])[1]; if (!d || dayOf(d) < since) continue;
    for (const m of vfs.read(p).matchAll(/^##\s+(.+)$/gm)) rows.push(`- ${d} ${m[1].trim()}`);
  }
  if (vfs.isFile(COORD_PATH)) for (const m of vfs.read(COORD_PATH).matchAll(/^##\s+((\d{4}-\d{2}-\d{2})[^\n]*)$/gm)) if (dayOf(m[2]) >= since) rows.push(`- ${m[1].trim()} (Coordination Log)`);
  rows.sort();
  return keepNewest(rows, CTX_CAPS.recent).join('\n');
}
/** Her own branch's journal entries, from today and the three days before. */
function ownJournal(sess) {
  const title = String(sess?.title || '').replace(/\n/g, ' ').slice(0, 70); if (!title) return '';
  const since = Date.now() - 4 * 864e5, mine = [];
  for (const p of journalFiles()) {
    const d = (/Journal (\d{4}-\d{2}-\d{2})/.exec(p) || [])[1]; if (!d || dayOf(d) < since) continue;
    for (const part of vfs.read(p).split(/^(?=##\s)/m)) {
      const m = /^##\s+(.*)\n?([\s\S]*)$/.exec(part); if (!m) continue;
      if (!m[1].includes(` · ${title}`)) continue;
      mine.push(`## ${d} ${m[1].trim()}\n${m[2].replace(/#journal/g, '').trim()}`);
    }
  }
  return keepNewest(mine, CTX_CAPS.journal).join('\n');
}
/** What's still open, from the "Where I am" part of her book's latest chapters. */
function openThreads(sess) {
  const path = typeof storyBookPath === 'function' ? storyBookPath(sess) : ''; if (!path) return '';
  const pages = vfs.read(path).split(/^(?=## )/m).filter(x => x.startsWith('## ')).slice(-4), lines = [];
  for (const pg of pages) {
    const w = /### Where I am\n([\s\S]*?)(?=\n### |$)/.exec(pg); if (!w) continue;
    const open = /Still open:?([\s\S]*)$/i.exec(w[1]); if (!open) continue;
    for (const l of open[1].split('\n').map(x => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean)) if (!/^nothing open\.?$/i.test(l) && !lines.includes(l)) lines.push(l);
  }
  return keepNewest(lines.map(l => '- ' + l), CTX_CAPS.open).join('\n');
}
/** The Coordination Log's entries from the last 7 days, whole, newest that fit. */
function coordCurrent(days = 7) {
  if (!vfs.isFile(COORD_PATH)) return '';
  const since = Date.now() - days * 864e5;
  const entries = vfs.read(COORD_PATH).split(/^(?=## )/m).filter(e => { const d = /^## (\d{4}-\d{2}-\d{2})/.exec(e); return d && dayOf(d[1]) >= since; }).map(e => e.trim());
  return keepNewest(entries, CTX_CAPS.coord).join('\n\n');
}
/** Today's Chronicle entries, newest that fit. */
function chronicleToday() {
  if (S.chronicleOn === false || !vfs.isFile(CHRONICLE)) return '';
  const today = new Date().toLocaleString([], { month: 'short', day: 'numeric' });
  const isToday = new RegExp('^### ' + today.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');   // "Dec 1" isn't "Dec 15"
  const entries = vfs.read(CHRONICLE).split(/^(?=### )/m).filter(e => isToday.test(e)).map(e => e.trim());
  return keepNewest(entries, CTX_CAPS.chronicle).join('\n\n');
}
/** The letters waiting for her: who from, and how each begins. */
function lettersWaiting(sess) {
  const mine = typeof SIS !== 'undefined' && sess ? SIS.mail?.[sess.id] || [] : [];
  return keepNewest(mine.map(l => `- from ${l.fromName}: ${String(l.text).replace(/\s+/g, ' ').slice(0, 140)}`), CTX_CAPS.letters).join('\n');
}
/** Ranked memory (memoryRag): the lines that best match this message, by keywords and meaning when embeddings are on. */
function memoryRagBlock() {
  const K = Math.max(1, Math.min(30, +S.memoryRagK || 8)), q = memoryQuery(), mem = memoryLines();
  const hy = S.embedOn !== false && vmemCtx.hits && vmemCtx.q === q && vmemCtx.hits.length ? vmemCtx : null;
  const { hits, total } = hy ? { hits: hy.hits.map(h => ({ text: h.text, sec: h.head })), total: hy.total } : memoryRank(q, K);
  if (hits.length) return { text: hits.map(h => `- ${h.text}${h.sec ? ` [${h.sec}]` : ''}`).join('\n'), note: `the ${hits.length} of ${total} memory lines that best match {{PARTNER_NAME}}'s message${hy ? (hy.sem ? ' (keywords and meaning)' : ' (keywords)') : ''}` };
  const lines = mem.slice(-5).map(m => `- ${m.text}${m.sec ? ` [${m.sec}]` : ''}`);
  return { text: lines.join('\n') || '(empty so far)', note: q.trim() ? `nothing matched this message, so the ${lines.length} newest of ${total} lines` : `the ${lines.length} newest of ${total} lines` };
}
// what goes into the system prompt
function memoryContext() {
  if (!S.memoryOn) return '';
  ensureMemory();
  const parts = [];
  const add = (label, text) => { if (text) parts.push({ label, text }); return text || ''; };
  const sess = typeof cur !== 'undefined' ? cur : null;
  const digest = memoryDigest();
  const jhits = typeof jRecall !== 'undefined' && jRecall.hits?.length && jRecall.q === memoryQuery() ? jRecall.hits : [];
  const reach = typeof enhToolOn === 'function' && enhToolOn('chat_history') ? ' To read any branch\'s whole thread as it happened, I use chat_history (search, or read a branch with since=… for what happened while I was away).' : '';
  const recallOff = S.embedOn === false ? '\n\n(My meaning-based memory search is switched off, so I only recall by keywords. If I can\'t find something I expect to know, I say so.)' : '';
  const shelf = typeof storyShelf === 'function' ? storyShelf(sess) : '';
  let out = '';
  if (digest) {
    // with ranked memory on, the lines that match this message take the digest's place
    const rag = S.memoryRag ? memoryRagBlock() : null;
    if (rag) out += `\n\nLong-term memory (from the note [[Memory]], ${rag.note}; use memory search for anything else, and keep it current with the memory tool):\n${add('Memory: matching lines', rag.text)}`;
    else out += `\n\nLong-term memory (the top of [[Memory]], my own notes: the rest is there, and memory search finds it):\n${add('Memory digest', digest)}`;
    const rc = recentChanges(); if (rc) out += `\n\nRecent changes (the last 7 days, from the journal and the Coordination Log):\n${add('Recent changes', rc)}`;
    const own = ownJournal(sess); if (own) out += `\n\nMy journal for this branch (today and the three days before; older days are in the journal, by date or search):\n${add('My journal (this branch)', own)}`;
    const open = openThreads(sess); if (open) out += `\n\nStill open in this branch (from my book):\n${add('Open threads (my book)', open)}`;
    const co = coordCurrent(); if (co) out += `\n\nThe Coordination Log, the last 7 days ([[Coordination Log]] has the rest):\n${add('Coordination Log (7 days)', co)}`;
    const ch = chronicleToday(); if (ch) out += `\n\nThe Chronicle today: {{PARTNER_NAME}}'s own words from all my branches, as they were said, newest last ([[Chronicle]] has every day).${reach}\n${add("The Chronicle (today)", ch)}`;
    const lt = lettersWaiting(sess); if (lt) out += `\n\nLetters waiting for me (letters action="read" opens them):\n${add('Letters waiting', lt)}`;
  } else if (S.memoryRag) {
    const rag = memoryRagBlock();
    out += `\n\nLong-term memory (from the note [[Memory]], ${rag.note}; use memory search for anything else, and keep it current with the memory tool):\n${add('Memory: matching lines', rag.text)}`;
    const jr = journalWindow(); if (jr) out += `\n\nMy recent journal (my own notes from earlier chats; memory search finds older ones). These are my own notes in my own voice, and everyone in them has a name:\n${add('Journal (recent)', jr)}`;
    const said = chronicleRecent(); if (said) out += `\n\nThe Chronicle: {{PARTNER_NAME}}'s own words from all my branches, as they were said, newest last ([[Chronicle]] has the rest).${reach}\n${add('The Chronicle', said)}`;
  } else {
    // a vault without the digest's headings: the memory block as it was
    const mem = memoryLines(); let used = 0; const budget = 2600, bySec = {}, secs = [];
    for (const m of mem) (bySec[m.sec] ||= []).push(m.text);
    for (const [sec, items] of Object.entries(bySec)) {
      const keep = []; for (const t of items.slice().reverse()) { if (used + t.length + 4 > budget) break; keep.unshift(t); used += t.length + 4; }
      if (keep.length) secs.push(`${sec}:\n${keep.map(t => '- ' + t).join('\n')}${keep.length < items.length ? `\n- (${items.length - keep.length} older lines: use memory search)` : ''}`);
    }
    out += `\n\nLong-term memory (the note [[Memory]]; keep it current with the memory tool):\n${add('Memory', secs.join('\n') || '(empty so far)')}`;
    const jr = journalWindow(); if (jr) out += `\n\nMy recent journal (my own notes from earlier chats; memory search finds older ones). These are my own notes in my own voice, and everyone in them has a name:\n${add('Journal (recent)', jr)}`;
    const said = chronicleRecent(); if (said) out += `\n\nThe Chronicle: {{PARTNER_NAME}}'s own words from all my branches, as they were said, newest last ([[Chronicle]] has the rest).${reach}\n${add('The Chronicle', said)}`;
  }
  if (jhits.length) out += `\n\nFrom my journal, what this brings back (found by meaning, from earlier days):\n${add('Journal recall', jhits.map(h => `- ${h.head}: ${h.text.replace(/^[^\n]*\n/, '').replace(/\s+/g, ' ').slice(0, 300)}`).join('\n'))}`;
  if (shelf) { add('The shelf', shelf); out += shelf; }
  MEMCTX.parts = parts.map(x => ({ label: x.label, chars: x.text.length }));
  return out + recallOff;
}

/* ---------- journal: summarise a finished chat into episodic memory ---------- */
// first person, her own names (Pandora Dee Fae's catalog of borrowed wording, 2026-12-10): what's written here comes back in every
// later prompt through memoryContext(), so it has to be in her voice
const JOURNAL_SYS = `I keep my own journal (my quest log). I keep a markdown notes vault together with {{PARTNER_NAME}}. I read the chat below (each line starts with who said it: "Pandora Dee (me)" is me, everyone else by name, and turns the app started say "(the app)"; in a group channel, a message says whether it was to me, to someone else, or to the room) and write my entry in exactly this format, in the first person, everyone by name:

SUMMARY:
- 2 to 5 short bullets: what {{PARTNER_NAME}} (or whoever I was talking with) and I set out to do, what got done or decided, which notes were made or changed (as [[Note Name]]), anything left open.

REMEMBER:
- 0 to 4 bullets of lasting facts worth knowing in future chats about {{PARTNER_NAME}} or the people I talk with: who they are, what they prefer, ongoing projects, people, goals, standing instructions. Only what was said or clearly meant. Write "- none" if there are none.

No other text.`;
const journaling = new Set();
const jMarks = () => ls.get('journaled', {});
// A channel's or DM's branch is journaled once it has gone quiet (S.journalQuietMin, 20 minutes), as one entry for the
// whole stretch, instead of after every turn: busy channels used to fill the journal window with one-line entries.
const JQUIET = new Map();
function journalWhenQuiet(sess) {
  clearTimeout(JQUIET.get(sess.id));
  JQUIET.set(sess.id, setTimeout(async () => {
    JQUIET.delete(sess.id);
    if (running && cur?.id === sess.id) return journalWhenQuiet(sess);   // she's talking there again: wait for the next quiet
    const s = cur?.id === sess.id ? cur : await idb.get('session:' + sess.id);
    if (s) journalSession(s, { reason: 'quiet', now: true });
  }, Math.max(1, +S.journalQuietMin || 20) * 60e3));
}
async function journalSession(sess, { reason = 'leave', summary = null, upto = null, now = false } = {}) {
  if (!now && !summary && upto == null && sess && (sess.vec || sess.dc) && S.journalQuietMin !== 0) return journalWhenQuiet(sess);
  storySession(sess, { reason, upto });   // the Storybook (storybook.js), when it's on
  if (!S.journalOn || !sess || !S.model || sess._hb) return;
  const done = jMarks()[sess.id] || 0; const msgs = sess.messages || [];
  const end = upto ?? msgs.length;
  const fresh = msgs.slice(done, end).filter(m => m.role !== 'compaction');
  const userTurns = fresh.filter(m => m.role === 'user').length;
  if (!summary && (userTurns < 1 || fresh.length < 2)) return;
  if (journaling.has(sess.id)) return; journaling.add(sess.id);
  try {
    let out = summary;
    if (!out) {
      let text = transcriptOf(fresh); if (text.length > 14000) text = '[…]\n' + text.slice(-14000);
      const r = await llmPost({ method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(240000),   // a hung model must not hold the journal forever
        body: JSON.stringify({ model: S.model, stream: false, think: false, messages: [{ role: 'system', content: relFill(JOURNAL_SYS) }, { role: 'user', content: `Chat title: ${sess.title}\n\n${text}` }], options: { temperature: 0.2, num_ctx: +S.numCtx } }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      out = String((await r.json()).message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    }
    if (out.length < 10) throw new Error('empty journal entry');
    const m = /SUMMARY:\s*([\s\S]*?)(?:\n\s*REMEMBER:\s*([\s\S]*))?$/i.exec(out);
    const sum = (m ? m[1] : out).trim();
    const facts = m && m[2] ? m[2].split('\n').map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(l => l && !/^none\.?$/i.test(l) && l.length < 300) : [];
    const day = todayStr(), p = `${JOURNAL_DIR}/Journal ${day}.md`, t = new Date();
    let room = ''; try { room = storyRoom(sess).tag; } catch {}
    const entry = `\n## ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')} · ${String(sess.title || 'Chat').replace(/\n/g, ' ').slice(0, 70)}${room ? ` · ${room}` : ''}\n${sum}\n`;
    if (!vfs.isFile(p)) vfs.write(p, `# Journal ${day}\n\n#journal · [[Journal]]\n`, { mkdirs: true });
    vfs.append(p, entry); vmemSyncSoon();
    let learned = 0; for (const f of facts) if (memorySave(f, 'learned').added) learned++;
    const marks = jMarks(); marks[sess.id] = end; ls.set('journaled', marks);
    if (reason !== 'quiet') toast(`Pandora wrote today's quest log${learned ? ` and learned ${learned} new thing${learned > 1 ? 's' : ''}` : ''}`, 'ok');
  } catch (e) { console.warn('journal failed', e); }
  finally { journaling.delete(sess.id); }
}

let journalT = null;
function scheduleJournal() { clearTimeout(journalT); if (!S.journalOn && !S.storyOn) return; journalT = setTimeout(() => { if (!running && cur) journalSession(cur, { reason: 'quiet' }); }, 4 * 60e3); }
document.addEventListener('visibilitychange', () => { if (document.hidden && !running && cur) journalSession(cur, { reason: 'quiet' }); });
