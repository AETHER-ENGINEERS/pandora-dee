// ---- settings ----
function renderDcSettings() {
  const st = $('#dcStatus'); if (!st) return;
  st.innerHTML = !S.dcOn ? '<span class="text-dim">Off</span>' : DC.connected ? `<span style="color:#1fe5a5">● Online</span> as <span class="mono break-all">${esc(DC.user?.username || '')}</span> <span class="text-dim mono text-xs">${esc(DC.user?.id || '')}</span>${DC.warn ? `<div class="mono text-xs mt-1" style="color:#f5c542">${esc(DC.warn)}</div>` : ''}${DC.error ? `<div class="text-rd mono text-xs mt-1">${esc(DC.error)}</div>` : ''}` : `<span class="text-rd">● Not connected</span>${DC.error ? `<div class="text-rd mono text-xs mt-1">${esc(DC.error)}</div>` : ''}`;
  const open = vfs.isFile(DC_INBOX) ? (vfs.read(DC_INBOX).match(/^- \[ \]/gm) || []).length : 0;
  const ib = $('#btnDcInbox'); if (ib) ib.textContent = `Open inbox${open ? ` (${open})` : ''}`;
}
const dcInviteUrl = () => DC.user?.id ? `https://discord.com/oauth2/authorize?client_id=${DC.user.id}&scope=bot&permissions=${1024 + 2048 + 64 + 32768 + 65536 + 536870912}` : '';
(() => {
  const on = $('#sDcOn'); if (!on) return;
  const F = { sDcUrl: 'dcUrl', sDcToken: 'dcToken', sDcOwner: 'dcOwner', sDcOwnerName: 'dcOwnerName', sDcArchiveName: 'dcArchiveName', sDcAdmins: 'dcAdmins', sDcChannels: 'dcChannels', sDcDm: 'dcDm', sDcApps: 'dcApps', sDcTrigger: 'dcTrigger', sDcWords: 'dcWords', sDcNotify: 'dcNotify', sDcPoll: 'dcPoll' };
  const DEF = { dcDm: 'anyone', dcApps: 'all', dcTrigger: 'mention', dcWords: 'pandora', dcNotify: 'now', dcPoll: 3 };
  const sync = () => {
    on.checked = !!S.dcOn; $('#sDcImages').checked = S.dcImages !== false;
    for (const [id, k] of Object.entries(F)) { const el = $('#' + id); if (el) el.value = S[k] ?? DEF[k] ?? ''; }
    renderDcSettings();
  };
  for (const [id, k] of Object.entries(F)) { const el = $('#' + id); if (el) el.addEventListener('change', () => { S[k] = k === 'dcPoll' ? Math.max(1, Math.min(120, +el.value || 3)) : el.value.trim(); saveSettings(); if (['dcUrl', 'dcToken'].includes(k) && S.dcOn) dcConnect(); }); }
  on.onchange = () => { S.dcOn = on.checked; saveSettings(); if (S.dcOn) dcConnect(); else { dcStop(); DC.user = null; renderDcSettings(); } };
  $('#sDcImages').onchange = e => { S.dcImages = e.target.checked; saveSettings(); };
  $('#btnDcTest').onclick = async () => { const b = $('#btnDcTest'); b.disabled = true; const ok = await dcConnect(); b.disabled = false; toast(ok ? `Discord: online as ${esc(DC.user?.username || '')}` : `Discord: ${esc(DC.error || 'not connected')}`, ok ? 'ok' : 'err'); };
  $('#btnDcInbox').onclick = () => { if (!vfs.isFile(DC_INBOX)) dcInboxAdd({ from: '', chat: '', text: 'Inbox created.', note: '' }); closeSettings?.(); openFile(DC_INBOX, { mode: 'read' }); };
  $('#btnDcInvite').onclick = () => { const u = dcInviteUrl(); if (u) copyText(u, $('#btnDcInvite')); else toast('Connect first: the invite link needs the bot\'s id.'); };
  window.__dcSync = sync; sync();
})();
setTimeout(() => { if (S.dcOn && S.dcUrl) dcConnect(); }, 3000);
window.addEventListener('online', () => { if (S.dcOn && S.dcUrl && !DC.connected) dcConnect(); });
