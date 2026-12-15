// Settings live in localStorage, with a copy in IndexedDB (keepSettings writes both). A WebView can lose a file:// page's
// localStorage across a reload while IndexedDB survives: then the newer copy comes back from there.
async function applyPendingSettings() {
  const ps = await idb.get('pendingSettings');
  if (ps) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, DEFAULTS, ps); keepSettings(S); await idb.del('pendingSettings'); applyJadeTheme(S.jadeTheme); return; }
  const copy = await idb.get('settingsCopy');
  if (copy?.s && copy.at > (+ls.get('settingsAt', 0) || 0)) { for (const k of Object.keys(S)) delete S[k]; Object.assign(S, DEFAULTS, copy.s); ls.set('settings', S); ls.set('settingsAt', copy.at); applyJadeTheme(S.jadeTheme); }   // the theme was applied from the lost settings at startup
}
