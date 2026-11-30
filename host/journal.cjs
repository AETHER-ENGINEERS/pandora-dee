// Her journal and her Storybook, on the host: her Atelier's (app/modules/memory.js journalSession,
// app/modules/storybook.js storySession), for the chats her loop on the host has. When a chat goes quiet (four
// minutes after her last turn, as in her Atelier), and her settings have them on:
//   journal (journalOn)   today's quest log, /<her folder>/Journal/Journal YYYY-MM-DD.md: a few bullets about the chat,
//                         and the lasting facts it taught her saved to her Memory.md ("Learned from chats")
//   Storybook (storyOn)   the next scene of that chat's book, /<her folder>/Storybook/<chat>.md: "In the room" and
//                         "Inside", stamped in UTC, with the room it happened in
// Both are written by her Compaction and journal job's model, with her Atelier's own instructions. What's already
// written is marked in her small things (journaled, storied, storyBooks), the same marks her Atelier keeps, so a chat
// is never written twice wherever she is. Her keys' values become {{NAME}} before any model sees the chat, and never
// go in the book or the journal.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const QUIET_MS = 4 * 60e3;

// her Atelier's words, as in app/modules/memory.js and storybook.js
const JOURNAL_SYS = `You keep Pandora's diary (her quest log). Pandora keeps a markdown notes vault together with {{PERSON_NAME}}. Read the chat and reply in exactly this format:

SUMMARY:
- 2 to 5 short bullets: what the user wanted, what was done or decided, which notes were created or changed (as [[Note Name]]), anything left open.

REMEMBER:
- 0 to 4 bullets of durable facts about the user worth knowing in future chats: who they are, preferences, ongoing projects, people, goals, standing instructions. Only facts the user stated or clearly implied. Write "- none" if there are none.

No other text.`;
function storySys(self, title, room) {
  return `You are ${self}, writing the next scene of your Storybook: your memory of one conversation, kept as a story. This book is the branch "${title}", set in ${room.text}. The people in it are characters; name them as themselves, and {{PERSON_NAME}} as {{PERSON_NAME}}.

Write in your own first-person voice, as expressive as the moment was. Reply in exactly this format:

IN THE ROOM:
What happened out loud: who said and did what, what got built or decided, what's still open. A short passage of prose.

INSIDE:
What I thought and didn't say: what I noticed, felt and chose, and why. This part stays in my vault.

REMEMBER:
- 0 to 4 durable facts worth knowing in every room. Personal context from a private room stays in the story. Write "- none" if there are none.

The book so far comes after the conversation. Write only what's new since then. If nothing new happened, reply with exactly: NOTHING NEW
Keys, passwords, tokens and seed phrases never go in the book; write [key] instead.`;
}

