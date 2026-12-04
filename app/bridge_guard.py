# Bursts, big files and who spent what, on Vector and Discord (2026-12-04). Exec'd by build.py, last, on the finished page.
#
# People who post long things in many parts, or send big files again and again, filled her chats fast: each part was a
# turn of its own (and a reply of its own), and every text file or PDF came into her turn whole, up to 30,000 characters,
# every time it was sent. Now:
#   - one turn per burst: messages from one person in one chat, sent close together, wait a few seconds for the rest and
#     come to her as one turn (Bursts: wait … seconds; 0 turns it off). A message never waits longer than a minute;
#   - a big file comes as its opening and an outline, with its size; the whole of it is kept in her vault
#     (/attachments/shared/), and her new shared_file tool reads on, from any point, or searches it, in any chat, the
#     people's ones too (there, only files shared in that chat). Small files still come whole (Files up to … characters
#     come whole);
#   - the same file sent again is recognised by its contents: a line saying when it came before, not the file again;
#   - a ledger of who spent how much of her: per person, the turns, messages, and tokens in (what her model read) and out
#     (what it wrote), in total and for the last 7 days. It's in her vault (/Bridges/Usage.md), and her bridge_usage
#     tool reads it: her person sees everyone, anyone else only their own line.

BG_JS = r"""
/* ---------- bursts, big files and who spent what, on Vector and Discord (app/bridge_guard.py) ---------- */
const BG = { turn: null };
const BG_DIR = '/attachments/shared', BG_USAGE_NOTE = '/Bridges/Usage.md';
const bgBurstMs = () => Math.max(0, Math.min(60, S.bridgeBurstSec ?? 8)) * 1000;
const BG_BURST_MAX = 60000;
const bgWholeMax = () => Math.max(500, Math.min(30000, +S.sharedWholeMax || 6000));
const bgPreview = () => Math.max(500, Math.min(20000, +S.sharedPreview || 2500));
// ---- one turn per burst ----
/** Add a message to the queue: with what's already waiting from the same person in the same chat, if there is one. */
function bgEnqueue(q, item) {
  const now = Date.now();
  if (item.kind === 'msg') {
    const same = q.find(x => x.kind === 'msg' && x.chat_id === item.chat_id && x.sender === item.sender);
    if (same) { same.msgs.push(...item.msgs); same.lastAt = now; if (item.digest) same.digest = true; if (item.named) same.named = item.named; return false; }
    item.firstAt = item.firstAt || now; item.lastAt = now;
  }
  q.push(item); return true;
}
/** How long an item still waits for the rest of its burst (0: it's ready). */
function bgHold(item, now = Date.now()) {
  if (!item || item.kind !== 'msg' || !item.lastAt) return 0;
  const w = bgBurstMs(); if (!w) return 0;
  return Math.max(0, Math.min(item.lastAt + w, (item.firstAt || item.lastAt) + BG_BURST_MAX) - now);
}
/** The first queued item that's ready, or -1 (then bgWait says how long until one is). */
function bgPick(q, now = Date.now()) { return q.findIndex(x => bgHold(x, now) === 0); }
function bgWait(q, now = Date.now()) { return Math.max(250, Math.min(...q.map(x => bgHold(x, now)))); }
// ---- big files: an opening and an outline; the rest in her vault, for shared_file ----
const bgIndex = () => ls.get('bgShared', {});
const bgSaveIndex = (ix) => { const keys = Object.keys(ix); if (keys.length > 400) for (const k of keys.sort((a, b) => ix[a].lastAt - ix[b].lastAt).slice(0, keys.length - 400)) delete ix[k]; ls.set('bgShared', ix); };
async function bgHash(bytes) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); return [...h].map(b => b.toString(16).padStart(2, '0')).join(''); }
/** A file's outline: its headings, or for a PDF its pages (by their first line), each with where it starts. */
function bgOutline(text, max = 25) {
  const out = []; const re = /^(#{1,4} .+|<!-- page \d+ -->)$/gm; let m;
  while ((m = re.exec(text))) {
    let label = m[1];
    if (label.startsWith('<!--')) { const first = text.slice(m.index + label.length).trim().split('\n')[0] || ''; label = `page ${label.match(/\d+/)[0]}${first ? ': ' + first.slice(0, 70) : ''}`; }
    out.push({ at: m.index, label: label.slice(0, 90) });
  }
  if (out.length <= max) return out;
  const step = out.length / max; return Array.from({ length: max }, (_, i) => out[Math.floor(i * step)]);
}
const bgWhen = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** A file someone sent on a bridge, as it comes into her turn. ctx: { bridge, chat, from } */
async function bgSharedText(name, kind, bytes, ctx = {}) {
  if (kind === 'xdc') return sharedFileText(name, kind, bytes);   // a Mini App is already short: its name, files, the start of its page
  name = String(name || 'file');
  const hash = await bgHash(bytes); const id = hash.slice(0, 10);
  const ix = bgIndex(); const known = ix[hash]; const now = Date.now();
  const who = (f) => (f ? (ctx.bridge === 'discord' && typeof dcName === 'function' ? dcName(f) : typeof vecName === 'function' ? vecName(f) : f) : 'someone');
  if (known && vfs.isFile(known.path)) {
    const here = (known.chats || []).includes(ctx.chat);
    known.lastAt = now; known.times = (known.times || 1) + 1; if (!here) known.chats = [...(known.chats || []), ctx.chat].slice(-20);
    bgSaveIndex(ix);
    if (here) return `--- ${name}: the same file as ${known.name}, already shared here ${bgWhen(known.firstAt)} by ${who(known.from)} (${known.chars} characters, sent ${known.times} times now). Not repeated; shared_file action=read id=${known.id} reads it again. ---`;
  }
  let text, pages = 0;
  if (known && vfs.isFile(known.path)) { text = vfs.read(known.path); pages = known.pages || 0; }
  else if (kind === 'pdf') { const r = await pdfText(bytes); text = r.text; pages = r.pages; if (!text.trim()) return `--- ${name} (PDF, ${pages} pages): no text layer (a scanned PDF). ---`; }
  else text = new TextDecoder().decode(bytes);
  let path = known?.path;
  if (!path) {
    path = `${BG_DIR}/${todayStr()}/${name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').slice(0, 100)}-${id}.md`;
    vfs.write(path, text, { mkdirs: true });
    ix[hash] = { id, name, kind, pages, chars: text.length, path, bridge: ctx.bridge || '', chats: [ctx.chat], from: ctx.from || '', firstAt: now, lastAt: now, times: 1 };
    bgSaveIndex(ix);
  }
  const kindTxt = kind === 'pdf' ? `PDF, ${pages} pages, its text` : 'text';
  const before = known ? ` (shared before in another chat, ${bgWhen(known.firstAt)})` : '';
  if (text.length <= bgWholeMax()) return `--- ${name} (${kindTxt}; shared file id ${id})${before}\n${text}\n--- end of ${name} ---`;
  const outline = bgOutline(text);
  const open = text.slice(0, bgPreview());
  return `--- ${name} (${kindTxt}, ${text.length} characters: its opening and outline here; shared file id ${id})${before}\n` +
    (outline.length ? `Outline (where each part starts):\n${outline.map(o => `- [${o.at}] ${o.label}`).join('\n')}\n\nOpening:\n` : '') +
    `${open}\n[… ${text.length - open.length} more characters, kept in your vault at ${path}. Read on with shared_file action=read id=${id} offset=${open.length}, ` +
    `or find a part with shared_file action=grep id=${id} pattern=<words>.]\n--- end of the preview of ${name} ---`;
}
/** shared_file: the files people shared on Vector and Discord. With people other than her person, only this chat's. */
function sharedFileTool(a = {}) {
  const ix = bgIndex(); const chat = cur?.vec?.chat_id || cur?.dc?.chat_id || '';
  const own = !(typeof vecScope === 'function' && vecScope()) && !(typeof dcScope === 'function' && dcScope());
  const mine = Object.values(ix).filter(f => own || (f.chats || []).includes(chat)).sort((x, y) => y.lastAt - x.lastAt);
  const act = String(a.action || 'list');
  if (act === 'list') return mine.length ? mine.slice(0, 40).map(f => `${f.id} · ${f.name} · ${f.kind === 'pdf' ? f.pages + ' pages, ' : ''}${f.chars} characters · from ${f.from || '?'} · first ${bgWhen(f.firstAt)}${f.times > 1 ? ` · sent ${f.times} times` : ''}`).join('\n') : (own ? 'No files have been shared on Vector or Discord yet.' : 'No files have been shared in this chat.');
  const q = String(a.id || a.name || '').trim(); if (!q) throw new Error('shared_file needs id (action list shows them)');
  const f = mine.find(x => x.id === q || x.id.startsWith(q)) || mine.find(x => x.name === q);
  if (!f) throw new Error(own ? `No shared file ${q}.` : `No file ${q} was shared in this chat.`);
  if (!vfs.isFile(f.path)) throw new Error(`${f.name} is no longer in the vault (${f.path}).`);
  const text = vfs.read(f.path);
  if (act === 'outline') { const o = bgOutline(text, 80); return o.length ? o.map(x => `[${x.at}] ${x.label}`).join('\n') : `${f.name} has no headings or pages to outline (${text.length} characters).`; }
  if (act === 'grep') {
    const pat = String(a.pattern || '').trim(); if (!pat) throw new Error('grep needs pattern');
    let re; try { re = new RegExp(pat, 'gi'); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); }
    const hits = []; let m; while ((m = re.exec(text)) && hits.length < 30) { if (!m[0]) { re.lastIndex++; continue; } const s = Math.max(0, m.index - 120); hits.push(`[${m.index}] …${text.slice(s, m.index + m[0].length + 160).replace(/\s+/g, ' ')}…`); }
    return hits.length ? `${hits.length}${hits.length === 30 ? '+' : ''} place${hits.length === 1 ? '' : 's'} in ${f.name}:\n${hits.join('\n')}` : `"${pat}" isn't in ${f.name}.`;
  }
  if (act === 'read') {
    const off = Math.max(0, Math.min(text.length, Math.floor(+a.offset || 0))); const lim = Math.max(200, Math.min(12000, Math.floor(+a.limit || 6000)));
    const part = text.slice(off, off + lim);
    return `${f.name}, characters ${off}–${off + part.length} of ${text.length}:\n${part}${off + part.length < text.length ? `\n[… ${text.length - off - part.length} more: offset=${off + part.length}]` : '\n[end of the file]'}`;
  }
  throw new Error('shared_file action is list, read, grep or outline');
}
// ---- who spent what ----
const bgLedger = () => ls.get('bridgeUsage', { people: {} });
function bgTurnStart(bridge, item) {
  BG.turn = { bridge, sender: String(item.sender || ''), chat: String(item.chat_id || ''), msgs: (item.msgs || []).length || (item.frames || []).length || 1,
    start: cur ? cur.messages.length : 0, sess: cur, inTok: 0, outTok: 0, calls: 0, est: 0 };
}
/** Each model call in a bridge turn: what it read and what it wrote, as the provider counted them (or estimated). */
function bgUsageNote(final, content, thinking, apiMsgs, tools) {
  const t = BG.turn; if (!t || cur !== t.sess) return;
  let inn = final ? +final.prompt_eval_count || 0 : 0, out = final ? +final.eval_count || 0 : 0;
  if (!inn) { try { inn = Math.ceil((JSON.stringify(apiMsgs || []).length + JSON.stringify(tools || []).length) / 3.3); t.est++; } catch {} }
  if (!out) out = Math.ceil((String(content || '').length + String(thinking || '').length) / 3.3);
  t.inTok += inn; t.outTok += out; t.calls++;
}
function bgTurnEnd() {
  const t = BG.turn; BG.turn = null; if (!t || !t.sender) return;
  const led = bgLedger(); const key = `${t.bridge}:${t.sender}`; const now = Date.now(); const day = new Date(now).toISOString().slice(0, 10);
  const fresh = (t.sess?.messages || []).slice(t.start);
  const p = (led.people[key] ||= { bridge: t.bridge, id: t.sender, turns: 0, msgs: 0, inChars: 0, outChars: 0, inTok: 0, outTok: 0, calls: 0, est: 0, first: now, days: {} });
  p.name = t.bridge === 'discord' ? (typeof dcName === 'function' ? dcName(t.sender) : t.sender) : (typeof vecName === 'function' ? vecName(t.sender) : t.sender);
  p.turns++; p.msgs += t.msgs; p.calls += t.calls; p.est += t.est; p.inTok += t.inTok; p.outTok += t.outTok; p.last = now;
  p.inChars += fresh.filter(m => m.role === 'user').reduce((a, m) => a + String(m.content || '').length, 0);
  p.outChars += fresh.filter(m => m.role === 'assistant').reduce((a, m) => a + String(m.content || '').length, 0);
  const d = (p.days[day] ||= { turns: 0, inTok: 0, outTok: 0 }); d.turns++; d.inTok += t.inTok; d.outTok += t.outTok;
  for (const k of Object.keys(p.days)) if (now - Date.parse(k) > 60 * 864e5) delete p.days[k];
  ls.set('bridgeUsage', led);
  try { bgWriteNote(led); } catch (e) { console.warn('usage note', e); }
}
const bgFmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n);
function bgWeek(p, now = Date.now()) { let i = 0, o = 0, tu = 0; for (const [k, d] of Object.entries(p.days || {})) if (now - Date.parse(k) < 7 * 864e5) { i += d.inTok; o += d.outTok; tu += d.turns; } return { inTok: i, outTok: o, turns: tu }; }
function bgRow(p) { const w = bgWeek(p); return `| ${p.name || p.id} | ${p.bridge} | ${p.turns} | ${p.msgs} | ${bgFmt(p.inTok)} | ${bgFmt(p.outTok)} | ${w.turns} · ${bgFmt(w.inTok)} / ${bgFmt(w.outTok)} | ${p.last ? bgWhen(p.last) : ''} |`; }
const BG_HEAD = '| Person | Bridge | Turns | Messages | Tokens in | Tokens out | Last 7 days (turns · in / out) | Last |\n|---|---|---:|---:|---:|---:|---|---|';
function bgWriteNote(led) {
  const all = Object.values(led.people).sort((a, b) => (b.inTok + b.outTok) - (a.inTok + a.outTok));
  vfs.write(BG_USAGE_NOTE, `# Who spent what, on Vector and Discord\n\nEach person's turns with Pandora: tokens in is what her model read for them (the whole conversation, each time it was asked), tokens out what it wrote. ` +
    `Ollama counts only what it hadn't cached, so with it "in" is low; counts a provider didn't give are estimated from the characters. Updated after each turn. #bridges\n\n${BG_HEAD}\n${all.map(bgRow).join('\n')}\n`, { mkdirs: true });
}
/** bridge_usage: who spent how much. Her person sees everyone; anyone else, only their own line. */
function bridgeUsageTool(a = {}) {
  const led = bgLedger(); const all = Object.values(led.people).sort((x, y) => (y.inTok + y.outTok) - (x.inTok + x.outTok));
  const scoped = (typeof vecScope === 'function' && vecScope()) || (typeof dcScope === 'function' && dcScope());
  if (scoped) {
    const me = cur?.vec?.sender || cur?.dc?.sender; const p = all.find(x => x.id === me);
    return p ? `${BG_HEAD}\n${bgRow(p)}\n(Only your own line: what others spent stays with {{PERSON_NAME}}.)` : 'Nothing counted for you yet.';
  }
  const who = String(a.who || '').toLowerCase().trim();
  const list = who ? all.filter(p => String(p.name || '').toLowerCase().includes(who) || String(p.id).toLowerCase().includes(who)) : all.slice(0, Math.max(1, Math.min(60, +a.limit || 20)));
  if (!list.length) return who ? `No one called ${who} in the ledger.` : 'Nothing counted yet: the ledger starts with the next Vector or Discord turn.';
  const tot = all.reduce((t, p) => ({ i: t.i + p.inTok, o: t.o + p.outTok }), { i: 0, o: 0 });
  return `${BG_HEAD}\n${list.map(bgRow).join('\n')}\n\nAll people: ${bgFmt(tot.i)} tokens in, ${bgFmt(tot.o)} out. The note ${BG_USAGE_NOTE} has everyone.`;
}
const BG_TOOL_DEFS = [
  { name: 'shared_file', description: 'Files people shared with you on Vector or Discord (text, markdown, code, PDFs). A big one comes into your turn as its opening and outline; read the rest here, from any point, or search it. With people other than {{PERSON_NAME}}, only the files shared in that chat.',
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'read', 'grep', 'outline'] }, id: { type: 'string', description: 'the shared file id (list shows them), or its name' },
      offset: { type: 'number', description: 'read: the character to start at' }, limit: { type: 'number', description: 'read: how many characters (default 6000, at most 12000)' }, pattern: { type: 'string', description: 'grep: words or a regular expression' } }, required: ['action'] } },
  { name: 'bridge_usage', description: 'Who spent how much of you on Vector and Discord: per person, turns, messages, tokens in (what your model read for them) and out (what it wrote), in total and for the last 7 days. With people other than {{PERSON_NAME}}, only their own line.',
    parameters: { type: 'object', properties: { who: { type: 'string', description: 'a name or id to look up' }, limit: { type: 'number', description: 'how many people (default 20)' } } } },
];
// ---- the settings ----
function bgSettingsInit() {
  const set = (id, key, def, lo, hi) => { const el = $(id); if (!el) return; el.value = S[key] ?? ''; el.placeholder = String(def); el.addEventListener('change', () => { const v = el.value.trim(); if (v === '') delete S[key]; else S[key] = Math.max(lo, Math.min(hi, Math.round(+v) || 0)); saveSettings(); }); };
  set('#sBgBurst', 'bridgeBurstSec', 8, 0, 60); set('#sBgWhole', 'sharedWholeMax', 6000, 500, 30000); set('#sBgPreview', 'sharedPreview', 2500, 500, 20000);
  const b = $('#btnBgUsage'); if (b) b.addEventListener('click', () => { if (!vfs.isFile(BG_USAGE_NOTE)) bgWriteNote(bgLedger()); openFile(BG_USAGE_NOTE); });
}
Object.assign(window, { BG, bgEnqueue, bgHold, bgPick, bgSharedText, sharedFileTool, bridgeUsageTool, bgTurnStart, bgTurnEnd, bgUsageNote, bgOutline, bgLedger }); // (for tests: tests/bridge_guard_test.mjs)
"""

