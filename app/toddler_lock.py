# The toddler tool-lock (her hardening brief, item 2, 2026-12-02). With little ones about, an adult can put her tools to
# sleep: while the lock is on, every tool (a model turn's, a flow's, a script's, a bridge turn's, the shell and scripts
# themselves) first asks for the adult passcode; given, tools wake for 15 minutes; refused or cancelled, nothing runs
# and she's told her tools are sleeping. It's its own lock, apart from the host's nap mode. The passcode is kept only as
# a salted SHA-256 hash in her settings. A moon chip beside the model chip shows it and opens its controls.
# Run last by build.py.

TODDLER = r"""/* ---------- the toddler tool-lock (app/toddler_lock.py) ---------- */
const TODDLER_AWAKE_MS = 15 * 60 * 1000;
const TODDLER = { until: 0, asking: null };
async function toddlerHash(code, salt) {
  if (!(globalThis.crypto && crypto.subtle)) throw new Error('this page cannot hash a passcode here (it needs a secure page)');
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(salt) + '\u0000' + String(code)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const toddlerOn = () => !!(S.toddlerLock && S.toddlerHash);
const toddlerSleeping = () => toddlerOn() && Date.now() >= TODDLER.until;
/** A small passcode box of its own (never window.prompt, which shows what's typed). Resolves the typed code, or null. */
function toddlerAsk(title, note) {
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(5,4,10,.72);display:flex;align-items:center;justify-content:center';
    ov.innerHTML = `<form style="background:#15111f;border:1px solid #3a3350;border-radius:10px;padding:18px;min-width:280px;max-width:90vw;color:#eee;font:14px system-ui">
      <div style="font-size:16px;margin-bottom:6px">\u{1F319} ${esc(title)}</div><div style="opacity:.75;margin-bottom:10px">${esc(note || '')}</div>
      <input type="password" autocomplete="off" style="width:100%;padding:8px;border-radius:6px;border:1px solid #3a3350;background:#0b0912;color:#eee" aria-label="passcode">
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button type="button" data-no style="padding:6px 12px">Cancel</button><button type="submit" style="padding:6px 12px">OK</button></div></form>`;
    const done = (v) => { clearTimeout(t); ov.remove(); resolve(v); };
    const t = setTimeout(() => done(null), 120000); // no one there: the tool stays asleep
    ov.querySelector('form').onsubmit = (e) => { e.preventDefault(); done(ov.querySelector('input').value); };
    ov.querySelector('[data-no]').onclick = () => done(null);
    document.body.appendChild(ov); ov.querySelector('input').focus();
  });
}
/** Before any tool: with the lock on and tools asleep, an adult's passcode wakes them, or nothing runs. */
async function toddlerGate(what) {
  if (!toddlerSleeping()) return;
  // tools asking together share one passcode box; once it's answered, the next tool asks afresh (never an old answer)
  let ask = TODDLER.asking;
  if (!ask) {
    ask = TODDLER.asking = (async () => {
      try {
        const code = await toddlerAsk('Tools are sleeping', `Pandora wants to use ${what}. An adult's passcode wakes her tools for 15 minutes.`);
        if (code && await toddlerHash(code, S.toddlerSalt) === S.toddlerHash) { TODDLER.until = Date.now() + TODDLER_AWAKE_MS; toddlerChip(); return true; }
        return false;
      } finally { TODDLER.asking = null; }
    })();
  }
  if (!(await ask)) throw new Error('Your tools are sleeping: the toddler lock is on, and no adult passcode was given. Say what you would have done; ask again later.');
}
/** The moon chip: shows the lock, and opens its controls (set or change the passcode, lock, unlock). */
async function toddlerSettings() {
  if (!S.toddlerHash) {
    const a = await toddlerAsk('Toddler lock: choose a passcode', 'An adult passcode, at least 4 characters. While the lock is on, her tools sleep until it is given.');
    if (!a || a.length < 4) return toast('No passcode set.', 'err');
    const b = await toddlerAsk('Toddler lock: the passcode again', 'Type it once more.');
    if (a !== b) return toast('The two did not match. Nothing changed.', 'err');
    S.toddlerSalt = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join('');
    S.toddlerHash = await toddlerHash(a, S.toddlerSalt); S.toddlerLock = true; TODDLER.until = 0; saveSettings(); toddlerChip();
    return toast('Toddler lock on: her tools are sleeping.', 'ok');
  }
  if (!S.toddlerLock) { S.toddlerLock = true; TODDLER.until = 0; saveSettings(); toddlerChip(); return toast('Toddler lock on: her tools are sleeping.', 'ok'); }
  const code = await toddlerAsk('Toddler lock', 'The adult passcode turns the lock off. (To change the passcode, turn it off, then forget it below.)');
  if (!code) return;
  if (await toddlerHash(code, S.toddlerSalt) !== S.toddlerHash) return toast('That passcode is not right. The lock stays on.', 'err');
  S.toddlerLock = false; TODDLER.until = 0; saveSettings(); toddlerChip();
  toast('Toddler lock off. <a href="#" id="toddlerForget">Forget the passcode</a> to choose a new one.', 'ok');
  setTimeout(() => { const f = document.getElementById('toddlerForget'); if (f) f.onclick = (e) => { e.preventDefault(); delete S.toddlerHash; delete S.toddlerSalt; S.toddlerLock = false; saveSettings(); toddlerChip(); toast('Passcode forgotten.', 'ok'); }; }, 0);
}
function toddlerChip() {
  let c = document.getElementById('chipToddler');
  const near = document.getElementById('chipOllama'); if (!near) return;
  if (!c) { c = document.createElement('span'); c.className = 'chip'; c.id = 'chipToddler'; c.style.cursor = 'pointer'; c.onclick = () => toddlerSettings(); near.after(c); }
  c.textContent = !toddlerOn() ? '\u{1F319}' : toddlerSleeping() ? '\u{1F319} TOOLS SLEEPING' : '\u{1F319} AWAKE';
  c.title = !toddlerOn() ? 'Toddler lock: off (click to set it up)' : toddlerSleeping() ? 'Toddler lock: on. Her tools sleep until an adult passcode is given.' : 'Toddler lock: on, tools awake for a while after the passcode';
}
setTimeout(toddlerChip, 0); setInterval(toddlerChip, 30000);
// for the tests (tests/toddler_lock_test.mjs). Only ever puts her tools back to sleep: nothing on the page can wake them
// without the passcode, so the lock's own state stays private.
const toddlerSleepNow = () => { TODDLER.until = 0; toddlerChip(); };
Object.assign(window, { toddlerGate, toddlerHash, toddlerSleeping, toddlerChip, toddlerSleepNow });
"""

rep("async function runTool(name, args, ui) {\n  const P = p => vfs.norm(p || '', '/');",
    TODDLER + "async function runTool(name, args, ui) {\n  await toddlerGate(name);\n  const P = p => vfs.norm(p || '', '/');")
rep("async function runShellLine(cmd, o = {}) {\n", "async function runShellLine(cmd, o = {}) {\n  if (typeof toddlerGate === 'function') await toddlerGate('the shell');\n")
rep("async function runNodeScript({ code, argv = ['[eval]'],", "async function runNodeScript({ code, argv = ['[eval]'],", count=1)
s = s.replace("  code = String(code ?? '').replace(/^#!.*\\n/, '');\n", "  if (typeof toddlerGate === 'function') await toddlerGate('a script'); // (the host runs this runner on its own too, without the lock)\n  code = String(code ?? '').replace(/^#!.*\\n/, '');\n", 1)
