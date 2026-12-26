// Vector and Discord share the agent: one conversation at a time. Whoever finishes wakes the other queue.
// (a person typing here goes first: their turn starting, or a message of theirs queued)
const bridgeBusy = () => running || compacting || humanTurn || queue.length || (typeof XWAKE !== 'undefined' && XWAKE.busy) || (typeof VEC !== 'undefined' && VEC.busy) || (typeof SIS !== 'undefined' && SIS.busy) || (typeof ROOM !== 'undefined' && ROOM.busy);
async function dcPump() {
  if (DC.busy || !DC.q.length) return;
  if (bridgeBusy()) { setTimeout(dcPump, 1200); return; }
  DC.busy = true; const item = DC.q.shift();
  try { await dcWake(item); } catch (e) { console.warn('discord turn failed', e); }
  finally { DC.busy = false; if (DC.q.length) setTimeout(dcPump, 200); if (typeof VEC !== 'undefined' && VEC.q.length) setTimeout(vecPump, 250); }
}
// ---- sending ----
// target: { chat_id } for a channel or an existing chat, { user_id } for a DM. A message of any length is split by the bridge.
async function dcSend(target, text, replyTo, { ping, webhook } = {}) {
  const t = typeof target === 'object' ? target : { chat_id: String(target) };
  const r = dcJson(await dcCall('send_message', { ...t, content: String(text || ''), ...(replyTo ? { replied_to: String(replyTo) } : {}), ...(ping ? { ping: true } : {}), ...(webhook ? { webhook: true } : {}) }), {}) || {};
  appsSent(r.chat_id, text, { called: r.called, webhook });
  if (r.chat_id) DC.sentTo?.add(String(r.chat_id));
  if (r.chat_id && t.user_id && t.user_id === String(S.dcOwner || '').trim()) ls.set('dcPartnerChat', String(r.chat_id));   // where her Partner's direct messages are
  return { id: r.message_id, chat_id: r.chat_id };
}
// ---- passing messages on ----
function dcInboxAdd({ from, chat, text, note, urgent }) {
  if (!vfs.isFile(DC_INBOX)) vfs.write(DC_INBOX, `# Discord Inbox\n\nMessages people asked Pandora to pass on, and messages she did not answer. Tick them off when handled. #discord\n\n`, { mkdirs: true });
  const when = new Date().toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const where = chat && DC.chans[chat] ? DC.chans[chat].label : 'DM';
  const line = `- [ ] **${when}** · ${from ? `${dcName(from)} (${from})` : 'Discord'} in ${where}${urgent ? ' · ⚡ urgent' : ''}${note ? ` · _${note}_` : ''}: ${String(text || '').replace(/\s+/g, ' ').trim()}`;
  vfs.write(DC_INBOX, vfs.read(DC_INBOX).replace(/\n*$/, '\n') + line + '\n');
  renderDcSettings();
  return line;
}
async function dcTellPartner(text, urgent) {
  schedNotify(urgent ? '⚡ Pandora Dee (Discord)' : 'Pandora (Discord)', text.slice(0, 200));
  toast(esc(text.slice(0, 160)), urgent ? 'err' : 'ok');
  const owner = String(S.dcOwner || '').trim();
  if (owner && DC.connected && !(cur?.dc && !cur.dc.is_group && cur.dc.sender === owner)) {
    try { await dcSend({ user_id: owner }, (urgent ? '⚡ ' : '') + text); return true; } catch {}
  }
  return false;
}
async function dcNotifyPartner(args) {
  const msg = String(args.message || args.text || '').trim(); if (!msg) throw new Error('notify_partner needs message');
  if (args.question) return askPartner('Discord', msg, { soon: args.soon || args.urgent, every: args.every });
  const from = cur?.dc?.sender || args.from || ''; const chat = cur?.dc?.chat_id || '';
  const urgent = !!args.urgent; const mode = S.dcNotify || 'now';
  const now = mode === 'now' || (mode === 'urgent' && urgent);
  // "right away" is the DM alone: the inbox only gets it when the DM couldn't go (in their own DM she's already talking to them)
  if (now) { const dm = await dcTellPartner(`${from ? dcName(from) + ': ' : ''}${msg}`, urgent), here = !!(cur?.dc && !cur.dc.is_group && cur.dc.sender && cur.dc.sender === (S.dcOwner || ''));
    if (!dm && !here) dcInboxAdd({ from, chat, text: msg, urgent, note: 'the direct message could not be sent' });
    return dm ? 'Told {{PARTNER_NAME}} now (Discord DM + phone notification).' : here ? 'You are in {{PARTNER_NAME}}\'s DM already: say it here.' : `The DM could not be sent; it is in {{PARTNER_NAME}}'s inbox (${DC_INBOX}) and as a phone notification.`; }
  dcInboxAdd({ from, chat, text: msg, urgent, note: '' });
  return `Filed in {{PARTNER_NAME}}'s inbox (${DC_INBOX}); they will see it next time they check.`;
}
// ---- a turn of hers for a Discord chat ----
async function dcWake(item) {
  if (!S.model) return;
  const prevCur = cur, screen = document.body.dataset.screen || 'chat';
  const key = 'dcSess:' + item.chat_id; const sid = ls.get(key, null);
  if (sid && sessions.some(x => x.id === sid)) { if (cur?.id !== sid) await openSession(sid); }
  else { newSession(); cur.title = `🎮 ${item.is_group ? (DC.chans[item.chat_id]?.label || 'Discord channel') : dcName(item.sender)}`; cur._named = true; ls.set(key, cur.id); }
  cur.dc = { chat_id: item.chat_id, is_group: item.is_group, sender: item.sender, guild_id: item.guild_id, ...(item.digest && !item.named ? { several: true } : {}) };
  cur.dcScope = item.role;
  const typing = () => dcCall('send_typing', { chat_id: item.chat_id }).catch(() => {});
  if (item.kind !== 'own') typing(); const tt = item.kind === 'own' ? 0 : setInterval(typing, 8000);
  DC.sentTo = new Set();
  const images = [];
  try {
    const who = `${dcName(item.sender)} (user id ${item.sender})`;
    const roleTxt = { owner: ' · your {{PARTNER_LABEL}}', admin: ' · one of your Discord admins', public: '' }[item.role];
    const ch = DC.chans[item.chat_id];
    const where = item.is_group ? `channel ${ch?.label || item.chat_id} (channel id ${item.chat_id})${ch?.topic ? ` · channel topic: "${String(ch.topic).replace(/\s+/g, ' ').slice(0, 300)}"` : ''}` : 'a DM';
    const dir = item.is_group && !cur.messages.length ? dcDirectory(item.guild_id || ch?.guild_id) : '';
    const parts = []; let forMe = !item.is_group;
    if (typeof chronicleAdd === 'function') for (const m of item.msgs) if (dcRole(m.author?.id) === 'owner') chronicleAdd(cur, dcText(m));   // the Partner's own words, for every branch
    for (const m of item.msgs) {
      const addr = dcAddressee(m, item.is_group); if (addr.me) forMe = true;
      let p = `message ${m.id} · ${addr.line}${m.reply_to ? ` (replying to message ${m.reply_to.id}${m.reply_to.text ? `: "${m.reply_to.text}"` : ''})` : ''}:\n${dcText(m)}`;
      for (const a of m.attachments || []) {
        const img = /^image\/(png|jpe?g|gif|webp)/i.test(a.content_type || '');
        p += `\n[attachment ${a.index}: ${a.name || 'file'} (${a.content_type || '?'}, ${fmtKB(a.size || 0)})${img && S.dcImages !== false ? ' (shown to you below if it could be fetched)' : ''}]`;
      }
      parts.push(p);
      if (S.dcImages !== false) for (const a of m.attachments || []) {
        if (!/^image\/(png|jpe?g|gif|webp)/i.test(a.content_type || '') || (a.size || 0) > 8 * 1048576 || images.length >= 4) continue;
        try {
          const d = dcJson(await dcCall('download_attachment', { chat_id: item.chat_id, message_id: m.id, index: a.index, max_mb: 8 }, { timeoutMs: 120000 }), null); if (!d?.base64) continue;
          images.push(d.base64);
          if (item.role === 'owner') vfs.write(`/attachments/discord/${new Date().toISOString().slice(0, 10)}/${String(a.name || 'image').replace(/[^\w.\- ]+/g, '_')}`, dcB64(d.base64), { mkdirs: true });
        } catch {}
      }
    }
    const batch = item.digest ? (dir ? `[${dir}]\n\n` : '') + batchText('Discord', item, where) : '';
    const display = item.kind === 'own' ? item.text.split('\n\n(Your plain-text')[0] : batch ? batch.split(/\n\((?:Answer the messages? marked|Read it as one conversation)/)[0] : `${dir ? `[${dir}]\n\n` : ''}[Discord ${where} · from ${who}${roleTxt}]\n${parts.join('\n\n')}`;
    const content = item.kind === 'own' ? item.text : batch || `${display}\n\n${bridgeTail({ dm: !item.is_group, owner: item.role === 'owner', forMe, free: bridgeFree(item, item.role), who: item.is_group ? 'this channel' : 'this chat' })}${item.role === 'owner' && !item.is_group ? askNote() : ''}`;
    const apps = item.kind === 'own' ? '' : appsNote(item);
    if (!cur.messages.length) chatEl.innerHTML = '';
    const umsg = { role: 'user', content: content + apps, display, ts: Date.now(), _dc: true,
      speaker: item.kind === 'own' ? 'Time of your own (the app)' : item.digest ? `Several people in ${ch?.label || 'a Discord channel'} (on Discord)` : item.role === 'owner' ? '{{PARTNER_NAME}} (on Discord)' : `${dcName(item.sender)} (on Discord${item.is_group ? `, in ${ch?.label || 'a channel'}` : ', a direct message'})` };
    if (images.length) umsg.images = images;
    cur.messages.push(umsg); chatEl.appendChild(userBlock(umsg.display, cur.messages.length - 1)); saveSession();
    // this channel's own chat: the reply is read from it, and goes only to the channel it belongs to
    const sess = cur, before = sess.messages.length;
    await agentLoop();
    if (cur !== sess || sess.dc?.chat_id !== item.chat_id) { console.warn('discord: the chat changed during the turn; nothing is posted'); return; }
    const fresh = sess.messages.slice(before);
    const err = fresh.find(m => m._error);
    const last = bridgeFinal(fresh);   // her final words only, never an aside written beside a tool call
    let text = last && !last._private ? bridgeSpoken(last.content) : '';   // _private: meant for her Partner, not for the room (work.js)
    const replyTo = item.named || item.msgs.at(-1)?.id, hush = bridgeQuiet(text); if (hush.quiet) quietNote(ch?.label || `DM with ${dcName(item.sender)}`, hush.note);
    if (text && !hush.quiet && !DC.sentTo.has(item.chat_id)) {
      await dcSend({ chat_id: item.chat_id }, text, replyTo).catch(e => toast(`Discord: could not send the reply (${esc(e.message)})`, 'err'));
    } else if (err && item.role === 'owner' && bridgeMayNote(DC.errs, item.chat_id)) await dcSend({ chat_id: item.chat_id }, bridgeErrorNote(err._error), replyTo).catch(() => {}); // never the error's own text
    bridgeTurnDone(DC.errs, !err);
  } finally {
    clearInterval(tt); DC.sentTo = null;
    if (cur) { delete cur.dcScope; saveSession(); }
    await restoreChat(prevCur);
    if (document.body.dataset.screen !== screen) setTab(screen);
  }
}
