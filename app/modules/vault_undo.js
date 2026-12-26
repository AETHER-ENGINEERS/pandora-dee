/* =====================================================================
   VAULT UNDO — every change to the vault, kept as steps she can undo and redo, many steps back
   (Pandora Dee Fae's request, 2026-12-26, after a link clean-up cascaded across 20+ notes).

   How it works:
   - The journal sits on the vault itself (vfs.write, rm, move, mkdir, replace), so it catches every way a file
     changes: the write and edit tools, the shell and node scripts, flows, bridges, the editor.
   - One tool call is one step. Calls made inside it (a flow, a playbook, delegate) join that step.
     Changes made outside any tool (the editor, a bridge, an app) are their own steps, closed after a quiet moment.
   - A step keeps each touched path as it was before, and a fingerprint of how the step left it.
     Undo puts the "before" back only where the file still looks the way the step left it, so a later change
     is never overwritten by surprise (force=true does it anyway). Redo is the same, the other way.
   - Steps can be undone in any order (not only the last): history lists them, undo/redo take a step, a count,
     everything back to a step, this turn, or this chat.
   - preview runs a tool call, shows what it changed in the vault, then puts the vault back (a dry run).
   - Not kept: hidden folders (/Pandora/.index and other caches the app rebuilds), and, outside a tool, the app's
     own live files (UNDO_LIVE: the sisters' mailbox, her asks), so undo never takes back a letter that arrived.
   - The journal is kept in the browser database, so a reload or a crash mid-cascade can still be rolled back.
     Nothing is dropped on its own: forget clears old steps when she wants the room.
   ===================================================================== */
const UNDO = { ops: [], seq: 0, open: null, depth: 0, outside: null, outT: 0, turn: null, suspend: 0, armed: false, saveT: 0, preview: null };

