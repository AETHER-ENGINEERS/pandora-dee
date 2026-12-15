function renderJadeThemePicker() {
  const host = $('#jadeThemePicker'); if (!host) return;
  host.innerHTML = Object.entries(JADE_THEMES).map(([id, theme]) => {
    const kind = id === 'spectrum' ? ' spectrum' : id === 'custom-gradient' ? ' custom-gradient' : '';
    return `<button type="button" class="gem-theme" data-jade-theme="${esc(id)}" aria-pressed="${String(id === S.jadeTheme)}" title="Use the ${esc(theme.name)} theme"><span class="gem-theme-swatch${kind}" style="--swatch:${theme.accent}" aria-hidden="true"></span><span>${esc(theme.name)}</span></button>`;
  }).join('');
  host.querySelectorAll('[data-jade-theme]').forEach(button => {
    button.onclick = () => applyJadeTheme(button.dataset.jadeTheme, true);
  });
  const bindColor = (selector, key, mode) => {
    const input = $(selector); if (!input) return;
    input.value = S[key];
    input.oninput = () => { S[key] = input.value; if (S.jadeTheme === mode) applyJadeTheme(mode); };
    input.onchange = () => { S[key] = input.value; if (S.jadeTheme === mode) applyJadeTheme(mode, true); else saveSettings(); };
  };
  bindColor('#jadeSpectrumColor', 'jadeSpectrum', 'spectrum');
  bindColor('#jadeGradientStart', 'jadeGradientStart', 'custom-gradient');
  bindColor('#jadeGradientEnd', 'jadeGradientEnd', 'custom-gradient');
  const direction = $('#jadeGradientDirection');
  if (direction) { direction.value = S.jadeGradientDirection || 'vertical'; direction.onchange = () => { S.jadeGradientDirection = direction.value; applyJadeTheme('custom-gradient', true); }; }
}
function applyJadeTheme(name, persist = false) {
  const id = Object.prototype.hasOwnProperty.call(JADE_THEMES, name) ? name : 'jade';
  S.jadeTheme = id;
  const theme = resolveJadeTheme(id), root = document.documentElement;
  root.style.setProperty('--yl', theme.accent);
  root.style.setProperty('--cy', theme.highlight);
  root.style.setProperty('--line-hot', theme.line);
  root.style.setProperty('--theme-rgb', theme.rgb.join(','));
  root.style.setProperty('--theme-highlight-rgb', theme.highlightRgb.join(','));
  root.style.setProperty('--theme-ink', theme.ink);
  root.style.setProperty('--theme-gradient', theme.cssGradient);
  document.body.dataset.jadeTheme = id;
  $('#jadeSpectrumControls').hidden = id !== 'spectrum';
  $('#jadeGradientControls').hidden = id !== 'custom-gradient';
  const label = $('#btnTheme'); if (label) label.textContent = theme.name;
  $('#jadeThemePicker')?.querySelectorAll('[data-jade-theme]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.jadeTheme === id));
  });
  Jade.setTheme(id);
  if (persist) saveSettings();
}
function renderJadeAppearancePicker() {
  const host = $('#jadeAppearancePicker'); if (!host) return;
  const modes = [['original', 'Original'], ['spectrum', 'Spectrum color'], ['gradient', 'Gradient']];
  host.innerHTML = JADE_APPEARANCE_PARTS.map(({ id, label }) => {
    const cap = id[0].toUpperCase() + id.slice(1), skin = id === 'skin';
    const options = skin ? [['original', 'Original'], ['natural', 'Natural tone'], ...modes.slice(1)] : modes;
    return `<fieldset class="jade-appearance-card" data-appearance-card="${id}"><legend>${label}</legend>
      <label class="appearance-field" for="jadeAppearance${cap}Mode"><span class="lbl">Color mode</span><select class="field" id="jadeAppearance${cap}Mode" data-appearance-mode="${id}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>
      ${skin ? `<label class="appearance-field" data-appearance-natural hidden for="jadeSkinTone"><span class="lbl">Natural tone</span><select class="field" id="jadeSkinTone" data-appearance-tone>${Object.entries(JADE_SKIN_TONES).map(([value, tone]) => `<option value="${value}">${tone.label}</option>`).join('')}</select></label>` : ''}
      <label class="appearance-field" data-appearance-start hidden for="jadeAppearance${cap}Color"><span class="lbl">Spectrum color</span><input type="color" class="theme-color-input" id="jadeAppearance${cap}Color" data-appearance-input="jade${cap}Color"></label>
      <div class="appearance-gradient-fields" data-appearance-gradient hidden><label class="appearance-field" for="jadeAppearance${cap}End"><span class="lbl">Gradient end</span><input type="color" class="theme-color-input" id="jadeAppearance${cap}End" data-appearance-input="jade${cap}End"></label><label class="appearance-field" for="jadeAppearance${cap}Direction"><span class="lbl">Direction</span><select class="field" id="jadeAppearance${cap}Direction" data-appearance-direction="${id}"><option value="vertical">Vertical</option><option value="horizontal">Horizontal</option><option value="diagonal">Diagonal</option></select></label></div>
      <p class="hint appearance-help">Shading and texture detail are preserved.</p></fieldset>`;
  }).join('');
  const sync = card => {
    const part = card.dataset.appearanceCard, mode = card.querySelector('[data-appearance-mode]').value;
    const natural = card.querySelector('[data-appearance-natural]'), start = card.querySelector('[data-appearance-start]'), gradient = card.querySelector('[data-appearance-gradient]');
    if (natural) natural.hidden = mode !== 'natural';
    if (start) { start.hidden = mode !== 'spectrum' && mode !== 'gradient'; start.querySelector('.lbl').textContent = mode === 'gradient' ? 'Gradient start' : 'Spectrum color'; }
    if (gradient) gradient.hidden = mode !== 'gradient';
  };
  host.querySelectorAll('[data-appearance-card]').forEach(card => {
    const part = card.dataset.appearanceCard, cap = part[0].toUpperCase() + part.slice(1), mode = card.querySelector('[data-appearance-mode]');
    mode.value = S[`jade${cap}Mode`] || 'original';
    card.querySelectorAll('[data-appearance-input]').forEach(input => { input.value = S[input.dataset.appearanceInput];
      input.oninput = () => { S[input.dataset.appearanceInput] = input.value; if (mode.value === 'spectrum' || mode.value === 'gradient') Jade.setAppearance(); };
      input.onchange = () => { S[input.dataset.appearanceInput] = input.value; Jade.setAppearance(); saveSettings(); };
    });
    const tone = card.querySelector('[data-appearance-tone]');
    if (tone) { tone.value = S.jadeSkinTone || 'fair'; tone.onchange = () => { S.jadeSkinTone = tone.value; if (mode.value === 'natural') Jade.setAppearance(); saveSettings(); }; }
    const direction = card.querySelector('[data-appearance-direction]');
    if (direction) { direction.value = S[`jade${cap}Direction`] || 'vertical'; direction.onchange = () => { S[`jade${cap}Direction`] = direction.value; if (mode.value === 'gradient') Jade.setAppearance(); saveSettings(); }; }
    mode.onchange = () => { S[`jade${cap}Mode`] = mode.value; sync(card); Jade.setAppearance(); saveSettings(); };
    sync(card);
  });
}
renderJadeThemePicker();
renderJadeAppearancePicker();
applyJadeTheme(S.jadeTheme);
Jade.setAppearance();

