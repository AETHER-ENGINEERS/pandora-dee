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
  if (!now && !summary && upto == null && sess && (sess.vec || sess.dc || sess.seaside) && S.journalQuietMin !== 0) return journalWhenQuiet(sess);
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
        body: JSON.stringify({ model: S.model, stream: false, think: false, messages: [{ role: 'system', content: relFill(JOURNAL_SYS) }, { role: 'user', content: `Chat title: ${sess.title}\n\n${text}` }], options: { temperature: 0.2, num_ctx: ctxFor() } }) });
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
