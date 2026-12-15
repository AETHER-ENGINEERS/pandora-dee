/* =====================================================================
   PROVIDER FALLBACK LIST · COMPACTION MODEL · BACKUP (JSON) · BACKGROUND MODE
   ===================================================================== */
// migrate the single fallback from v1.3 to the ordered list
if (!Array.isArray(S.fallbacks)) S.fallbacks = [];
if (S.fallback && !S.fallbacks.length) { S.fallbacks = [S.fallback]; delete S.fallback; }
S.fallbackOrder = [...new Set([...(Array.isArray(S.fallbackOrder) ? S.fallbackOrder : []), ...S.fallbacks, 'local', 'local2', 'llamacpp', 'cloud', 'groq', 'openai', 'aicord'])].filter(p => PROVIDERS[p]);

/* ---------- fallback list editor (Config → Model provider) ---------- */
const fbDraft = { order: [], on: new Set() };
function loadFbDraft() { fbDraft.order = [...S.fallbackOrder]; fbDraft.on = new Set(S.fallbacks); }
function renderFbList() {
  const prim = $('#sProvider').value; const rows = fbDraft.order.filter(p => p !== prim);
  $('#fbList').innerHTML = rows.map((p, i) => {
    const miss = providerMissing(p, formCfg());
    return `<div class="fb-row" data-p="${p}"><label class="flex items-center gap-2 flex-1 min-w-0"><input type="checkbox" class="accent-emerald-400 w-4 h-4" ${fbDraft.on.has(p) ? 'checked' : ''}><span class="text-sm">${fbDraft.on.has(p) ? `<b class="text-yl">${rows.filter(q => fbDraft.on.has(q)).indexOf(p) + 1}.</b> ` : ''}${esc(PROVIDERS[p].label)}${p === 'local' ? ` <span class="text-dim text-[12px]">${esc(S.host || DEFAULTS.host)}</span>` : ''}</span>${fbDraft.on.has(p) && miss && p !== 'local' ? '<span class="text-rd text-[11px]">needs key</span>' : ''}</label><button type="button" class="icon-btn" data-mv="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" class="icon-btn" data-mv="1" aria-label="Move down" ${i === rows.length - 1 ? 'disabled' : ''}>▼</button></div>`;
  }).join('');
}
$('#fbList').addEventListener('change', e => { const r = e.target.closest('.fb-row'); if (!r) return; e.target.checked ? fbDraft.on.add(r.dataset.p) : fbDraft.on.delete(r.dataset.p); renderFbList(); showProvFields(); });
$('#fbList').addEventListener('click', e => {
  const b = e.target.closest('[data-mv]'); if (!b) return; const p = b.closest('.fb-row').dataset.p, prim = $('#sProvider').value;
  const vis = fbDraft.order.filter(q => q !== prim); const i = vis.indexOf(p), j = i + +b.dataset.mv; if (j < 0 || j >= vis.length) return;
  [vis[i], vis[j]] = [vis[j], vis[i]]; fbDraft.order = [prim, ...vis].filter((q, k, a) => a.indexOf(q) === k); renderFbList();
});
for (const id of ['#sCloudKey', '#sGroqKey', '#sOaiHost', '#sLcppHost', '#sAicKey']) $(id).addEventListener('input', () => renderFbList());

/* ---------- compaction / journal model ---------- */
async function fillAuxModels(scan) {
  const p = $('#sAuxProv').value; const sel = $('#sAuxModel'); $('#sAuxModelWrap').hidden = !p;
  if (!p) return;
  let list = p === activeProv ? models : [];
  if (scan || !list.length) {
    sel.innerHTML = '<option value="">scanning…</option>';
    try { list = (await tryProvider(p, formCfg())).models; } catch (e) { sel.innerHTML = `<option value="">${esc(String(e.message || e).slice(0, 60))}</option>`; return; }
  }
  const curM = sel.dataset.want || S.auxModel || S.modelBy?.[p] || '';
  sel.innerHTML = list.map(m => `<option ${m === curM ? 'selected' : ''}>${esc(m)}</option>`).join('') || '<option value="">no models</option>';
  if (!list.includes(curM)) { const small = list.find(m => /8b|7b|mini|small|instant|flash|3b|4b|e2b|e4b/i.test(m)); if (small) sel.value = small; }
}
const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
$('#sAuxProv').onchange = () => { $('#sAuxModel').dataset.want = ''; fillAuxModels(true); };
$('#btnAuxScan').onclick = () => fillAuxModels(true);

