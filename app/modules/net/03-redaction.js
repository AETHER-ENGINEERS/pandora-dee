/* =====================================================================
   BRIDGE GUARD — the last check before text leaves for Vector or Discord.
   Provider error text never goes to a bridge: an error becomes a short fixed note in her own voice, and the
   details stay here in the Atelier. Every outgoing message is also run through bridgeRedact, a backstop that
   takes out this computer's and the home network's addresses, the provider addresses and keys set in Config,
   and anything shaped like a key, so a model that repeats one can't post it to other people. (Same patterns as
   the home host's host/redact.cjs.) Patterns can't catch a paraphrase: the main protection is not sending.
   ===================================================================== */
const BRIDGE_HIDDEN = '[hidden]';
const BRIDGE_PATTERNS = [
  ['address', /\b(?:https?:\/\/)?(?:localhost|127(?:\.\d{1,3}){3}|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2})(?::\d{2,5})?(?:\/[^\s)\]>"']*)?/gi], // this computer, home networks, the tailnet
  ['address', /\b(?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net(?::\d{2,5})?(?:\/[^\s)\]>"']*)?/gi], // tailnet names
  ['address', /\[?\bf[cd][0-9a-f]{2}:[0-9a-f:]{2,}\]?(?::\d{2,5})?/gi], // private IPv6
  ['address', /\b(?:https?:\/\/)?[a-z0-9.-]+:11434\b(?:\/[^\s)\]>"']*)?/gi], // anything on Ollama's port
  ['key', /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g],
  ['key', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/g],
  ['key', /\bxox[abprs]-[A-Za-z0-9-]{10,}/g],
  ['key', /\bAIza[0-9A-Za-z_-]{30,}/g],
  ['key', /\bnsec1[02-9ac-hj-np-z]{20,}/g],
  ['key', /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g],
  ['key', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
];
/** Exact strings from Config to hide: every key and token, and provider hosts that are private (a public one like ollama.com isn't a secret). */
function bridgeKnown() {
  const words = new Set();
  let s = {}; try { s = S || {}; } catch {}
  for (const [k, v] of Object.entries(s)) {
    if (typeof v !== 'string' || v.trim().length < 4) continue;
    if (/(Key|Token|key|token|Secret|secret|Pass|pass)$/.test(k)) words.add(v.trim());
    else if (/(^host$|Host$)/.test(k)) { let h = v.trim(); try { h = new URL(/^\w+:\/\//.test(h) ? h : 'http://' + h).hostname; } catch {} if (h.length >= 4 && isPrivateHost(h)) words.add(h); }
  }
  for (const v of Object.values(secretsMap())) if (v && String(v).length >= 4) words.add(String(v));
  return [...words];
}
/** → { text, hits: { address, key, known } }. Never returns what it hid. */
function bridgeRedact(text) {
  let t = String(text ?? ''); const hits = {};
  const count = k => () => { hits[k] = (hits[k] || 0) + 1; return BRIDGE_HIDDEN; };
  for (const [kind, re] of BRIDGE_PATTERNS) t = t.replace(re, count(kind));
  const known = bridgeKnown().sort((a, b) => b.length - a.length);
  for (const w of known) if (t.includes(w)) t = t.split(w).join((count('known'))());
  return { text: t, hits };
}
/** What goes out instead of an error: a fixed note by kind, never the error's own text. */
function bridgeErrorNote(err) {
  const m = String(err || '');
  if (/usage limit|session limit|weekly limit|quota|rate.?limit|too many requests|\b429\b/i.test(m)) return "⚠ My model is resting for now (a usage limit). I'll answer once it's back.";
  if (/Failed to fetch|NetworkError|Load failed|could not reach|did not answer|timed? ?out|ECONN|HTTP 5\d\d|\b50[234]\b|overloaded|unavailable|offline/i.test(m)) return "⚠ I can't reach my model right now. I'll answer once it's back.";
  return '⚠ Something went wrong on my side before I could answer. The details are in the Atelier.';
}
/**
 * Quiet after errors: one note per chat per 10 minutes, and after 3 failed turns in a row no notes anywhere
 * until a turn works again, so a dead provider can't fill a channel with warnings. One state per bridge.
 */
const BRIDGE_QUIET_MS = 10 * 60 * 1000, BRIDGE_QUIET_AFTER = 3;
function bridgeTurnDone(st, ok) { st.streak = ok ? 0 : st.streak + 1; }
function bridgeMayNote(st, chatId) {
  if (st.streak >= BRIDGE_QUIET_AFTER) return false;
  const last = st.notedAt[chatId] || 0; if (Date.now() - last < BRIDGE_QUIET_MS) return false;
  st.notedAt[chatId] = Date.now(); return true;
}
/** Outgoing message arguments with their text redacted (content, and a file's caption). */
const BRIDGE_SENDS = new Set(['send_message', 'edit_message', 'send_file_bytes']);
function bridgeOut(name, args, where) {
  if (!BRIDGE_SENDS.has(name) || typeof args?.content !== 'string') return args;
  if (where === 'Vector') appsSaid(args.content);
  const r = bridgeRedact(args.content); const n = Object.values(r.hits).reduce((a, b) => a + b, 0);
  if (n) console.warn(`${where}: hid ${n} detail(s) in an outgoing message`, r.hits);
  return n ? { ...args, content: r.text } : args;
}
