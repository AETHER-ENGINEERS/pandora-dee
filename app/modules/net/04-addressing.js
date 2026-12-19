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