/* ---------- backup: export / import everything as JSON ---------- */
const SECRET_KEYS = ['ollamaKey', 'groqKey', 'oaiKey', 'lcppKey', 'ollayaKey', 'mcpSecrets', 'secrets', 'vecToken', 'aicKey', 'dcToken', 'embedKey', 'sshHosts', 'abToken', 'abPass', 'seasidePair', 'apiToken'];
const b64enc = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64dec = b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
function rawDb() { return new Promise((res, rej) => { const r = indexedDB.open('jade-vault', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
// everything in IndexedDB but the vault and the settings copy (it holds API keys; backups carry settings their own way)
async function dbDump() {
  const db = await rawDb();
  return new Promise((res, rej) => { const st = db.transaction('kv').objectStore('kv'); const out = {}; const q = st.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return res(out); if (c.key !== 'vfs' && c.key !== 'settingsCopy' && c.key !== 'settingsMirror' && c.key !== 'pendingSettings') out[c.key] = c.value; c.continue(); }; q.onerror = () => rej(q.error); });
}
async function dbRestore(obj, wipe) {
  const db = await rawDb();
  return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); const st = t.objectStore('kv'); if (wipe) st.clear(); for (const [k, v] of Object.entries(obj)) st.put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
const isText = u8 => { if (u8.length > 4e6) return false; try { new TextDecoder('utf-8', { fatal: true }).decode(u8); return !/[\x00-\x08\x0e-\x1f]/.test(dec.decode(u8.subarray(0, 4000))); } catch { return false; } };
const isConfigPath = p => /^\/(pandora|jade)\/(soul|system|agents|memory|heartbeat|curiosity)\.md$/i.test(p) || /^\/(pandora|jade)\/mcp\.json$/i.test(p) || /^\/(pandora|jade)\/skills\//i.test(p) || /^\/agents\.md$/i.test(p);
async function buildBackup(kind, withKeys) {
  const settings = JSON.parse(JSON.stringify(S)); if (!withKeys) for (const k of SECRET_KEYS) delete settings[k];
  const storage = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('jvault:') && k !== 'jvault:settings') { try { storage[k.slice(7)] = JSON.parse(localStorage.getItem(k)); } catch {} } }
  const files = {}, dirs = [];
  for (const [p, n] of vfs.nodes) {
    if (p === '/') continue; if (kind === 'config' && !isConfigPath(p)) continue;
    if (n.dir) { if (kind === 'full') dirs.push(p); continue; }
    const d = nodeBytes(n); if (!d) continue;
    files[p] = isText(d) ? dec.decode(d) : { base64: b64enc(d) };
  }
  const out = { app: 'jade-vault', format: 1, kind, exportedAt: new Date().toISOString(), includesKeys: !!withKeys, settings, storage, vault: { files, dirs: dirs.sort() } };
  if (kind === 'full') { saveSession(); await new Promise(r => setTimeout(r, 450)); out.db = await dbDump(); }
  return out;
}
/* ---- the backup, made as a stream (2.10.13) ----
   "Export everything" used to build the whole backup as one object first: every vault file as a string (a binary file
   as one base64 string, then copied again by JSON) and every chat at once. One big file (a model, a video, the
   embeddings index) was enough for Firefox's string limit ("allocation size overflow"). Now each piece is made, added
   to the file and let go: a binary file goes in 3 MB slices (whole 3-byte groups, so the slices join into one valid
   base64 string), each chat is read from storage on its own, and the file grows as a Blob. The format is unchanged:
   head line, a line per vault file, a line per stored record (see readBackupLines). */
const BACKUP_B64_SLICE = 3 << 20;
function backupHead(kind, withKeys) {
  const settings = JSON.parse(JSON.stringify(S)); if (!withKeys) for (const k of SECRET_KEYS) delete settings[k];
  const storage = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith('jvault:') && k !== 'jvault:settings') { try { storage[k.slice(7)] = JSON.parse(localStorage.getItem(k)); } catch {} } }
  return { app: 'jade-vault', format: 1, kind, exportedAt: new Date().toISOString(), includesKeys: !!withKeys, settings, storage };
}
function* backupFilePieces(p, d, last) {
  const J = JSON.stringify, tail = last ? '\n' : ',\n';
  if (isText(d)) { yield J(p) + ':' + J(dec.decode(d)) + tail; return; }
  yield J(p) + ':{"base64":"';
  for (let i = 0; i < d.length; i += BACKUP_B64_SLICE) yield b64enc(d.subarray(i, i + BACKUP_B64_SLICE));
  yield '"}' + tail;
}
const BACKUP_DB_SKIP = new Set(['vfs', 'settingsCopy', 'settingsMirror', 'pendingSettings']);
async function dbKeys() { const db = await rawDb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result.filter(k => !BACKUP_DB_SKIP.has(k))); q.onerror = () => rej(q.error); }); }
async function dbGet(k) { const db = await rawDb(); return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
async function* backupStream(kind, withKeys, stats = {}) {
  const J = JSON.stringify;
  Object.assign(stats, { files: 0, chats: 0, schedules: 0 });
  yield J(backupHead(kind, withKeys)).slice(0, -1) + ',\n';
  const dirs = [], paths = [];
  for (const [p, n] of vfs.nodes) {
    if (p === '/') continue; if (kind === 'config' && !isConfigPath(p)) continue;
    if (n.dir) { if (kind === 'full') dirs.push(p); } else paths.push(p);
  }
  yield '"vault":' + J({ dirs: dirs.sort() }).slice(0, -1) + ',"files":{\n';
  let prev = null;   // the file before, held until we know whether another follows (its line ends with a comma if so)
  for (const p of paths) {
    const n = vfs.nodes.get(p); const d = n && nodeBytes(n); if (!d) continue;
    if (prev) yield* backupFilePieces(prev[0], prev[1], false);
    prev = [p, d]; stats.files++;
    if (stats.files % 50 === 0) await new Promise(r => setTimeout(r, 0));   // let the page breathe
  }
  if (prev) yield* backupFilePieces(prev[0], prev[1], true);
  prev = null;
  if (kind !== 'full') { yield '}}\n'; yield '}\n'; return; }
  yield '}},\n';
  saveSession(); await new Promise(r => setTimeout(r, 450));
  const keys = await dbKeys();
  yield '"db":{\n';
  for (let i = 0; i < keys.length; i++) {
    const v = await dbGet(keys[i]);
    if (/^session:/.test(keys[i])) stats.chats++; if (keys[i] === 'schedules' && Array.isArray(v)) stats.schedules = v.length;
    yield J(keys[i]) + ':' + J(v ?? null) + (i < keys.length - 1 ? ',' : '') + '\n';
  }
  yield '}\n'; yield '}\n';
}
/** The backup as a Blob, grown piece by piece (the pieces are let go as it grows). */
async function backupBlob(kind, withKeys, stats = {}, type = 'application/json') {
  let blob = new Blob([]), parts = [], held = 0;
  for await (const p of backupStream(kind, withKeys, stats)) { parts.push(p); held += p.length; if (held > 32e6) { blob = new Blob([blob, ...parts]); parts = []; held = 0; } }
  return new Blob([blob, ...parts], { type });
}
// file saving: Android app → native "Save as"; claude.ai viewer → its downloads capability; plain browser → download link
let downloadsP = null;
const getDownloads = () => (downloadsP ||= (window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null)));
if (window.claude?.use) getDownloads();
// text is a string, or an array of strings (the pieces of a big file, so it never has to be one string)
async function saveTextFile(name, text, mime = 'application/json') {
  const pieces = text instanceof Blob ? [text] : Array.isArray(text) ? text : [text];
  if (typeof window.NetrunnerAndroid?.saveFile === 'function') { try { window.NetrunnerAndroid.saveFile(name, mime, text instanceof Blob ? await text.text() : pieces.join('')); return; } catch (e) { console.warn(e); } }
  const dl = await getDownloads();
  if (dl) {
    try { await dl.save({ filename: name, data: new Blob(pieces, { type: mime }) }); toast(`Saved ${esc(name)}`, 'ok'); return; }
    catch (e) { if (e?.code === 'declined') { toast('Save cancelled'); return; } if (e?.code === 'rate_limited') { toast('A save prompt is already open.', 'err'); return; } if (!/unavailable|not_granted|capability_/.test(e?.code || '')) { toast('Could not save: ' + esc(e?.message || e), 'err'); return; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(pieces, { type: mime })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);   // a big file needs time to be written out before its URL goes
  toast(`Downloading ${esc(name)} (if nothing happens, use Copy JSON)`, 'ok');
}
window.__jadeSaved = (ok, msg) => toast(ok ? `Saved ${esc(msg || 'backup')}` : `Not saved${msg ? ': ' + esc(msg) : ''}`, ok ? 'ok' : 'err');
let lastBackupText = '';
const BACKUP_COPY_MAX = 20e6, BACKUP_ONE_PIECE_MAX = 150e6;   // Copy JSON up to 20 MB; files over 150 MB are read line by line
// The backup as JSON in pieces: the head, then one line per vault file and one per stored record (each chat is one).
// Joined, it's an ordinary backup any version can open; it's just never one string while it's made.
function backupPieces(data) {
  const J = JSON.stringify, out = []; const { vault, db, ...head } = data;
  out.push(J(head).slice(0, -1) + ',\n');
  out.push('"vault":' + J({ dirs: vault.dirs || [] }).slice(0, -1) + ',"files":{\n');
  const files = Object.entries(vault.files || {}); files.forEach(([p, v], i) => out.push(J(p) + ':' + J(v) + (i < files.length - 1 ? ',' : '') + '\n'));
  out.push('}}' + (db ? ',' : '') + '\n');
  if (db) { out.push('"db":{\n'); const ks = Object.entries(db); ks.forEach(([k, v], i) => out.push(J(k) + ':' + J(v) + (i < ks.length - 1 ? ',' : '') + '\n')); out.push('}\n'); }
  out.push('}\n');
  return out;
}
const isOutOfMemory = e => e instanceof RangeError || /out of memory|allocation size|invalid string length/i.test(String(e?.message || e));
const errText = e => String(e?.message || e || 'unknown error') + (isOutOfMemory(e) ? ' (the browser ran out of memory for this)' : '');
async function exportBackup(kind) {
  const withKeys = $('#sBackupKeys')?.checked; const stats = {};
  toast(kind === 'full' ? 'Making the full backup…' : 'Making the config backup…');
  const blob = await backupBlob(kind, withKeys, stats); const size = blob.size;
  lastBackupText = size <= BACKUP_COPY_MAX ? await blob.text() : '';   // Copy JSON only for a backup small enough to paste
  const name = `pandora-dee-${kind === 'full' ? 'backup' : 'config'}-${todayStr()}.json`;
  $('#backupNote').textContent = `${kind === 'full' ? 'Full backup' : 'Config'}: ${stats.files} files${kind === 'full' ? `, ${stats.chats} chats, ${stats.schedules} schedules` : ''} · ${fmtSize(size)}${withKeys ? ' · includes API keys' : ''}`;
  $('#btnBackupCopy').hidden = !lastBackupText;
  await saveTextFile(name, blob);
}
// Open a backup file: in one piece when it fits, line by line when it's big (as backupPieces writes it)
async function readBackupFile(file) {
  if (file.size <= BACKUP_ONE_PIECE_MAX) { try { return typeof abReadBackup === 'function' ? await abReadBackup(file) : JSON.parse(await file.text()); } catch (e) { if (!isOutOfMemory(e)) throw e; } }
  return readBackupLines(file);
}
async function readBackupLines(blob) {
  const magic = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  let stream = blob.stream(); if (magic[0] === 0x1f && magic[1] === 0x8b) stream = stream.pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  const old = () => new Error('This backup is too big to open in one piece, and it was made before 2.10.9, which writes big backups so they can be read a line at a time. Open it in the version that made it and export it again from there.');
  let data = null, state = 'head', buf = '';
  const one = l => JSON.parse('{' + l.replace(/,$/, '') + '}');
  const line = l => {
    if (!l || state === 'end') return;
    if (state === 'head') { if (!/^\{"app":/.test(l) || !l.endsWith(',')) throw old(); data = JSON.parse(l.slice(0, -1) + '}'); state = 'vault'; return; }
    if (state === 'vault') { if (!/^"vault":/.test(l)) throw old(); data.vault = { dirs: JSON.parse('{' + l + '}}}').vault.dirs, files: {} }; state = 'files'; return; }
    if (state === 'files') { if (l === '}},') { state = 'db0'; return; } if (l === '}}') { state = 'end'; return; } Object.assign(data.vault.files, one(l)); return; }
    if (state === 'db0') { if (l !== '"db":{') throw old(); data.db = {}; state = 'db'; return; }
    if (state === 'db') { if (l === '}') { state = 'end'; return; } Object.assign(data.db, one(l)); }
  };
  // a big binary file's line ("path":{"base64":"…"}) is decoded as it comes in, a slice at a time, so no file has to be
  // one string here either (2.10.13 writes them in slices; any long base64 line is read this way)
  let b64 = null;
  const feed = s => { b64.carry += s; const n = b64.carry.length - (b64.carry.length % 4); if (n) { b64.parts.push(b64dec(b64.carry.slice(0, n))); b64.carry = b64.carry.slice(n); } };
  const finish = () => { if (b64.carry) b64.parts.push(b64dec(b64.carry)); const out = new Uint8Array(b64.parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of b64.parts) { out.set(p, o); o += p.length; } data.vault.files[b64.path] = { bytes: out }; b64 = null; };
  for (;;) {
    const { value, done } = await reader.read();
    if (value) {
      buf += value;
      for (;;) {
        if (b64) { const e = buf.indexOf('"}'); if (e < 0) { const k = buf.endsWith('"') ? 1 : 0; feed(buf.slice(0, buf.length - k)); buf = buf.slice(buf.length - k); break; } feed(buf.slice(0, e)); buf = buf.slice(e + 2).replace(/^,/, ''); finish(); continue; }
        const i = buf.indexOf('\n');
        if (i < 0) { const m = state === 'files' && buf.length > 1e6 && /^"((?:[^"\\]|\\.)*)":\{"base64":"/.exec(buf); if (m) { b64 = { path: JSON.parse('"' + m[1] + '"'), parts: [], carry: '' }; buf = buf.slice(m[0].length); continue; } break; }
        line(buf.slice(0, i)); buf = buf.slice(i + 1);
      }
    }
    if (done) break;
  }
  line(buf.trim() === '}' ? '' : buf.trim());
  if (state !== 'end' || !data) throw old();
  return data;
}
async function importBackup(file) {
  let data; try { data = await readBackupFile(file); } catch (e) { console.error(e); toast(e && (e.message || typeof e === 'string') && !/JSON/.test(String(e.message || e)) ? esc(errText(e)) : 'That file is not valid JSON.', 'err'); return; }
  if (data?.app !== 'jade-vault' || !data.vault) { toast('That is not a Pandora Dee or Jade Vault backup.', 'err'); return; }
  const full = data.kind === 'full';
  const msg = full ? `Replace EVERYTHING here (notes, chats, schedules, settings) with the backup from ${String(data.exportedAt || '').slice(0, 10)}?` : `Merge config from ${String(data.exportedAt || '').slice(0, 10)} (settings, SOUL/AGENTS/SYSTEM, memory, skills)? Your other notes and chats stay.`;
  if (!confirm(msg)) return;
  const moved = migrateBackup(data);   // a Jade Vault backup's /Jade files land in /Pandora
  const keep = pick(S, SECRET_KEYS);
  const next = { ...DEFAULTS, ...(full ? {} : S), ...data.settings }; for (const k of SECRET_KEYS) if (!data.settings?.[k]) next[k] = keep[k];
  window.__restoring = true;   // stop pending autosaves from overwriting the restore
  for (const k of Object.keys(S)) delete S[k]; Object.assign(S, next); ls.set('settings', next);
  for (const [k, v] of Object.entries(data.storage || {})) ls.set(k, v);
  const toBytes = v => typeof v === 'string' ? enc.encode(v) : v?.bytes instanceof Uint8Array ? v.bytes : v?.base64 ? b64dec(v.base64) : enc.encode(JSON.stringify(v));
  if (full) {
    const entries = [['/', { dir: true, mtime: Date.now() }]];
    for (const d of data.vault.dirs || []) entries.push([d, { dir: true, mtime: Date.now() }]);
    if (moved.length) { const at = new Date().toISOString().slice(0, 19).replace('T', ' '); const prev = data.vault.files[MIGRATION_LOG]; data.vault.files[MIGRATION_LOG] = (typeof prev === 'string' ? prev : '') + moved.map(l => `${at} ${l}\n`).join(''); }
    for (const [p, v] of Object.entries(data.vault.files)) { let q = vfs.parent(p); while (q !== '/' && !entries.some(e => e[0] === q)) { entries.push([q, { dir: true, mtime: Date.now() }]); q = vfs.parent(q); } entries.push([p, { data: toBytes(v), mtime: Date.now() }]); }
    if (vfs.diskOn) { vfs.replace(entries, true); if (!vfs.flush(true)) throw new Error('could not write the restored vault to storage'); await dbRestore({ ...(data.db || {}), pendingSettings: next }, true); }
    else await dbRestore({ ...(data.db || {}), vfs: entries, pendingSettings: next }, true);   // settings ride along in IndexedDB (durable before reload)
    ls.set('lastSession', null);
  } else {
    for (const [p, v] of Object.entries(data.vault.files)) vfs.write(p, toBytes(v), { mkdirs: true });
    migrationLog(moved);
    await new Promise(r => setTimeout(r, 300)); if (vfs.diskOn) { vfs.flush(true); await dbRestore({ pendingSettings: next }, false); } else await dbRestore({ vfs: [...vfs.nodes.entries()], pendingSettings: next }, false);
  }
  toast('Backup restored. Reloading…', 'ok'); setTimeout(() => location.reload(), 400);
}
$('#btnExportAll').onclick = () => exportBackup('full').catch(e => { console.error(e); toast('Export failed: ' + esc(errText(e)), 'err'); });
$('#btnExportCfg').onclick = () => exportBackup('config').catch(e => { console.error(e); toast('Export failed: ' + esc(errText(e)), 'err'); });
$('#btnBackupCopy').onclick = e => copyText(lastBackupText, e.currentTarget);
$('#importBackup').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importBackup(f); };

