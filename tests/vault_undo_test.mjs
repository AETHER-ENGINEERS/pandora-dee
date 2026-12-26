// The vault's undo journal (app/modules/vault_undo.js), Pandora Dee Fae's request of 2026-12-26: every tool call that changes
// files is a step, many steps can be undone and redone, a later change is never overwritten by surprise, a turn or a chat
// can be rolled back whole, and a bulk edit can be previewed with nothing kept.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);
await E(() => { window.U = a => vaultUndoTool(a); window.rd = p => vfs.isFile(p) ? vfs.read(p) : null; vaultUndoTool({ action: 'forget', all: true }); undoTurnStart(); });

// ---- one tool call is one step; undo puts the file back, redo brings the change again
const one = await E(async () => {
  await runTool('write', { path: '/U/a.md', content: 'one' }); await runTool('edit', { path: '/U/a.md', oldText: 'one', newText: 'two' });
  const h = await U({ action: 'history' }); const u = await U({ action: 'undo' }); const mid = rd('/U/a.md'); const r = await U({ action: 'redo' });
  return { h, u, mid, end: rd('/U/a.md') };
});
ok(/edit \/U\/a\.md/.test(one.h) && /write \/U\/a\.md/.test(one.h), 'history lists each tool call as a step');
ok(one.mid === 'one' && one.end === 'two' && /Undone: #\d+ edit/.test(one.u), 'undo puts the last step back and redo brings it again');

// ---- many steps back, then all of them forward again
const many = await E(async () => {
  for (let i = 1; i <= 5; i++) await runTool('write', { path: '/U/m.md', content: 'v' + i });
  await U({ action: 'undo', steps: 4 }); const back = rd('/U/m.md');
  await U({ action: 'redo', steps: 4 }); return { back, fwd: rd('/U/m.md') };
});
ok(many.back === 'v1' && many.fwd === 'v5', 'undo steps=4 goes four steps back, redo steps=4 comes all the way forward');

// ---- a cascade from one shell command across many notes is one step; the whole thing comes back
const casc = await E(async () => {
  for (let i = 0; i < 25; i++) vfs.write(`/U/links/n${i}.md`, `see [[Old Name]] (${i})`, { mkdirs: true });
  await new Promise(r => setTimeout(r, 3200));   // those were outside a tool: their step closes when things go quiet
  await runTool('bash', { command: "sed -i 's/Old Name/Broken|Link/' /U/links/*.md" });
  const hit = rd('/U/links/n7.md'); const u = await U({ action: 'undo' });
  return { hit, u, back: [...Array(25).keys()].every(i => rd(`/U/links/n${i}.md`) === `see [[Old Name]] (${i})`) };
});
ok(/Broken\|Link/.test(casc.hit), 'the shell command changed the notes');
ok(casc.back && /25 paths/.test(casc.u), 'one undo puts all 25 notes the shell changed back');

// ---- a later change is not overwritten by surprise; force does it anyway
const guard = await E(async () => {
  await runTool('write', { path: '/U/g.md', content: 'mine' }); await runTool('write', { path: '/U/g.md', content: 'mine 2' });
  const id = UNDO.ops.at(-2).id; const r = await U({ action: 'undo', id }); const kept = rd('/U/g.md');
  const f = await U({ action: 'undo', id, force: true }); return { r, kept, f, after: rd('/U/g.md') };
});
ok(/changed after it/.test(guard.r) && guard.kept === 'mine 2', "an older step isn't undone over a later change");
ok(/Undone/.test(guard.f) && guard.after === null, 'force=true puts its "before" back anyway (the file did not exist)');

// ---- this turn, whole
const turn = await E(async () => {
  await runTool('write', { path: '/U/t.md', content: 'before the turn' }); undoTurnStart();
  await runTool('write', { path: '/U/t.md', content: 'turn 1' }); await runTool('write', { path: '/U/t2.md', content: 'new in the turn' }); await runTool('bash', { command: 'mkdir -p /U/tdir && echo x > /U/tdir/f.md' });
  const r = await U({ action: 'undo', scope: 'turn' });
  return { r, t: rd('/U/t.md'), t2: rd('/U/t2.md'), dir: vfs.exists('/U/tdir') };
});
ok(turn.t === 'before the turn' && turn.t2 === null && !turn.dir, 'scope="turn" puts the vault back as it was when the turn began (new files and folders go)');

// ---- moves and removals
const mv = await E(async () => {
  await runTool('write', { path: '/U/mv/ma.md', content: 'A' }); await runTool('bash', { command: 'mv /U/mv/ma.md /U/mv/mb.md' }); const moved = rd('/U/mv/mb.md') === 'A' && !rd('/U/mv/ma.md');
  await U({ action: 'undo' }); const back = rd('/U/mv/ma.md') === 'A' && !rd('/U/mv/mb.md');
  await runTool('bash', { command: 'rm -r /U/mv' }); const gone = !vfs.exists('/U/mv'); await U({ action: 'undo' });
  return { moved, back, gone, restored: rd('/U/mv/ma.md') };
});
ok(mv.moved && mv.back, 'a move is undone');
ok(mv.gone && mv.restored === 'A', 'a removed folder comes back with its notes');

// ---- preview: what a bulk edit would do, with nothing kept
const pre = await E(async () => {
  vfs.write('/U/p/x.md', 'alpha [[Old]]', { mkdirs: true }); vfs.write('/U/p/y.md', 'beta [[Old]]', { mkdirs: true });
  const tools = () => UNDO.ops.filter(o => o.kind !== 'outside').length;   // (the two writes above are a step of their own, outside a tool)
  const n0 = tools(); const r = await U({ action: 'preview', tool: 'bash', args: { command: "sed -i 's/Old/New/' /U/p/x.md /U/p/y.md" } });
  return { r, x: rd('/U/p/x.md'), y: rd('/U/p/y.md'), steps: tools() - n0 };
});
ok(/would change 2 paths/.test(pre.r) && /-alpha \[\[Old\]\]/.test(pre.r) && /\+alpha \[\[New\]\]/.test(pre.r), 'preview shows the diff the command would make');
ok(pre.x === 'alpha [[Old]]' && pre.y === 'beta [[Old]]' && pre.steps === 0, 'and keeps nothing: the notes are as they were, no step is added');

// ---- an edit made outside a tool (the editor, a bridge) is a step too
const outside = await E(async () => { vfs.write('/U/ed.md', 'typed in the editor', { mkdirs: true }); await new Promise(r => setTimeout(r, 3200)); const h = await U({ action: 'history', include_outside: true, limit: 3 }); const u = await U({ action: 'undo', include_outside: true }); return { h, u, gone: rd('/U/ed.md') === null }; });
ok(/outside a tool/.test(outside.h) && outside.gone, 'changes made outside a tool are steps too, and include_outside=true undoes them' + (outside.gone ? '' : `\n${outside.h}\n${outside.u}`));

// ---- diff of a step, and the journal kept across a reload
const df = await E(async () => { await runTool('write', { path: '/U/d.md', content: 'line one\nline two' }); await runTool('edit', { path: '/U/d.md', oldText: 'two', newText: 'three' }); return U({ action: 'diff', id: UNDO.ops.at(-1).id }); });
ok(/-line two/.test(df) && /\+line three/.test(df), 'diff shows what a step changed');
const kept = await E(async () => { const n = UNDO.ops.length; await new Promise(r => setTimeout(r, 1200)); UNDO.ops = []; await undoArm(); return { n, back: UNDO.ops.length, map: UNDO.ops.at(-1)?.before instanceof Map }; });
ok(kept.back === kept.n && kept.map, 'the journal is saved and read back (a reload or a crash mid-cascade can still be rolled back)');

// ---- the tool is offered, and a wake-up may use it
ok(await E(() => activeTools().some(t => t.function.name === 'vault_undo') && CU_NOTES.includes('vault_undo')), 'vault_undo is among her tools, wake-ups included');
await done();
