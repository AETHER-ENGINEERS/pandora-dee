"""Fit vdbridge's names and topics to Vector's caps, in the copy the host installed (host/community.cjs runs this).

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


def main():
    try:
        import vector_discord_bridge
    except Exception:
        print('vdbridge-fit: vdbridge is not installed here')
        return 0
    p = os.path.join(os.path.dirname(vector_discord_bridge.__file__), 'cloner.py')
    s = open(p, encoding='utf-8').read()
    if '_fit(' in s:
        print('vdbridge-fit: already applied')
        return 0
    if 'from .store import Store\n' not in s:
        print('vdbridge-fit: cloner.py is not the expected one (a newer vdbridge?); left as it is')
        return 0
    s = s.replace('from .store import Store\n', 'from .store import Store\n' + HELPER, 1)
    missing = [a for a, _ in SUBS if a not in s]
    for a, b in SUBS:
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)
    print('vdbridge-fit: applied' + (f' ({len(missing)} spots not found: {missing})' if missing else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main())