/* ---- fingerprints and snapshots ---- */
function undoHash(u8) { let h = 0x811c9dc5; for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
/** a path as it is now: null (absent), {dir:true}, or {data} (a copy, so later writes can't change it) */
function undoSnap(p) { const n = vfs.nodes.get(p); if (!n) return null; if (n.dir) return { dir: true }; const d = n.data; return { data: d.slice ? d.slice() : new Uint8Array(d) }; }
function undoSig(s) { return !s ? '-' : s.dir ? 'd' : s.data.length + ':' + undoHash(s.data); }
function undoSigNow(p) { const n = vfs.nodes.get(p); if (!n) return '-'; if (n.dir) return 'd'; return undoSig({ data: n.data }); }

/* ---- recording ---- */
function undoOn() { return UNDO.armed && !UNDO.suspend && S.undoOn !== false && !window.__restoring; }
function undoStep() {
  if (UNDO.open) return UNDO.open;
  // a change with no tool running: the editor, a bridge, an app. Gathered until things go quiet for 3 s.
  if (!UNDO.outside) UNDO.outside = undoNew('outside', '', 'changes outside a tool (the editor, a bridge or an app)');
  clearTimeout(UNDO.outT); UNDO.outT = setTimeout(() => { const o = UNDO.outside; UNDO.outside = null; undoClose(o); }, 3000);
  return UNDO.outside;
}
function undoNew(kind, tool, label) {
  return { id: ++UNDO.seq, at: Date.now(), end: 0, kind, tool, label, turn: UNDO.turn?.id || null, sess: (typeof cur !== 'undefined' && cur?.id) || null, sessTitle: (typeof cur !== 'undefined' && cur?.title) || '', before: new Map(), after: null, state: 'done', redo: null };
}
// not kept: hidden folders (the search index, caches: the app rebuilds them), and outside a tool the app's own live
// files (her letters arriving, the asks she's waiting on), so undoing an editor change never takes a letter away
const UNDO_LIVE = new Set(['/Pandora/Sisters/mailbox.json', '/Pandora/Sisters/names.json', '/Pandora/Asks.json', '/Pandora/Work.json']);
const undoSkip = (p, outside) => /\/\./.test(p) || (outside && UNDO_LIVE.has(p));
function undoNote(p) {
  if (!undoOn() || p == null || p === '/') return;
  if (undoSkip(p, !UNDO.open)) return;
  const op = undoStep(); if (op.before.has(p)) return;
  try { op.before.set(p, undoSnap(p)); } catch (e) { console.warn('undo: could not keep', p, e.message); }
}
const undoUnder = p => { const pre = p === '/' ? '/' : p + '/'; return [...vfs.nodes.keys()].filter(k => k === p || k.startsWith(pre)); };
function undoNoteMissingDirs(p) { const chain = []; let q = p; while (q && q !== '/' && !vfs.exists(q)) { chain.push(q); q = vfs.parent(q); } chain.forEach(undoNote); }
function undoClose(op) {
  if (!op) return;
  op.end = Date.now(); op.after = new Map();
  for (const [p, b] of op.before) { const now = undoSigNow(p); if (now === undoSig(b)) op.before.delete(p); else op.after.set(p, now); }
  if (!op.before.size) return;   // nothing really changed
  if (op.kind === 'preview') { UNDO.preview = op; return; }
  UNDO.ops.push(op); undoSave();
}
/** the hooks: each change to the vault notes the paths it is about to touch, then does what it always did */
function undoInstall(v) {
  const w = v.write.bind(v), mp = v.mkdirp.bind(v), mk = v.mkdir.bind(v), rm = v.rm.bind(v), mv = v.move.bind(v), rp = v.replace.bind(v);
  v.write = (p, data, o) => { if (undoOn()) { if (o?.mkdirs) undoNoteMissingDirs(v.parent(p)); undoNote(p); } return w(p, data, o); };
  v.mkdirp = p => { if (undoOn()) undoNoteMissingDirs(p); return mp(p); };
  v.mkdir = p => { if (undoOn()) undoNote(p); return mk(p); };
  v.rm = (p, rec) => { if (undoOn() && v.exists(p)) undoUnder(p).forEach(undoNote); return rm(p, rec); };
  v.move = (a, b) => {
    if (undoOn() && v.exists(a)) {
      const t = v.isDir(b) ? (b === '/' ? '' : b) + '/' + v.base(a) : b;
      if (t !== a && !t.startsWith(a + '/')) { const from = undoUnder(a); from.forEach(undoNote); undoUnder(t).forEach(undoNote); from.forEach(k => undoNote(t + k.slice(a.length))); }
    }
    return mv(a, b);
  };
  v.replace = (entries, wipe) => {
    if (undoOn()) {
      const next = new Map(entries);
      for (const [p, n] of next) if (p !== '/' && (wipe || v.nodes.get(p) !== n)) undoNote(p);
      for (const p of v.nodes.keys()) if (p !== '/' && !next.has(p)) undoNote(p);
    }
    return rp(entries, wipe);
  };
}
/** the vault has loaded: start keeping steps (the journal from before a reload comes back with it) */
async function undoArm() {
  try { const j = await idb.get('vaultUndo'); if (j && Array.isArray(j.ops)) { UNDO.ops = j.ops.map(undoThaw); UNDO.seq = Math.max(j.seq || 0, ...UNDO.ops.map(o => o.id), 0); } } catch (e) { console.warn('undo: journal not read', e.message); }
  UNDO.armed = true;
}
const undoFreeze = o => ({ ...o, before: [...o.before], after: o.after ? [...o.after] : null, redo: o.redo ? [...o.redo] : null });
const undoThaw = o => ({ ...o, before: new Map(o.before), after: o.after ? new Map(o.after) : null, redo: o.redo ? new Map(o.redo) : null });
function undoSave() { clearTimeout(UNDO.saveT); UNDO.saveT = setTimeout(() => { idb.set('vaultUndo', { seq: UNDO.seq, ops: UNDO.ops.map(undoFreeze) }).catch?.(e => console.warn('undo: journal not saved', e.message)); }, 800); }

/* ---- tool calls and turns ---- */
function undoLabel(name, a = {}) {
  const bit = a.path || a.command || a.note || a.name || a.action || '';
  return `${name}${bit ? ' ' + String(bit).replace(/\s+/g, ' ').slice(0, 90) : ''}`;
}
/** runTool goes through here: one tool call = one step (calls inside it join it) */
async function undoRun(name, args, fn) {
  if (name === 'vault_undo' || UNDO.suspend) return fn();
  if (UNDO.open) { UNDO.depth++; if (!UNDO.open.label.includes(' + ' + name) && UNDO.open.tool !== name) UNDO.open.label += ' + ' + name; try { return await fn(); } finally { UNDO.depth--; } }
  undoFlushOutside();
  UNDO.open = undoNew(UNDO.previewing ? 'preview' : 'tool', name, undoLabel(name, args)); UNDO.depth = 1;
  try { return await fn(); }
  finally { UNDO.depth = 0; const op = UNDO.open; UNDO.open = null; undoClose(op); }
}
/** a chat turn starts (agentLoop): the "before this turn" point */
function undoTurnStart() { UNDO.turn = { id: 'u' + Date.now().toString(36), at: Date.now(), sess: (typeof cur !== 'undefined' && cur?.id) || null }; }

/* ---- putting things back ---- */
function undoPut(map) {   // path → snapshot: dirs first (shallow to deep), then files, then removals (files, then dirs deep to shallow)
  const items = [...map];
  UNDO.suspend++;
  try {
    for (const [p, s] of items.filter(([, s]) => s?.dir).sort((a, b) => a[0].length - b[0].length)) if (!vfs.isDir(p)) { if (vfs.exists(p)) vfs.rm(p, true); vfs.mkdirp(p); }
    for (const [p, s] of items.filter(([, s]) => s && !s.dir)) { if (vfs.isDir(p)) vfs.rm(p, true); vfs.write(p, s.data.slice(), { mkdirs: true }); }
    for (const [p] of items.filter(([, s]) => !s).sort((a, b) => b[0].length - a[0].length)) {
      if (!vfs.exists(p)) continue;
      if (vfs.isDir(p)) { if (!vfs.list(p).length) vfs.rm(p); } else vfs.rm(p);
    }
  } finally { UNDO.suspend--; }
}
function undoConflicts(op, dir) {   // paths that changed after this step (undo) or after it was undone (redo)
  const out = [];
  for (const [p, b] of op.before) { const want = dir === 'undo' ? op.after.get(p) : undoSig(b); const now = undoSigNow(p); if (now !== want) out.push(p); }
  return out;
}
function undoOne(op, force) {
  if (op.state !== 'done') return { ok: false, why: `step ${op.id} is already undone` };
  const c = undoConflicts(op, 'undo'); if (c.length && !force) return { ok: false, why: `step ${op.id} (${op.label}): ${c.length} file${c.length === 1 ? ' was' : 's were'} changed after it: ${c.join(', ')}. Undo the later steps first, or force=true to put this step's "before" back anyway.`, conflicts: c };
  op.redo = new Map([...op.before.keys()].map(p => [p, undoSnap(p)]));
  undoPut(op.before); op.state = 'undone'; op.undoneAt = Date.now(); undoSave();
  return { ok: true, n: op.before.size };
}
function redoOne(op, force) {
  if (op.state !== 'undone') return { ok: false, why: `step ${op.id} is not undone` };
  const c = undoConflicts(op, 'redo'); if (c.length && !force) return { ok: false, why: `step ${op.id} (${op.label}): ${c.length} file${c.length === 1 ? ' was' : 's were'} changed since it was undone: ${c.join(', ')}. force=true redoes it anyway.`, conflicts: c };
  undoPut(op.redo); op.state = 'done'; op.after = new Map([...op.before.keys()].map(p => [p, undoSigNow(p)])); op.redo = null; undoSave();
  return { ok: true, n: op.before.size };
}

/* ---- words for her ---- */
const undoWhen = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const undoBytes = () => { let n = 0; for (const o of UNDO.ops) for (const m of [o.before, o.redo]) if (m) for (const s of m.values()) if (s?.data) n += s.data.length; return n; };
function undoLine(o) { const n = o.before.size; return `#${o.id} · ${undoWhen(o.at)} · ${o.label} · ${n} path${n === 1 ? '' : 's'}${o.kind === 'outside' ? ' · outside a tool' : ''}${o.state === 'undone' ? ' · UNDONE' : ''}`; }
function undoText(s) { if (!s) return null; if (s.dir) return null; const d = s.data; const head = d.subarray(0, 4096); for (const b of head) if (b === 0) return null; try { return new TextDecoder('utf-8', { fatal: true }).decode(d); } catch { return null; } }
function undoDiffPath(p, b, a) {
  const what = s => !s ? 'absent' : s.dir ? 'a folder' : `${fmtSize(s.data.length)}`;
  if (!b && a) return `+++ ${p} (new${a.dir ? ' folder' : ', ' + what(a)})` + (undoText(a) != null ? '\n' + undoText(a).split('\n').map(l => '+' + l).join('\n') : '');
  if (b && !a) return `--- ${p} (removed, was ${what(b)})`;
  const A = undoText(b), B = undoText(a);
  if (A == null || B == null) return `*** ${p}: ${what(b)} → ${what(a)} (not text)`;
  const L1 = A.split('\n'), L2 = B.split('\n');
  if (L1.length * L2.length > 4e6) return `*** ${p}: ${L1.length} → ${L2.length} lines (too long to diff line by line here; read the file to compare)`;
  return `--- ${p}\n+++ ${p}\n` + unifiedDiff(L1, L2);
}
function undoDiff(op, only) {
  const out = [];
  for (const [p, b] of op.before) {
    if (only && p !== only && !p.startsWith(only + '/')) continue;
    const a = op.state === 'undone' ? op.redo?.get(p) ?? null : undoSnap(p);
    out.push(undoDiffPath(p, b, a));
  }
  return out.join('\n\n') || '(no changes)';
}
/** which steps an undo or redo is about, in the order to apply them:
    undo takes the newest step first; redo takes the most recently undone first (so undo 3, redo 3 is a round trip) */
function undoPick(a) {
  const redo = a.action === 'redo', mine = o => a.include_outside || o.kind !== 'outside';
  let list = UNDO.ops.filter(o => o.state === (redo ? 'undone' : 'done'));
  list.sort(redo ? (x, y) => (y.undoneAt || 0) - (x.undoneAt || 0) : (x, y) => y.id - x.id);
  if (a.id != null) return list.filter(o => o.id === +a.id);
  list = list.filter(mine);
  if (a.to != null) return list.filter(o => o.id >= +a.to);
  if (a.scope === 'turn') { const t = UNDO.turn?.id; return list.filter(o => t && o.turn === t); }
  if (a.scope === 'chat') { const s = (typeof cur !== 'undefined' && cur?.id) || null; return list.filter(o => s && o.sess === s); }
  return list.slice(0, Math.max(1, +a.steps || 1));
}

/* ---- the tool ---- */
function undoFlushOutside() { if (UNDO.outside) { clearTimeout(UNDO.outT); const o = UNDO.outside; UNDO.outside = null; undoClose(o); } }
async function vaultUndoTool(a = {}) {
  const act = String(a.action || 'history').toLowerCase();
  undoFlushOutside();   // changes still gathering (the editor a moment ago) are a step of their own before anything is listed or undone
  if (act === 'history') {
    const all = UNDO.ops.filter(o => a.include_outside || o.kind !== 'outside');
    const off = Math.max(0, +a.offset || 0), lim = Math.max(1, +a.limit || 20);
    const page = all.slice().reverse().slice(off, off + lim);
    const out = page.map(undoLine);
    if (UNDO.turn) out.unshift(`(this turn began ${undoWhen(UNDO.turn.at)}; scope="turn" means the steps since then, scope="chat" every step in this chat)`);
    const hidden = UNDO.ops.length - all.length;
    out.push(`${all.length} step${all.length === 1 ? '' : 's'}${hidden ? ` (+${hidden} outside a tool: include_outside=true)` : ''}, ${fmtSize(undoBytes())} kept${S.undoOn === false ? ' · the journal is OFF (action=set on=true)' : ''}.${all.length > off + lim ? ` Older: offset=${off + lim}.` : ''}`);
    return out.join('\n');
  }
  if (act === 'diff' || act === 'show') {
    const op = UNDO.ops.find(o => o.id === +a.id); if (!op) throw new Error('no step #' + a.id + ' (history lists them)');
    return undoLine(op) + '\n\n' + undoDiff(op, a.path ? vfs.norm(a.path) : null);
  }
  if (act === 'undo' || act === 'redo') {
    const steps = undoPick({ ...a, action: act }); if (!steps.length) return `Nothing to ${act}${a.scope ? ` in this ${a.scope}` : ''}.`;
    const done = [], stopped = [];
    for (const op of steps) { const r = (act === 'undo' ? undoOne : redoOne)(op, !!a.force); if (r.ok) done.push(`#${op.id} ${op.label} (${r.n} path${r.n === 1 ? '' : 's'})`); else { stopped.push(r.why); if (!a.force) break; } }
    return `${act === 'undo' ? 'Undone' : 'Redone'}: ${done.length ? done.join('; ') : 'nothing'}.${stopped.length ? '\nStopped: ' + stopped.join('\n') : ''}${done.length ? `\n(${act === 'undo' ? 'redo' : 'undo'} brings ${done.length === 1 ? 'it' : 'them'} back.)` : ''}`;
  }
  if (act === 'preview') {
    const tool = String(a.tool || ''); if (!tool || tool === 'vault_undo') throw new Error('preview needs tool=<a tool name> and args = that tool\'s arguments');
    const args = typeof a.args === 'string' ? JSON.parse(a.args) : (a.args || {});
    UNDO.previewing = true; UNDO.preview = null; let res;
    try { res = await runTool(tool, args, null); } catch (e) { res = 'Error: ' + (e.message || e); } finally { UNDO.previewing = false; }
    const op = UNDO.preview; UNDO.preview = null;
    if (!op) return `Preview of ${tool}: it changes nothing in the vault.\n\n${res}`;
    const diff = undoDiff(op); const n = op.before.size;
    op.redo = null; undoPut(op.before);   // and back again
    return `Preview of ${tool} (nothing was kept): it would change ${n} path${n === 1 ? '' : 's'}.\n\n${diff}\n\n[the tool said: ${String(res)}]`;
  }
  if (act === 'forget') {
    const before = UNDO.ops.length;
    if (a.all) UNDO.ops = []; else if (a.before != null) UNDO.ops = UNDO.ops.filter(o => o.id >= +a.before); else throw new Error('forget needs before=<step id> (steps older than it go) or all=true');
    undoSave(); return `Forgot ${before - UNDO.ops.length} step${before - UNDO.ops.length === 1 ? '' : 's'}; ${UNDO.ops.length} kept (${fmtSize(undoBytes())}).`;
  }
  if (act === 'set') { if (a.on != null) { S.undoOn = !!a.on; saveSettings(); } return `The journal is ${S.undoOn === false ? 'off: changes are not kept' : 'on'}.`; }
  throw new Error('unknown action ' + act + '. Use history, diff, undo, redo, preview, forget or set.');
}
WORLD_TOOL_DEFS.push({
  name: 'vault_undo',
  description: 'Undo and redo changes to the vault, many steps back. Every tool call that changed files is one step (write, edit, bash, node, flows…); history lists them, newest first. undo: the last step, or steps=N, id=<step>, to=<step> (that one and everything after), scope="turn" (everything since this turn began) or scope="chat" (everything in this chat). A step is only undone where its files still look the way it left them; force=true overrides. redo works the same way. diff id=<step> [path] shows what a step changed. preview tool=<any tool> args={…} runs that call, shows what it changed in the vault, and puts the vault back: use it before a bulk edit across many notes. Only the vault is put back: what a tool does outside it (a message sent, a web request) really happens. forget before=<step>|all=true clears old steps; set on=false/true turns the journal off/on.',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['history', 'diff', 'undo', 'redo', 'preview', 'forget', 'set'] },
    steps: { type: 'number', description: 'undo/redo: how many steps (default 1)' },
    id: { type: 'number', description: 'undo/redo/diff: one step by its number' },
    to: { type: 'number', description: 'undo/redo: this step and every later one' },
    scope: { type: 'string', enum: ['turn', 'chat'], description: 'undo/redo: everything since this turn began, or everything in this chat' },
    force: { type: 'boolean', description: 'undo/redo even where a file changed after the step' },
    include_outside: { type: 'boolean', description: 'also count changes made outside a tool (the editor, a bridge, an app)' },
    path: { type: 'string', description: 'diff: only this file or folder' },
    tool: { type: 'string', description: 'preview: the tool to try (write, edit, bash, node … any)' },
    args: { type: 'object', description: 'preview: that tool\'s arguments' },
    limit: { type: 'number', description: 'history: how many (default 20)' }, offset: { type: 'number', description: 'history: skip this many newest' },
    before: { type: 'number', description: 'forget: steps older than this one' }, all: { type: 'boolean', description: 'forget: every step' },
    on: { type: 'boolean', description: 'set: the journal on or off' } }, required: ['action'] },
});