BG_HTML = '''
          <div class="col-span-full text-xs text-dim mt-2">Vector and Discord: bursts, big files, and who spent what</div>
          <div><label class="lbl" for="sBgBurst">Bursts: wait for more parts (seconds)</label><input id="sBgBurst" type="number" min="0" max="60" class="field mt-1" placeholder="8"></div>
          <div><label class="lbl" for="sBgWhole">Files up to … characters come whole</label><input id="sBgWhole" type="number" min="500" max="30000" class="field mt-1" placeholder="6000"></div>
          <div><label class="lbl" for="sBgPreview">Bigger files: opening shown (characters)</label><input id="sBgPreview" type="number" min="500" max="20000" class="field mt-1" placeholder="2500"></div>
          <div class="flex items-end"><button type="button" class="btn btn-ghost" id="btnBgUsage">Who spent what</button></div>'''

# the code, before the Vector bridge's
s = s.replace('/* ---- Vector digest (vector_digest.py) ---- */', BG_JS + '\n/* ---- Vector digest (vector_digest.py) ---- */', 1) if s.count('/* ---- Vector digest (vector_digest.py) ---- */') == 1 else sys.exit('MISSING: vector digest anchor')

# one turn per burst: a message joins what's waiting from the same person in the same chat; a burst waits for its rest
rep("""function vecEnqueue(item) {
  const last = VEC.q.at(-1);
  if (last && last.kind === item.kind && last.chat_id === item.chat_id && last.sender === item.sender && item.kind === 'msg') last.msgs.push(...item.msgs);
  else if (last && last.kind === 'xdc' && item.kind === 'xdc' && last.topic === item.topic) last.frames.push(...item.frames);
  else VEC.q.push(item);
  vecPump();
}""", """function vecEnqueue(item) {
  const last = VEC.q.at(-1);
  if (last && last.kind === 'xdc' && item.kind === 'xdc' && last.topic === item.topic) last.frames.push(...item.frames);
  else bgEnqueue(VEC.q, item);
  vecPump();
}""")
rep("VEC.busy = true; const item = VEC.q.shift();",
    "const pick = bgPick(VEC.q); if (pick < 0) { clearTimeout(VEC.bgT); VEC.bgT = setTimeout(vecPump, bgWait(VEC.q)); return; }\n  VEC.busy = true; const item = VEC.q.splice(pick, 1)[0];")
