/* ---------- editor ---------- */
const pathGet = (o, p) => String(p).split('.').filter(Boolean).reduce((x, k) => x == null ? undefined : x[k], o);
function pathSet(o, p, v) { const ks = String(p).split('.'); let x = o; for (const k of ks.slice(0, -1)) { if (x[k] == null || typeof x[k] !== 'object') x[k] = {}; x = x[k]; } const last = ks.at(-1); if (v === undefined) delete x[last]; else x[last] = v; }
function flowEdOpen(f, path) { FUI.flow = JSON.parse(JSON.stringify(flowClean(f))); FUI.path = path || null; FUI.dirty = !path; FUI.view = 'edit'; FUI.mode = 'steps'; FUI.open = new Set(); FUI.bad = new Map(); FUI.keepScroll = false; flowsRender(); flowsPanel()?.parentElement?.scrollTo?.(0, 0); }
function flowEdHtml() {
  const f = FUI.flow; const tr = f.trigger || { type: 'manual' };
  const head = `<div class="flex items-center gap-2"><button class="btn btn-ghost" data-fa="back" id="flBack">← Rituals</button><input class="field fl-title flex-1 min-w-0" data-f="name" value="${esc(f.name || '')}" placeholder="Ritual name" aria-label="Ritual name"><button class="btn btn-solid cut cut-sm" data-fa="save">Save</button></div>
  <div class="flex items-center gap-2 flex-wrap"><div class="seg" role="group" aria-label="Editor"><button data-fa="mode" data-m="steps" aria-pressed="${FUI.mode === 'steps'}">Steps</button><button data-fa="mode" data-m="json" aria-pressed="${FUI.mode === 'json'}">JSON</button></div><span class="hint flex-1" id="flDirty">${FUI.dirty ? 'unsaved changes' : FUI.path ? esc(FUI.path) : ''}</span><button class="btn" data-fa="testrun">Run</button></div>
  <div class="fl-errs" id="flErrs" hidden></div>`;
  if (FUI.mode === 'json') return head + `<textarea class="field mono fl-json" id="flJson" rows="22" spellcheck="false" autocapitalize="off">${esc(JSON.stringify(flowClean(f), null, 2))}</textarea><div class="flex justify-end"><button class="btn" data-fa="applyjson">Apply JSON</button></div>`;
  return head + `
  <div><label class="lbl" for="flDesc">Description</label><input id="flDesc" class="field mt-1" data-f="description" value="${esc(f.description || '')}" placeholder="What it does"></div>
  <div class="sched-row">
    <div><label class="lbl" for="flTrig">Starts</label><select id="flTrig" class="field mt-1" data-f="trigger.type"><option value="manual" ${tr.type === 'manual' || !tr.type ? 'selected' : ''}>By hand (and shell, scripts, API)</option><option value="schedule" ${tr.type === 'schedule' ? 'selected' : ''}>On a schedule</option><option value="note" ${tr.type === 'note' ? 'selected' : ''}>When a leaf or workshop changes</option></select></div>
    <div data-show="schedule"><label class="lbl" for="flWhen">When</label><input id="flWhen" class="field mt-1 mono" data-f="trigger.when" value="${esc(tr.when || '')}" placeholder="every weekday at 9am · 0 9 * * 1-5 · @hourly" autocapitalize="off"></div>
    <div data-show="note"><label class="lbl" for="flPath">Leaf or workshop</label><input id="flPath" class="field mt-1 mono" data-f="trigger.path" value="${esc(tr.path || '')}" placeholder="/Inbox.md or /projects" autocapitalize="off"></div>
  </div>
  <div class="mono text-[11.5px] text-yl" id="flTrigPv"></div>
  <label class="flex items-center gap-2 text-sm" data-show="schedule note"><input type="checkbox" class="accent-emerald-400 w-4 h-4" data-f="enabled" data-k="bool" ${f.enabled === false ? '' : 'checked'}> On (the trigger fires only while this is on and the app is open)</label>
  <details class="fl-io"><summary>Variables ($vars) and time limit</summary><div class="flex flex-col gap-2 mt-2"><textarea class="field mono" rows="3" data-f="vars" data-k="json" placeholder='{"folder": "/projects"}'>${esc(f.vars ? JSON.stringify(f.vars, null, 2) : '')}</textarea><div><label class="lbl">Time limit (seconds, default 600)</label><input class="field mt-1" type="number" min="5" max="3600" data-f="timeout" data-k="num" value="${esc(f.timeout ?? '')}"></div></div></details>
  <div class="pane-h mt-1">Steps</div>
  ${flowStepsHtml(f.steps || [], 'steps')}
  <div class="flex gap-2 flex-wrap mt-1"><button class="btn" data-fa="testrun">Run</button><button class="btn btn-ghost" data-fa="runinput">Run with input…</button><span class="flex-1"></span>${FUI.path ? '<button class="btn btn-ghost" data-fa="delete">Delete ritual</button>' : ''}</div>`;
}
const flowAddSel = arr => `<select class="field fl-add" data-fa="add" data-arr="${arr}" aria-label="Add a step"><option value="">+ Add step…</option>${Object.entries(FLOW_TYPES).map(([k, T]) => `<option value="${k}">${T.icon} ${esc(T.label)}</option>`).join('')}</select>`;
function flowStepsHtml(steps, arr) { return `<div class="fl-list" data-arr="${arr}">${steps.map((st, i) => flowStepHtml(st, `${arr}.${i}`, i, steps.length)).join('')}${flowAddSel(arr)}</div>`; }
function flowSummary(st) {
  const s = v => String(v ?? '').replace(/\s+/g, ' ').slice(0, 60);
  switch (st.type) { case 'tool': return st.tool || ''; case 'playbook': return '▶ ' + (st.playbook || ''); case 'js': return s(String(st.code || '').split('\n').find(l => l.trim() && !l.trim().startsWith('//'))); case 'shell': return '$ ' + s(st.command); case 'decide': return s(st.question); case 'llm': case 'agent': return s(st.prompt); case 'note': return `${st.action || 'read'} ${s(st.path)}`; case 'if': return s(st.condition); case 'switch': return s(st.value); case 'each': return s(st.items); case 'wait': return `${st.seconds || 0} s`; case 'notify': return s(st.title || st.body); case 'flow': return s(st.flow); case 'set': return s(Object.keys(st.fields || {}).join(', ')); default: return ''; }
}
function flowFieldHtml(st, sp, [k, label, kind, ph]) {
  const v = st[k]; const id = `fl_${sp.replace(/\./g, '_')}_${k}`; const tip = kind === 'tpl' || kind === 'area' || kind === 'json' ? ' fl-tpl' : '';
  if (kind === 'bool') return `<label class="flex items-center gap-2 text-sm"><input type="checkbox" class="accent-emerald-400 w-4 h-4" data-f="${k}" data-k="bool" ${v ? 'checked' : ''}> ${esc(label)}</label>`;
  let input;
  if (kind.startsWith('sel:')) input = `<select id="${id}" class="field mt-1" data-f="${k}">${kind.slice(4).split('|').map(o => `<option ${String(v ?? kind.slice(4).split('|')[0]) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
  else if (kind === 'tool') { const names = flowToolNames(); input = `<select id="${id}" class="field mt-1" data-f="${k}"><option value="">choose a tool…</option>${names.map(n => `<option ${v === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}${v && !names.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select><div class="hint mt-1 fl-tooldesc">${esc(flowToolDesc(v))}</div>`; }
  else if (kind === 'pbsel') { let names = []; try { names = pbList().filter(x => !x.bad).map(x => x.name); } catch {} input = `<select id="${id}" class="field mt-1" data-f="${k}"><option value="">choose a playbook…</option>${names.map(n => `<option ${v === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}${v && !names.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`; }
  else if (kind === 'flowsel') { const names = flowList().filter(x => !x._bad && x.name !== FUI.flow?.name).map(x => x.name); input = `<select id="${id}" class="field mt-1" data-f="${k}"><option value="">choose a ritual…</option>${names.map(n => `<option ${v === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}${v && !names.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`; }
  else if (kind === 'json') { const raw = FUI.bad.get(sp + '.' + k) ?? (v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2)); input = `<textarea id="${id}" class="field mt-1 mono${FUI.bad.has(sp + '.' + k) ? ' bad' : ''}" rows="${Math.min(10, Math.max(2, raw.split('\n').length))}" data-f="${k}" data-k="json" spellcheck="false" autocapitalize="off" placeholder="${esc(ph || '')}">${esc(raw)}</textarea>`; }
  else if (kind === 'lines') input = `<textarea id="${id}" class="field mt-1" rows="3" data-f="${k}" data-k="lines" placeholder="${esc(ph || '')}">${esc(Array.isArray(v) ? v.join('\n') : v ?? '')}</textarea>`;
  else if (kind === 'num') input = `<input id="${id}" type="number" class="field mt-1" data-f="${k}" data-k="num" value="${esc(v ?? '')}" placeholder="${esc(ph || '')}">`;
  else if (kind === 'area' || kind === 'code') input = `<textarea id="${id}" class="field mt-1${kind === 'code' ? ' mono' : ''}" rows="${kind === 'code' ? 8 : 3}" data-f="${k}" spellcheck="${kind === 'code' ? 'false' : 'true'}" autocapitalize="${kind === 'code' ? 'off' : 'sentences'}" placeholder="${esc(ph || '')}">${esc(v ?? '')}</textarea>`;
  else input = `<input id="${id}" class="field mt-1${kind === 'expr' ? ' mono' : ''}" data-f="${k}" value="${esc(v ?? '')}" placeholder="${esc(ph || '')}" autocapitalize="off" spellcheck="false">`;
  return `<div class="${tip}"><label class="lbl" for="${id}">${esc(label)}</label>${input}</div>`;
}
function flowToolDesc(name) { const t = TOOL_DEFS.find(x => x.name === name) || (typeof VEC_TOOL_DEFS !== 'undefined' ? VEC_TOOL_DEFS.find(x => x.name === name) : null) || (typeof DC_TOOL_DEFS !== 'undefined' ? DC_TOOL_DEFS.find(x => x.name === name) : null); if (!t) return name ? '' : 'Any of your tools, with its arguments as JSON.'; const req = t.parameters?.required || []; return `${String(t.description || '').split(/(?<=\.)\s/)[0].slice(0, 160)}${Object.keys(t.parameters?.properties || {}).length ? ` Arguments: ${Object.keys(t.parameters.properties).map(p => req.includes(p) ? p + '*' : p).join(', ')}.` : ''}`; }
function flowStepHtml(st, sp, i, n) {
  const T = FLOW_TYPES[st?.type]; const open = FUI.open.has(sp);
  if (!T) return `<div class="fl-step bad" data-sp="${sp}"><div class="fl-step-h"><span class="fl-ico">?</span><span class="fl-sname">unknown step type "${esc(st?.type)}"</span><span class="fl-acts"><button type="button" data-fa="rm" aria-label="Remove">✕</button></span></div></div>`;
  let body = '';
  if (open) {
    body = `<div class="fl-step-b"><p class="hint leading-relaxed">${esc(T.help)}</p>
      <div><label class="lbl">Step name</label><input class="field mt-1" data-f="name" value="${esc(st.name || '')}" placeholder="${esc(T.label)} (names make $node['Name'] easy)"></div>
      ${T.fields.map(fd => flowFieldHtml(st, sp, fd)).join('')}
      ${T.branches ? T.branches.map(([k, lab]) => `<div class="fl-branch"><div class="fl-branch-h">${esc(lab)}</div>${flowStepsHtml(Array.isArray(st[k]) ? st[k] : [], `${sp}.${k}`)}</div>`).join('') : ''}
      ${T.cases ? `${(Array.isArray(st.cases) ? st.cases : []).map((c, j) => `<div class="fl-branch" data-cp="${sp}.cases.${j}"><div class="fl-branch-h flex items-center gap-2">When value is <input class="field mono flex-1" data-f="match" data-k="match" value="${esc(c.match === undefined ? '' : typeof c.match === 'string' ? c.match : JSON.stringify(c.match))}" placeholder="urgent"><button type="button" class="btn btn-ghost" data-fa="rmcase" aria-label="Remove case">✕</button></div>${flowStepsHtml(Array.isArray(c.steps) ? c.steps : [], `${sp}.cases.${j}.steps`)}</div>`).join('')}<button type="button" class="btn btn-ghost" data-fa="addcase">+ Case</button><div class="fl-branch"><div class="fl-branch-h">Default</div>${flowStepsHtml(Array.isArray(st.default) ? st.default : [], `${sp}.default`)}</div>` : ''}
      <div class="sched-row"><div><label class="lbl">If it fails</label><select class="field mt-1" data-f="onError"><option value="stop" ${st.onError !== 'continue' ? 'selected' : ''}>Stop the ritual</option><option value="continue" ${st.onError === 'continue' ? 'selected' : ''}>Continue (output {error})</option></select></div>${['if', 'switch', 'each'].includes(st.type) ? '' : `<div><label class="lbl">Retries</label><select class="field mt-1" data-f="retries" data-k="num">${[0, 1, 2, 3].map(x => `<option ${(+st.retries || 0) === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`}</div>
      <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="accent-emerald-400 w-4 h-4" data-f="disabled" data-k="bool" ${st.disabled ? 'checked' : ''}> Skip this step</label>
    </div>`;
  }
  return `<div class="fl-step ${open ? 'open' : ''} ${st.disabled ? 'off' : ''}" data-sp="${sp}">
    <div class="fl-step-h" data-fa="toggle-step"><span class="fl-ico">${T.icon}</span><span class="fl-type">${esc(T.label)}</span><span class="fl-sname">${esc(st.name || flowSummary(st))}</span>
      <span class="fl-acts"><button type="button" data-fa="up" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button type="button" data-fa="down" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">↓</button><button type="button" data-fa="rm" aria-label="Remove step">✕</button></span></div>
    ${body}</div>`;
}
function flowEdSync() {
  if (FUI.view !== 'edit') return;
  const el = flowsPanel(); const tr = FUI.flow.trigger?.type || 'manual';
  el.querySelectorAll('[data-show]').forEach(x => { x.hidden = !x.dataset.show.split(' ').includes(tr); });
  const pv = $('#flTrigPv');
  if (pv) {
    pv.classList.remove('text-rd');
    if (tr === 'schedule') { try { const sp = Cron.fromText(cronMacro(String(FUI.flow.trigger.when || ''))); if (sp.once) throw new Error('a ritual schedule must repeat'); pv.textContent = `${Cron.describe(sp.cron)} · next: ${Cron.upcoming(sp.cron, 3).map(clock).join(', ')}`; } catch (e) { pv.textContent = e.message; pv.classList.add('text-rd'); } }
    else if (tr === 'note') { const p = flowWatchPath(FUI.flow.trigger.path); pv.textContent = p ? `${vfs.isDir(p) ? 'Workshop' : vfs.isFile(p) ? 'Leaf' : 'Not found yet'}: ${p} · starts a few seconds after it stops changing` : ''; }
    else pv.textContent = '';
  }
  const d = $('#flDirty'); if (d) d.textContent = FUI.dirty ? 'unsaved changes' : FUI.path || '';
}
function flowEdErrors(list) { const e = $('#flErrs'); if (!e) return; e.hidden = !list.length; e.innerHTML = list.length ? `<b>Fix before saving:</b><ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''; }
function flowEdTarget(el) { const cp = el.closest('[data-cp]'); if (cp && el.dataset.k === 'match') return { obj: pathGet(FUI.flow, cp.dataset.cp), key: 'match', sp: cp.dataset.cp }; const s = el.closest('[data-sp]'); return s ? { obj: pathGet(FUI.flow, s.dataset.sp), key: el.dataset.f, sp: s.dataset.sp } : { obj: FUI.flow, key: el.dataset.f, sp: '' }; }
function flowEdInput(el) {
  const { obj, key, sp } = flowEdTarget(el); if (!obj || !key) return;
  const k = el.dataset.k; let v;
  if (k === 'bool') v = el.checked ? true : (key === 'enabled' ? false : undefined);
  else if (k === 'num') v = el.value === '' ? undefined : +el.value;
  else if (k === 'lines') v = el.value.split('\n').map(x => x.trim()).filter(Boolean);
  else if (k === 'json') {
    const raw = el.value.trim(); const id = (sp ? sp + '.' : '') + key;
    if (!raw) { FUI.bad.delete(id); el.classList.remove('bad'); v = undefined; }
    else if (raw.includes('{{') && !/^[\[{]/.test(raw)) { FUI.bad.delete(id); el.classList.remove('bad'); v = raw; }
    else { try { v = JSON.parse(raw); FUI.bad.delete(id); el.classList.remove('bad'); } catch { FUI.bad.set(id, el.value); el.classList.add('bad'); FUI.dirty = true; flowEdSync(); return; } }
  }
  else if (k === 'match') { const raw = el.value; try { v = /^[\[{"\d-]|^(true|false|null)$/.test(raw.trim()) ? JSON.parse(raw) : raw; } catch { v = raw; } }
  else v = el.value === '' && key !== 'name' ? undefined : el.value;
  if (key.includes('.')) pathSet(obj, key, v); else if (v === undefined) delete obj[key]; else obj[key] = v;
  FUI.dirty = true; flowEdSync();
  if (key === 'tool') { const t = el.closest('.fl-step-b')?.querySelector('.fl-tooldesc'); if (t) t.textContent = flowToolDesc(v); if (obj.args == null || !Object.keys(obj.args || {}).length) { const def = TOOL_DEFS.find(x => x.name === v); if (def?.parameters?.required?.length) { obj.args = Object.fromEntries(def.parameters.required.map(r => [r, ''])); FUI.keepScroll = true; flowsRender(); } } }
  if (sp && (key === 'name' || key === 'tool' || key === 'command' || key === 'prompt' || key === 'condition')) { const h = el.closest('.fl-step')?.querySelector(':scope > .fl-step-h .fl-sname'); if (h) h.textContent = obj.name || flowSummary(obj); }
}
function flowEdArr(arrPath) { let a = pathGet(FUI.flow, arrPath); if (!Array.isArray(a)) { a = []; pathSet(FUI.flow, arrPath, a); } return a; }
function flowEdNew(type) {
  const st = { type }; const T = FLOW_TYPES[type];
  for (const [k, , kind] of T.fields) if (kind.startsWith('sel:')) st[k] = kind.slice(4).split('|')[0];
  if (type === 'if') { st.then = []; st.else = []; } if (type === 'each') st.steps = []; if (type === 'switch') { st.cases = [{ match: '', steps: [] }]; st.default = []; }
  if (type === 'tool') st.args = {}; if (type === 'set') st.fields = {}; if (type === 'wait') st.seconds = 5;
  return st;
}
async function flowEdSave() {
  if (FUI.bad.size) { flowEdErrors([`fix the JSON in: ${[...FUI.bad.keys()].join(', ')}`]); return false; }
  const f = flowClean(FUI.flow); const errs = flowValidate(f);
  const clash = flowFind(f.name); if (clash && clash._path !== FUI.path) errs.push(`another ritual is already named "${f.name}"`);
  if (errs.length) { flowEdErrors(errs); return false; }
  const saved = flowSave(f, FUI.path); FUI.path = saved._path; FUI.flow = JSON.parse(JSON.stringify(flowClean(saved))); FUI.dirty = false;
  flowEdErrors([]); toast(`Saved ${esc(saved.name)}`, 'ok'); flowEdSync(); return true;
}
async function flowStartRun(f, input) {
  const p = flowRun(f, input, { via: 'manual' });
  const id = [...FlowRuns.active.values()].find(r => r.flow === f.name && r.via === 'manual')?.id;
  if (id) { FUI.view = 'run'; FUI.runId = id; flowsRender(); }
  const run = await p; if (!id) { FUI.view = 'run'; FUI.runId = run.id; flowsRender(); }
  return run;
}
function flowsInitUi() {
  const el = flowsPanel(); if (!el) return;
  el.addEventListener('input', e => { if (FUI.view === 'edit' && e.target.matches('[data-f]') && e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') flowEdInput(e.target); });
  el.addEventListener('change', async e => {
    const t = e.target;
    if (t.matches('select[data-fa="add"]')) { const type = t.value; if (!type) return; const arr = flowEdArr(t.dataset.arr); arr.push(flowEdNew(type)); FUI.open.add(`${t.dataset.arr}.${arr.length - 1}`); FUI.dirty = true; FUI.keepScroll = true; flowsRender(); return; }
    if (t.matches('input[data-fa="toggle"]')) { const f = flowRead(t.closest('[data-path]').dataset.path); f.enabled = t.checked; flowSave(f, f._path); toast(`${esc(f.name)} ${t.checked ? 'on' : 'off'}`, 'ok'); return; }
    if (FUI.view === 'edit' && t.matches('[data-f]')) { flowEdInput(t); if (t.dataset.f === 'trigger.type') flowEdSync(); }
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-fa]'); if (!b || b.tagName === 'SELECT' || (b.tagName === 'INPUT' && b.type === 'checkbox')) return;
    const a = b.dataset.fa; const card = b.closest('[data-path]');
    if (a === 'new') { const n = $('#flNew'); n.hidden = !n.hidden; return; }
    if (a === 'example') { const x = JSON.parse(JSON.stringify(FLOW_EXAMPLES[+b.dataset.i])); let name = x.name === 'Blank ritual' ? 'New ritual' : x.name, i = 2; while (flowFind(name)) name = `${x.name === 'Blank ritual' ? 'New ritual' : x.name} ${i++}`; x.name = name; x.trigger ||= { type: 'manual' }; flowEdOpen(x, null); return; }
    if (a === 'ask') { setTab('chat'); const inp = $('#input'); inp.value = 'Build me a ritual that '; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); try { autosize(); } catch {} return; }
    if (a === 'edit' && card) { const f = flowRead(card.dataset.path); if (f._bad) { openFile(f._path, { mode: 'edit' }); return; } flowEdOpen(f, f._path); return; }
    if (a === 'run' && card) { const f = flowRead(card.dataset.path); if (f._bad) { toast('That ritual file is not valid JSON', 'err'); return; } flowStartRun(f, null); return; }
    if (a === 'dup' && card) { const f = flowRead(card.dataset.path); let name = f.name + ' copy', i = 2; while (flowFind(name)) name = `${f.name} copy ${i++}`; flowEdOpen({ ...flowClean(f), name }, null); return; }
    if (a === 'del' && card) { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirm'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Delete'; } }, 3500); return; } const f = flowRead(card.dataset.path); flowDelete(f); toast(`Deleted ${esc(f.name)}`, 'ok'); return; }
    if (a === 'openrun') { FUI.view = 'run'; FUI.runId = b.dataset.id; flowsRender(); return; }
    if (a === 'stop') { const r = FlowRuns.active.get(FUI.runId); if (r) r.stop = true; return; }
    if (a === 'editrun') { const r = FlowRuns.recent.find(x => x.id === FUI.runId) || FlowRuns.active.get(FUI.runId); const f = r?.path && flowRead(r.path); if (f && !f._bad) flowEdOpen(f, f._path); return; }
    if (a === 'back') {
      if (FUI.view === 'edit' && FUI.dirty && !b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Discard changes?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = '← Rituals'; } }, 3500); return; }
      FUI.view = 'list'; FUI.flow = null; FUI.dirty = false; flowsRender(); return;
    }
    if (FUI.view !== 'edit') return;
    if (a === 'save') { await flowEdSave(); return; }
    if (a === 'mode') {
      const m = b.dataset.m; if (m === FUI.mode) return;
      if (FUI.mode === 'json') { try { FUI.flow = JSON.parse($('#flJson').value); FUI.bad = new Map(); FUI.dirty = true; } catch (err) { flowEdErrors(['the JSON is not valid: ' + err.message]); return; } }
      FUI.mode = m; flowsRender(); return;
    }
    if (a === 'applyjson') { try { FUI.flow = JSON.parse($('#flJson').value); FUI.bad = new Map(); FUI.dirty = true; const errs = flowValidate(FUI.flow); flowEdErrors(errs); if (!errs.length) toast('JSON applied: save to keep it', 'ok'); flowEdSync(); } catch (err) { flowEdErrors(['the JSON is not valid: ' + err.message]); } return; }
    if (a === 'testrun' || a === 'runinput') {
      let input = null;
      if (a === 'runinput') { const t = await jvDialog({ title: 'Run with input', message: 'JSON (or plain text) given to the ritual as $input', def: '{}' }); if (t == null) return; try { input = JSON.parse(t); } catch { input = t; } }
      if (FUI.mode === 'json') { try { FUI.flow = JSON.parse($('#flJson').value); } catch (err) { flowEdErrors(['the JSON is not valid: ' + err.message]); return; } }
      if (FUI.dirty && !(await flowEdSave())) return;
      const f = flowFind(FUI.flow.name); if (f) flowStartRun(f, input); return;
    }
    if (a === 'delete') { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Tap again to delete'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Delete ritual'; } }, 3500); return; } const f = flowRead(FUI.path); flowDelete(f); FUI.view = 'list'; FUI.flow = null; toast(`Deleted ${esc(f.name)}`, 'ok'); flowsRender(); return; }
    const sEl = b.closest('[data-sp]'); const sp = sEl?.dataset.sp;
    if (a === 'toggle-step' && sp) { if (e.target.closest('.fl-acts')) return; FUI.open.has(sp) ? FUI.open.delete(sp) : FUI.open.add(sp); FUI.keepScroll = true; flowsRender(); return; }
    if ((a === 'up' || a === 'down' || a === 'rm') && sp) {
      const arrPath = sp.slice(0, sp.lastIndexOf('.')); const i = +sp.slice(sp.lastIndexOf('.') + 1); const arr = flowEdArr(arrPath);
      if (a === 'rm') { if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = '✕?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = '✕'; } }, 3000); return; } arr.splice(i, 1); }
      else { const j = a === 'up' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }
      FUI.open = new Set(); FUI.dirty = true; FUI.keepScroll = true; flowsRender(); return;
    }
    if (a === 'addcase' && sp) { const st = pathGet(FUI.flow, sp); (st.cases ||= []).push({ match: '', steps: [] }); FUI.dirty = true; FUI.keepScroll = true; flowsRender(); return; }
    if (a === 'rmcase') { const cp = b.closest('[data-cp]').dataset.cp; const arr = flowEdArr(cp.slice(0, cp.lastIndexOf('.'))); arr.splice(+cp.slice(cp.lastIndexOf('.') + 1), 1); FUI.dirty = true; FUI.keepScroll = true; flowsRender(); return; }
  });
}
flowsInitUi();
Object.assign(window, { FLOW_TYPES });
