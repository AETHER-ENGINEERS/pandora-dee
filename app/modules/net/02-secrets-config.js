// ---- Config → Secrets ----
function renderSecrets() {
  const box = $('#secretList'); if (!box) return; const sec = secretsMap();
  const hosts = k => hostList(secretHosts()[k]);
  box.innerHTML = Object.keys(sec).length ? Object.keys(sec).sort().map(k => `<div class="secret-row"><code class="text-cy">{{${esc(k)}}}</code><span class="text-dim mono text-xs">${'•'.repeat(Math.min(12, String(sec[k]).length))}</span><button type="button" class="btn" data-secret-hosts="${esc(k)}" title="Which hosts this secret may be sent to">${hosts(k).length ? `only to ${esc(hosts(k).join(', '))}` : 'any host: limit it…'}</button><button type="button" class="btn" data-del-secret="${esc(k)}">Remove</button></div>`).join('') : '<div class="hint">No secrets yet.</div>';
  const local = $('#sHttpLocal'); if (local && document.activeElement !== local) local.value = hostList(S.httpLocalHosts).join(', ');
}
/** Tie a secret to the hosts it may go to ("api.github.com, *.githubusercontent.com"); empty: any host. */
function setSecretHosts(k, text) {
  const list = hostList(text);
  const all = { ...secretHosts() };
  if (list.length) all[k] = list.join(', '); else delete all[k];
  S.secretHosts = all; saveSettings(); renderSecrets();
}
(() => {
  const add = $('#btnSecretAdd'); if (!add) return;
  add.onclick = () => {
    const k = $('#sSecretName').value.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1'), v = $('#sSecretValue').value;
    const h0 = $('#sSecretHosts');
    if (k && !v && h0 && k in secretsMap()) { setSecretHosts(k, h0.value); h0.value = ''; $('#sSecretName').value = ''; return toast(hostList(secretHosts()[k]).length ? `{{${esc(k)}}} only goes to ${esc(secretHosts()[k])} now.` : `{{${esc(k)}}} can go to any host.`, 'ok'); }
    if (!k || !v) return toast('Give the secret a name and a value.', 'err');
    S.secrets = { ...secretsMap(), [k]: v }; saveSettings(); $('#sSecretName').value = ''; $('#sSecretValue').value = '';
    const h = $('#sSecretHosts'); if (h) { setSecretHosts(k, h.value); h.value = ''; }
    renderSecrets(); toast(`Saved. Pandora can use it as {{${esc(k)}}}`, 'ok');
  };
  $('#secretList').onclick = e => {
    const lim = e.target.closest('[data-secret-hosts]');
    // (into the form: its name, its hosts to change; Save with no value changes only the hosts)
    if (lim) { const k = lim.dataset.secretHosts; $('#sSecretName').value = k; $('#sSecretValue').value = ''; const h = $('#sSecretHosts'); if (h) { h.value = hostList(secretHosts()[k]).join(', '); h.focus(); } return; }
    const b = e.target.closest('[data-del-secret]'); if (!b) return; const s = { ...secretsMap() }; delete s[b.dataset.delSecret]; S.secrets = s; setSecretHosts(b.dataset.delSecret, ''); saveSettings(); renderSecrets();
  };
  const local = $('#sHttpLocal'); if (local) local.onchange = () => { S.httpLocalHosts = hostList(local.value).join(', '); saveSettings(); renderSecrets(); };
  renderSecrets();
})();

