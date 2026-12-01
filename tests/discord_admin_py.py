#!/usr/bin/env python3
"""Running a server through the Discord bridge, with the real discord.py against a fake Discord: what the bot may do
(its roles, its place, its permissions), the server's structure, channels and categories made and changed, permission
overwrites, roles made, changed, given and taken, timeouts, nicknames, pins and threads; and Discord's own refusal when a
role sits above the bot's, said plainly. Level with the newer Vector: her own messages deleted (someone else's refused with
not_mine unless asked as a moderator), nicknames listed, and a voice channel joined (muted, no audio), seen and left. Run from tests/.work (node tests/run.mjs discord_admin_py). Needs discord.py.
"""
import json, os, pathlib, shutil, subprocess, sys, time, urllib.request

CWD = pathlib.Path.cwd()
ROOT = CWD if (CWD / 'pandora-discord').exists() else pathlib.Path(__file__).resolve().parent.parent
DC = ROOT / 'pandora-discord'
HOME = CWD / 'jdhome-admin'
FDP, DBP = 8798, 8799
G, GEN = '70000000000000700', '80000000000000800'
ALICE, BOTID = '10000000000000111', '90000000000000900'
PANDORA, OWNERS, READERS = '70000000000000701', '70000000000000702', '70000000000000703'
results, procs = [], []


def ok(cond, msg):
    results.append(('PASS ' if cond else 'FAIL ') + msg)


def run(script, *args, env=None):
    # this interpreter (the one with discord.py), with no shell between
    p = subprocess.Popen([sys.executable, str(script), *args], env={**os.environ, **(env or {})}, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    procs.append(p)
    return p


def post(url, body, headers=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={'content-type': 'application/json', **(headers or {})}, method='POST')
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read() or b'null')


def state():
    with urllib.request.urlopen(f'http://127.0.0.1:{FDP}/_state', timeout=10) as r:
        return json.loads(r.read())


