// ---- settings ----
function renderVecSettings() {
  const st = $('#vecStatus'); if (!st) return;
  st.innerHTML = !S.vecOn ? '<span class="text-dim">Off</span>' : VEC.connected ? `<span style="color:#1fe5a5">● Online</span> as <span class="mono break-all">${esc(VEC.npub || '')}</span>${VEC.error ? `<div class="text-rd mono text-xs mt-1">${esc(VEC.error)}</div>` : ''}` : `<span class="text-rd">● Not connected</span>${VEC.error ? `<div class="mono text-xs mt-1">${esc(VEC.error)}</div>` : ''}`;
  const open = vfs.isFile(VEC_INBOX) ? (vfs.read(VEC_INBOX).match(/^- \[ \]/gm) || []).length : 0;
  const ib = $('#btnVecInbox'); if (ib) ib.textContent = `Open inbox${open ? ` (${open})` : ''}`;
}
(() => {
  const on = $('#sVecOn'); if (!on) return;
  const F = { sVecUrl: 'vecUrl', sVecToken: 'vecToken', sVecOwner: 'vecOwner', sVecOwnerName: 'vecOwnerName', sVecAdmins: 'vecAdmins', sVecChannels: 'vecChannels', sVecDm: 'vecDm', sVecTrigger: 'vecTrigger', sVecWords: 'vecWords', sVecNotify: 'vecNotify', sVecPoll: 'vecPoll', sVecDigest: 'vecDigest', sBridgeReach: 'bridgeReach', sBridgeFriends: 'bridgeFriends' };
  const sync = () => {
    on.checked = !!S.vecOn; $('#sVecImages').checked = S.vecImages !== false; $('#sVecXdc').checked = S.vecXdcWake !== false;
    const ha = $('#sVecHearAll'); if (ha) ha.checked = S.vecHearAll !== false;
    for (const [id, k] of Object.entries(F)) { const el = $('#' + id); if (el) el.value = S[k] ?? ({ vecDm: 'anyone', vecTrigger: 'mention', vecWords: 'pandora', vecNotify: 'inbox', vecPoll: 5, vecDigest: 30 }[k] ?? ''); }
    renderVecSettings();
  };
  for (const [id, k] of Object.entries(F)) { const el = $('#' + id); if (el) el.addEventListener('change', () => { S[k] = k === 'vecPoll' ? Math.max(2, Math.min(120, +el.value || 5)) : k === 'vecDigest' ? Math.max(5, Math.min(1440, +el.value || 30)) : el.value.trim(); saveSettings(); if (['vecUrl', 'vecToken'].includes(k) && S.vecOn) vecConnect(); }); }
  on.onchange = () => { S.vecOn = on.checked; saveSettings(); if (S.vecOn) vecConnect(); else { vecStop(); renderVecSettings(); } };
  $('#sVecImages').onchange = e => { S.vecImages = e.target.checked; saveSettings(); };
  $('#sVecXdc').onchange = e => { S.vecXdcWake = e.target.checked; saveSettings(); };
  const ha = $('#sVecHearAll'); if (ha) ha.onchange = e => { S.vecHearAll = e.target.checked; saveSettings(); try { blRenderMirrorState?.(); } catch {} };
  $('#btnVecTest').onclick = async () => { const b = $('#btnVecTest'); b.disabled = true; const ok = await vecConnect(); b.disabled = false; toast(ok ? `Vector: online as ${esc(npubShort(VEC.npub))}` : `Vector: ${esc(VEC.error)}`, ok ? 'ok' : 'err'); };
  $('#btnVecInbox').onclick = () => { if (!vfs.isFile(VEC_INBOX)) vecInboxAdd({ from: '', chat: '', text: 'Inbox created.', note: '' }); closeSettings?.(); openFile(VEC_INBOX, { mode: 'read' }); };
  $('#btnVecCopy').onclick = () => VEC.npub ? copyText(VEC.npub, $('#btnVecCopy')) : toast('Connect first.');
  window.__vecSync = sync; sync();
})();
setTimeout(() => { if (S.vecOn && S.vecUrl) vecConnect(); }, 2500);