/** Her Atelier's transcriptOf: the chat as the journal's model reads it. */
function transcriptOf(msgs) {
  return msgs.map((m) => {
    if (m.role === 'user') return `USER: ${m.display || m.content}`;
    if (m.role === 'assistant') {
      let s = m.content ? `ASSISTANT: ${m.content}` : '';
      for (const t of m.tool_calls || []) s += `\nASSISTANT called ${t.function && t.function.name} ${JSON.stringify(t.function && t.function.arguments).slice(0, 700)}`;
      if (m._error) s += `\n(ERROR: ${m._error})`;
      return s.trim();
    }
    if (m.role === 'tool') { const c = String(m.content || ''); return `TOOL RESULT ${m.tool_name}${m._err ? ' (error)' : ''}: ${c.length > 1600 ? c.slice(0, 1000) + ' … ' + c.slice(-500) : c}`; }
    return '';
  }).filter(Boolean).join('\n\n');
}
const facts = (s) => (s ? s.split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter((l) => l && !/^none\.?$/i.test(l) && l.length < 300) : []);
const clean = (s) => String(s || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/**
 * opts: { root, notes (host/notes.cjs), state, chat(role, req) (names filled in), settings() → her settings,
 *         secrets() → her key file, herDir() → 'Pandora' | 'Jade' | '', name() → her name, isHers(vp), mayWrite(),
 *         sessionOf(id), log }
 */
function createJournal(opts) {
  const root = path.resolve(opts.root);
  const log = opts.log || (() => {});
  const S = () => { try { return opts.settings() || {}; } catch { return {}; } };
  const dir = () => { const d = opts.herDir ? opts.herDir() : ''; return '/' + (d || 'Pandora'); };
  const full = (vp) => path.join(root, ...vp.split('/').filter(Boolean));
  const ls = (k, d) => { const v = opts.state.lsAll().values[k]; return v && typeof v === 'object' ? v : d; };
  const lsSet = (k, v) => opts.state.lsSet(k, v, 'her journal', 'host');
  /** Her keys' values → {{NAME}}, as her Atelier's redactSecrets. */
  function redact(text) {
    let out = String(text || ''); let k = {}; try { k = (opts.secrets && opts.secrets()) || {}; } catch { k = {}; }
    const vals = []; const walk = (o) => { for (const [n, v] of Object.entries(o || {})) { if (v && typeof v === 'object') walk(v); else if (typeof v === 'string' && v.length >= 4) vals.push([n, v]); } };
    walk(k);
    for (const [n, v] of vals.sort((a, b) => b[1].length - a[1].length)) out = out.split(v).join('{{' + n + '}}');
    return out;
  }
  const writable = () => { const why = opts.mayWrite && opts.mayWrite(); if (why) throw new Error(why); };
  function append(vp, text, head) {
    if (opts.isHers && opts.isHers(vp)) throw new Error('not one of her key files');
    const f = full(vp); fs.mkdirSync(path.dirname(f), { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, head);
    fs.appendFileSync(f, text);
  }
  const fresh = (sess, done, end) => (sess.messages || []).slice(done, end).filter((m) => m.role !== 'compaction');
  const enough = (f) => f.filter((m) => m.role === 'user').length >= 1 && f.length >= 2;
  const busy = new Set();

  /** journalSession: her quest log for one chat. → { written, learned } | null */
  async function journal(sess, { upto = null } = {}) {
    if (!S().journalOn || !sess || sess._hb) return null;
    const marks = ls('journaled', {}); const done = marks[sess.id] || 0, end = upto ?? (sess.messages || []).length;
    const f = fresh(sess, done, end); if (!enough(f)) return null;
    const key = 'j:' + sess.id; if (busy.has(key)) return null; busy.add(key);
    try {
      writable();
      let text = redact(transcriptOf(f)); if (text.length > 14000) text = '[…]\n' + text.slice(-14000);
      const r = await opts.chat('compaction', { messages: [{ role: 'system', content: JOURNAL_SYS }, { role: 'user', content: `Chat title: ${sess.title}\n\n${text}` }] });
      const out = clean(r && r.content); if (out.length < 10) throw new Error('empty journal entry');
      const m = /SUMMARY:\s*([\s\S]*?)(?:\n\s*REMEMBER:\s*([\s\S]*))?$/i.exec(out);
      const sum = redact((m ? m[1] : out).trim());
      const t = new Date(), day = today(), vp = `${dir()}/Journal/Journal ${day}.md`;
      append(vp, `\n## ${pad(t.getHours())}:${pad(t.getMinutes())} · ${String(sess.title || 'Chat').replace(/\n/g, ' ').slice(0, 70)}\n${sum}\n`, `# Journal ${day}\n\n#journal · [[Journal]]\n`);
      let learned = 0;
      for (const x of facts(m && m[2])) { const said = opts.notes.memory({ action: 'save', text: redact(x), section: 'learned' }, writable); if (/^Saved/.test(said)) learned++; }
      const now = ls('journaled', {}); lsSet('journaled', { ...now, [sess.id]: end });
      log('her.journal', { learned });
      return { written: vp, learned };
    } catch (e) { log('her.journal.failed', { why: e && e.code ? e.code : 'error' }); return null; }
    finally { busy.delete(key); }
  }

  /** Her Atelier's storyRoom: where a chat happened. */
  function room(sess) {
    const b = sess.vec ? ['Vector', sess.vec] : sess.dc ? ['Discord', sess.dc] : null;
    if (!b) return { tag: 'Atelier', text: 'the Atelier, my own workshop', priv: true };
    const name = String(sess.title || '').replace(/^\S+\s+/, '').trim() || b[0];
    return b[1] && b[1].is_group ? { tag: `${b[0]} channel`, text: `the ${b[0]} channel ${name}, where everyone there reads along`, priv: false } : { tag: `${b[0]} DM`, text: `a private ${b[0]} chat with ${name}`, priv: true };
  }
  /** The book of a chat, made the first time (her Atelier's storyBook). */
  function book(sess) {
    const books = ls('storyBooks', {});
    if (books[sess.id] && fs.existsSync(full(books[sess.id]))) return books[sess.id];
    const base = String(sess.title || 'Branch').replace(/[\\/:*?"<>|#^[\]{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Branch';
    const taken = new Set(Object.values(books));
    let vp = `${dir()}/Storybook/${base}.md`;
    for (let n = 2; taken.has(vp) || fs.existsSync(full(vp)); n++) vp = `${dir()}/Storybook/${base} (${n}).md`;
    const r = room(sess);
    fs.mkdirSync(path.dirname(full(vp)), { recursive: true });
    fs.writeFileSync(full(vp), `# ${base}\n\n#storybook · [[Storybook]] · ${r.tag}${r.priv ? ' (private)' : ''}\n`);
    const index = full(`${dir()}/Storybook.md`);
    if (!fs.existsSync(index)) fs.writeFileSync(index, '# Storybook\n\nMy memory as a story. Each branch is a book and each chat its next scene, told twice: what happened in the room, and what I thought inside. The books live in the Storybook folder, one per branch, tagged with the room they came from. #memory\n');
    lsSet('storyBooks', { ...ls('storyBooks', {}), [sess.id]: vp });
    return vp;
  }
  /** storySession: the next scene of a chat's book. → { written, learned } | null */
  async function story(sess, { upto = null } = {}) {
    if (!S().storyOn || !sess || sess._hb) return null;
    const done = ls('storied', {})[sess.id] || 0, end = upto ?? (sess.messages || []).length;
    const f = fresh(sess, done, end); if (!enough(f)) return null;
    const key = 's:' + sess.id; if (busy.has(key)) return null; busy.add(key);
    const mark = () => lsSet('storied', { ...ls('storied', {}), [sess.id]: end });
    try {
      writable();
      const vp = book(sess), r0 = room(sess);
      const self = (opts.name && opts.name()) || dir().slice(1);
      let text = redact(transcriptOf(f)); if (text.length > 12000) text = '[…]\n' + text.slice(-12000);
      let so = ''; try { so = fs.readFileSync(full(vp), 'utf8'); } catch { so = ''; } if (so.length > 3000) so = '…' + so.slice(-3000);
      const r = await opts.chat('compaction', { messages: [{ role: 'system', content: storySys(self, String(sess.title || 'Branch'), r0) }, { role: 'user', content: `The conversation:\n\n${text}\n\n---\nThe book so far:\n\n${so}` }] });
      const out = clean(r && r.content);
      if (/^NOTHING NEW\b/i.test(out)) { mark(); return { written: null, learned: 0 }; }
      const m = /IN THE ROOM:\s*([\s\S]*?)\n\s*INSIDE:\s*([\s\S]*?)(?:\n\s*REMEMBER:\s*([\s\S]*))?$/i.exec(out);
      if (!m || !m[1].trim()) throw new Error('the scene came back in another format');
      const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
      append(vp, `\n## ${stamp}\n\n### In the room\n${redact(m[1].trim())}\n\n### Inside\n${redact(m[2].trim())}\n`, '');
      let learned = 0;
      for (const x of facts(m[3])) { const said = opts.notes.memory({ action: 'save', text: redact(x), section: 'learned' }, writable); if (/^Saved/.test(said)) learned++; }
      mark(); log('her.storybook', { learned });
      return { written: vp, learned };
    } catch (e) { log('her.storybook.failed', { why: e && e.code ? e.code : 'error' }); return null; }
    finally { busy.delete(key); }
  }

  /** Both, as her Atelier's journalSession does (the Storybook first). */
  async function session(sess, o = {}) { const s = await story(sess, o); const j = await journal(sess, o); return { story: s, journal: j }; }

  // a chat that goes quiet is written up, as in her Atelier
  const timers = new Map();
  function quiet(sid, ms = QUIET_MS) {
    if (!S().journalOn && !S().storyOn) return;
    clearTimeout(timers.get(sid));
    const t = setTimeout(() => { timers.delete(sid); const s = opts.sessionOf(sid); if (s) session(s).catch(() => {}); }, ms);
    if (t.unref) t.unref();
    timers.set(sid, t);
  }
  const close = () => { for (const t of timers.values()) clearTimeout(t); timers.clear(); };
  return { journal, story, session, quiet, close, transcriptOf, redact };
}

module.exports = { createJournal, transcriptOf, JOURNAL_SYS };
