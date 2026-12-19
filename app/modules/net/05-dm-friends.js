/* =====================================================================
   DIRECT MESSAGES WITH PEOPLE OTHER THAN HER PARTNER (their words, 2026-12-19: "DMs from people she doesn't know are fine,
   along with tool use that makes sense to the contexts, but if it involves something risky that affects the local system
   environment or exposure to prompt injection, that's where the ask should be")
   Anyone who writes to her can share files and media: she takes them, works on them and sends some back. Each person has
   a folder, /Shared/<name>-<end of their id>, and there her file tools work in that folder and nowhere else. That's kept
   here in the code: her usual `read` finds a note by its name wherever it is, so in these chats read, write and edit are
   their own, and nothing a stranger writes or links can reach the rest. What could (running code, the Atelier's notes,
   other chats, `raw`) is what she asks her Partner about, person by person: S.bridgeFriends lists who she has all her
   tools with, npubs and Discord user ids.
   ===================================================================== */
const FRIEND_TOOLS = ['read', 'write', 'edit', 'web_fetch'];
const friendIds = () => String(S.bridgeFriends || '').split(/[\s,;]+/).map(x => x.trim()).filter(Boolean);
/** Someone she has all her tools with in direct messages? */
const friendAllTools = v => !!v && !v.is_group && !!v.sender && friendIds().includes(String(v.sender));
/** 'friend' for a direct message from anyone; otherwise the role as it was. */
function bridgeDmScope(v, role) { return role === 'public' && v && !v.is_group && v.sender ? 'friend' : role; }
/** The person, when this turn is a direct message where files stay in their folder. */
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
/** read, write and edit in such a direct message. */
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
  return ` You can help ${who.name} with what they're working on: take files and media they send (${on} action=download, then read), work on them with read, write and edit, and send some back (action=send_file). It all lives in ${friendFolder(who)} (action=files lists it). web_search and web_fetch are open too. What reaches further (running code, the Atelier's own notes and files, other chats, raw) is closed with people {{PARTNER_NAME}} hasn't said yes to, so nothing written here can get at them. If helping needs one of those, ask {{PARTNER_NAME}} what they think (notify_partner with question=true), with your own read of the person.`;
}
/** Put someone on the list, or take them off. With her Partner, or in her own Atelier; never because someone else asked. */
function friendApprove(id, on) {
  if ((cur?.vecScope && cur.vecScope !== 'owner') || (cur?.dcScope && cur.dcScope !== 'owner')) throw new Error('who you have all your tools with in direct messages is settled with {{PARTNER_NAME}}, or in your own Atelier: ask them with notify_partner question=true');
  if (!/^npub1[a-z0-9]{20,}$|^\d{15,}$/.test(id)) throw new Error('say who: an npub, a Discord user id, or the name of someone you know on Vector');
  const was = friendIds(), now = on ? [...new Set([...was, id])] : was.filter(x => x !== id);
  S.bridgeFriends = now.join('\n'); saveSettings(); const el = $('#sBridgeFriends'); if (el) el.value = S.bridgeFriends;
  return on ? `${vecName(id)} is someone you have all your tools with now, in direct messages.` : `${vecName(id)} is back to sharing files in their own folder in direct messages.`;
}
