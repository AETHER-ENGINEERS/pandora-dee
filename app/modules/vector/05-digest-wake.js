/* ---- Vector digest ---- */
VEC.digest = {};   // chat id → { at, msgs } (each message with its sender), waiting for the digest
const VEC_DIGEST_MAX = 40;
function vecDigestAdd(m, sender) {
  const d = (VEC.digest[m.chat_id] ??= { at: Date.now(), msgs: [] });
  d.msgs.push({ ...m, npub: m.npub || sender });
  if (d.msgs.length >= VEC_DIGEST_MAX) vecDigestDue(true);
}
/** Digests whose time has come (or every one that's waiting, with `all`), each as one turn in its channel. */
function vecDigestDue(all = false, now = Date.now()) {
  const every = Math.max(5, +S.vecDigest || 30) * 60000;
  for (const [chat, d] of Object.entries(VEC.digest)) {
    if (!all && now - d.at < every && d.msgs.length < VEC_DIGEST_MAX) continue;
    delete VEC.digest[chat];
    vecEnqueue({ kind: 'msg', chat_id: chat, is_group: true, sender: '', role: 'public', msgs: d.msgs, digest: true });
  }
}
/** Who wrote a message: the person behind a bridge when it came through one, else the account it came from. */
const vecWriter = m => m._bridged || vecName(m.npub) || 'someone';
/** A digest as she reads it: each line with who said it and who it answers, and what she's asked to do with it. */
function vecDigestText(item, where) {
  const named = item.named ? item.msgs.find(m => m.id === item.named) : null;
  const people = [...new Set(item.msgs.map(vecWriter))];
  const by = new Map(item.msgs.map(m => [m.id, vecWriter(m)]));
  const answers = m => { const to = !m.replied_to ? '' : m.replied_to_npub && m.replied_to_npub === VEC.npub ? 'you' : by.get(m.replied_to) || (m.replied_to_npub ? vecName(m.replied_to_npub) : ''); return to ? `, replying to ${to}` : ''; };
  const lines = item.msgs.map(m => `${m.id === item.named ? '→ ' : ''}${vecWriter(m)} (message ${m.id}${answers(m)}): ${String(m.content || (m.attachments?.length ? '[a file]' : '')).replace(/\s+/g, ' ').slice(0, 600)}`);
  const whose = people.length > 1 ? `${people.length} people are talking here (${people.join(', ')}). Each line starts with the name of whoever wrote that line.` : `All of it is ${people[0]}'s.`;
  return `[Vector ${where} · ${named ? `${vecWriter(named)} named you; here's what was said before it` : `a digest: ${item.msgs.length} message${item.msgs.length === 1 ? '' : 's'} since you last looked`}]\n${whose}\n` +
    lines.join('\n') + '\n\n' +
    (named
      ? `(Answer the message marked →, which is ${vecWriter(named)}'s and for you, with the rest as the conversation it's part of: ${BRIDGE_FOR_ME}. Your plain-text answer is sent to this chat as a reply to it.)`
      : `(Read it as one conversation. If something in it is worth answering, answer once, briefly, as one message to the channel (it's sent as a reply to the last message), and say who you're answering; to answer one message in particular, use vector action=reply with its message_id instead. If nothing needs you, answer NO_REPLY. It's a conversation you're part of, not something to pass on to {{PARTNER_NAME}}.)`);
}
Object.assign(window, { vecDigestAdd, vecDigestDue, vecDigestText });
function vecEnqueue(item) {
  const last = VEC.q.at(-1);
  // a digest stays a turn of its own: joined to its sender's waiting message it was read as if they'd said all of it
  if (last && last.kind === item.kind && last.chat_id === item.chat_id && last.sender === item.sender && item.kind === 'msg' && !last.digest && !item.digest) last.msgs.push(...item.msgs);
  else if (last && last.kind === 'xdc' && item.kind === 'xdc' && last.topic === item.topic) last.frames.push(...item.frames);
  else VEC.q.push(item);
  vecPump();
}
async function vecPump() {
  if (VEC.busy || !VEC.q.length) return;
  // one conversation at a time, shared with Discord; and a person typing here goes first (humanTurn, a queued message)
  if (running || compacting || humanTurn || queue.length || (typeof XWAKE !== 'undefined' && XWAKE.busy) || (typeof DC !== 'undefined' && DC.busy) || (typeof SIS !== 'undefined' && SIS.busy)) { setTimeout(vecPump, 1200); return; }
  VEC.busy = true; const item = VEC.q.shift();
  try { await vecWake(item); } catch (e) { console.warn('vector turn failed', e); }
  finally { VEC.busy = false; if (VEC.q.length) setTimeout(vecPump, 200); if (typeof DC !== 'undefined' && DC.q.length) setTimeout(dcPump, 250); }
}
// ---- events: invites, removals ----
async function vecEvent(e) {
  if (e.type === 'invite') {
    const pend = vjson(await vcall('list_pending_invites'), []) || [];
    const inv = pend.find(p => p.community_id === e.community_id) || { community_id: e.community_id, name: 'a community' };
    const who = inv.inviter_npub || inv.inviter || '';
    const role = vecRole(who);
    if (role === 'owner' || role === 'admin' || S.vecAutoJoin === 'anyone') {
      await vcall('accept_pending_invite', { community_id: e.community_id }); await vecRefreshCommunities().catch(() => {});
      vecTellPartner(`Joined ${inv.name || 'a community'} (invited by ${vecName(who) || 'someone'}).`, false);
    } else vecInboxAdd({ from: who, chat: e.community_id, text: `Invite to ${inv.name || e.community_id}. Say "accept the invite to ${inv.name || e.community_id}" to join.`, note: 'invite' });
  } else if (e.type === 'removed') {
    await vecRefreshCommunities().catch(() => {});
    vecInboxAdd({ from: '', chat: e.community_id, text: `Pandora was removed from community ${e.community_id}.`, note: 'removed' });
  }
}
// ---- passing messages on ----
function vecInboxAdd({ from, chat, text, note, urgent }) {
  if (!vfs.isFile(VEC_INBOX)) vfs.write(VEC_INBOX, `# Vector Inbox\n\nMessages people asked Pandora to pass on, and messages she did not answer. Tick them off when handled. #vector\n\n`, { mkdirs: true });
  const when = new Date().toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const where = chat && chat !== from ? (vecIsDm(chat) ? 'DM' : (VEC.chans[chat]?.label || chat.slice(0, 10))) : 'DM';
  const line = `- [ ] **${when}** · ${from ? `${vecName(from)} (${npubShort(from)})` : 'Vector'} in ${where}${urgent ? ' · ⚡ urgent' : ''}${note ? ` · _${note}_` : ''}: ${String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600)}`;
  vfs.write(VEC_INBOX, vfs.read(VEC_INBOX).replace(/\n*$/, '\n') + line + '\n');
  renderVecSettings();
  return line;
}
async function vecTellPartner(text, urgent) {
  schedNotify(urgent ? '⚡ Pandora Dee (Vector)' : 'Pandora (Vector)', text.slice(0, 200));
  toast(esc(text.slice(0, 160)), urgent ? 'err' : 'ok');
  if (S.vecOwner && VEC.client && cur?.vec?.chat_id !== S.vecOwner) { try { await vcall('send_message', { chat_id: S.vecOwner, content: (urgent ? '⚡ ' : '') + text }); return true; } catch {} }
  return false;
}
async function notifyPartnerTool(args) {
  if (cur?.dc && typeof dcNotifyPartner === 'function') return dcNotifyPartner(args);   // asked from a Discord chat: Discord's inbox and DM
  const msg = String(args.message || args.text || '').trim(); if (!msg) throw new Error('notify_partner needs message');
  const from = cur?.vec?.sender || args.from || ''; const chat = cur?.vec?.chat_id || '';
  const urgent = !!args.urgent; const mode = S.vecNotify || 'inbox';
  const now = mode === 'now' || (mode === 'urgent' && urgent);
  vecInboxAdd({ from, chat, text: msg, urgent, note: now ? 'also sent at once' : '' });
  if (now) { const dm = await vecTellPartner(`${from ? vecName(from) + ': ' : ''}${msg}`, urgent); return `Told {{PARTNER_NAME}} now${dm ? ' (Vector DM + phone notification)' : ' (phone notification)'} and filed it in the inbox.`; }
  return `Filed in {{PARTNER_NAME}}'s inbox (${VEC_INBOX}); they will see it next time they check.`;
}
// ---- a turn of hers for a Vector chat ----
async function vecWake(item) {
  if (!S.model) return;
  await Promise.all([item.sender, ...(item.digest ? new Set(item.msgs.map(m => m.npub)) : [])].map(n => vecEnsureName(n)));
  const prevCur = cur, prevId = cur?.id, screen = document.body.dataset.screen || 'chat';
  const key = 'vecSess:' + item.chat_id; const sid = ls.get(key, null);
  if (sid && sessions.some(x => x.id === sid)) { if (cur?.id !== sid) await openSession(sid); }
  else { newSession(); cur.title = `💬 ${item.is_group ? (VEC.chans[item.chat_id]?.label || 'Vector channel') : vecName(item.chat_id)}`; cur._named = true; ls.set(key, cur.id); }
  cur.vec = { chat_id: item.chat_id, is_group: item.is_group, sender: item.sender, ...(item.digest && !item.named ? { several: true } : {}) };
  cur.vecScope = item.role;
  const typing = () => vcall('send_typing', { chat_id: item.chat_id }).catch(() => {});
  let tt = 0; if (item.kind === 'msg') { typing(); tt = setInterval(typing, 7000); }
  VEC.sentTo = new Set();
  let content = '', images = [], display = '', speaker = '';
  try {
    if (item.kind === 'msg') {
      const bn = item.msgs.length && item.msgs.every(m => m._bridged && m._bridged === item.msgs[0]._bridged) ? item.msgs[0]._bridged : '';
      const who = bn ? `${bn} (bridged, through the bridge account ${vecName(item.sender)})` : `${vecName(item.sender)} (${item.sender || 'unknown'})`;
      const roleTxt = { owner: ' · your {{PARTNER_LABEL}}', admin: ' · one of your Vector admins', public: '' }[item.role];
      const where = item.is_group ? `channel ${VEC.chans[item.chat_id]?.label || item.chat_id} (chat id ${item.chat_id})` : 'a DM';
      const parts = []; let forMe = !item.is_group;
      if (item.role === 'owner' && typeof chronicleAdd === 'function') for (const m of item.msgs) chronicleAdd(cur, m.content || '');   // the Partner's own words, for every branch
      for (const m of item.msgs) {
        const addr = vecAddressee(m, item.is_group); if (addr.me) forMe = true;
        let p = `message ${m.id}${m._bridged ? ` from ${m._bridged} (bridged)` : ''} · ${addr.line}${m.replied_to ? ` (replying to message ${m.replied_to}${m.replied_to_content ? `: "${String(m.replied_to_content).slice(0, 120)}"` : ''})` : ''}:\n${m.content || ''}`;
        (m.attachments || []).forEach((a, i) => {
          const img = /^(png|jpe?g|gif|webp|bmp)$/i.test(a.extension || '');
          p += `\n[attachment ${i}: ${a.name || 'file'} (${a.extension || '?'}, ${fmtKB(a.size || 0)})${img && S.vecImages !== false ? ' (shown to you below if it could be fetched)' : ''}${/^xdc$/i.test(a.extension || '') ? ' (a Mini App: vector action=xdc_join message_id=' + m.id + ' to play)' : ''}]`;
        });
        parts.push(p);
        if (S.vecImages !== false) for (const [i, a] of (m.attachments || []).entries()) {
          if (!/^(png|jpe?g|gif|webp)$/i.test(a.extension || '') || (a.size || 0) > 8 * 1048576 || images.length >= 4) continue;
          try { const d = vjson(await vcall('download_attachment', { message_id: m.id, index: i, max_mb: 8 }, { timeoutMs: 120000 })); if (d?.base64) { images.push(d.base64); if (item.role === 'owner') { const p2 = `/attachments/vector/${new Date().toISOString().slice(0, 10)}/${(d.name || 'image.' + a.extension).replace(/[^\w.\- ]+/g, '_')}`; vfs.write(p2, Uint8Array.from(atob(d.base64), c => c.charCodeAt(0)), { mkdirs: true }); } } } catch (e) { console.warn('image download', e); }
        }
      }
      if (item.digest) content = vecDigestText(item, where);
      else { display = `[Vector ${where} · from ${who}${roleTxt}]\n${parts.join('\n\n')}`; content = `${display}\n\n${bridgeTail({ dm: !item.is_group, owner: item.role === 'owner', forMe, free: bridgeFree(item, item.role), who: item.is_group ? 'this channel' : 'this chat' })}`; }
      speaker = item.digest ? `Several people in ${VEC.chans[item.chat_id]?.label || 'a Vector channel'} (on Vector)` : item.role === 'owner' ? '{{PARTNER_NAME}} (on Vector)' : `${bn || vecName(item.sender)} (on Vector${item.is_group ? `, in ${VEC.chans[item.chat_id]?.label || 'a channel'}` : ', a direct message'})`;
    } else {
      content = `[Mini App session ${item.topic} in ${vecIsDm(item.chat_id) ? 'a DM with ' + vecName(item.chat_id) : VEC.chans[item.chat_id]?.label || item.chat_id} · new events]\n` +
        item.frames.slice(-40).map(f => f.type === 'data' ? `from ${f.from ? vecName(f.from) + ' ' + f.from : 'unknown'}${f.verified ? '' : ' (unverified)'}: ${f.text ?? `[${f.bytes} binary bytes]`}` : `${f.type}${f.npub ? ' ' + vecName(f.npub) : ''}`).join('\n') +
        `\n\nIf the app needs a move or answer, send it with vector action=xdc_send topic=${item.topic} frame=<text in the app's format>. Then answer NO_REPLY (nothing goes to the chat unless you send it).`;
    }
    if (!cur.messages.length) chatEl.innerHTML = '';
    const umsg = { role: 'user', content, display: display || content.split(/\n\((?:Your plain-text|This was said to you|Answer the message marked|Read it as one conversation)/)[0], ts: Date.now(), _vec: true };
    if (speaker) umsg.speaker = speaker;
    if (images.length) umsg.images = images;
    cur.messages.push(umsg); chatEl.appendChild(userBlock(umsg.display, cur.messages.length - 1)); saveSession();
    // this channel's own chat: the reply is read from it, and goes only to the channel it belongs to
    const sess = cur, before = sess.messages.length;
    await agentLoop();
    if (cur !== sess || sess.vec?.chat_id !== item.chat_id) { console.warn('vector: the chat changed during the turn; nothing is posted'); return; }
    const fresh = sess.messages.slice(before);
    const err = fresh.find(m => m._error);
    const last = [...fresh].reverse().find(m => m.role === 'assistant' && String(m.content || '').trim());
    let text = last ? String(last.content).replace(/<think>[\s\S]*?<\/think>/g, '').trim() : '';
    if (item.kind === 'msg' && text && !/^NO_REPLY\b/i.test(text) && !VEC.sentTo.has(item.chat_id)) {
      text = text.replace(/\bNO_REPLY\b/g, '').trim();
      if (text) await vcall('send_message', { chat_id: item.chat_id, content: text.slice(0, 8000), replied_to: item.msgs.at(-1).id }).catch(e => toast(`Vector: could not send the reply (${esc(e.message)})`, 'err'));
    } else if (item.kind === 'msg' && err && item.role === 'owner' && bridgeMayNote(VEC.errs, item.chat_id)) {
      // never the error's own text: it can carry a provider address or an account name (the details stay here)
      await vcall('send_message', { chat_id: item.chat_id, content: bridgeErrorNote(err._error), replied_to: item.msgs.at(-1).id }).catch(() => {});
    }
    bridgeTurnDone(VEC.errs, !err);
  } finally {
    clearInterval(tt); VEC.sentTo = null;
    if (cur) { delete cur.vecScope; saveSession(); }
    await restoreChat(prevCur);
    if (document.body.dataset.screen !== screen) setTab(screen);
  }
}
