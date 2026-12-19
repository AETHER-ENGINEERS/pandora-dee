/* =====================================================================
   PEOPLE SHE HELPS IN DIRECT MESSAGES (her Partner, 2026-12-19: "DMs should be approved, maybe per npub, but nothing
   administrative, just accepting files and media and stuff like that since she wants to help people with projects")
   S.bridgeFriends lists them: npubs and Discord user ids. In a direct message with one of them she can take files and
   media, work on them and send some back. Each person has a folder, /Shared/<name>-<end of their id>, and there her
   file tools work in that folder and nowhere else. That's kept here in the code, not only asked of her in a prompt:
   her usual `read` finds a note by its name wherever it is, so in these chats read, write and edit are their own.
   ===================================================================== */
const FRIEND_TOOLS = ['read', 'write', 'edit', 'web_fetch'];
const friendIds = () => String(S.bridgeFriends || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
/** 'friend' for a direct message from someone on the list; otherwise the role as it was. */
function bridgeDmScope(v, role) { return role === 'public' && v && !v.is_group && v.sender && friendIds().includes(String(v.sender)) ? 'friend' : role; }
/** The person, when this turn is a direct message with someone on the list. */
function friendHere() {
  if (typeof vecScope === 'function' && vecScope() === 'friend') return { id: String(cur.vec.sender), name: vecName(cur.vec.sender) };
  if (typeof dcScope === 'function' && dcScope() === 'friend') return { id: String(cur.dc.sender), name: dcName(cur.dc.sender) };
  return null;
}
/** Their folder. Found by the end of their id, so a new display name doesn't start a second one. */
function friendFolder(who) {
  const tail = who.id.replace(/[^A-Za-z0-9]/g, '').slice(-8);
  for (const [p, n] of vfs.nodes) if (n.dir && vfs.parent(p) === '/Shared' && p.endsWith('-' + tail)) return p;
  const name = String(who.name || '').normalize('NFKC').replace(/[^\p{L}\p{N} _]+/gu, '').trim().slice(0, 40) || 'friend';
  return `/Shared/${name}-${tail}`;
}
/** A path in their folder: "plan.md", "art/cat.png" or the whole path. Anything that leads out of it is refused. */
function friendPath(who, raw) {
  const home = friendFolder(who), p = vfs.norm(String(raw || ''), home);
  if (!p.startsWith(home + '/')) throw new Error(`in this direct message files stay in ${home}`);
  return p;
}
/** read, write and edit in a direct message with someone on the list. */
function friendFile(who, name, a) {
  const p = friendPath(who, a.path);
  if (name === 'write') { const text = String(a.content ?? ''); vfs.write(p, text, { mkdirs: true }); return `Wrote ${fmtKB(enc.encode(text).length)} to ${p}. Send it with action=send_file.`; }
  if (!vfs.isFile(p)) throw new Error(`there is no ${p} (action=files lists what's there)`);
  const bytes = vfs.readBytes(p);
  if (!isText(bytes.subarray(0, 4096))) { if (name === 'read') return `[${p}: ${fmtKB(bytes.length)}, not a text file]`; throw new Error(`${p} is not a text file`); }
  const text = vfs.read(p);
  if (name === 'read') { const from = Math.max(1, +a.offset || 1); return truncateHead(text.split('\n').slice(from - 1, a.limit ? from - 1 + (+a.limit) : undefined).join('\n')) || '(empty)'; }
  const find = String(a.oldText ?? ''), n = find ? text.split(find).length - 1 : 0;
  if (n !== 1) throw new Error(n ? `that text is in ${p} ${n} times: include more around it` : `that exact text is not in ${p}`);
  const i = text.indexOf(find); vfs.write(p, text.slice(0, i) + String(a.newText ?? '') + text.slice(i + find.length));
  return `Edited ${p}.`;
}
function friendFiles(who) {
  const home = friendFolder(who), out = [];
  for (const [p, n] of vfs.nodes) if (!n.dir && p.startsWith(home + '/')) out.push(`${p.slice(home.length + 1)} (${fmtKB(vfs.readBytes(p).length)})`);
  return out.length ? truncateHead(`${home}\n${out.sort().join('\n')}`) : `${home} is empty. action=download with a message_id saves what they sent.`;
}
/** What her prompt says about it, in those chats. */
function friendNote(on) {
  const who = friendHere(); if (!who) return '';
  return ` {{PARTNER_NAME}} has approved ${who.name} for direct messages, so you can help with their projects here: take files and media they send (${on} action=download, then read), work on them with read, write and edit, and send some back (action=send_file). It all lives in ${friendFolder(who)} (action=files lists it); the rest of the Atelier is closed in this chat. web_search and web_fetch are open.`;
}
/** Put someone on the list, or take them off. With her Partner, or in her own Atelier; never because someone else asked. */
function friendApprove(id, on) {
  if ((cur?.vecScope && cur.vecScope !== 'owner') || (cur?.dcScope && cur.dcScope !== 'owner')) throw new Error('who can share files in direct messages is settled with {{PARTNER_NAME}}, or in your own Atelier: tell them who asked with notify_partner');
  if (!/^npub1[a-z0-9]{20,}$|^\d{15,}$/.test(id)) throw new Error('say who: an npub, a Discord user id, or the name of someone you know on Vector');
  const was = friendIds(), now = on ? [...new Set([...was, id])] : was.filter(x => x !== id);
  S.bridgeFriends = now.join('\n'); saveSettings(); const el = $('#sBridgeFriends'); if (el) el.value = S.bridgeFriends;
  return on ? `${vecName(id)} can now share files and media with you in direct messages.` : `${vecName(id)} is back to ordinary chat in direct messages. Their folder is kept.`;
}
