"""The host's fixes to the vdbridge it installed (host/community.cjs runs this): names fitted to Vector's caps,
mentions from Vector that ping on Discord (see PINGS below), senders shown by their own names (see NAMES below), and
one @ per mention (see AT_SUBS below).

Vector refuses a Community, category, channel or role name over 64 UTF-8 bytes, and a topic over 1024 (vector-core's
MAX_NAME_BYTES). A Discord server allows longer ones, so cloning a server with a long name stopped the whole clone
("name exceeds its byte cap"). This cuts each at the last whole character within the cap, as Vector's own readers
show them, in vector_discord_bridge/cloner.py of the pinned vdbridge. Until upstream fits names itself (issue filed with
vector-discord-bridge), the host applies it after installing and before each clone or bridge run. It does nothing when
already applied, and says so when the code it expects isn't there (a newer vdbridge may fit names itself).
"""
import os
import sys

HELPER = '''

def _fit(text, cap=64):
    """Vector caps names at 64 UTF-8 bytes (topics 1024): cut at the last whole character within the cap."""
    if text is None:
        return text
    b = str(text).encode("utf-8")
    return b[:cap].decode("utf-8", "ignore") if len(b) > cap else str(text)
'''

SUBS = [
    ('guild.name, description=guild.description,', '_fit(guild.name), description=guild.description,'),
    ('first_channel=first.name if first else None', 'first_channel=_fit(first.name) if first else None'),
    ('if community.name != guild.name:', 'if community.name != _fit(guild.name):'),
    ('kw["name"] = guild.name', 'kw["name"] = _fit(guild.name)'),
    ('kw = dict(name=role.name,', 'kw = dict(name=_fit(role.name),'),
    ('await community.create_category(cat.name)', 'await community.create_category(_fit(cat.name))'),
    ('elif vcat.name != cat.name:', 'elif vcat.name != _fit(cat.name):'),
    ('await vcat.edit(name=cat.name)', 'await vcat.edit(name=_fit(cat.name))'),
    ('vch = await create(ch.name, **kw)', 'vch = await create(_fit(ch.name), **kw)'),
    ('if vch.name != ch.name:', 'if vch.name != _fit(ch.name):'),
    ('changes["name"] = ch.name', 'changes["name"] = _fit(ch.name)'),
    ('topic = getattr(ch, "topic", None)', 'topic = _fit(getattr(ch, "topic", None), 1024)'),
]


# Mentions from Vector ping on Discord. vdbridge sends everything from Vector with AllowedMentions.none(), so a role or a
# person named on Vector never pinged anyone on Discord (and the AIcords there never heard they were called). Now the
# roles a message mentions (Vector's own role mentions, linked to their Discord roles, or @RoleName written out) and the
# people it names (a Discord member of exactly that name) ping. @everyone and @here stay held back, as vdbridge has them.
PINGS = '''

def _mention_pings(bridge, message, guild, text):
    """The roles and people a Vector message mentions, as Discord mentions that ping (host patch). @everyone/@here stay held back."""
    import re as _re
    roles, users = [], []
    if guild is None or not text:
        return text, roles, users

    def swap(name, mention):
        nonlocal text
        pat = _re.compile(r"(?<![\\w<@])@" + _re.escape(name) + r"(?![\\w])", _re.I)
        if pat.search(text):
            text = pat.sub(lambda m: mention, text, count=1)
            return True
        return False

    vroles = getattr(getattr(message, "_community", None), "roles", None) or []
    for rid in list(getattr(message, "role_mention_ids", None) or []):
        did = bridge.store.discord_id("role", rid)
        role = guild.get_role(int(did)) if did else None
        if role is None or role.is_default() or role in roles:
            continue
        roles.append(role)
        vname = next((r.name for r in vroles if getattr(r, "id", None) == rid), None)
        if not any(swap(n, role.mention) for n in sorted({x for x in (vname, role.name) if x}, key=len, reverse=True)):
            text = (text + " " + role.mention).strip()
    for role in sorted(guild.roles, key=lambda r: len(r.name), reverse=True):
        if not role.is_default() and role not in roles and swap(role.name, role.mention):
            roles.append(role)
    # a name stops at punctuation ("@Nebula," "@Nebula."): word characters, dots and dashes, a trailing dot left off
    for name in sorted({n.rstrip('.-') for n in _re.findall(r"(?<![\\w<@])@([\\w][\\w.\\-]{1,31})", text)} - {''}, key=len, reverse=True):
        low = name.lower()
        found = [m for m in getattr(guild, "members", []) or [] if low in {(m.name or "").lower(), (m.display_name or "").lower(), (getattr(m, "global_name", None) or "").lower()}]
        if len(found) == 1 and found[0] not in users and swap(name, found[0].mention):
            users.append(found[0])
    return text, roles, users
'''

