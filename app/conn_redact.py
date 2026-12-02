# Connection details stay out of sight (her brief, 2026-12-02). A home address (LAN, tailnet, this computer, a .local
# name), a login inside a URL, or a home user's folder never shows in the model chip, its tooltip, the boot check, the
# connection hints or a turn's error, where it could reach her context, a screenshot or a stream. Only the Settings field
# where it's typed keeps it. Public hosts (ollama.com and the like) stay as they are. Run last by build.py.

HELPER = r"""/* ---------- connection details stay out of sight (app/conn_redact.py) ---------- */
const HOME_ADDR_RE = /\b(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^\s\/:@]+(?::[^\s\/@]*)?@)?(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}|169\.254(?:\.\d{1,3}){2}|\[?(?:::1|f[cd][0-9a-f]{2}:[0-9a-f:]+|fe80:[0-9a-f:]+)\]?|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:ts\.net|local|lan|home\.arpa|internal))(?::\d{2,5})?(?:\/[^\s)\]>"'`]*)?/gi;
function isHomeAddr(u) { HOME_ADDR_RE.lastIndex = 0; return HOME_ADDR_RE.test(String(u || '')); }
/** Text with home addresses, URL logins and user folders taken out. */
function hideAddr(t) {
  return String(t ?? '')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s\/:@]+(?::[^\s\/@]*)?@/gi, '$1')
    .replace(HOME_ADDR_RE, 'your home network')
    .replace(/\b[A-Za-z]:[\\/](?:Users|home)[\\/][^\\/\s]+/gi, '~').replace(/\/(?:home|Users)\/[^\/\s]+/g, '~');
}
/** Where a model is, in words: "your home network", or a public host's name. */
function addrLabel(u) { if (isHomeAddr(u)) return 'your home network'; try { return new URL(u).host; } catch { return hideAddr(u); } }
/** The model chip's short form: HOME, or a public host's name. */
function chipAddr(u) { return isHomeAddr(u) ? 'HOME' : addrLabel(u); }
Object.assign(window, { hideAddr, addrLabel, isHomeAddr, chipAddr }); // for the tests (tests/conn_redact_test.mjs)
"""

rep("const providerName = () =>", HELPER + "const providerName = () =>")
rep("`the second Ollama at ${S.host2}`", "`the second Ollama on ${addrLabel(S.host2)}`")
rep("`Ollama at ${S.host || DEFAULTS.host}`", "`Ollama on ${addrLabel(S.host || DEFAULTS.host)}`")
rep("`${new URL(S.host2).host} · 2nd`", "`${chipAddr(S.host2)} · 2nd`")
rep("`${new URL(S.host || DEFAULTS.host).host}${client._lib", "`${chipAddr(S.host || DEFAULTS.host)}${client._lib")
rep("lastConnErr = new Error(errs.join(' · ') || 'no provider configured');", "lastConnErr = new Error(hideAddr(errs.join(' · ')) || 'no provider configured');")
rep("`Ollama at <span class=\"mono text-cy\">${esc(host)}</span>`", "`Ollama on <span class=\"mono text-cy\">${esc(addrLabel(host))}</span>`")
rep("Could not reach Ollama at ${S.host}.", "Could not reach Ollama on ${addrLabel(S.host)}.", count=2)
rep("body.appendChild(errorEl(hint)); cur.messages.push(", "hint = hideAddr(hint); body.appendChild(errorEl(hint)); cur.messages.push(")
