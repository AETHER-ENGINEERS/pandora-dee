/* =====================================================================
   FLOWS TAB
   ===================================================================== */
const FUI = { view: 'list', flow: null, path: null, dirty: false, mode: 'steps', open: new Set(), runId: null, bad: new Map(), rt: 0 };
const flowsPanel = () => $('#flowsPanel');
function flowsBadge() { const b = $('#flowBadge'); if (!b) return; const n = FlowRuns.active.size; b.hidden = !n; b.textContent = n; }
function flowRunUi(run, final) {
  if (FUI.view !== 'run' || FUI.runId !== run.id) return;
  clearTimeout(FUI.rt); if (final) flowsRender(); else FUI.rt = setTimeout(flowsRender, 120);
}
function flowsRender() {
  const el = flowsPanel(); if (!el) return;
  const st = el.parentElement?.scrollTop || 0;
  el.innerHTML = FUI.view === 'edit' ? flowEdHtml() : FUI.view === 'run' ? flowRunHtml() : flowListHtml();
  if (FUI.view === 'edit') flowEdSync();
  if (el.parentElement && FUI.keepScroll) el.parentElement.scrollTop = st; FUI.keepScroll = false;
}
const fStatus = s => `<span class="fl-st fl-st-${esc(s)}">${s === 'ok' ? '✓ ok' : s === 'error' ? '✗ error' : s === 'running' ? '● running' : s === 'stopped' ? '■ stopped' : s === 'skipped' ? '– skipped' : esc(s)}</span>`;
function flowListHtml() {
  const all = flowList(); const recent = FlowRuns.recent.slice(0, 8);
  const active = [...FlowRuns.active.values()];
  return `<div class="flex items-center justify-between gap-2"><div class="pane-h">Rituals</div><div class="flex gap-1"><button class="btn btn-ghost" data-fa="ask">Ask Pandora</button><button class="btn btn-solid cut cut-sm" data-fa="new">+ New</button></div></div>
  <p class="hint leading-relaxed">Chains of steps: Pandora's tools, JavaScript, shell commands, decisions, AI and logic. Start them here, on a schedule, when a leaf changes, from the shell (<span class="mono text-cy">ritual run Name</span>), from scripts (<span class="mono text-cy">pandora.ritual()</span>) or over the API. Saved as JSON in <span class="mono">${FLOW_DIR}</span>.</p>
  <div class="fl-new" id="flNew" hidden><div class="lbl">Start from</div>${FLOW_EXAMPLES.map((x, i) => `<button type="button" class="fl-ex" data-fa="example" data-i="${i}"><b>${esc(x.name)}</b>${x.description ? `<span>${esc(x.description)}</span>` : ''}</button>`).join('')}</div>
  ${active.length ? `<div class="fl-active">${active.map(r => `<button type="button" class="fl-runrow" data-fa="openrun" data-id="${r.id}">${fStatus('running')} <b>${esc(r.flow)}</b> <span class="hint">${r.steps.length} steps so far</span></button>`).join('')}</div>` : ''}
  <div class="flex flex-col gap-2" id="flCards">${all.length ? all.map(f => {
    const last = FlowRuns.recent.find(r => r.path === f._path);
    return `<div class="sched-card fl-card ${f.enabled === false ? 'off' : ''}" data-path="${esc(f._path)}">
      <div class="flex items-center gap-2"><span class="sched-name flex-1 min-w-0 truncate">${esc(f.name)}</span>${f.trigger?.type && f.trigger.type !== 'manual' ? `<label class="sched-switch" title="${f.enabled === false ? 'Off: tap to turn on' : 'On: tap to turn off'}"><input type="checkbox" data-fa="toggle" ${f.enabled === false ? '' : 'checked'} aria-label="Enable ${esc(f.name)}"><span></span></label>` : ''}</div>
      <div class="mono text-[11.5px] text-cy">${f._bad ? '<span class="text-rd">invalid JSON: ' + esc(f._bad) + '</span>' : esc(flowTriggerText(f))}</div>
      ${f.description ? `<div class="sched-prompt">${esc(f.description)}</div>` : ''}
      <div class="hud">${flowCount(f.steps)} step${flowCount(f.steps) === 1 ? '' : 's'} · ${last ? `last ${fStatus(last.status)} ${esc(relTime(last.started))}` : 'never run'}</div>
      <div class="flex gap-1 flex-wrap"><button class="btn btn-ghost" data-fa="run">Run</button><button class="btn btn-ghost" data-fa="edit">Edit</button><button class="btn btn-ghost" data-fa="dup">Duplicate</button><button class="btn btn-ghost" data-fa="del">Delete</button></div>
    </div>`; }).join('') : `<div class="text-sm text-dim leading-relaxed border border-dashed border-line p-4">No rituals yet. Press <b class="text-yl">+ New</b> to start from an example, or ask Pandora: <span class="mono text-cy">build a ritual that summarises my inbox every morning</span>.</div>`}</div>
  ${recent.length ? `<div class="pane-h mt-2">Recent runs</div><div class="flex flex-col">${recent.map(r => `<button type="button" class="fl-runrow" data-fa="openrun" data-id="${r.id}">${fStatus(r.status)} <b>${esc(r.flow)}</b> <span class="hint">${esc(relTime(r.started))} · ${((r.ended - r.started) / 1000).toFixed(1)} s · ${esc(r.via)}</span></button>`).join('')}</div>` : ''}`;
}
function flowRunHtml() {
  const run = FlowRuns.active.get(FUI.runId) || FlowRuns.recent.find(r => r.id === FUI.runId);
  if (!run) return `<div><button class="btn btn-ghost" data-fa="back">← Rituals</button></div><p class="hint">That run is gone.</p>`;
  const show = v => { let s; try { s = typeof v === 'string' ? v : JSON.stringify(v, null, 2); } catch { s = String(v); } return esc(s ?? 'null'); };
  const live = run.status === 'running';
  return `<div class="flex items-center gap-2"><button class="btn btn-ghost" data-fa="back">← Rituals</button><div class="sched-name flex-1 min-w-0 truncate">${esc(run.flow)}</div>${live ? '<button class="btn btn-red" data-fa="stop">Stop</button>' : ''}${run.path && vfs.isFile(run.path) ? '<button class="btn btn-ghost" data-fa="editrun">Edit</button>' : ''}</div>
  <div class="hud">${fStatus(run.status)} · ${live ? 'running for ' + ((Date.now() - run.started) / 1000).toFixed(0) + ' s' : ((run.ended - run.started) / 1000).toFixed(2) + ' s'} · via ${esc(run.via)} · ${esc(new Date(run.started).toLocaleString())}</div>
  ${run.error ? `<div class="fl-err">${esc(run.error)}</div>` : ''}
  ${run.input != null ? `<details class="fl-io"><summary>Input</summary><pre>${show(run.input)}</pre></details>` : ''}
  <div class="pane-h mt-1">Steps</div>
  <div class="flex flex-col gap-1">${run.steps.length ? run.steps.map(s => `<details class="fl-srow ${s.status === 'error' ? 'bad' : ''}" style="margin-left:${Math.min(5, s.depth || 0) * 14}px"><summary>${fStatus(s.status)} <b>${esc(s.name)}</b> <span class="hint">${esc(FLOW_TYPES[s.type]?.label || s.type)}${s.ms ? ' · ' + s.ms + ' ms' : ''}${s.note ? ' · ' + esc(s.note) : ''}</span></summary>
    ${s.error ? `<div class="fl-err">${esc(s.error)}</div>` : ''}<div class="lbl">In</div><pre>${show(s.input)}</pre>${s.status !== 'running' ? `<div class="lbl">Out</div><pre>${show(s.output)}</pre>` : ''}${s.log ? `<div class="lbl">Log</div><pre>${esc(s.log)}</pre>` : ''}</details>`).join('') : '<p class="hint">No steps ran.</p>'}</div>
  ${!live ? `<div class="pane-h mt-2">Output</div><pre class="fl-out">${show(run.output)}</pre>` : ''}`;
}