PING_SUBS = [
    ('        text = self._discord_text(message, dch.guild, with_name=hook is None)\n',
     '        text = self._discord_text(message, dch.guild, with_name=hook is None)\n'
     '        text, _ping_roles, _ping_users = _mention_pings(self, message, dch.guild, text)\n'),
    ('        chunks = fmt.split_discord(text) if text else [""]\n        none = discord.AllowedMentions.none()\n',
     '        chunks = fmt.split_discord(text) if text else [""]\n'
     '        none = discord.AllowedMentions(everyone=False, roles=_ping_roles, users=_ping_users) if (_ping_roles or _ping_users) else discord.AllowedMentions.none()\n'),
]


# Senders by their own names. Messages from Vector went to Discord under a shortened npub with no picture (looking like
# the bot) for many people. vdbridge's Vector library looks a profile up once, and when that comes back empty it keeps
# the empty one as found and never asks again, though Vector's own relays hold everyone's name. Now a profile with no
# name counts as missing: the bridge asks the library again and then Vector's relays directly (kind 0; the first relay
# that has it answers), remembering what it found (and asking again after 10 minutes when it found nothing).
NAMES = '''

_K0_RELAYS = ("wss://jskitty.com/nostr", "wss://asia.vectorapp.io/nostr", "wss://relay.ditto.pub", "wss://nostr.computingcache.com")
_k0_seen = {}


def _named(prof):
    return prof is not None and bool(getattr(prof, "name", "") or getattr(prof, "display_name", "") or getattr(prof, "nickname", ""))


def _npub_hex(npub):
    alphabet = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"
    acc, bits, out = 0, 0, []
    for ch in npub[npub.rindex("1") + 1:][:-6]:
        acc, bits = (acc << 5) | alphabet.index(ch), bits + 5
        while bits >= 8:
            bits -= 8
            out.append((acc >> bits) & 255)
    return bytes(out).hex()


async def _k0_from_relays(npub, wait=6):
    """The newest kind-0 profile for an npub from Vector's relays, as the library's profile fields (or None)."""
    import asyncio as _aio, json as _json
    try:
        import websockets as _ws
    except Exception:
        return None
    who = _npub_hex(npub)

    async def one(url):
        try:
            async with _ws.connect(url, open_timeout=wait) as ws:
                await ws.send(_json.dumps(["REQ", "k0", {"kinds": [0], "authors": [who], "limit": 1}]))
                best = None
                while True:
                    m = _json.loads(await _aio.wait_for(ws.recv(), wait))
                    if m[0] == "EOSE" or m[0] == "CLOSED":
                        return best
                    if m[0] == "EVENT" and m[2].get("pubkey") == who and (best is None or m[2]["created_at"] > best["created_at"]):
                        best = m[2]
        except Exception:
            return None

    # the first relay that has it answers (a laggy or dropped relay doesn't hold the message up)
    tasks = [_aio.ensure_future(one(u)) for u in _K0_RELAYS]
    ev = None
    try:
        for fut in _aio.as_completed(tasks):
            ev = await fut
            if ev:
                break
    finally:
        for t in tasks:
            t.cancel()
    if not ev:
        return None
    try:
        c = _json.loads(ev["content"] or "{}")
    except Exception:
        return None
    if not isinstance(c, dict):
        return None
    return {"name": c.get("name") or "", "display_name": c.get("display_name") or c.get("displayName") or "",
            "avatar": c.get("picture") or "", "banner": c.get("banner") or "", "about": c.get("about") or "",
            "website": c.get("website") or "", "nip05": c.get("nip05") or "", "lud16": c.get("lud16") or "",
            "bot": bool(c.get("bot"))}


async def _await_profile(bridge, author):
    """A Vector sender's name and picture for Discord: the library's profile, or Vector's relays when that's empty (host patch)."""
    import asyncio as _aio, time as _time
    npub = getattr(author, "npub", None)
    if not npub or _named(getattr(author, "_profile", None)):
        return
    try:
        from vector.user import Profile as _Profile
        seen = _k0_seen.get(npub)
        if seen and (seen[1] or _time.time() - seen[0] < 600):
            if seen[1]:
                author._profile = _Profile(seen[1])
            return
        try:
            st = bridge.vector._connection
            await _aio.wait_for(st.ensure_profile(npub), 3)
            task = st._profile_tasks.get(npub)
            if not _named(author._profile) and task is not None and not task.done():
                await _aio.wait_for(_aio.shield(task), 4)
        except Exception:
            pass
        if _named(author._profile):
            return
        data = await _k0_from_relays(npub)
        _k0_seen[npub] = (_time.time(), data if data and (data["name"] or data["display_name"]) else None)
        if _k0_seen[npub][1]:
            author._profile = _Profile(data)
    except Exception:
        pass  # sent as before, under the short npub
'''

