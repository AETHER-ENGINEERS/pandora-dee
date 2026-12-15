/* ---------- node: run JS in a worker with a tiny fs/path shim ---------- */
const NODE_PRELUDE = /*@@json modules/node_prelude.js@@*/;
/* =====================================================================
   TERMINAL (xterm.js, with a plain fallback)
   ===================================================================== */
const userShell = new Shell({});
const PROMPT = () => `\x1b[38;2;31;229;165mpi\x1b[38;2;131;153;143m@\x1b[38;2;255;61;79mnetrunner\x1b[0m:\x1b[38;2;255;184;198m${userShell.cwd}\x1b[0m$ `;
const term = (() => {
  const host = $('#term');
  if (!window.Terminal) {
    host.innerHTML = '<pre id="tfb" class="mono text-[12.5px] whitespace-pre-wrap h-full overflow-auto m-0" style="color:#dceee7"></pre>';
    const pre = $('#tfb'); const strip = s => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
    return { write: s => { pre.textContent += strip(s); pre.scrollTop = pre.scrollHeight; }, clear: () => pre.textContent = '', onData: () => {}, fit: () => {}, focus: () => {}, fallback: true };
  }
  const t = new Terminal({ convertEol: true, cursorBlink: false, disableStdin: true, fontFamily: '"JetBrains Mono", ui-monospace, Menlo, monospace', fontSize: 11.5, lineHeight: 1.25, scrollback: 5000, allowTransparency: true,
    theme: { background: 'rgba(0,0,0,0)', foreground: '#dceee7', cursor: '#1fe5a5', cursorAccent: '#000', selectionBackground: 'rgba(31,229,165,.28)', black: '#06100c', red: '#ff3d4f', green: '#1fe5a5', yellow: '#e9d27a', blue: '#6fa8ff', magenta: '#ff8fb1', cyan: '#5fe3d6', white: '#dceee7', brightBlack: '#5a7066', brightRed: '#ff6b78', brightGreen: '#7ff5cb', brightYellow: '#f5e3a0', brightBlue: '#9cc2ff', brightMagenta: '#ffb8c6', brightCyan: '#9ff0e8', brightWhite: '#ffffff' } });
  const fit = new FitAddon.FitAddon(); t.loadAddon(fit); t.open(host);
  const doFit = () => { try { if (host.offsetParent) fit.fit(); } catch {} };
  new ResizeObserver(doFit).observe(host); setTimeout(doFit, 50);
  return { write: s => t.write(s), clear: () => t.clear(), onData: f => t.onData(f), fit: doFit, focus: () => t.focus(), _t: t };
})();
const termState = { line: '', cur: 0, hist: ls.get('hist', []), hi: -1, busy: false };
function redraw() { const { line, cur } = termState; term.write('\r\x1b[K' + PROMPT() + line + (line.length - cur ? `\x1b[${line.length - cur}D` : '')); }
function termPrint(s, err) { term.write(err ? `\x1b[38;2;255;61;79m${s}\x1b[0m` : s); }
async function termExec(cmd) {
  termState.busy = true; userShell.aborted = false;
  if (cmd.trim()) { termState.hist.push(cmd); termState.hist = termState.hist.slice(-200); ls.set('hist', termState.hist); }
  userShell.onOutput = (s, err) => termPrint(s, err);
  try { await userShell.run(cmd); } finally { userShell.onOutput = null; termState.busy = false; }
  term.write(PROMPT());
}
if (term.fallback) {
    /* mobile build: the shell input bar below handles typing for both terminal modes */
} else term.onData(async d => {
  const S_ = termState;
  if (S_.busy) { if (d === '\x03') userShell.aborted = true; return; }
  if (d === '\r') { term.write('\r\n'); const l = S_.line; S_.line = ''; S_.cur = 0; S_.hi = -1; await termExec(l); return; }
  if (d === '\x7f' || d === '\b') { if (S_.cur > 0) { S_.line = S_.line.slice(0, S_.cur - 1) + S_.line.slice(S_.cur); S_.cur--; redraw(); } return; }
  if (d === '\x03') { term.write('^C\r\n'); S_.line = ''; S_.cur = 0; term.write(PROMPT()); return; }
  if (d === '\x0c') { term.clear(); redraw(); return; }
  if (d === '\x1b[A' || d === '\x1b[B') { const h = S_.hist; if (!h.length) return; if (d === '\x1b[A') S_.hi = S_.hi < 0 ? h.length - 1 : Math.max(0, S_.hi - 1); else S_.hi = S_.hi < 0 ? -1 : S_.hi + 1; if (S_.hi >= h.length) S_.hi = -1; S_.line = S_.hi < 0 ? '' : h[S_.hi]; S_.cur = S_.line.length; redraw(); return; }
  if (d === '\x1b[D') { if (S_.cur > 0) { S_.cur--; term.write(d); } return; }
  if (d === '\x1b[C') { if (S_.cur < S_.line.length) { S_.cur++; term.write(d); } return; }
  if (d === '\x1b[H' || d === '\x01') { S_.cur = 0; redraw(); return; }
  if (d === '\x1b[F' || d === '\x05') { S_.cur = S_.line.length; redraw(); return; }
  if (d === '\x15') { S_.line = S_.line.slice(S_.cur); S_.cur = 0; redraw(); return; }
  if (d === '\t') { // filename completion
    const before = S_.line.slice(0, S_.cur); const m = /(\S*)$/.exec(before); const word = m[1]; const dirPart = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : ''; const base = word.slice(dirPart.length);
    let names = []; try { names = vfs.list(vfs.norm(dirPart || '.', userShell.cwd)).filter(n => n.startsWith(base)); } catch {}
    if (!dirPart && before.trim() === word) names = [...new Set([...names, ...Object.keys(BUILTINS), ...Object.keys(APPLETS), ...bb.applets].filter(n => n.startsWith(base)))];
    if (names.length === 1) { let add = names[0].slice(base.length); const full = vfs.norm(dirPart + names[0], userShell.cwd); add += vfs.isDir(full) ? '/' : ' '; S_.line = before + add + S_.line.slice(S_.cur); S_.cur += add.length; redraw(); }
    else if (names.length > 1) { let pre = names[0]; for (const n of names) while (!n.startsWith(pre)) pre = pre.slice(0, -1); if (pre.length > base.length) { const add = pre.slice(base.length); S_.line = before + add + S_.line.slice(S_.cur); S_.cur += add.length; redraw(); } else { term.write('\r\n' + names.join('  ') + '\r\n'); redraw(); } }
    return;
  }
  if (d.startsWith('\x1b')) return;
  const clean = d.replace(/[\x00-\x1f]/g, m => m === '\n' || m === '\r' ? ' ' : '');
  S_.line = S_.line.slice(0, S_.cur) + clean + S_.line.slice(S_.cur); S_.cur += clean.length; redraw();
});
function termBanner() {
  term.write('\x1b[38;2;31;229;165m  ██████  ██   ███    ██ ███████ ████████\x1b[0m\r\n');
  term.write('\x1b[38;2;31;229;165m  ██   ██ ██   ████   ██ ██         ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;184;198m  ██████  ██   ██ ██  ██ █████      ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;61;79m  ██      ██   ██  ██ ██ ██         ██\x1b[0m\r\n');
  term.write('\x1b[38;2;255;61;79m  ██      ██   ██   ████ ███████    ██\x1b[0m\r\n\r\n');
  term.write(`\x1b[2m  Shared shell with the agent. Type \x1b[0m\x1b[33mhelp\x1b[0m\x1b[2m for applets, \x1b[0m\x1b[33msearch\x1b[0m\x1b[2m / \x1b[0m\x1b[33mtags\x1b[0m\x1b[2m / \x1b[0m\x1b[33mopen <leaf>\x1b[0m\x1b[2m for the Atelier.\x1b[0m\r\n\r\n`);
  term.write(PROMPT());
}