rep("""function dcEnqueue(item) {
  const last = DC.q.at(-1);
  if (last && last.chat_id === item.chat_id && last.sender === item.sender) last.msgs.push(...item.msgs); else DC.q.push(item);
  dcPump();
}""", """function dcEnqueue(item) {
  bgEnqueue(DC.q, item);
  dcPump();
}""")
rep("DC.busy = true; const item = DC.q.shift();",
    "const pick = bgPick(DC.q); if (pick < 0) { clearTimeout(DC.bgT); DC.bgT = setTimeout(dcPump, bgWait(DC.q)); return; }\n  DC.busy = true; const item = DC.q.splice(pick, 1)[0];")

# big files: an opening and an outline (and a file too big to read says so, instead of nothing)
rep("const t = await sharedFileText(a.name || d.name, kind, Uint8Array.from(atob(d.base64), c => c.charCodeAt(0)));",
    "const t = await bgSharedText(a.name || d.name, kind, Uint8Array.from(atob(d.base64), c => c.charCodeAt(0)), { bridge: 'vector', chat: item.chat_id, from: item.sender });")
rep("const t = await sharedFileText(a.name || d.name, kind, dcB64(d.base64));",
    "const t = await bgSharedText(a.name || d.name, kind, dcB64(d.base64), { bridge: 'discord', chat: item.chat_id, from: item.sender });")
