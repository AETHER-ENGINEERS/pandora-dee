/* ---------- triggers: schedule, note change ---------- */
const FlowTrig = { next: new Map(), sig: new Map(), busy: new Set(), timer: 0, nt: 0, files: '' };
function flowTriggerText(f) {
  const tr = f.trigger || {}; const off = f.enabled === false ? ' · off' : '';
  if (tr.type === 'schedule') { let d = String(tr.when || ''); try { const sp = Cron.fromText(cronMacro(d)); if (sp.cron) d = Cron.describe(sp.cron); } catch {} const n = FlowTrig.next.get(f._path); return `⏰ ${d}${n && f.enabled !== false ? ' · next ' + relTime(n) : ''}${off}`; }
  if (tr.type === 'note') return `✎ when ${tr.path || '?'} changes${off}`;
  return 'Manual';
}
function flowWatchPath(spec) { const raw = String(spec || '').trim(); if (!raw) return ''; const n = vfs.norm(raw.startsWith('/') ? raw : '/' + raw); return vfs.exists(n) ? n : (resolveNote(raw, null) || n); }
function flowWatchSig(spec) {
  const p = flowWatchPath(spec); if (!p) return '';
  if (vfs.isDir(p)) { const pre = p === '/' ? '/' : p + '/'; const out = []; for (const [k, n] of vfs.nodes) if (!n.dir && k.startsWith(pre) && !k.startsWith(FLOW_DIR + '/') && k !== CRON_LOG) out.push(k + '\u0001' + n.mtime); return out.sort().join('\u0002'); }
  const n = vfs.nodes.get(p); return n && !n.dir ? p + '\u0001' + n.mtime : '';
}
function flowSigDiff(a, b) {
  const m = s => new Map(String(s || '').split('\u0002').filter(Boolean).map(x => x.split('\u0001')));
  const A = m(a), B = m(b);
  return { changed: [...B].filter(([k, v]) => A.get(k) !== v).map(([k]) => k), removed: [...A.keys()].filter(k => !B.has(k)) };
}
function flowsChanged() { FlowTrig.next.clear(); flowsArm(); if (document.body.dataset.screen === 'flows' && FUI.view === 'list') flowsRender(); }
function flowsArm() {
  const now = Date.now();
  for (const f of flowList()) {
    if (f._bad || f.enabled === false) continue;
    const tr = f.trigger || {};
    if (tr.type === 'schedule' && !FlowTrig.next.has(f._path)) { try { const sp = Cron.fromText(cronMacro(String(tr.when || ''))); FlowTrig.next.set(f._path, sp.cron ? Cron.next(sp.cron, now) : null); } catch { FlowTrig.next.set(f._path, null); } }
    if (tr.type === 'note' && !FlowTrig.sig.has(f._path)) FlowTrig.sig.set(f._path, flowWatchSig(tr.path));
  }
}
function flowFire(f, input, via) {
  if (FlowTrig.busy.has(f._path)) return null;
  FlowTrig.busy.add(f._path);
  return flowRun(f, input, { via }).then(run => { if (run.status !== 'ok') schedNotify(`Ritual "${f.name}" failed`, String(run.error || '').slice(0, 180)); return run; })
    .finally(() => { FlowTrig.busy.delete(f._path); if (f.trigger?.type === 'note') FlowTrig.sig.set(f._path, flowWatchSig(f.trigger.path)); });
}
function flowTick() {
  const now = Date.now();
  for (const f of flowList()) {
    if (f._bad || f.enabled === false || f.trigger?.type !== 'schedule') continue;
    if (!FlowTrig.next.has(f._path)) { flowsArm(); continue; }
    const due = FlowTrig.next.get(f._path); if (!due || now < due) continue;
    try { FlowTrig.next.set(f._path, Cron.next(Cron.fromText(cronMacro(String(f.trigger.when))).cron, now)); } catch { FlowTrig.next.set(f._path, null); }
    flowFire(f, { trigger: 'schedule', at: new Date(due).toISOString() }, 'schedule');
  }
}
function flowNoteCheck() {
  const sig = flowFiles().map(p => p + ':' + vfs.nodes.get(p)?.mtime).join('|');
  if (sig !== FlowTrig.files) { FlowTrig.files = sig; flowsChanged(); }
  for (const f of flowList()) {
    if (f._bad || f.enabled === false || f.trigger?.type !== 'note' || FlowTrig.busy.has(f._path)) continue;
    const now = flowWatchSig(f.trigger.path), old = FlowTrig.sig.get(f._path);
    if (old === undefined) { FlowTrig.sig.set(f._path, now); continue; }
    if (now === old) continue;
    FlowTrig.sig.set(f._path, now);
    const d = flowSigDiff(old, now); if (!d.changed.length && !d.removed.length) continue;
    const path = flowWatchPath(f.trigger.path); const input = { trigger: 'note', path, changed: d.changed, removed: d.removed };
    if (vfs.isFile(path) && isNote(path)) { try { input.content = vfs.read(path).slice(0, 50000); } catch {} }
    flowFire(f, input, 'note');
  }
}
function flowsInit() {
  flowRecordsLoad().then(() => { if (document.body.dataset.screen === 'flows') flowsRender(); });
  FlowTrig.files = flowFiles().map(p => p + ':' + vfs.nodes.get(p)?.mtime).join('|');
  flowsArm();
  clearInterval(FlowTrig.timer); FlowTrig.timer = setInterval(flowTick, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flowTick(); });
  vfs.listeners.add(() => { clearTimeout(FlowTrig.nt); FlowTrig.nt = setTimeout(flowNoteCheck, 3000); });
}