def tool(token, name, args=None):
    r = post(f'http://127.0.0.1:{DBP}/mcp', {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': name, 'arguments': args or {}}},
             {'authorization': 'Bearer ' + token})['result']
    text = r['content'][0]['text']
    if r.get('isError'):
        raise RuntimeError(text)
    try:
        return json.loads(text)
    except Exception:
        return text


def refused(token, name, args):
    try:
        tool(token, name, args)
        return ''
    except Exception as e:
        return str(e)


def main():
    shutil.rmtree(HOME, ignore_errors=True)
    run(DC / 'test' / 'fake_discord.py', '--port', str(FDP))
    time.sleep(1.5)
    botfile = CWD / 'jdbot-admin.txt'
    botfile.write_text('FAKE.bot.token\n')
    run(DC / 'jade_discord_bridge.py', '--port', str(DBP), '--host', '127.0.0.1', '--bot-token-file', str(botfile),
        env={'JADE_DISCORD_HOME': str(HOME), 'JADE_DISCORD_TEST_API': f'http://127.0.0.1:{FDP}/api/v10'})
    token = ''
    for _ in range(60):
        time.sleep(0.5)
        try:
            token = (HOME / 'token').read_text().strip()
            if tool(token, 'status')['ready']:
                break
        except Exception:
            pass
    ok(bool(token) and tool(token, 'status')['ready'], 'the bridge comes online')
    time.sleep(0.5)

    # ---- what she may do here
    me = tool(token, 'my_permissions', {'guild_id': G, 'chat_id': GEN})
    ok(me['roles'] == ['Pandora'] and me['top_role']['name'] == 'Pandora' and 'manage_roles' in me['server'] and 'kick_members' in me['server'] and not me['administrator'],
       'my_permissions: her roles, her highest role, and what they let her do')
    ok('send_messages' in me['channel']['permissions'], 'and what she may do in one channel')
    st = tool(token, 'get_structure', {'guild_id': G})
    names = [r['name'] for r in st['roles']]
    ok(names[:3] == ['Owners', 'Pandora', 'Readers'] and st['my_top_role'] == 'Pandora', 'get_structure: roles highest first, and where hers sits')
    staff = next(c for cat in st['categories'] for c in cat['channels'] if c['name'] == 'staff')
    ok(staff['private'] and any(c['name'] == 'general' and not c['private'] for cat in st['categories'] for c in cat['channels']), 'and which channels are private')

    # ---- channels and categories
    cat = tool(token, 'create_category', {'guild_id': G, 'name': 'Events'})
    ch = tool(token, 'create_channel', {'guild_id': G, 'name': 'meetups', 'category': 'Events', 'topic': 'When and where', 'private': True})
    a = state()['admin']
    made = next(x for x in a if x['what'] == 'create_channel' and x['name'] == 'meetups')
    ok(cat['name'] == 'Events' and ch['category'] == 'Events' and made['parent'] == cat['id'], 'a category, and a channel in it (found by name)')
    ok(any(x['what'] == 'set_permissions' and x['channel'] == ch['id'] and x['target'] == G and x['deny'] == '1024' for x in a), 'a private channel hides itself from @everyone')
    tool(token, 'edit_channel', {'chat_id': ch['id'], 'name': 'meetups-2027', 'slowmode': 30})
    ok(any(x['what'] == 'edit_channel' and x.get('name') == 'meetups-2027' and x.get('rate_limit_per_user') == 30 for x in state()['admin']), 'a channel renamed, with a slowmode')
    r = tool(token, 'set_permissions', {'chat_id': ch['id'], 'role': 'Readers', 'allow': ['view_channel', 'send_messages'], 'deny': ['attach_files']})
    ok(r['for'] == 'Readers' and 'view_channel' in r['allow'] and r['deny'] == ['attach_files'], "a role's overwrite in a channel: allowed and denied" + ('' if r.get('for') == 'Readers' and r.get('deny') == ['attach_files'] else f' [{r}]'))
    bad = refused(token, 'set_permissions', {'chat_id': ch['id'], 'role': 'Readers', 'allow': ['fly']})
    ok('is not a Discord permission' in bad, 'a permission name that does not exist is said so, with examples')

    # ---- roles
    role = tool(token, 'create_role', {'guild_id': G, 'name': 'Helpers', 'color': '#BD72F3', 'permissions': ['manage_messages']})
    ok(role['name'] == 'Helpers', 'a role made')
    tool(token, 'edit_role', {'guild_id': G, 'role': 'Helpers', 'allow': ['kick_members']})
    ok(any(x['what'] == 'edit_role' and x['id'] == role['id'] for x in state()['admin']), 'and changed')
    tool(token, 'give_role', {'guild_id': G, 'user_id': ALICE, 'role': 'Helpers'})
    tool(token, 'take_role', {'guild_id': G, 'user_id': ALICE, 'role': role['id']})
    a = state()['admin']
    ok(any(x['what'] == 'give_role' and x['role'] == role['id'] for x in a) and any(x['what'] == 'take_role' and x['role'] == role['id'] for x in a), 'given to a member, and taken back')
    above = refused(token, 'give_role', {'guild_id': G, 'user_id': ALICE, 'role': 'Owners'})
    ok("can't give that role" in above and 'above' in above, "a role above hers: Discord's refusal, said plainly")
    tool(token, 'delete_role', {'guild_id': G, 'role': 'Helpers'})
    ok(any(x['what'] == 'delete_role' and x['id'] == role['id'] for x in state()['admin']), 'a role deleted')

    # ---- members, messages, threads
    t = tool(token, 'timeout', {'guild_id': G, 'user_id': ALICE, 'minutes': 10, 'reason': 'cooling off'})
    ok(t['minutes'] == 10 and any(x['what'] == 'timeout' and x['user'] == ALICE and x['until'] for x in state()['admin']), 'a member timed out')
    tool(token, 'timeout', {'guild_id': G, 'user_id': ALICE, 'minutes': 0})
    ok(any(x['what'] == 'timeout' and x['until'] is None for x in state()['admin']), 'and the timeout ended')
    tool(token, 'set_nickname', {'guild_id': G, 'user_id': ALICE, 'nick': 'Al'})
    ok(any(x['what'] == 'nick' and x['user'] == ALICE and x['nick'] == 'Al' for x in state()['admin']), "a member's nickname")
    m = post(f'http://127.0.0.1:{FDP}/_seed', {'channel_id': GEN, 'author': ALICE, 'content': 'Club rules: be kind'})['id']
    tool(token, 'pin', {'chat_id': GEN, 'message_id': m})
    th = tool(token, 'create_thread', {'chat_id': GEN, 'name': 'Rules talk', 'message_id': m})
    a = state()['admin']
    ok(any(x['what'] == 'pin' and x['message'] == m for x in a) and th['name'] == 'Rules talk' and any(x['what'] == 'create_thread' and x['message'] == m for x in a),
       'a message pinned, and a thread started from it')
    # ---- level with the newer Vector: deletes, nicknames, voice
    nicks = tool(token, 'list_nicknames', {'guild_id': G})
    ok(nicks.get(ALICE) == 'Al', 'list_nicknames: who is called what in the server' + ('' if nicks.get(ALICE) == 'Al' else f' [{nicks}]'))
    hers = tool(token, 'send_message', {'chat_id': GEN, 'content': 'a message of hers'})['message_id']
    tool(token, 'delete_message', {'chat_id': GEN, 'message_id': hers, 'own_only': True})
    other = post(f'http://127.0.0.1:{FDP}/_seed', {'channel_id': GEN, 'author': ALICE, 'content': 'a message of Alice'})['id']
    nm = refused(token, 'delete_message', {'chat_id': GEN, 'message_id': other, 'own_only': True})
    ok(hers in state()['deleted'] and nm.startswith('not_mine') and other not in state()['deleted'], "own_only: her own message deleted, someone else's refused with not_mine")
    tool(token, 'delete_message', {'chat_id': GEN, 'message_id': other})
    ok(other in state()['deleted'], "and without own_only (as a moderator), someone else's is taken down")
    vc = tool(token, 'create_channel', {'guild_id': G, 'name': 'Lounge', 'kind': 'voice'})
    shut = refused(token, 'voice_join', {'chat_id': vc['id']})
    ok(vc['type'] == 'voice' and "can't join" in shut, 'a voice channel her roles cannot connect to: said plainly')
    tool(token, 'set_permissions', {'chat_id': vc['id'], 'role': 'Pandora', 'allow': ['connect']})
    time.sleep(0.3)
    nv = refused(token, 'voice_join', {'chat_id': GEN})
    j = tool(token, 'voice_join', {'chat_id': vc['id']})
    post(f'http://127.0.0.1:{FDP}/_voice', {'user_id': ALICE, 'channel_id': vc['id']})
    time.sleep(0.5)
    vs = tool(token, 'voice_state', {'guild_id': G})[0]
    sent = state()['voice']
    ok('not a voice channel' in nv and j['audio'] is False and sent and str(sent[-1]['channel_id']) == vc['id'] and sent[-1]['self_mute'] and sent[-1]['self_deaf'],
       'voice_join: present in the voice channel, muted and deafened (no audio), and a text channel is refused')
    ok(vs['me'] == vc['id'] and any(c['channel_id'] == vc['id'] and ALICE in c['present'] and BOTID in c['present'] for c in vs['channels']), 'voice_state: where she is, and who is there with her' + ('' if vs['me'] == vc['id'] else f' [{vs}]'))
    left = tool(token, 'voice_leave', {})
    time.sleep(0.3)
    ok(left['left'] == [G] and state()['voice'][-1]['channel_id'] is None and tool(token, 'voice_state', {'guild_id': G})[0]['me'] is None, 'voice_leave: she leaves the call')

    tool(token, 'delete_channel', {'chat_id': ch['id']})
    ok(any(x['what'] == 'delete_channel' and x['id'] == ch['id'] for x in state()['admin']), 'a channel deleted')
    listed = post(f'http://127.0.0.1:{DBP}/mcp', {'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'}, {'authorization': 'Bearer ' + token})['result']['tools']
    ok({'my_permissions', 'get_structure', 'set_permissions', 'give_role', 'timeout', 'create_thread', 'list_nicknames', 'voice_join', 'voice_leave', 'voice_state'} <= {x['name'] for x in listed}, 'all of them are listed as the bridge\'s tools')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        import traceback
        results.append('FAIL threw: ' + ''.join(traceback.format_exception(e))[-1500:])
    finally:
        for p in procs:
            p.terminate()
        for p in procs:
            try:
                p.wait(timeout=5)
            except Exception:
                p.kill()
        shutil.rmtree(HOME, ignore_errors=True)
        for f in ('jdbot-admin.txt',):
            try:
                (CWD / f).unlink()
            except Exception:
                pass
    fails = [r for r in results if r.startswith('FAIL')]
    print('\n'.join(results))
    print(f'{len(fails)} FAILED of {len(results)}' if fails else f'ALL PASS ({len(results)})')
    sys.exit(1 if fails else 0)
