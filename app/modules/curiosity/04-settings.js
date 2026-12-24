/* ---------- settings ---------- */
function cuRenderStatus() {
  const el = document.getElementById('cuStatus'); if (!el) return; const st = cuState(), next = ls.get('cuNext', 0), last = st.log.at(-1);
  el.textContent = !S.curiosityOn ? 'Off' : `${last ? `Last ${clock(last.at)}: ${last.id}, reward ${last.reward}` : 'No wake-up yet'} · ${CU.running ? 'awake now' : next ? 'next ' + clock(next) : 'next: being set'} · ${cuToday().n}${+S.cuCap ? `/${S.cuCap}` : ''} today`;
}
function cuFillSettings() {
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  const on = document.getElementById('sCuOn'); if (on) on.checked = !!S.curiosityOn; if (S.curiosityOn) ensureCuFile();
  set('sCuMin', S.cuMin ?? 45); set('sCuMax', S.cuMax ?? 180); set('sCuFrom', S.cuFrom || ''); set('sCuTo', S.cuTo || ''); set('sCuCap', S.cuCap ?? 0); const own = S.cuTools || 'all', sel = document.getElementById('sCuTools'); if (sel && ![...sel.options].some(o => o.value === own)) sel.add(new Option(`Only ${own.split(',').join(', ')}`, own)); set('sCuTools', own);
  const box = document.getElementById('cuActs'); if (box) box.innerHTML = CU_ACTS.map(a => `<label class="flex items-center gap-2 text-sm"><input type="checkbox" data-cuact="${a.id}" class="accent-emerald-400 w-4 h-4" ${(S.cuActsOff || []).includes(a.id) ? '' : 'checked'}> ${esc(a.label)}</label>`).join('');
  cuRenderStatus();
}
function cuReadSettings() {
  const g = id => document.getElementById(id); if (!g('sCuOn')) return {};
  const min = Math.max(1, parseInt(g('sCuMin').value) || 45), max = Math.max(min, parseInt(g('sCuMax').value) || 180);
  return { curiosityOn: g('sCuOn').checked, cuMin: min, cuMax: max, cuFrom: g('sCuFrom').value || '', cuTo: g('sCuTo').value || '', cuCap: Math.max(0, parseInt(g('sCuCap').value) || 0), cuTools: g('sCuTools').value || 'all', cuActsOff: [...document.querySelectorAll('#cuActs [data-cuact]')].filter(x => !x.checked).map(x => x.dataset.cuact) };
}
document.addEventListener('click', e => { if (e.target?.id === 'cuEdit') { ensureCuFile(); try { openFile(CU_PATH, { mode: 'edit' }); } catch (err) { toast(esc(err.message), 'err'); } return; } if (e.target?.id === 'cuNow') { const o = cuReadSettings(); Object.assign(S, o); runCuriosity({ manual: true }); } });
Object.assign(window, { CU_PATH, ensureCuFile, cuUserNotes, cuPrompt, cuToday, cuDay, cuEnabledIds, CU_ACTS, cuState, cuScores, cuPick, cuUpdate, cuReward, cuMeasured, cuPredict, cuNextAt, cuNextDelay, cuInWindow, cuOpts, cuTemperature, cuDaypart, cuNewState, curiosityTool, curiosityFilterTools, runCuriosity, cuTick, cuFillSettings, cuReadSettings, cuSnapshot, cuDiff, cuFinish, cuAct, cuNewAct, CU: () => CU });
