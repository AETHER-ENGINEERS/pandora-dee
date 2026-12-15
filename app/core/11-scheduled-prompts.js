/* =====================================================================
   SCHEDULED PROMPTS — runs saved prompts on cron schedules while the page is open.
   Stored in IndexedDB ('schedules'). Runs wait for the agent to be idle, one at a time.
   ===================================================================== */
const Sched = { list: [], queue: [], draining: false, editing: null, ticker: 0 };
const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'local time'; } })();
const saveSchedules = () => idb.set('schedules', Sched.list);
function relTime(t) {
  if (!t) return 'never';
  const d = t - Date.now(), a = Math.abs(d), m = Math.round(a / 60000);
  const s = m < 1 ? 'under a minute' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
  return d >= 0 ? `in ${s}` : `${s} ago`;
}
const clock = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
function scheduleNext(s, from = Date.now()) {
  if (s.once) { s.nextRun = s.enabled && !s.done ? s.runAt : null; return; }
  try { s.nextRun = Cron.next(s.cron, from); } catch { s.nextRun = null; }
}
const schedWhen = (s) => s.once ? `once · ${clock(s.runAt)}` : Cron.describe(s.cron);
const schedCode = (s) => s.once ? 'one-time' : s.cron;
function specFields(when) {
  const spec = Cron.fromText(when);                         // throws a readable error with examples
  if (spec.once) { if (spec.once < Date.now() - 60e3) throw new Error('that time has already passed'); return { cron: '', once: true, runAt: spec.once, done: false, whenText: String(when).trim() }; }
  if (!Cron.upcoming(spec.cron, 1).length) throw new Error('that schedule never matches a real date');
  return { cron: spec.cron, once: false, runAt: 0, done: false, whenText: String(when).trim() };
}
function addSchedule({ name, cron, when, prompt, chat = 'new', catchUp = true, enabled = true }) {
  if (!String(prompt || '').trim()) throw new Error('the prompt is empty: say what should happen at that time');
  if (Sched.list.length >= 30) throw new Error('there are already 30 schedules; delete one first');
  const f = specFields(when ?? cron);
  const s = { id: uid(), name: String(name || prompt).trim().slice(0, 60), ...f, prompt: String(prompt), chat: chat === 'same' ? 'same' : 'new', catchUp: !!catchUp, enabled: !!enabled, created: Date.now(), lastRun: 0, lastStatus: '' };
  scheduleNext(s); Sched.list.push(s); saveSchedules(); renderSchedules(); return s;
}
async function loadSchedules() {
  Sched.list = (await idb.get('schedules')) || [];
  const now = Date.now();
  for (const s of Sched.list) {
    if (!s.enabled) continue;
    if (s.nextRun && s.nextRun <= now) {                   // missed while the page was closed
      if (s.catchUp) { if (schedIsJob(s)) setTimeout(() => runScheduleKind(s, 'catch-up'), 4000); else Sched.queue.push({ s, why: 'catch-up' }); s.lastStatus = 'missed, catching up'; }
      else s.lastStatus = `missed ${clock(s.nextRun)}`;
      if (s.once) { s.done = true; s.enabled = false; }
    }
    scheduleNext(s, now);
  }
  saveSchedules(); renderSchedules();
  clearInterval(Sched.ticker); Sched.ticker = setInterval(schedTick, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedTick(); });
  setTimeout(drainSchedules, 3000);
}
function schedTick() {
  const now = Date.now(); let changed = false;
  for (const s of Sched.list) {
    if (!s.enabled || !s.nextRun || now < s.nextRun) continue;
    if (schedIsJob(s)) runScheduleKind(s, 'scheduled'); else if (!Sched.queue.some(j => j.s.id === s.id)) Sched.queue.push({ s, why: 'scheduled' });
    if (s.once) { s.done = true; s.enabled = false; }
    scheduleNext(s, now); changed = true;
  }
  if (changed) saveSchedules();
  renderSchedules(); drainSchedules();
}
async function drainSchedules() {
  if (Sched.draining || running || !Sched.queue.length) return;
  if (!S.model || !models.length) { for (const j of Sched.queue.splice(0)) { j.s.lastStatus = 'skipped: Ollama not connected'; j.s.lastRun = Date.now(); } saveSchedules(); renderSchedules(); return; }
  const job = Sched.queue.shift(); Sched.draining = true;
  try { await runSchedule(job); } catch (e) { job.s.lastStatus = 'error: ' + (e.message || e); }
  finally { Sched.draining = false; saveSchedules(); renderSchedules(); if (Sched.queue.length) setTimeout(drainSchedules, 1500); }
}
async function runSchedule({ s, why }) {
  if (schedIsJob(s)) return runScheduleKind(s, why);
  if (!Sched.list.includes(s)) return;                       // deleted while queued
  if (s.chat === 'same' && s.sessionId && sessions.some(x => x.id === s.sessionId)) await openSession(s.sessionId);
  else { newSession(); cur.title = `⏰ ${s.name} · ${new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`; cur._named = true; if (s.chat === 'same') { cur.title = `⏰ ${s.name}`; s.sessionId = cur.id; } }
  renderSessions();
  if (typeof setView === 'function') setView('chat');
  s.lastRun = Date.now(); s.lastStatus = 'running'; saveSchedules(); renderSchedules();
  toast(`Scheduled prompt "${esc(s.name)}" started${why === 'catch-up' ? ' (catching up on a missed run)' : ''}`, 'ok');
  if (Jade.ready) jadeBubble(`Scheduled: ${s.name}`, 'Pandora', 4000);
  const before = cur.messages.length;
  await send(s.prompt, { speaker: `Scheduled prompt "${s.name}" (the app)` });
  const fresh = cur.messages.slice(before);
  const err = fresh.find(m => m._error);
  s.lastStatus = abortReq ? 'stopped' : err ? 'error: ' + String(err._error).slice(0, 120) : 'ok';
  const reply = [...fresh].reverse().find(m => m.role === 'assistant' && m.content)?.content || '';
  schedNotify(`${s.name}: ${s.lastStatus === 'ok' ? 'done' : s.lastStatus}`, reply.replace(/[`*#_>]/g, '').slice(0, 180));
}
function schedNotify(title, body) {
  try { if (window.NetrunnerAndroid?.notify) { window.NetrunnerAndroid.notify(title, body || ''); return; } } catch {}
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body }); } catch {}
}

/* ---------------- tool for the agent ---------------- */
function scheduleTool(a = {}) {
  const act = a.action || 'list';
  const show = (s) => `#${s.id} ${s.enabled ? 'on ' : 'off'} "${s.name}" ${schedCode(s)} (${schedWhen(s)}) next ${s.nextRun ? clock(s.nextRun) : 'never'}${s.lastRun ? ` | last ${clock(s.lastRun)} ${s.lastStatus}` : ''}\n   prompt: ${s.prompt.slice(0, 160)}`;
  const find = () => { const s = Sched.list.find(x => x.id === String(a.id || '').replace(/^#/, '')); if (!s) throw new Error(`no schedule with id ${a.id}. Use action "list" to see ids.`); return s; };
  if (act === 'add') {
    const when = a.when ?? a.cron ?? a.time ?? a.schedule;
    if (when == null || String(when).trim() === '') throw new Error('add needs "when". ' + Cron.HELP);
    const s = (a.command || a.flow || a.playbook) ? addScheduleKind({ name: a.name, when, kind: a.command ? 'shell' : a.playbook ? 'playbook' : 'flow', command: a.command, flow: a.flow, playbook: a.playbook, input: (a.playbook ? a.vars ?? a.input : a.input) ?? null }) : addSchedule({ name: a.name, when, prompt: a.prompt || a.message || a.task || a.name, chat: a.chat });
    return `Created schedule:\n${show(s)}\n${s.once ? `It runs once at ${clock(s.runAt)}` : `Next runs: ${Cron.upcoming(s.cron, 3).map(clock).join(', ')}`} (${TZ}). It fires only while the app is open. Tell {{PARTNER_NAME}} in one short sentence.`;
  }
  if (act === 'remove') { const s = find(); Sched.list = Sched.list.filter(x => x !== s); saveSchedules(); renderSchedules(); return `Deleted "${s.name}".`; }
  if (act === 'enable' || act === 'disable') { const s = find(); if (act === 'enable' && s.once && s.runAt <= Date.now()) throw new Error('that one-time schedule has already passed; add a new one'); s.enabled = act === 'enable'; s.done = false; scheduleNext(s); saveSchedules(); renderSchedules(); return show(s); }
  if (act === 'list') return Sched.list.length ? Sched.list.map(show).join('\n') : 'No schedules yet.';
  throw new Error(`unknown action ${act}`);
}

/* ---------------- panel UI ---------------- */
const PRESETS = {
  m15: { label: 'Every 15 minutes', cron: () => '*/15 * * * *' },
  hourly: { label: 'Every hour', cron: () => '0 * * * *' },
  daily: { label: 'Every day at…', time: true, cron: (h, m) => `${m} ${h} * * *` },
  weekdays: { label: 'Weekdays at…', time: true, cron: (h, m) => `${m} ${h} * * 1-5` },
  weekly: { label: 'Every week on…', time: true, dow: true, cron: (h, m, d) => `${m} ${h} * * ${d}` },
  monthly: { label: 'Monthly on the 1st at…', time: true, cron: (h, m) => `${m} ${h} 1 * *` },
  custom: { label: 'Custom (type below)', cron: null },
};
function renderSchedules() {
  const list = $('#schedList'); if (!list) return;
  const on = Sched.list.filter(s => s.enabled).length;
  const badge = $('#schedBadge'); if (badge) { badge.hidden = !on; badge.textContent = on; }
  if (!Sched.list.length) {
    list.innerHTML = `<div class="text-sm text-dim leading-relaxed border border-dashed border-line p-4">No scheduled prompts yet. Press <b class="text-yl">+ New</b>, or ask the agent: <span class="mono text-cy">every weekday at 9am summarise TODO.md</span>.</div>`;
    return;
  }
  list.innerHTML = Sched.list.map(s => {
    const queued = Sched.queue.some(j => j.s === s), runningNow = (s.lastStatus === 'running' && Sched.draining) || SchedBusy.has(s.id);
    const st = runningNow ? '<span class="text-yl">running now</span>' : queued ? '<span class="text-yl">waiting for the agent</span>' : s.lastRun ? `last ${esc(clock(s.lastRun))} · <span class="${/^ok$/.test(s.lastStatus) ? 'text-ok' : /error|skipped|missed/.test(s.lastStatus) ? 'text-rd' : ''}">${esc(s.lastStatus || '—')}</span>` : 'not run yet';
    return `<div class="sched-card ${s.enabled ? '' : 'off'}" data-id="${s.id}">
      <div class="flex items-center gap-2"><span class="sched-name flex-1 min-w-0 truncate">${esc(s.name)}</span>
        <label class="sched-switch" title="${s.enabled ? 'On: tap to pause' : 'Paused: tap to turn on'}"><input type="checkbox" data-act="toggle" ${s.enabled ? 'checked' : ''} aria-label="Enable ${esc(s.name)}"><span></span></label></div>
      <div class="mono text-[11.5px] text-cy">${esc(schedWhen(s))}<span class="text-dim"> · ${esc(schedCode(s))}${s.chat === 'same' ? ' · same chat' : ''}</span></div>
      <div class="sched-prompt${schedIsJob(s) ? ' mono' : ''}">${esc(s.prompt)}</div>
      <div class="hud">${s.enabled ? `next <b>${s.nextRun ? esc(relTime(s.nextRun)) + ' · ' + esc(clock(s.nextRun)) : 'never (no matching date)'}</b>` : s.once && s.done ? 'finished' : 'paused'} · ${st}</div>
      <div class="flex gap-1 flex-wrap"><button class="btn btn-ghost" data-act="run">Run now</button><button class="btn btn-ghost" data-act="edit">Edit</button><button class="btn btn-ghost" data-act="del">Delete</button></div>
    </div>`;
  }).join('');
}
function presetFromCron(cron) {
  const m = /^(\d+) (\d+) (\*|1) \* (\*|1-5|\d)$/.exec(cron);
  if (cron === '*/15 * * * *') return { p: 'm15' }; if (cron === '0 * * * *') return { p: 'hourly' };
  if (!m) return { p: 'custom' };
  const time = `${String(m[2]).padStart(2, '0')}:${String(m[1]).padStart(2, '0')}`;
  if (m[3] === '1' && m[4] === '*') return { p: 'monthly', time };
  if (m[3] === '*' && m[4] === '*') return { p: 'daily', time };
  if (m[3] === '*' && m[4] === '1-5') return { p: 'weekdays', time };
  if (m[3] === '*' && /^\d$/.test(m[4])) return { p: 'weekly', time, dow: m[4] };
  return { p: 'custom' };
}
function openSchedForm(s) {
  Sched.editing = s || null; const f = $('#schedForm'); f.hidden = false;
  $('#schedFormTitle').textContent = s ? 'Edit schedule' : 'New schedule';
  $('#schedName').value = s?.name || ''; $('#schedPrompt').value = s?.prompt || '';
  const pr = s && !s.once && (!s.whenText || /^[\d*@]/.test(s.whenText)) ? presetFromCron(s.cron) : s ? { p: 'custom' } : { p: 'daily', time: '09:00' };
  $('#schedPreset').value = pr.p; $('#schedTime').value = pr.time || '09:00'; $('#schedDow').value = pr.dow || '1';
  $('#schedCron').value = s ? (s.once ? (s.runAt > Date.now() ? s.whenText || '' : '') : (s.whenText && !/^[\d*@]/.test(s.whenText) ? s.whenText : s.cron)) : ''; $('#schedChat').value = s?.chat || 'new'; $('#schedCatch').checked = s ? !!s.catchUp : true;
  schedKindFill(s); syncSchedForm(true); $('#schedName').focus();
}
function syncSchedForm(fromPreset) {
  const p = PRESETS[$('#schedPreset').value] || PRESETS.custom;
  $('#schedTimeRow').hidden = !p.time; $('#schedDowWrap').hidden = !p.dow;
  if (fromPreset && p.cron) { const [h, m] = ($('#schedTime').value || '09:00').split(':').map(Number); $('#schedCron').value = p.cron(h, m, $('#schedDow').value); }
  const pv = $('#schedPreview');
  try {
    const spec = Cron.fromText($('#schedCron').value);
    pv.classList.remove('err');
    if (spec.once) { pv.textContent = `One time: ${new Date(spec.once).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} (${TZ})`; return; }
    const next3 = Cron.upcoming(spec.cron, 3);
    pv.textContent = next3.length ? `${Cron.describe(spec.cron)}${spec.cron !== $('#schedCron').value.trim() ? ` = ${spec.cron}` : ''} · next: ${next3.map(clock).join(', ')} (${TZ})` : 'This schedule never matches a real date.';
    if (!next3.length) pv.classList.add('err');
  } catch (e) { pv.classList.add('err'); pv.textContent = e.message; }
}
$('#btnSchedNew').onclick = () => openSchedForm(null);
$('#schedPreset').onchange = () => syncSchedForm(true);
$('#schedTime').oninput = () => syncSchedForm(true);
$('#schedDow').onchange = () => syncSchedForm(true);
$('#schedCron').oninput = () => { const v = $('#schedCron').value.trim(); $('#schedPreset').value = /^[\d*@]/.test(v) ? presetFromCron(v).p : 'custom'; syncSchedForm(false); };
$('#btnSchedCancel').onclick = () => { $('#schedForm').hidden = true; Sched.editing = null; };
$('#schedForm').addEventListener('submit', e => {
  e.preventDefault();
  const vals = { name: $('#schedName').value, when: $('#schedCron').value, prompt: $('#schedPrompt').value, chat: $('#schedChat').value, catchUp: $('#schedCatch').checked };
  try {
    if (schedKindSubmit(vals)) { $('#schedForm').hidden = true; Sched.editing = null; return; }
    if (Sched.editing) {
      if (!vals.prompt.trim()) throw new Error('the prompt is empty');
      Object.assign(Sched.editing, specFields(vals.when), { name: (vals.name || vals.prompt).trim().slice(0, 60), prompt: vals.prompt, chat: vals.chat, catchUp: vals.catchUp, enabled: true });
      if (vals.chat === 'new') delete Sched.editing.sessionId;
      scheduleNext(Sched.editing); saveSchedules(); renderSchedules(); toast('Schedule saved', 'ok');
    } else { addSchedule(vals); toast('Schedule created', 'ok'); }
    $('#schedForm').hidden = true; Sched.editing = null;
  } catch (err) { $('#schedPreview').classList.add('err'); $('#schedPreview').textContent = 'Can’t save: ' + err.message; }
});
$('#schedList').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.dataset.act === 'toggle') return;
  const s = Sched.list.find(x => x.id === b.closest('.sched-card').dataset.id); if (!s) return;
  if (b.dataset.act === 'run' && schedIsJob(s)) { runScheduleKind(s, 'manual'); return; }
  if (b.dataset.act === 'run') { if (!Sched.queue.some(j => j.s === s)) Sched.queue.push({ s, why: 'manual' }); renderSchedules(); if (running) toast('Queued: it runs when the agent finishes.'); drainSchedules(); }
  if (b.dataset.act === 'edit') openSchedForm(s);
  if (b.dataset.act === 'del') {
    if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirm'; setTimeout(() => { if (b.isConnected) { b.classList.remove('armed'); b.textContent = 'Delete'; } }, 3500); return; }
    Sched.list = Sched.list.filter(x => x !== s); Sched.queue = Sched.queue.filter(j => j.s !== s); saveSchedules(); renderSchedules(); toast(`Deleted "${esc(s.name)}"`, 'ok');
  }
});
$('#schedList').addEventListener('change', e => {
  const t = e.target.closest('[data-act="toggle"]'); if (!t) return;
  const s = Sched.list.find(x => x.id === t.closest('.sched-card').dataset.id); if (!s) return;
  if (t.checked && s.once && s.runAt <= Date.now()) { t.checked = false; toast('That one-time schedule has already passed. Edit it to pick a new time.'); return; }
  s.enabled = t.checked; s.done = false; scheduleNext(s); saveSchedules(); renderSchedules();
});
(() => {
  const b = $('#btnSchedNotify'); if (!b) return;
  const can = !!window.NetrunnerAndroid?.notify || ('Notification' in window && Notification.permission !== 'denied');
  b.hidden = !can || (('Notification' in window) && Notification.permission === 'granted' && !window.NetrunnerAndroid);
  b.onclick = async () => {
    if (window.NetrunnerAndroid?.requestNotifications) { window.NetrunnerAndroid.requestNotifications(); toast('Notifications requested'); return; }
    try { const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Notifications on' : 'Notifications were not allowed here', r === 'granted' ? 'ok' : 'err'); b.hidden = r === 'granted'; } catch { toast('Notifications are not available here', 'err'); }
  };
})();
setInterval(() => { if (!document.hidden) renderSchedules(); }, 30000);