/* ---------- background mode (Android app: foreground service + wake lock) ---------- */
function nativeBG() { return typeof window.NetrunnerAndroid?.keepAlive === 'function'; }
var bgOn = false, bgText = '';
function bgSync(text) {
  if (!nativeBG()) return;
  const vecOnline = typeof VEC !== 'undefined' && S.vecOn && VEC.connected;
  const apiUp = !!(S.apiOn && apiState?.listening);
  const dcOnline = typeof DC !== 'undefined' && S.dcOn && DC.connected;
  const want = apiUp || S.bgMode === 'always' || (S.bgMode !== 'off' && (running || vecOnline || dcOnline));
  const t = text || (running ? 'Pandora is working…' : vecOnline ? 'Pandora is online on Vector' : dcOnline ? 'Pandora is online on Discord' : apiUp ? `Pandora's API on port ${apiState.port}` : `Standing by${Sched?.list?.filter?.(x => x.enabled !== false).length ? ` · ${Sched.list.filter(x => x.enabled !== false).length} schedules armed` : ''}`);
  try {
    if (want && (!bgOn || t !== bgText)) { window.NetrunnerAndroid.keepAlive(true, t); bgOn = true; bgText = t; }
    else if (!want && bgOn) { window.NetrunnerAndroid.keepAlive(false, ''); bgOn = false; bgText = ''; }
  } catch (e) { console.warn('keepAlive failed', e); }
}
var BG_LABEL = { THINKING: 'Pandora is thinking…', 'RUNNING TOOL': 'Pandora is using a tool…', COMPACTING: 'Compacting the chat…' };
function bgState(s) { if (running && BG_LABEL) bgSync(BG_LABEL[s] || (s && s !== 'IDLE' ? `Pandora: ${String(s).toLowerCase()}` : 'Pandora is working…')); }
function bgFinished() {
  bgSync();
  if (!document.hidden || !S.bgNotify || !cur || cur.vec || cur.dc) return;
  const last = [...cur.messages].reverse().find(m => m.role === 'assistant' && m.content?.trim());
  const body = last ? last.content.replace(/```[\s\S]*?```/g, '[code]').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (m, a, b) => b || a).replace(/[*_#>`$]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180) : 'Done.';
  schedNotify(`Pandora finished: ${cur.title || 'chat'}`.slice(0, 60), body);
}
function nativeKiosk() { return typeof window.NetrunnerAndroid?.setKiosk === 'function'; }
function renderKiosk() {
  const el = $('#kioskNative'); if (!el) return;
  el.hidden = !nativeKiosk(); if (el.hidden) return;
  let st = {}; try { st = JSON.parse(window.NetrunnerAndroid.kioskStatus()); } catch {}
  $('#sKiosk').checked = !!st.on;
  $('#kioskStatus').innerHTML = !st.on ? '<span class="dot"></span>Off.'
    : st.locked ? '<span class="dot ok"></span>On and locked' + (st.owner ? ' (device owner: full kiosk).' : '.')
    : st.pinned ? '<span class="dot ok"></span>On: the screen is pinned to Pandora.'
    : '<span class="dot bad"></span>On, not locked yet. Press Home and pick Pandora, then “Always”.';
}
$('#sKiosk').addEventListener('change', e => { try { window.NetrunnerAndroid.setKiosk(e.target.checked); } catch {} setTimeout(renderKiosk, 800); });
function renderBgSettings() {
  renderKiosk();
  $('#sBgMode').value = S.bgMode || 'agent'; $('#sBgNotify').checked = !!S.bgNotify;
  const native = nativeBG(); $('#bgNative').hidden = !native; $('#bgWeb').hidden = native;
  if (native) { let opt = true; try { opt = window.NetrunnerAndroid.batteryOptimized(); } catch {} $('#bgBattery').innerHTML = opt ? '<span class="dot bad"></span>Battery saver may pause Pandora in the background.' : '<span class="dot ok"></span>Unrestricted battery: Pandora can keep working in the background.'; $('#btnBattery').hidden = !opt; }
}
$('#btnBattery').onclick = () => { try { window.NetrunnerAndroid.openBatterySettings(); } catch {} setTimeout(renderBgSettings, 4000); };
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#settings').hidden) renderBgSettings(); });

// applied at boot: settings restored from a backup (localStorage writes right before a reload are not always flushed)
// Settings live in localStorage, with a copy in IndexedDB (keepSettings writes both). A WebView can lose a file:// page's
// localStorage across a reload while IndexedDB survives: then the newer copy comes back from there.
async function applyPendingSettings() {
  const ps = await idb.get('pendingSettings');
  if (ps) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, DEFAULTS, ps); keepSettings(S); await idb.del('pendingSettings'); applyJadeTheme(S.jadeTheme); return; }
  const copy = await idb.get('settingsCopy');
  if (copy?.s && copy.at > (+ls.get('settingsAt', 0) || 0)) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, DEFAULTS, copy.s); ls.set('settings', S); ls.set('settingsAt', copy.at); applyJadeTheme(S.jadeTheme); }   // the theme was applied from the lost settings at startup
}
