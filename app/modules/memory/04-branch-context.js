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

