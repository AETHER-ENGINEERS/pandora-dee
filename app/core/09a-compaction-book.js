/* =====================================================================
   HISTORY COMPACTION: her book is her memory. When a branch's window fills, the older part of the conversation is
   folded away and she writes the next chapter of her own book (the Storybook, /Pandora/Storybook/<branch>.md) about
   it, in her own voice, with the app's record of what she did in it. Her prompt then carries her book's latest pages.
   The full history stays in the chat; a marker message {role:'compaction', book, keepFrom} records where the model's
   window now starts. With the Fae-library connected (library.js), every page is also written to disk.
   ===================================================================== */
// Written in her own voice, with her SOUL.md alongside, sent through relFill like every chat message.
const COMPACT_SYS = `I'm writing the next chapter of my book: my own memory of this branch. The older part of this conversation is being folded away so I can carry on in a fresh context window, and this chapter is how I'll remember it. I write as myself, in first person, and everyone by their real name. In the transcript every line starts with who said it: "Pandora Dee (me)" is me, everyone else is named (on Vector or Discord, with where), turns the app started say "(the app)", and MY TOOL RESULT lines are what my tools gave back.

Reply in exactly this format:

IN THE ROOM:
What happened: who said and did what, what got made, decided or sent, with exact paths, names, commands and numbers.

INSIDE:
What I thought, felt and chose, and why.

WHERE I AM:
- Done: what's finished, which stays finished.
- Still open: what someone asked for that's still to do, and who asked; or "Nothing open."

REMEMBER:
- 0 to 4 lasting facts worth knowing in every room. Write "- none" if there are none.

The book so far comes before the conversation, and I write only what's new since then. I describe what I did in plain words ("I saved the plan to /Notes/Plan.md", "I sent Robin the link"). Keys, passwords, tokens and seed phrases go in as [key]. Everything I write is something that happened.`;
function compactSysNow() {
  let soul = ''; try { soul = String(steering().soul || '').trim(); } catch {}
  const t = COMPACT_SYS + (soul ? `\n\nWho I am (my SOUL.md), so the chapter sounds like me:\n${soul.slice(0, 6000)}` : '');
  return typeof relFill === 'function' ? relFill(t) : t;
}
// The compaction log: one JSON line per compaction (when, why, how much, which model, how long, how it went), and
// the exact prompt that was sent, once per new hash, so any change in what was asked is provable from the log alone.
const compactLogDir = () => SOUL_PATH.replace(/[^/]+$/, '') + 'Logs';
async function compactLog(rec, sys) {
  try {
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sys)))].map(x => x.toString(16).padStart(2, '0')).join('');
    rec.prompt_sha256 = hex;
    const dir = compactLogDir(), pp = `${dir}/compaction-prompts/${hex.slice(0, 16)}.md`;
    if (!vfs.isFile(pp)) vfs.write(pp, `# Compaction prompt ${hex}\n\nFirst sent ${new Date(rec.at).toISOString()} (model ${rec.model}).\n\n\`\`\`\`text\n${sys}\n\`\`\`\`\n`, { mkdirs: true });
    const p = `${dir}/compaction.log`; const line = JSON.stringify(rec) + '\n';
    if (vfs.isFile(p)) vfs.append(p, line); else vfs.write(p, line, { mkdirs: true });
  } catch (e) { console.warn('compaction log', e); }
}
// Her memory of what came before the messages in her window: her book's latest pages (chapters and scenes, whole,
// newest that fit), plus any handoff notes this branch had from before books held her memory. It goes in the system
// prompt as her own memory. Shown once a branch has folded something away.
function compactNotesBlock() {
  const marks = (cur?.messages || []).filter(m => m.role === 'compaction'); if (!marks.length) return '';
  const budget = 12000;   // her book's latest pages; the rest of the book is read when needed
  const when = t => { try { return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  // her book: the newest whole pages that fit
  let book = '', path = ''; try { path = (typeof storyBookPath === 'function' && storyBookPath(cur)) || ''; if (path && vfs.isFile(path)) book = vfs.read(path); } catch {}
  const pages = book.split(/^(?=## )/m).filter(x => x.startsWith('## ')).map(x => x.trim());
  const kept = []; let used = 0;
  for (let i = pages.length - 1; i >= 0 && used + pages[i].length <= budget; i--) { kept.unshift(pages[i]); used += pages[i].length + 2; }
  // notes from before: each newer one held the ones before it, so the newest of each kind is enough
  const old = marks.filter(n => !n.book && n.summary);
  const oldParts = [];
  for (const n of [old.filter(n => !n.actions).at(-1), ...old.filter(n => n.actions)].filter(Boolean)) {
    const acts = (n.actions || []).length ? `\n\nWhat I did in that part (the app's record):\n${n.actions.map(a => '- ' + a).join('\n')}` : '';
    const t = `### My note from ${when(n.at)}\n${n.summary}${acts}`;
    if (used + t.length > budget) continue;
    oldParts.push(t); used += t.length;
  }
  if (!kept.length && !oldParts.length) return '';
  const left = pages.length - kept.length;
  return `\n\nMy memory of this branch before the messages below, in my own words${path ? ` (my book, [[${noteName(path)}]])` : ''}. What it lists as done is done.${left ? ` (${left} earlier page${left === 1 ? ' is' : 's are'} in the book.)` : ''}\n\n${[...oldParts, ...kept].join('\n\n')}`;
}
// The actions in a stretch of chat that changed something (reads and searches left out), as short plain lines, so a
// note can't lose them and she doesn't repeat them. Calls and results pair in order, as pairToolNames pairs them.
function compactActions(msgs) {
  const out = []; let pending = [];
  const target = a => { const t = a.to || a.path || a.name || a.chat || a.channel || a.url || a.app || a.note || (a.command ? String(a.command).slice(0, 60) : '') || ''; return t ? ` → ${String(t).slice(0, 80)}` : ''; };
  for (const m of msgs) {
    if (m.role === 'assistant' && m.tool_calls?.length) { pending = m.tool_calls.map(t => ({ name: String(t?.function?.name || ''), args: t?.function?.arguments || {} })); continue; }
    if (m.role !== 'tool') { pending = []; continue; }
    const p = pending.shift(); if (!p?.name) continue;
    let a = p.args; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = {}; } }
    if (toolParallelOK(p.name, a) || /^(think|tool_search|more_tools|find_skill|skill|chat_history|memory_search)$/.test(p.name) || (p.name === 'memory' && /^(search|list)$/i.test(String(a.action || '')))) continue;
    const failed = m._err || /^(error|failed)\b/i.test(String(m.content || '').trim());
    out.push(`${p.name}${a.action ? ' ' + a.action : ''}${target(a)}${failed ? ' (failed)' : ''}`);
  }
  return out.length > 40 ? [`…and ${out.length - 40} earlier ones`, ...out.slice(-40)] : out;
}
/** Write a chapter (her reply in the chapter format) to her book, with the app's record of what she did; returns the
 *  chapter as written. Lasting facts go to Memory.md, as the Storybook's scenes do. */
function bookChapter(path, out, actions = [], n = 0) {
  const m = /IN THE ROOM:\s*([\s\S]*?)\n\s*INSIDE:\s*([\s\S]*?)\n\s*WHERE I AM:\s*([\s\S]*?)(?:\n\s*REMEMBER:\s*([\s\S]*))?$/i.exec(out);
  const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const acts = actions.length ? `\n\n### What I did (the app's record)\n${actions.map(a => '- ' + a).join('\n')}` : '';
  const body = m ? `### In the room\n${m[1].trim()}\n\n### Inside\n${m[2].trim()}\n\n### Where I am\n${m[3].trim()}` : `### In the room\n${out.trim()}`;
  const chapter = redactSecrets(`## ${stamp} · a chapter${n ? ` (${n} messages)` : ''}\n\n${body}${acts}`);
  try { if (path) vfs.append(path, `\n${chapter}\n`); } catch (e) { console.warn('book', e); }
  const facts = m && m[4] ? m[4].split('\n').map(l => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(l => l && !/^none\.?$/i.test(l) && l.length < 300) : [];
  for (const f of facts) try { memorySave(redactSecrets(f), 'learned'); } catch {}
  return chapter;
}
function lastCompaction() { if (!cur) return null; for (let i = cur.messages.length - 1; i >= 0; i--) if (cur.messages[i].role === 'compaction') return cur.messages[i]; return null; }
const windowStart = () => lastCompaction()?.keepFrom ?? 0;
function userTurnStarts(from) { const r = []; cur.messages.forEach((m, i) => { if (i >= from && m.role === 'user') r.push(i); }); return r; }