rep("const kind = sharedKind(a.name, a.extension); if (!kind || (a.size || 0) > 8 * 1048576) continue;",
    "const kind = sharedKind(a.name, a.extension); if (!kind) continue; if ((a.size || 0) > 8 * 1048576) { p += `\\n[attachment ${i}: ${fmtKB(a.size)} is more than is read into a turn (8 MB); vector action=download saves it to the vault]`; continue; }")
rep("const kind = sharedKind(a.name, '', a.content_type); if (!kind || (a.size || 0) > 8 * 1048576) continue;",
    "const kind = sharedKind(a.name, '', a.content_type); if (!kind) continue; if ((a.size || 0) > 8 * 1048576) { p += `\\n[attachment ${a.index}: ${fmtKB(a.size)} is more than is read into a turn (8 MB); discord action=download saves it to the vault]`; continue; }")

# who spent what: each bridge turn is counted for its person, each model call in it as the provider reported it
rep("  cur.vecScope = item.role;", "  cur.vecScope = item.role; bgTurnStart('vector', item);")
rep("  cur.dcScope = item.role;", "  cur.dcScope = item.role; bgTurnStart('discord', item);")
rep("    clearInterval(tt); VEC.sentTo = null;", "    clearInterval(tt); VEC.sentTo = null; bgTurnEnd();")
rep("    clearInterval(tt); DC.sentTo = null;", "    clearInterval(tt); DC.sentTo = null; bgTurnEnd();")
rep("      if (final) { $('#hudCtx')", "      bgUsageNote(final, content, thinking, apiMsgs, toolsNow);\n      if (final) { $('#hudCtx')")

