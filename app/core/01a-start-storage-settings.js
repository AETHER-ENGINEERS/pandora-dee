/* =====================================================================
   PANDORA DEE — her Atelier in a page: notes, shell, tools and her turn loop
   (It began as pi-netrunner, a browser-only take on the pi agent.)
   A turn: a message comes in → the model (with tools) → the tools run → again, until she answers
   ===================================================================== */
const APP_VERSION = /*@@gen version@@*/;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const enc = new TextEncoder(), dec = new TextDecoder();
const esc = s => relFill(String(s)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtK = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);

function toast(msg, kind = 'info') {
  const t = $('#toast'); $('#toastMsg').innerHTML = msg;
  $('#toastMsg').style.color = kind === 'err' ? 'var(--rd)' : kind === 'ok' ? 'var(--ok)' : 'var(--fg)';
  t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 5200);
}

/* ---------------- storage ---------------- */
const ls = {
  get(k, d) { try { const v = localStorage.getItem('jvault:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('jvault:' + k, JSON.stringify(v)); } catch {} }
};
const idb = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((res, rej) => {
    try { const r = indexedDB.open('jade-vault', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); }
  });
  return {
    async get(k) { try { const db = await open(); return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } catch { return undefined; } },
    async set(k, v) { try { const db = await open(); await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch {} },
    async del(k) { try { const db = await open(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); } catch {} }
  };
})();

/* ---------------- settings ---------------- */
const DEFAULTS = { toolRouter: 'off', skillRouterOn: false, playbookOn: false, chatHistoryOn: true, lookOn: false, abOn: false, sidecarEnabled: false, sidecarUrl: '', sidecarToken: '', hearthEnabled: false, hearthUrl: '', hearthKey: '', abUrl: '', abToken: '', abHours: 24, abKind: 'full', abKeys: false, abEncrypt: false, abPass: '', curiosityOn: false, cuMin: 45, cuMax: 180, cuFrom: '08:00', cuTo: '22:00', cuCap: 5, cuTools: 'web', cuActsOff: [], delegateOn: false, thinkOn: false, sshOn: false, sshHosts: [], hfSolo: false, wakeWords: '', browserOn: false, screenOn: false, phoneOn: false, sentryOn: false, sentryAllow: '', sentryLimit: 6, askRisky: true, sensesOn: false, voiceLang: '', sttOffline: false, visProv: '', visModel: '', sttProv: '', sttModel: '', vadMs: 900, tplOn: true, tplTools: false, tplDir: '/Templates', apiOn: false, apiPort: 8787, apiLan: false, apiToken: '', provider: 'local', fallbacks: [], fallbackOrder: ['local', 'local2', 'llamacpp', 'cloud', 'groq', 'openai', 'aicord'], host2: '', modelFallbacks: {}, lcppHost: 'http://localhost:8080', lcppKey: '', aicKey: '', hbOn: false, hbEvery: 30, hbStart: '08:00', hbEnd: '22:00', hbChat: 'own', hbPrompt: '', hbProv: '', hbModel: '', auxProv: '', auxModel: '', bgMode: 'agent', bgNotify: true, groqKey: '', oaiHost: '', oaiKey: '', modelBy: {}, memoryOn: true, memoryRag: false, memoryRagK: 8, journalOn: true, storyOn: true, sisOn: true, sisWakeMin: 20, sisRound: true, chronicleOn: true, libraryOn: true, libraryDir: 'Atelier', journalRecall: true, journalQuietMin: 20, watchOn: true, seasideHear: true, watchUrl: 'http://localhost:15693', embedOn: true, embedModel: 'nomic-embed-text', embedHost: '', embedKey: '', embedNotes: false, compactAuto: true, compactAfter: 8, compactKeep: 2, compactPct: 85, jadeCompact: false, jadeShow: true, jadeFollow: false, cyberGrid: false, jadeVoice: false, voiceName: '', voicePitch: 1.25, voiceRate: 1.03, jadeFrame: 'portrait', jadeTheme: 'jade', jadeSpectrum: '#bd72f3', jadeGradientStart: '#f34b68', jadeGradientEnd: '#62a4ff', jadeGradientDirection: 'vertical', jadeHairMode: 'original', jadeHairColor: '#342c3c', jadeHairEnd: '#b58af4', jadeHairDirection: 'vertical', jadeClothesMode: 'original', jadeClothesColor: '#382f47', jadeClothesEnd: '#62a4ff', jadeClothesDirection: 'vertical', jadeStockingsMode: 'original', jadeStockingsColor: '#252330', jadeStockingsEnd: '#9c86bc', jadeStockingsDirection: 'vertical', jadeBootsMode: 'original', jadeBootsColor: '#20212a', jadeBootsEnd: '#f4c95d', jadeBootsDirection: 'vertical', jadeSkinMode: 'original', jadeSkinTone: 'fair', jadeSkinColor: '#d29b7c', jadeSkinEnd: '#f1d0c5', jadeSkinDirection: 'vertical', ollayaOn: false, ollayaHost: 'http://localhost:11435', ollayaModel: '', ollayaKey: '', decideProv: 'ollaya', decideOllamaHost: '', host: 'http://localhost:11434', model: '', temperature: 0.2, numCtx: 16384, think: false, maxTurns: 40, quietMin: 30, modelCtx: {}, bbUrl: '', engine: 'auto', search: 'auto', ollamaKey: '', searx: '' };
const S = Object.assign({}, DEFAULTS, ls.get('settings', {}));
// Limits nobody asked for (2.10.16, her list and her Partner's): settings saved before then carry the old starting values,
// so those become the new ones, once. A number someone picked themselves stays.
if (!S.fencesDown) {
  if (+S.cuCap === 5) S.cuCap = 0;
  if (S.cuFrom === '08:00' && S.cuTo === '22:00') { S.cuFrom = ''; S.cuTo = ''; }
  S.fencesDown = 1;
}
const keepSettings = v => { const at = Date.now(); ls.set('settings', v); ls.set('settingsAt', at); idb.set('settingsCopy', { at, s: JSON.parse(JSON.stringify(v)) }); };
const saveSettings = () => { if (window.__restoring) return; const o = window.__modelOverride, prov = o ? o.activeProv : activeProv, model = o ? o.model : S.model; if (prov && model) (S.modelBy ||= {})[prov] = model; keepSettings(o ? { ...S, model } : S); };

