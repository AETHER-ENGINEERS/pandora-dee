// Vector links (Vector 0.5.2's golink.rs): `https://vectorapp.io/go#c/<community>[/<channel>[/<message>]]`, or
// `#m/<message>` for a DM message, also as `vector://go#…` and `https://web.vectorapp.io/#go/…`. The ids are 64 hex
// characters each and ride the fragment. A link names a place by the ids its members already hold: it opens nothing
// for someone who isn't in that community (that takes an invite, `https://vectorapp.io/invite/…`).
// The same reading is in her Atelier (app/modules/vector.js, vecGoLinks).

'use strict';

const RE = /(?:https?:\/\/(?:www\.)?vectorapp\.io\/go\/?#|vector:\/\/go#|https:\/\/web\.vectorapp\.io\/#go\/)(c\/[0-9a-fA-F]{64}(?:\/[0-9a-fA-F]{64}){0,2}|m\/[0-9a-fA-F]{64})(?![0-9a-fA-F])/g;

/** Every Vector link in a text → [{ url, community?, channel?, message? }], ids in lower case. */
function goLinks(text) {
  const out = [];
  for (const m of String(text || '').matchAll(RE)) {
    const p = m[1].toLowerCase().split('/');
    out.push(p[0] === 'm' ? { url: m[0], message: p[1] } : { url: m[0], community: p[1], channel: p[2], message: p[3] });
  }
  return out;
}

/**
 * What she's told about the links in a message, or ''. known(channelId) → the channel's label if she's in it, false if
 * she isn't, or null when that isn't known here.
 */
function goNote(text, known = () => null) {
  const links = goLinks(text);
  if (!links.length) return '';
  return links.map((l) => {
    if (!l.community) return `- ${l.url}: a Vector link to a DM message (${l.message}); it opens only in that DM.`;
    if (!l.channel) return `- ${l.url}: a Vector link to community ${l.community}. A link isn't an invite: if you aren't in it, ask for an invite (vector action=join takes an invite link).`;
    const label = known(l.channel);
    const head = `- ${l.url}: a Vector link to channel ${l.channel} in community ${l.community}${l.message ? `, at message ${l.message}` : ''}.`;
    if (label) return `${head} You are in it (${label}): its chat id is ${l.channel}.`;
    if (label === false) return `${head} It isn't one of your channels: a link isn't an invite, so ask for an invite to the community (vector action=join takes an invite link). Once you're in, its chat id is ${l.channel}.`;
    return `${head} If you're in that community, its chat id is ${l.channel}; if not, a link isn't an invite, so ask for one (vector action=join takes an invite link).`;
  }).join('\n');
}

/** A Vector link given where a chat is asked for → the channel's chat id; null when it isn't a link. */
function goTarget(t) {
  const l = goLinks(t)[0];
  if (!l || l.url.length !== String(t).trim().length) return null;
  if (l.channel) return l.channel;
  if (l.community) throw new Error(`that link names community ${l.community}, not a channel in it: use one of its channels (vector action=communities lists them)`);
  throw new Error('that link names a message in a DM: say whom to write to instead (an npub, or "partner")');
}

module.exports = { goLinks, goNote, goTarget };
