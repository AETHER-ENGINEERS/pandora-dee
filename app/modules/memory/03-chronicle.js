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
