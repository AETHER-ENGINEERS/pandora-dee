/* =====================================================================
   OLLAMA CLIENT — ollama-js browser build from jsDelivr, fetch fallback
   ===================================================================== */
let OllamaLib = null;
async function loadOllamaLib() {
  try { const m = await import('https://cdn.jsdelivr.net/npm/ollama@0.6.0/dist/browser.mjs/+esm'); OllamaLib = m.Ollama || m.default?.Ollama || null; } catch (e) { console.warn('ollama-js failed to load; using fetch fallback', e); }
}
/*@@include modules/providers.js@@*/
function setOllamaChip(state, text) { $('#dotOllama').className = 'dot ' + state; $('#txtOllama').textContent = (PROVIDERS[activeProv]?.chip || 'OLLAMA') + ' ' + text; $('#chipOllama').title = providerName(); }
function fillModelSelects() {
  for (const sel of [$('#modelSel'), $('#sModel')]) {
    sel.innerHTML = models.length ? models.map(m => `<option ${m === S.model ? 'selected' : ''}>${esc(m)}</option>`).join('') : `<option value="">${S.model ? esc(S.model) : 'no models'}</option>`;
  }
  $('#hdrModel').textContent = (S.model ? S.model : models.length ? 'pick a model' : (activeProv === 'local' ? 'Ollama offline' : PROVIDERS[activeProv].label + ' offline')) + (activeProv !== 'local' && S.model ? ' · ' + PROVIDERS[activeProv].label.replace('OpenAI-compatible', 'API') : '');
  if ($('#provSel')) $('#provSel').value = S.provider || 'local';
  $('#hdrDot').className = 'dot ' + (models.length ? 'ok' : 'bad');
}

