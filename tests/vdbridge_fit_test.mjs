// vdbridge's fixes (host/vdbridge_fit.py): names fitted to Vector's caps: applied to the installed cloner.py once, recognized
// after that, and cutting a name at the last whole character within 64 UTF-8 bytes (topics 1024). A made-up cloner.py
// with the same spots as the pinned vdbridge; Python from PATH.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const log = [], fail = []; const ok = (c, m) => (c ? log : fail).push((c ? 'PASS ' : 'FAIL ') + m);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-vdfit-'));
const PY = [['python3', []], ['py', ['-3']], ['python', []]].find(([c, a]) => { try { return spawnSync(c, [...a, '--version']).status === 0; } catch { return false; } });
const py = (args, env = {}) => spawnSync(PY[0], [...PY[1], ...args], { cwd: tmp, encoding: 'utf8', env: { ...process.env, PYTHONPATH: tmp, ...env } });

try {
  if (!PY) throw new Error('no Python on PATH');
  const pkg = path.join(tmp, 'vector_discord_bridge'); fs.mkdirSync(pkg);
  fs.writeFileSync(path.join(pkg, '__init__.py'), '');
  // the made-up file carries some of the pinned file's spots: the guild name, the first channel, a role name, and a topic
  fs.writeFileSync(path.join(pkg, 'cloner.py'), [
    'from .store import Store', '',
    'def names(guild, first, ch, role):',
    '    a = call(guild.name, description=guild.description, first_channel=first.name if first else None)',
    '    kw = dict(name=role.name, x=1)',
    '    topic = getattr(ch, "topic", None)',
    '    return a, kw, topic', '',
  ].join('\n'));
  fs.writeFileSync(path.join(pkg, 'store.py'), 'class Store: pass\n');
  // and relay.py's two lines the mention pings attach to, as in the pinned vdbridge
  fs.writeFileSync(path.join(pkg, 'relay.py'), [
    'import discord', '',
    'class Relay:',
    '    async def vector_to_discord(self, message, dch):',
    '        hook = await self.webhook_for(dch)',
    '        text = self._discord_text(message, dch.guild, with_name=hook is None)',
    '        chunks = fmt.split_discord(text) if text else [""]',
    '        none = discord.AllowedMentions.none()',
    '        return chunks, none', '',
  ].join('\n'));

  const first = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  const after = fs.readFileSync(path.join(pkg, 'cloner.py'), 'utf8');
  const relay = fs.readFileSync(path.join(pkg, 'relay.py'), 'utf8');
  ok(/names: applied/.test(first.stdout) && /mentions: applied/.test(first.stdout) && /senders: applied/.test(first.stdout) && /def _fit\(text, cap=64\)/.test(after), 'both applied to the installed vdbridge: ' + first.stdout.trim());
  ok(/call\(_fit\(guild\.name\), description=guild\.description, first_channel=_fit\(first\.name\)/.test(after) && /dict\(name=_fit\(role\.name\)/.test(after) && /_fit\(getattr\(ch, "topic", None\), 1024\)/.test(after), 'the guild, first channel and role names are fitted, and the topic to 1024');
  ok(/_mention_pings\(self, message, dch\.guild, text\)/.test(relay) && /AllowedMentions\(everyone=False, roles=_ping_roles, users=_ping_users\)/.test(relay) && /def _mention_pings\(/.test(relay), 'relayed messages from Vector may ping the roles and people they mention, never @everyone');
  const second = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  ok(/names: already applied/.test(second.stdout) && /mentions: already applied/.test(second.stdout) && /senders: already applied/.test(second.stdout) && fs.readFileSync(path.join(pkg, 'cloner.py'), 'utf8') === after && fs.readFileSync(path.join(pkg, 'relay.py'), 'utf8') === relay, 'a second run changes nothing');

  ok(/await _await_profile\(self, message\.author\)\n        hook = await self\.webhook_for\(dch\)/.test(relay), 'the sender\'s profile is waited for before sending');
  // senders by name: a profile still loading is waited for; a blank one the library kept counts as missing and comes
  // from Vector's relays (stood in for here), remembered after; nothing found sends as before
  fs.mkdirSync(path.join(tmp, 'vector'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'vector', '__init__.py'), '');
  fs.writeFileSync(path.join(tmp, 'vector', 'user.py'), [
    'class Profile:',
    '    def __init__(s, d=None):',
    '        d = d or {}; s.raw = d; s.name = d.get("name") or ""; s.display_name = d.get("display_name") or ""; s.nickname = d.get("nickname") or ""', '',
  ].join('\n'));
  const names = py(['-c', [
    'import asyncio, types',
    'from vector.user import Profile as P',
    "src = open('vector_discord_bridge/relay.py', encoding='utf-8').read(); ns = {}; exec(src[src.index('_K0_RELAYS = '):], ns); f = ns['_await_profile']",
    'asked = []',
    'async def relays(npub, wait=6):',
    "    asked.append(npub); return {'name': 'Lucky', 'display_name': ''} if npub == 'npub1blank' else None",
    "ns['_k0_from_relays'] = relays",
    'async def ensure(n): return None',
    'def bridge(tasks={}): return types.SimpleNamespace(vector=types.SimpleNamespace(_connection=types.SimpleNamespace(ensure_profile=ensure, _profile_tasks=tasks)))',
    'async def main():',
    "    a = types.SimpleNamespace(npub='npub1x', _profile=P())",
    '    async def later():',
    "        await asyncio.sleep(0.2); a._profile = P({'name': 'Nebula'})",
    "    await f(bridge({'npub1x': asyncio.ensure_future(later())}), a)",
    "    b = types.SimpleNamespace(npub='npub1blank', _profile=P({'name': '', 'avatar': ''}))",
    '    await f(bridge(), b)',
    "    b2 = types.SimpleNamespace(npub='npub1blank', _profile=P({'name': ''}))",
    '    await f(bridge(), b2)',
    "    c = types.SimpleNamespace(npub='npub1none', _profile=P())",
    '    await f(bridge(), c)',
    "    print(a._profile.name, b._profile.name, b2._profile.name, repr(c._profile.name), asked, ns['_npub_hex']('npub13g3p4qt5crm2nkgsptqdtjtu63tucm2cs2sl2843qetktxdrvtvsh7ffhv')[:8])",
    'asyncio.run(main())',
  ].join('\n')]);
  ok(names.stdout.trim() === "Nebula Lucky Lucky '' ['npub1blank', 'npub1none'] 8a221a81", "a loading profile is waited for, a blank kept one is found on Vector's relays once and remembered, none found sends as before: " + (names.stdout.trim() || names.stderr.slice(-400)));

  // one @ per mention: Vector writes "@npub1…", which reached Discord as "@@Name"; npubs inside links stay as they are
  fs.writeFileSync(path.join(pkg, 'formatting.py'), [
    'import re',
    '_NPUB = re.compile(r"(?:nostr:)?(npub1[0-9a-z]{58})")',
    'def to_discord(content, resolve_npub=lambda n: None):',
    '    def npub(m):',
    '        name = resolve_npub(m.group(1))',
    '        return f"@{name}" if name else f"@{m.group(1)[:12]}…"',
    '    return _NPUB.sub(npub, content or "")', '',
  ].join('\n'));
  const at1 = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  const at2 = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  const N = 'npub1' + 'q'.repeat(58);
  const atr = py(['-c', [
    'import sys; sys.stdout.reconfigure(encoding="utf-8")',
    'from vector_discord_bridge.formatting import to_discord',
    `N = "${N}"`,
    'r = lambda n: {N: "Lucky"}.get(n)',
    'print(to_discord("hi @" + N + " and nostr:" + N, resolve_npub=r))',
    'print(to_discord("see https://njump.me/" + N, resolve_npub=r))',
    'print(to_discord("@" + N, resolve_npub=lambda n: "@Mrrowr"))',
  ].join('\n')]);
  ok(/mentions @: applied/.test(at1.stdout) && /mentions @: already applied/.test(at2.stdout), 'the one-@ fix applies once: ' + at1.stdout.trim().split('; ').pop());
  ok(atr.stdout.replace(/\r/g, '').trim() === `hi @Lucky and @Lucky\nsee https://njump.me/${N}\n@Mrrowr`, 'a mention from Vector reaches Discord with one @, and a link keeps its npub: ' + (atr.stdout.trim() || atr.stderr.slice(-300)));

  // the pings themselves, with a stand-in Discord server
  const pings = py(['-c', [
    'import types',
    "src = open('vector_discord_bridge/relay.py', encoding='utf-8').read(); ns = {}; exec(src[src.index('def _mention_pings('):], ns); f = ns['_mention_pings']",
    'class R:',
    '    def __init__(s, i, n, d=False): s.id, s.name, s._d = i, n, d',
    "    mention = property(lambda s: '<@&%d>' % s.id)",
    '    def is_default(s): return s._d',
    'class M:',
    '    def __init__(s, i, n): s.id, s.name, s.display_name, s.global_name = i, n, n, None',
    "    mention = property(lambda s: '<@%d>' % s.id)",
    "g = types.SimpleNamespace(roles=[R(1, '@everyone', True), R(11, 'AICords')], members=[M(21, 'Nebula')])",
    'g.get_role = lambda i: next((r for r in g.roles if r.id == i), None)',
    "b = types.SimpleNamespace(store=types.SimpleNamespace(discord_id=lambda k, v: {'v1': 11}.get(v)))",
    "m = types.SimpleNamespace(role_mention_ids=['v1'], _community=types.SimpleNamespace(roles=[types.SimpleNamespace(id='v1', name='AICords')]))",
    "t, r, u = f(b, m, g, 'hey @AICords and @Nebula, not @everyone')",
    'print(t, [x.id for x in r], [x.id for x in u])',
  ].join('\n')]);
  ok(pings.stdout.trim() === 'hey <@&11> and <@21>, not @everyone [11] [21]', 'a mentioned role and person ping on Discord; @everyone stays plain: ' + (pings.stdout.trim() || pings.stderr.slice(-300)));

  const r = py(['-c', [
    'from vector_discord_bridge.cloner import _fit',
    'long = "\\U0001F31F" * 20 + "x"',            // 20 four-byte stars and an x: 81 bytes
    'f = _fit(long)',
    'print(len(f.encode("utf-8")), f == "\\U0001F31F" * 16, _fit("short"), _fit(None), len(_fit("a" * 2000, 1024)))',
  ].join('\n')]);
  ok(r.stdout.trim() === '64 True short None 1024', 'a long name is cut at the last whole character within 64 bytes; short ones and None pass: ' + (r.stdout.trim() || r.stderr.slice(0, 200)));

  fs.rmSync(pkg, { recursive: true, force: true });
  const none = py([path.join(ROOT, 'host', 'vdbridge_fit.py')]);
  ok(/not installed here/.test(none.stdout) && none.status === 0, 'with no vdbridge installed, it says so and stops nothing');
} catch (e) { fail.push('FAIL threw: ' + (e && e.stack || e)); }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* left for the OS */ } }

console.log(log.concat(fail).join('\n'));
console.log(fail.length ? `\n${log.length} passed, ${fail.length} failed` : `\nALL PASS (${log.length})`);
process.exit(fail.length ? 1 : 0);
