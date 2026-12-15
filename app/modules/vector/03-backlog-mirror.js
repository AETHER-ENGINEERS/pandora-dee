// ---- bridge accounts, a mirrored server, and a signal when its copy never comes ----
const blExplicit = () => String(S.vecBridge || '').split(/[\s,;]+/).filter(Boolean);
const blTrusted = () => [...new Set([...blExplicit(), ...ls.get('blBridge', [])])];
/** Count the headed posts of each Vector sender; three or more and it is taken for the bridge (remembered). */
function blLearn(msgs) {
  const seen = ls.get('blSeen', {}); let dirty = false;
  for (const m of msgs) {
    const who = m.npub; if (!who || m.mine || !blScoped(m.chat_id) || !blHeader({ text: m.content })) continue;
    seen[who] = (seen[who] || 0) + 1; dirty = true;
    if (seen[who] === BL_LEARN_AT) { const l = ls.get('blBridge', []); if (!l.includes(who)) ls.set('blBridge', [...l, who]); }
  }
  if (dirty) { const k = Object.keys(seen); if (k.length > 50) for (const x of k.slice(0, k.length - 50)) delete seen[x]; ls.set('blSeen', seen); }
}
const BL_LEARN_AT = 3;
/** A message from a trusted bridge account, shown under the real author's name. Display only: the sender, and so the role, stay the bridge account's. */
function blBridged(m, sender) {
  if (!sender || !blTrusted().includes(sender) || !blScoped(m.chat_id)) return m;
  const h = blHeader({ text: m.content }); if (!h || !h.raw) return m;      // no header, or an odd one: shown as it came
  return { ...m, content: h.body, _bridged: h.raw };
}
/** The servers she hears on Vector instead. One entry per server (name or id), optionally paired with its Vector community: `Server name = Community name`. Commas or new lines between entries; spaces are fine inside a name. */
function blPairList() {
  return String(S.dcMirrored || '').split(/[,;\n]+/).map(x => { const i = x.indexOf('='), dr = (i < 0 ? x : x.slice(0, i)).trim(), vr = (i < 0 ? '' : x.slice(i + 1)).trim(); return { d: dr.toLowerCase(), v: vr.toLowerCase(), dRaw: dr, vRaw: vr }; }).filter(e => e.d);
}
function blEntryFor(guildId) {
  if (!guildId) return null; const id = String(guildId).toLowerCase(), nm = String(DC.guilds?.[guildId]?.name || '').toLowerCase();
  return blPairList().find(e => e.d === id || (nm && e.d === nm)) || null;
}
const blMirrored = (guildId) => { const e = blEntryFor(guildId); return !!e && blMirrorState(e, guildId).active; };
/** Is the mirror of this server safe to rely on right now? Only when Vector is on and connected, a paired community is known, and she is a member of it (and, if she hears only listed channels, her Vector channel whitelist covers it). Otherwise she keeps hearing the server on Discord. */
function blMirrorState(e, gid) {
  if (!gid) { const g = Object.entries(DC.guilds || {}).find(([id, x]) => id.toLowerCase() === e.d || String(x.name || '').toLowerCase() === e.d); gid = g ? g[0] : ''; }
  if (!S.vecOn || !VEC.connected) return { active: false, kind: 'vec', text: "Waiting: Vector isn't connected" };
  const v = e.v || (gid ? String(ls.get('blPairs', {})[gid] || '').toLowerCase() : '');
  if (!v) return { active: false, kind: 'pair', text: 'Waiting: pair it with a community (or let the first relayed copy teach it)' };
  const c = (VEC.communities || []).find(x => !x.dissolved && (String(x.community_id).toLowerCase() === v || String(x.name || '').toLowerCase() === v));
  const named = c?.name || e.vRaw || v;
  if (!c) return { active: false, kind: 'member', v, text: `Waiting: not a member of ${named} yet` };
  const al = (typeof vecList === 'function' ? vecList(S.vecChannels) : []).map(x => String(x).toLowerCase());
  // (hearing every community she's in, the default since 2.10.13, covers it; the whitelist only matters when that's off)
  if (S.vecHearAll === false && !al.includes(String(c.community_id).toLowerCase()) && !al.includes(String(c.name || '').toLowerCase())) return { active: false, kind: 'white', v, text: `Waiting: add ${named} to the Vector channel whitelist${/\s/.test(String(c.name || '')) ? ` (by its id, ${c.community_id}: a name with spaces can't be listed)` : ''}` };
  return { active: true, kind: 'on', v, text: 'Active: she answers from Vector' };
}
function blRenderMirrorState() {
  const el = $('#dcMirrorState'); if (!el) return;
  const es = blPairList(); if (!es.length) { el.innerHTML = ''; return; }
  const words = (typeof vecList === 'function' ? vecList(S.vecWords || '') : []).map(w => w.toLowerCase());
  const hint = !words.length || (words.length === 1 && words[0] === 'jade') ? '<div class="mt-1">Her Vector trigger words are empty or only the default: relayed Discord messages reach her as text with her display name, so add her name there if she should answer them.</div>' : '';
  el.innerHTML = es.map(e => `<div>• <b>${esc(e.dRaw + (e.vRaw ? ' = ' + e.vRaw : ''))}</b>: ${esc(blMirrorState(e).text)}</div>`).join('') + hint;
}
const blCommOf = (chatId) => (typeof VEC !== 'undefined' && VEC.chans ? VEC.chans[chatId] : null) || null;
const blCommIs = (c, v) => !!c && !!v && (String(c.community_id).toLowerCase() === v || String(c.community || '').toLowerCase() === v);
/** The Vector community paired with a Discord server: the one named in the setting, else the one learned from its first relayed copies. */
function blPairedFor(guildId) {
  const e = blEntryFor(guildId); if (e?.v) return e.v;
  const l = ls.get('blPairs', {})[guildId]; return l ? String(l).toLowerCase() : '';
}
/** Is this Vector chat in a paired community? True for every chat while no community is known (nothing to scope by). A chat the app doesn't know yet (a new Vector-only channel) is not. */
function blScoped(chatId) {
  const vs = [...blPairList().map(e => e.v), ...Object.values(ls.get('blPairs', {})).map(x => String(x).toLowerCase())].filter(Boolean);
  if (!vs.length) return true;
  const c = blCommOf(chatId); return !!c && vs.some(v => blCommIs(c, v));
}
/** May a Vector message in this chat be the copy of a message from this Discord server? (Only a cancel of a flag, so an unknown chat is allowed.) */
function blCopyOk(guildId, chatId) { const c = blCommOf(chatId), pv = blPairedFor(guildId); return !c || !pv || blCommIs(c, pv); }
const MIR = { learn: [], pend: [], missing: [], lastLine: 0, wait: 45000, report: 60000, gap: 15 * 60000, cap: 30, text: 160 };
/** A Discord message heard natively from a listed server with no community known: kept briefly so its relayed copy can teach the pairing. */
function mirrorLearnNote(m) {
  const norm = blNorm(m.text || m.content); if (!norm) return;
  MIR.learn.push({ at: Date.now(), gid: String(m.guild_id || ''), name: String(m.author?.name || m.author?.username || '').trim().toLowerCase(), norm: norm.slice(0, MIR.text) });
  if (MIR.learn.length > 30) MIR.learn.shift();
}
/** A Discord message ignored because its Vector copy is expected: noted until the copy shows (or doesn't). */
function mirrorExpect(m) {
  const norm = blNorm(m.text || m.content); if (!norm) return;
  MIR.pend.push({ at: Date.now(), gid: String(m.guild_id || ''), name: String(m.author?.name || m.author?.username || 'someone').trim().slice(0, 40), chan: String(DC.chans[m.chat_id]?.label || m.channel || 'a channel').slice(0, 60), norm: norm.slice(0, MIR.text) });
  if (MIR.pend.length > MIR.cap) MIR.pend.shift();
}
/** A Vector message with the bold name header (from anyone: it only cancels a flag) clears the matching Discord message. */
function mirrorSeen(vmsgs) {
  if (!MIR.pend.length && !MIR.missing.length && !MIR.learn.length) return;
  MIR.learn = MIR.learn.filter(x => Date.now() - x.at < 10 * 60000);
  for (const v of vmsgs) {
    const h = blHeader({ text: v.content }); if (!h) continue; const bn = blNorm(h.body).slice(0, MIR.text); if (!bn) continue;
    const c0 = blCommOf(v.chat_id), li = c0 ? MIR.learn.findIndex(x => x.name === h.name && x.norm === bn && !blPairedFor(x.gid)) : -1;
    if (li >= 0) { const l = ls.get('blPairs', {}); l[MIR.learn[li].gid] = c0.community_id; ls.set('blPairs', l); MIR.learn.splice(li, 1); }
    for (const list of [MIR.pend, MIR.missing]) {
      const i = list.findIndex(x => x.name.toLowerCase() === h.name && blCopyOk(x.gid, v.chat_id) && (x.norm === bn || (bn.length >= 8 && (x.norm.includes(bn) || bn.includes(x.norm)))));
      if (i >= 0) {
        const x = list[i], c = blCommOf(v.chat_id);
        if (x.gid && c && x.norm === bn && !blPairedFor(x.gid)) { const l = ls.get('blPairs', {}); l[x.gid] = c.community_id; ls.set('blPairs', l); }   // the first relayed copy shows which community is paired
        list.splice(i, 1); break;
      }
    }
  }
}
/** Pending ones past their wait become "missing"; after a short extra wait ONE inbox line covers them all (at most one in a quarter hour). */
function mirrorTick(now = Date.now()) {
  while (MIR.pend.length && now - MIR.pend[0].at >= MIR.wait) { MIR.missing.push(MIR.pend.shift()); if (MIR.missing.length > MIR.cap) MIR.missing.shift(); }
  const due = MIR.missing.filter(x => now - x.at >= MIR.wait + MIR.report);
  if (due.length && now - MIR.lastLine >= MIR.gap) {
    MIR.lastLine = now; MIR.missing = MIR.missing.filter(x => !due.includes(x));
    try { dcInboxAdd({ from: '', chat: '', text: mirrorLine(due), note: 'mirror' }); } catch (e) { console.warn('mirror line', e); }
  }
}
const mirrorLine = (l) => `Vector mirror missing for ${l.length === 1 ? 'a Discord message' : l.length + ' Discord messages'} from ${l[l.length - 1].name} in ${l[l.length - 1].chan}${l.length > 1 ? ' (the latest)' : ''}: review?`;
const blMissingLine = () => { const l = [...MIR.pend.filter(x => Date.now() - x.at >= MIR.wait), ...MIR.missing]; return l.length ? mirrorLine(l) : ''; };
setInterval(() => { try { mirrorTick(); } catch {} }, 15000);
setInterval(() => { try { blRenderMirrorState(); } catch {} }, 4000);
// waiting to be a member of the paired community: look again now and then (she may have joined or been invited)
setInterval(() => { try { if (S.vecOn && VEC.connected && Date.now() - (BL.commAt || 0) > 60000 && blPairList().some(e => { const st = blMirrorState(e); return st.kind === 'member' || st.kind === 'pair'; })) { BL.commAt = Date.now(); vecRefreshCommunities().then(blRenderMirrorState).catch(() => {}); } } catch {} }, 20000);
