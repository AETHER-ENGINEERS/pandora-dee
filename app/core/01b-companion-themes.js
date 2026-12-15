/* =====================================================================
   JADE CAT — Live2D companion (pixi-live2d-display, Cubism 4)
   Model files are served to the Live2D loader from memory (no network):
   a loader middleware answers by file name, and the texture is pre-seeded
   into PIXI's texture cache under the exact URL the model will ask for.
   ===================================================================== */
const JADE_THEMES = Object.freeze({
  jade:      { name: 'Jade',      accent: '#1fe5a5', rgb: [31, 229, 165],  highlight: '#ffb8c6', highlightRgb: [255, 184, 198], line: '#1d6b52', ink: '#00140c' },
  ruby:      { name: 'Ruby',      accent: '#f34b68', rgb: [243, 75, 104], highlight: '#ffb7c2', highlightRgb: [255, 183, 194], line: '#792a3d', ink: '#25050b' },
  amethyst:  { name: 'Amethyst',  accent: '#b58af4', rgb: [181, 138, 244], highlight: '#e5c9ff', highlightRgb: [229, 201, 255], line: '#5e477d', ink: '#160b25' },
  gold:      { name: 'Gold',      accent: '#f4c95d', rgb: [244, 201, 93], highlight: '#ffe3a3', highlightRgb: [255, 227, 163], line: '#79602c', ink: '#211800' },
  sapphire:  { name: 'Sapphire',  accent: '#62a4ff', rgb: [98, 164, 255], highlight: '#b9d6ff', highlightRgb: [185, 214, 255], line: '#365a89', ink: '#061426' },
  diamond:   { name: 'Diamond',   accent: '#9cecf4', rgb: [156, 236, 244], highlight: '#d9fbff', highlightRgb: [217, 251, 255], line: '#3f747d', ink: '#061619' },
  'rose-gold': { name: 'Rose Gold', accent: '#e7a0a5', rgb: [231, 160, 165], highlight: '#ffd0c7', highlightRgb: [255, 208, 199], line: '#785052', ink: '#261011' },
  emerald:   { name: 'Emerald',   accent: '#24d18b', rgb: [36, 209, 139], highlight: '#a6f1d1', highlightRgb: [166, 241, 209], line: '#176d4b', ink: '#001a10' },
  obsidian:  { name: 'Obsidian',  accent: '#aebbd0', rgb: [174, 187, 208], highlight: '#d6dfec', highlightRgb: [214, 223, 236], line: '#515e72', ink: '#111722' },
  quartz:    { name: 'Quartz',    accent: '#e3b5ed', rgb: [227, 181, 237], highlight: '#f5dcfb', highlightRgb: [245, 220, 251], line: '#705478', ink: '#211224' },
  spectrum:  { name: 'Spectrum', accent: '#bd72f3', rgb: [189, 114, 243], highlight: '#e1c0fa', highlightRgb: [225, 192, 250], line: '#57366f', ink: '#160d1c' },
  'custom-gradient': { name: 'Gradient', accent: '#f34b68', rgb: [243, 75, 104], highlight: '#62a4ff', highlightRgb: [98, 164, 255], line: '#792a3d', ink: '#160a1d' },
});
const JADE_APPEARANCE_PARTS = Object.freeze([
  { id: 'hair', label: 'Hair' }, { id: 'clothes', label: 'Clothes' }, { id: 'stockings', label: 'Stockings' }, { id: 'boots', label: 'Boots' }, { id: 'skin', label: 'Skin' },
]);
const JADE_SKIN_TONES = Object.freeze({
  porcelain: { label: 'Porcelain', color: '#f2d6d1' }, fair: { label: 'Fair', color: '#e9c1ac' }, light: { label: 'Light', color: '#d8a181' },
  medium: { label: 'Medium', color: '#bd805f' }, tan: { label: 'Tan', color: '#9b654a' }, deep: { label: 'Deep', color: '#704533' },
});
// Source-texture rectangles for the bundled 2048×2048 atlas; keep these in sync with l2d-tex.
const JADE_APPEARANCE_REGIONS = Object.freeze({
  skin: [[0, 0, 220, 280], [0, 270, 320, 510], [600, 250, 850, 500], [560, 560, 820, 700], [850, 600, 1180, 1060], [0, 730, 920, 1120], [0, 1080, 700, 1400]],
  hair: [[0, 460, 520, 750], [900, 0, 1200, 570], [1140, 240, 1340, 850]],
  clothes: [[240, 0, 700, 650], [650, 0, 950, 760], [0, 280, 300, 510], [870, 620, 1160, 1040], [0, 1080, 700, 1370]],
  stockings: [[160, 740, 920, 1110]], boots: [[0, 740, 180, 1110]],
});
function jadeHexRgb(hex, fallback = '#1fe5a5') {
  const m = /^#?([\da-f]{6})$/i.exec(String(hex || ''));
  const h = m ? m[1] : fallback.slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function jadeRgbHex(rgb) { return '#' + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join(''); }
function jadeMixHex(a, b, amount) {
  const x = jadeHexRgb(a), y = jadeHexRgb(b);
  return jadeRgbHex(x.map((c, i) => c * (1 - amount) + y[i] * amount));
}
function jadeContrastInk(rgb) {
  const luminance = rgb.reduce((sum, c, i) => sum + (c / 255) * [0.2126, 0.7152, 0.0722][i], 0);
  return luminance > 0.48 ? '#07100d' : '#f5f7ff';
}
function resolveJadeTheme(name) {
  const preset = JADE_THEMES[name] || JADE_THEMES.jade;
  if (name === 'spectrum') {
    const accent = /^#[\da-f]{6}$/i.test(String(S.jadeSpectrum)) ? S.jadeSpectrum : JADE_THEMES.spectrum.accent;
    const rgb = jadeHexRgb(accent), highlight = jadeMixHex(accent, '#ffffff', 0.48), highlightRgb = jadeHexRgb(highlight);
    return { ...preset, accent, rgb, highlight, highlightRgb, line: jadeMixHex(accent, '#000000', 0.58), ink: jadeContrastInk(rgb), avatarStartRgb: rgb, avatarEndRgb: rgb, isGradient: false, direction: 'vertical', cssGradient: `linear-gradient(90deg, ${accent}, ${highlight})` };
  }
  if (name === 'custom-gradient') {
    const start = /^#[\da-f]{6}$/i.test(String(S.jadeGradientStart)) ? S.jadeGradientStart : JADE_THEMES['custom-gradient'].accent;
    const end = /^#[\da-f]{6}$/i.test(String(S.jadeGradientEnd)) ? S.jadeGradientEnd : JADE_THEMES['custom-gradient'].highlight;
    const direction = ['vertical', 'horizontal', 'diagonal'].includes(S.jadeGradientDirection) ? S.jadeGradientDirection : 'vertical';
    const rgb = jadeHexRgb(start), highlightRgb = jadeHexRgb(end), midpoint = rgb.map((c, i) => (c + highlightRgb[i]) / 2);
    const angle = direction === 'vertical' ? '180deg' : direction === 'horizontal' ? '90deg' : '135deg';
    return { ...preset, accent: start, rgb, highlight: end, highlightRgb, line: jadeMixHex(start, '#000000', 0.58), ink: jadeContrastInk(midpoint), avatarStartRgb: rgb, avatarEndRgb: highlightRgb, isGradient: true, direction, cssGradient: `linear-gradient(${angle}, ${start}, ${end})` };
  }
  return { ...preset, avatarStartRgb: preset.rgb, avatarEndRgb: preset.rgb, isGradient: false, direction: 'vertical', cssGradient: `linear-gradient(90deg, ${preset.accent}, ${preset.highlight})` };
}
