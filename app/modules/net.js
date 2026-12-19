/* =====================================================================
   HTTP — http_request tool (GET/POST/PUT/PATCH/DELETE/HEAD) + secrets.
   Secrets live in Config → Secrets and are written as {{NAME}} in url / headers / body:
   the model never sees the values, they never land in chats or trajectories, and any
   echo of them in a response is redacted.
   ===================================================================== */
const secretsMap = () => (S.secrets && typeof S.secrets === 'object' ? S.secrets : {});
function fillSecrets(s, used) {
  return String(s).replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (m, k) => { const v = secretsMap()[k]; if (v == null || v === '') return m; used?.add(k); return v; });
}
function redactSecrets(s) {
  let out = String(s);
  for (const [k, v] of Object.entries(secretsMap())) if (v && String(v).length >= 4) out = out.split(String(v)).join(`{{${k}}}`);
  return out;
}
// ---- where requests may go, and where each secret may go ----
// The local network (this device, the home network, a tailnet) is out of reach unless it's listed: a page she reads can't
// steer a request at the router, another app's keys, or a service on this device. A secret tied to hosts goes only there,
// and stays out of scripts. Redirects aren't followed while a secret is in the request (a key header would go along).
const PRIVATE_NAME = /(^|\.)(localhost|local|lan|home|home\.arpa|internal|intranet|corp|ts\.net)$/i;
function isPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (v4) { const a = +v4[1], b = +v4[2]; return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127); }
  if (h.includes(':')) return h === '::' || h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('::ffff:');
  if (!h.includes('.')) return true; // one word ("nas", "router"): a machine on this network
  return PRIVATE_NAME.test(h);
}
const hostList = v => String(v || '').split(/[\s,]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
const hostMatches = (host, pat) => (pat.startsWith('*.') ? host === pat.slice(2) || host.endsWith(pat.slice(1)) : host === pat);
const secretHosts = () => (S.secretHosts && typeof S.secretHosts === 'object' ? S.secretHosts : {});
/** The secrets a script may have as process.env: the ones not tied to hosts (those stay with http_request). */
const scriptSecrets = () => Object.fromEntries(Object.entries(secretsMap()).filter(([k]) => !hostList(secretHosts()[k]).length));
/** Secrets whose values are in this text (filled in here, or already filled in by a playbook). */
const secretsIn = (text, used) => { for (const [k, v] of Object.entries(secretsMap())) if (v && String(v).length >= 4 && String(text).includes(String(v))) used.add(k); return used; };
function checkDestination(url, used) {
  let host;
  try { host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, ''); } catch { throw new Error(redactSecrets(`that isn't a usable address: ${url}`)); }
  if (isPrivateHost(host) && !hostList(S.httpLocalHosts).some(p => hostMatches(host, p)))
    throw new Error(redactSecrets(`${host} is on this device or the local network, which http_request doesn't reach unless it's listed under Config → Secrets → "Local addresses".`));
  for (const k of used) {
    const hosts = hostList(secretHosts()[k]);
    if (hosts.length && !hosts.some(p => hostMatches(host, p))) throw new Error(redactSecrets(`{{${k}}} only goes to ${hosts.join(', ')}, not to ${host}.`));
  }
}
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/zip': 'zip', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'video/mp4': 'mp4', 'application/json': 'json', 'text/csv': 'csv', 'text/plain': 'txt', 'text/html': 'html', 'application/octet-stream': 'bin', 'application/x-webxdc': 'xdc' };
const isTextType = ct => /^text\/|json|xml|javascript|ecmascript|x-www-form-urlencoded|yaml|toml|csv|graphql/i.test(ct || '');
let httpCtrl = null;
async function httpRequest(args) {
  const method = String(args.method || 'GET').toUpperCase();
  if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method)) throw new Error(`unsupported method ${method}`);
  const used = new Set();
  let url = fillSecrets(String(args.url || '').trim(), used);
  if (!/^https?:\/\//i.test(url)) throw new Error('url must start with http:// or https://');
  if (args.query && typeof args.query === 'object') { const u = new URL(url); for (const [k, v] of Object.entries(args.query)) if (v != null) u.searchParams.set(k, fillSecrets(typeof v === 'object' ? JSON.stringify(v) : String(v), used)); url = u.toString(); }
  let headers = {}; let hdrIn = args.headers;
  if (typeof hdrIn === 'string') { try { hdrIn = JSON.parse(hdrIn); } catch { hdrIn = Object.fromEntries(hdrIn.split('\n').map(l => l.split(/:(.*)/s)).filter(x => x[1]).map(([k, v]) => [k.trim(), v.trim()])); } }
  for (const [k, v] of Object.entries(hdrIn || {})) headers[k] = fillSecrets(String(v), used);
  const hasCT = Object.keys(headers).some(k => k.toLowerCase() === 'content-type');
  let body;
  if (args.form && typeof args.form === 'object') { body = new URLSearchParams(Object.entries(args.form).map(([k, v]) => [k, fillSecrets(typeof v === 'object' ? JSON.stringify(v) : String(v), used)])).toString(); if (!hasCT) headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (args.json !== undefined || (args.body !== undefined && typeof args.body === 'object' && args.body !== null)) { body = fillSecrets(JSON.stringify(args.json !== undefined ? args.json : args.body), used); if (!hasCT) headers['Content-Type'] = 'application/json'; }
  else if (args.body !== undefined && args.body !== null && args.body !== '') { body = fillSecrets(String(args.body), used); if (!hasCT) { const t = String(args.body).trim(); headers['Content-Type'] = /^[\[{]/.test(t) ? 'application/json' : 'text/plain;charset=UTF-8'; } }
  if (body !== undefined && (method === 'GET' || method === 'HEAD')) throw new Error(`${method} requests cannot have a body; use method POST (or put the data in query)`);
  secretsIn(url + '\n' + Object.values(headers).join('\n') + '\n' + (body ?? ''), used);
  checkDestination(url, used);
  const timeout = Math.min(Math.max(1, +args.timeout || 30), 120) * 1000;
  const ctrl = new AbortController(); httpCtrl = ctrl; const t = setTimeout(() => ctrl.abort(new Error('timeout')), timeout);
  const t0 = Date.now(); let r;
  try { r = await fetch(url, { method, headers, body, signal: ctrl.signal, redirect: args.follow_redirects === false || used.size ? 'manual' : 'follow', credentials: 'omit' }); }
  catch (e) {
    const why = ctrl.signal.aborted ? `timed out after ${timeout / 1000}s` : (e.message || String(e));
    throw new Error(`${method} ${redactSecrets(url)} failed: ${why}.${/fetch|network|load failed/i.test(why) ? (window.NetrunnerAndroid ? ' Check the URL and the connection.' : ' In a browser tab this usually means the API does not allow cross-origin requests (CORS); it works in the Android app.') : ''}`);
  } finally { clearTimeout(t); httpCtrl = null; }
  const ms = Date.now() - t0;
  if (r.type === 'opaqueredirect') return redactSecrets(`HTTP redirect · ${method} ${url} · ${ms}ms\n\nIt redirected elsewhere. ${used.size ? `With secrets in the request (${[...used].join(', ')}), redirects aren't followed, since a key could go along to another site.` : 'Redirects weren\'t followed (follow_redirects is off).'} The new address isn't visible from here; ask for it directly if it's where you meant to go.`);
  const ct = r.headers.get('content-type') || '';
  const keepH = ['content-type', 'content-length', 'location', 'retry-after', 'x-request-id', 'etag', 'last-modified', 'link'];
  const hdrLines = []; r.headers.forEach((v, k) => { if (keepH.includes(k) || /ratelimit|rate-limit/i.test(k)) hdrLines.push(`${k}: ${v}`); });
  let head = `HTTP ${r.status}${r.statusText ? ' ' + r.statusText : ''} · ${method} ${redactSecrets(url)} · ${ms}ms${used.size ? ` · secrets used: ${[...used].join(', ')}` : ''}\n${hdrLines.join('\n')}`;
  if (method === 'HEAD') return redactSecrets(head);
  const buf = new Uint8Array(await r.arrayBuffer());
  const mime = ct.split(';')[0].trim().toLowerCase();
  const binary = !isTextType(mime) && (mime || !isText(buf.subarray(0, 4096)));
  let savePath = args.save_to ? vfs.norm(String(args.save_to), '/') : null;
  if (!savePath && binary && buf.length) {
    let name = (() => { try { return decodeURIComponent(new URL(r.url || url).pathname.split('/').pop() || ''); } catch { return ''; } })().replace(/[^\w.\- ]+/g, '_').slice(0, 80);
    const ext = MIME_EXT[mime] || (name.includes('.') ? name.split('.').pop() : 'bin');
    if (!name || !name.includes('.')) name = `download-${Date.now().toString(36)}.${ext}`;
    savePath = `/attachments/http/${new Date().toISOString().slice(0, 10)}/${name}`;
  }
  if (savePath) {
    if (vfs.isDir(savePath)) savePath = vfs.norm(savePath + '/' + (`download-${Date.now().toString(36)}.${MIME_EXT[mime] || 'bin'}`), '/');
    vfs.write(savePath, buf, { mkdirs: true });
    const img = /^image\//.test(mime) || /\.(png|jpe?g|gif|webp|svg)$/i.test(savePath);
    return redactSecrets(`${head}\n\nSaved ${fmtKB(buf.length)}${mime ? ` (${mime})` : ''} to ${savePath}.${img ? ` Show it in a note or reply with ![[${savePath}]].` : ''}${/\.xdc$/i.test(savePath) ? ` Install it with apps action=install path=${savePath}.` : ''}`);
  }
  let text = dec.decode(buf);
  if (/json/.test(mime) || (/^\s*[\[{]/.test(text) && !mime)) { try { text = JSON.stringify(JSON.parse(text), null, 2); } catch {} }
  return redactSecrets(`${head}\n\n${truncateHead(text || '(empty body)')}`);
}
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
  const r = bridgeRedact(args.content); const n = Object.values(r.hits).reduce((a, b) => a + b, 0);
  if (n) console.warn(`${where}: hid ${n} detail(s) in an outgoing message`, r.hits);
  return n ? { ...args, content: r.text } : args;
}
/* =====================================================================
   WHO A MESSAGE IS FOR (her Partner's note, 2026-12-11)
   In a Vector community or a Discord server many people talk at once: to the room, to each other, to other bots.
   Each message she's shown says whether it was to her, to someone else, or to the room, so she doesn't read a
   channel as everyone talking to her, or as people reaching {{PARTNER_NAME}} through her. Her names count as
   addressing her; the channel's trigger words (Config) count too.
   ===================================================================== */
const BRIDGE_MY_NAMES = ['pandora', 'pandora dee'];
function bridgeNamesMe(text, words) {
  const t = String(text || '').toLowerCase();
  const names = [...new Set([...BRIDGE_MY_NAMES, ...String(words || '').split(/[,;\n]+/).map(w => w.trim().toLowerCase()).filter(Boolean)])];
  return names.some(w => new RegExp(`(^|[^\\p{L}\\p{N}_@])@?${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}_])`, 'u').test(t));
}
/** The words for who a message is for, from what's known: `me` (a reply to her or her mention), `replyTo` (the
 *  name of whoever it replies to, when that's someone else), `mentions` (names of others it mentions). Being named is
 *  being spoken to, in a reply to someone else as much as anywhere (her Partner, 2026-12-19). */
function bridgeForLine({ dm, me, named, replyTo, mentions }) {
  if (dm) return 'to you (a direct message)';
  if (me) return 'to you';
  if (named) return `names you, so it's for you${replyTo ? ` (written as a reply to ${replyTo})` : mentions?.length ? ` (and for ${mentions.slice(0, 3).join(', ')})` : ''}`;
  if (replyTo) return `a reply to ${replyTo}`;
  if (mentions?.length) return `to ${mentions.slice(0, 3).join(', ')}`;
  return 'to the room';
}
/** What's said to her gets something back: words, or a reaction when a nod is all it needs. (The reaction also lets
 *  two bots who keep naming each other come to rest.) */
const BRIDGE_FOR_ME = 'someone here is waiting on you, so answer. If all it needs is a nod, react to it with an emoji and then answer NO_REPLY';
/** What she's asked to do with a batch, by whether any of it was for her. */
function bridgeTail({ dm, owner, forMe, who = 'this chat' }) {
  if (dm || forMe) return `(This was said to you: ${BRIDGE_FOR_ME}. Your plain-text answer is sent to ${who} as a reply to the last message.${owner ? ' This is {{PARTNER_NAME}}: you have every tool.' : ''})`;
  // she's a participant like anyone there: she may chime in on any thread. What the note guards against is taking
  // ownership of messages that weren't hers (answering them as if they were said to her), not speaking up.
  if (owner) return `(This is {{PARTNER_NAME}} talking in the channel, to others rather than to you. Join in if you have something to add, as anyone there might; answer NO_REPLY if not. It goes to ${who}. You have every tool.)`;
  return '(This was said in the channel, not to you in particular. You\'re part of this community like anyone else: chime in when you have something to offer: a thought, an answer, something it reminds you of. Speak as one voice among several rather than as if it was said to you, and leave a thread to the people in it when you have nothing to add (NO_REPLY).)';
}
/** A branch that a Vector or Discord chat started keeps its link, so her tools can answer "here". When
 *  {{PARTNER_NAME}} types into such a branch in the Atelier instead, it's for her, between the two of them, not for
 *  the channel (her Partner, 2026-12-11). Their own DMs with her are left as they are: that's one conversation. */
function bridgeAtelierNote() {
  try {
    const v = cur?.vec, d = cur?.dc;
    if (v?.chat_id && !(S.vecOwner && v.chat_id === String(S.vecOwner).trim()))
      return `({{PARTNER_NAME}} wrote this here in the Atelier, not in the Vector chat this branch belongs to (${VEC.chans?.[v.chat_id]?.label || (v.is_group ? 'a channel' : 'a direct message')}). It's between the two of you: answer here, and post to that chat only if {{PARTNER_NAME}} asks you to.)`;
    if (d?.chat_id && !(!d.is_group && S.dcOwner && String(d.sender) === String(S.dcOwner).trim()))
      return `({{PARTNER_NAME}} wrote this here in the Atelier, not in the Discord chat this branch belongs to (${DC.chans?.[d.chat_id]?.label || (d.is_group ? 'a channel' : 'a direct message')}). It's between the two of you: answer here, and post to that chat only if {{PARTNER_NAME}} asks you to.)`;
  } catch {}
  return '';
}
