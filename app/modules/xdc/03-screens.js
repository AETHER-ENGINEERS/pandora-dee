// ---- the app screen ----
function openApp(idOrName) {
  const app = typeof idOrName === 'object' ? idOrName : xdcFind(idOrName); if (!app) { toast('No such app', 'err'); return null; }
  closeApp(true);
  const ov = document.createElement('div'); ov.className = 'xdc-ov'; ov.id = 'xdcOverlay';
  ov.innerHTML = `<div class="xdc-bar"><button type="button" class="btn" data-x="back" aria-label="Back">←</button>${app.icon ? `<img class="xdc-ic" alt="" src="${app.icon}">` : '<span class="xdc-ic xdc-ic-x">▣</span>'}<div class="xdc-t min-w-0"><b></b><span class="hud"></span></div><button type="button" class="btn" data-x="jade" title="Ask Pandora about this app">◆</button><button type="button" class="btn" data-x="reload" aria-label="Reload">⟳</button></div><div class="xdc-frame-wrap"><iframe sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock" allow="autoplay; fullscreen" referrerpolicy="no-referrer"></iframe></div>`;
  ov.querySelector('.xdc-t b').textContent = app.name; ov.querySelector('.xdc-t .hud').textContent = app.summary || '';
  document.body.appendChild(ov);
  const frame = ov.querySelector('iframe');
  const sess = XDC.session = { app, frame, ov, listening: false, lastSent: 0, post: m => frame.contentWindow?.postMessage(Object.assign({ __xdc: 1 }, m), '*') };
  const load = async () => { sess.listening = false; sess.lastSent = 0; sess.rt = false; const full = await XdcDB.app(app.id); sess.app = full; frame.srcdoc = xdcPage(full); };
  ov.onclick = e => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'back') closeApp(); else if (b.dataset.x === 'reload') load(); else if (b.dataset.x === 'jade') { closeApp(); setTab('chat'); $('#input').value = `About the ${app.name} app: `; $('#input').focus(); } };
  load().catch(e => { toast(`Could not start ${esc(app.name)}: ${esc(e.message)}`, 'err'); closeApp(); });
  XdcDB.edit(app.id, a => { a.opened = Date.now(); }).catch(() => {});
  return sess;
}
function closeApp(quiet) { const s = XDC.session; if (!s) return; s.ov.remove(); XDC.session = null; if (!quiet) xdcRefresh(); }
window.addEventListener('message', async (e) => {
  const s = XDC.session; if (!s || e.source !== s.frame.contentWindow || !e.data?.__xdc) return; const m = e.data;
  const reply = (data, error) => s.post({ t: 'reply', id: m.id, data, error });
  try {
    if (m.t === 'listen') { const ups = await XdcDB.updates(s.app.id, +m.serial || 0); s.listening = true; s.lastSent = +m.serial || 0; xdcDeliver(s, ups); s.post({ t: 'listen-done' }); }
    else if (m.t === 'send') { await xdcSendUpdate(s.app, m.update, XDC_USER()); s.ov.querySelector('.xdc-t .hud').textContent = XDC.apps.find(a => a.id === s.app.id)?.summary || ''; }
    else if (m.t === 'all') { const ups = await XdcDB.updates(s.app.id, 0); reply(ups.map(u => xdcPublic(u, ups.at(-1)?.serial || 0))); }
    else if (m.t === 'ls') await XdcDB.edit(s.app.id, a => { a.ls = m.data || {}; });
    else if (m.t === 'file') { const d = s.app.files[m.data]; if (!d) reply(null, 'not found: ' + m.data); else reply({ bytes: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), type: xmime(m.data) }); }
    else if (m.t === 'chat') {
      const files = []; if (m.data.file?.base64) { const b = Uint8Array.from(atob(m.data.file.base64), c => c.charCodeAt(0)); files.push(new File([b], m.data.file.name, { type: m.data.file.type || xmime(m.data.file.name) })); }
      closeApp(); setTab('chat'); if (files.length) await addAttachments(files); if (m.data.text) $('#input').value = m.data.text; $('#input').focus();
      toast(`${esc(s.app.name)} shared ${files.length ? esc(files[0].name) : 'a message'}: press Send to pass it to Pandora.`, 'ok'); reply(null);
    }
    else if (m.t === 'rt-join') { s.rt = true; if (XWAKE.cur === s.app.id) xdcRealtime(s.app.id, { jade: 'thinking' }); }
    else if (m.t === 'rt-leave') { s.rt = false; }
    else if (m.t === 'open') { if (/^https?:/i.test(m.url)) window.open(m.url, '_blank', 'noopener'); }
  } catch (err) { if (m.id) reply(null, String(err.message || err)); else toast(`${esc(s.app.name)}: ${esc(err.message || err)}`, 'err'); }
});
// ---- Apps tab ----
function renderApps() {
  const box = $('#appGrid'); if (!box) return;
  const apps = XDC.apps; $('#appsEmpty').hidden = !!apps.length;
  box.innerHTML = apps.map(a => `<div class="app-tile" data-app="${esc(a.id)}"><button type="button" class="app-open" data-open="${esc(a.id)}">${a.icon ? `<img alt="" src="${a.icon}">` : '<span class="app-noic">▣</span>'}<b>${esc(a.name)}</b><span class="hud">${esc(a.summary || (a.serial ? a.serial + ' updates' : 'not used yet'))}</span></button><button type="button" class="app-more" data-more="${esc(a.id)}" aria-label="More">⋯</button></div>`).join('');
}
async function appMenu(id) {
  const a = XDC.apps.find(x => x.id === id); if (!a) return;
  const d = document.createElement('div'); d.className = 'xdc-menu';
  d.innerHTML = `<div class="pane-h mb-2"></div><div class="mono text-xs text-dim mb-3"></div><div class="flex flex-col gap-2"><button class="btn" data-m="open">Open</button><button class="btn" data-m="ask">Ask Pandora about it</button><button class="btn" data-m="wake"></button><button class="btn" data-m="export">Save .xdc to the vault</button><button class="btn" data-m="reset">Clear its data (updates + storage)</button><button class="btn btn-red" data-m="remove">Remove app</button><button class="btn btn-ghost" data-m="close">Close</button></div>`;
  d.querySelector('.pane-h').textContent = a.name; d.querySelector('.text-dim').textContent = `${fmtKB(a.size)} · ${a.serial || 0} updates · ${a.origin}${a.manifest?.source_code_url ? ' · ' + a.manifest.source_code_url : ''}`;
  const wakeBtn = d.querySelector('[data-m=wake]'); const fullA = await XdcDB.app(a.id); const paintWake = () => { wakeBtn.textContent = `Pandora answers messages sent to her here: ${fullA.jadeWake === false ? 'OFF' : 'ON'}`; }; paintWake();
  const bg = document.createElement('div'); bg.className = 'xdc-menu-bg'; bg.appendChild(d); document.body.appendChild(bg);
  let armed = '';
  bg.onclick = async e => {
    if (e.target === bg) return bg.remove(); const b = e.target.closest('[data-m]'); if (!b) return; const k = b.dataset.m;
    if (k === 'close') return bg.remove();
    if (k === 'open') { bg.remove(); openApp(a); }
    if (k === 'wake') { const on = fullA.jadeWake === false; fullA.jadeWake = on; await XdcDB.edit(a.id, x => { x.jadeWake = on; }); paintWake(); return; }
    if (k === 'ask') { bg.remove(); setTab('chat'); $('#input').value = `About the ${a.name} app: `; $('#input').focus(); }
    if (k === 'export') { const full = await XdcDB.app(a.id); const p = await xdcExportToVault(full); bg.remove(); toast(`Saved ${esc(p)}`, 'ok'); }
    if (k === 'reset' || k === 'remove') {
      if (armed !== k) { armed = k; b.textContent = 'Tap again to confirm'; return; }
      if (k === 'reset') { await XdcDB.clearUpdates(a.id); await XdcDB.edit(a.id, full => { Object.assign(full, { serial: 0, ls: {}, summary: '', document: '', lastInfo: '' }); }); toast(`${esc(a.name)} reset`, 'ok'); }
      else { await XdcDB.delApp(a.id); toast(`${esc(a.name)} removed`, 'ok'); }
      bg.remove(); xdcRefresh();
    }
  };
}
// zip writer (stored) so an installed app can be saved back to the vault / shared
function zipStore(files) {
  const enc_ = new TextEncoder(); const parts = [], cd = []; let off = 0;
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  for (const [name, data] of Object.entries(files)) {
    const nb = enc_.encode(name), c = crc(data); const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x800, true); lh.setUint32(14, c, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x800, true); ch.setUint32(16, c, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, off, true);
    cd.push(new Uint8Array(ch.buffer), nb); off += 30 + nb.length + data.length;
  }
  const cdLen = cd.reduce((a, b) => a + b.length, 0); const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true); e.setUint16(10, Object.keys(files).length, true); e.setUint32(12, cdLen, true); e.setUint32(16, off, true);
  const all = [...parts, ...cd, new Uint8Array(e.buffer)]; const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of all) { out.set(p, o); o += p.length; } return out;
}
async function xdcExportToVault(app, path) { const p = path || `/Apps/${app.name.replace(/[^\w\- ]+/g, '_')}.xdc`; vfs.write(p, zipStore(app.files), { mkdirs: true }); return p; }
(() => {
  const grid = $('#appGrid'); if (!grid) return;
  grid.addEventListener('click', e => { const o = e.target.closest('[data-open]'); if (o) return openApp(o.dataset.open); const m = e.target.closest('[data-more]'); if (m) appMenu(m.dataset.more); });
  const pick = $('#xdcPick'); if (window.NetrunnerAndroid) pick.removeAttribute('accept');   // Android reads accept[0] as a MIME type; .xdc has none
  $('#btnAppInstall').onclick = () => { pick.value = ''; pick.click(); };
  pick.onchange = async () => { for (const f of pick.files) { try { const a = await xdcInstallBytes(new Uint8Array(await f.arrayBuffer()), { origin: 'file:' + f.name, name: f.name.replace(/\.xdc$/i, '') }); toast(`Installed ${esc(a.name)}`, 'ok'); } catch (e) { toast(`${esc(f.name)}: ${esc(e.message)}`, 'err'); } } };
  xdcRefresh().catch(() => {});
})();