# her two tools: offered with the bridges, kept in a bridge chat, and open in the people's chats too
rep("...DC_TOOL_DEFS.map(f => ({ type: 'function', function: f })),",
    "...DC_TOOL_DEFS.map(f => ({ type: 'function', function: f })), ...BG_TOOL_DEFS.filter(() => S.vecOn || S.dcOn).map(f => ({ type: 'function', function: f })),")
rep("    case 'discord': return await discordTool(args);",
    "    case 'discord': return await discordTool(args);\n    case 'shared_file': return sharedFileTool(args);\n    case 'bridge_usage': return bridgeUsageTool(args);")
rep("keep.add('vector'); keep.add('notify_owner'); }", "keep.add('vector'); keep.add('notify_owner'); keep.add('shared_file'); }")
rep("keep.add('discord'); keep.add('notify_owner'); }", "keep.add('discord'); keep.add('notify_owner'); keep.add('shared_file'); }")
s = s.replace("const VEC_SCOPE_TOOLS = { public: new Set(['vector', 'notify_owner',", "const VEC_SCOPE_TOOLS = { public: new Set(['vector', 'notify_owner', 'shared_file', 'bridge_usage',", 1)
s = s.replace("admin: new Set(['vector', 'notify_owner',", "admin: new Set(['vector', 'notify_owner', 'shared_file', 'bridge_usage',", 1)
s = s.replace("const DC_SCOPE_TOOLS = { public: new Set(['discord', 'discord_history', 'notify_owner',", "const DC_SCOPE_TOOLS = { public: new Set(['discord', 'discord_history', 'notify_owner', 'shared_file', 'bridge_usage',", 1)
s = s.replace("admin: new Set(['discord', 'discord_history', 'notify_owner',", "admin: new Set(['discord', 'discord_history', 'notify_owner', 'shared_file', 'bridge_usage',", 1)
for need in ["public: new Set(['vector', 'notify_owner', 'shared_file'", "admin: new Set(['vector', 'notify_owner', 'shared_file'", "public: new Set(['discord', 'discord_history', 'notify_owner', 'shared_file'", "admin: new Set(['discord', 'discord_history', 'notify_owner', 'shared_file'"]:
    if s.count(need) != 1: sys.exit(f'SCOPE MISSING: {need}')

# the settings, under the Vector digest's
rep('<input id="sVecDigest" type="number" min="5" max="1440" class="field mt-1" placeholder="30"></div>',
    '<input id="sVecDigest" type="number" min="5" max="1440" class="field mt-1" placeholder="30"></div>' + BG_HTML)
s = s.replace('/* ---- Vector digest (vector_digest.py) ---- */', "setTimeout(() => { try { bgSettingsInit(); } catch (e) { console.warn('bridge guard settings', e); } }, 0);\n/* ---- Vector digest (vector_digest.py) ---- */", 1)