NAME_SUBS = [
    ('        hook = await self.webhook_for(dch)\n        text = self._discord_text(',
     '        await _await_profile(self, message.author)\n        hook = await self.webhook_for(dch)\n        text = self._discord_text('),
]


def sender_names(pkg):
    p = os.path.join(pkg, 'relay.py')
    if not os.path.exists(p):
        return 'senders: no relay.py here; left as it is'
    s = open(p, encoding='utf-8').read()
    if '_k0_from_relays(' in s:
        return 'senders: already applied'
    if '\nasync def _await_profile(' in s:
        # the first version of this fix (it waited for the library only): replaced by this one, which is always last
        s = s[:s.index('\n\nasync def _await_profile(')].rstrip('\n') + '\n' + NAMES
        open(p, 'w', encoding='utf-8', newline='').write(s)
        return 'senders: updated'
    if any(a not in s for a, _ in NAME_SUBS):
        return 'senders: relay.py is not the expected one (a newer vdbridge?); left as it is'
    for a, b in NAME_SUBS:
        s = s.replace(a, b, 1)
    s = s.rstrip('\n') + '\n' + NAMES
    open(p, 'w', encoding='utf-8', newline='').write(s)
    return 'senders: applied'


# One @ per mention. Vector writes a mention as "@npub1…", and vdbridge turned the npub into "@Name" and kept the @
# before it, so every mention from Vector reached Discord as "@@Name". The same swap reached into links ("…/npub1…"),
# breaking them. Now the @ in front is part of the mention, a name never brings a second one, and npubs inside links
# stay as they are (vector_discord_bridge/formatting.py).
AT_SUBS = [
    ('_NPUB = re.compile(r"(?:nostr:)?(npub1[0-9a-z]{58})")\n',
     '_NPUB = re.compile(r"(?<![\\w/=])@?(?:nostr:)?(npub1[0-9a-z]{58})")  # host patch: one @ per mention, links left alone\n'),
    ('return f"@{name}" if name else', 'return f"@{name.lstrip(\'@\')}" if name else'),
]


def one_at(pkg):
    p = os.path.join(pkg, 'formatting.py')
    if not os.path.exists(p):
        return 'mentions @: no formatting.py here; left as it is'
    s = open(p, encoding='utf-8').read()
    if 'host patch: one @ per mention' in s:
        return 'mentions @: already applied'
    if any(a not in s for a, _ in AT_SUBS):
        return 'mentions @: formatting.py is not the expected one (a newer vdbridge?); left as it is'
    for a, b in AT_SUBS:
        s = s.replace(a, b, 1)
    open(p, 'w', encoding='utf-8', newline='').write(s)
    return 'mentions @: applied'


def fit_names(pkg):
    p = os.path.join(pkg, 'cloner.py')
    s = open(p, encoding='utf-8').read()
    if '_fit(' in s:
        return 'names: already applied'
    if 'from .store import Store\n' not in s:
        return 'names: cloner.py is not the expected one (a newer vdbridge?); left as it is'
    s = s.replace('from .store import Store\n', 'from .store import Store\n' + HELPER, 1)
    missing = [a for a, _ in SUBS if a not in s]
    for a, b in SUBS:
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8', newline='').write(s)
    return 'names: applied' + (f' ({len(missing)} spots not found: {missing})' if missing else '')


def mention_pings(pkg):
    p = os.path.join(pkg, 'relay.py')
    if not os.path.exists(p):
        return 'mentions: no relay.py here; left as it is'
    s = open(p, encoding='utf-8').read()
    if '_mention_pings(' in s:
        return 'mentions: already applied'
    if any(a not in s for a, _ in PING_SUBS):
        return 'mentions: relay.py is not the expected one (a newer vdbridge?); left as it is'
    for a, b in PING_SUBS:
        s = s.replace(a, b, 1)
    s = s.rstrip('\n') + '\n' + PINGS
    open(p, 'w', encoding='utf-8', newline='').write(s)
    return 'mentions: applied'


def main():
    try:
        import vector_discord_bridge
    except Exception:
        print('vdbridge-fit: vdbridge is not installed here')
        return 0
    pkg = os.path.dirname(vector_discord_bridge.__file__)
    print('vdbridge-fit: ' + fit_names(pkg) + '; ' + mention_pings(pkg) + '; ' + sender_names(pkg) + '; ' + one_at(pkg))
    return 0


if __name__ == '__main__':
    sys.exit(main())
