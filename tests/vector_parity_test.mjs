// Her Atelier's own vector tool, at parity with her home host's (app/modules/vector.js VEC_MORE): status, emoji and
// packs, roles, categories, pins, timeouts, the audit log, channel access, community admins, unban and her voice in a
// call, with the host's tool names and arguments; who may use what; and a bridge without them saying so plainly. A
// stand-in bridge only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

await E(() => {
  window.__calls = []; window.__unknown = new Set();
  S.vecOn = true;
  VEC.client = { request: async (method, p) => {
    if (window.__unknown.has(p.name)) { const e = new Error(`Unknown tool: ${p.name}`); throw e; }
    if (p.name === 'list_communities') return { content: [{ type: 'text', text: JSON.stringify([{ community_id: 'comm-1', name: 'Test', channels: [{ channel_id: 'chan-1', name: 'general' }] }]) }] };
    window.__calls.push({ tool: p.name, args: p.arguments });
    if (p.name === 'voice_listen') return { content: [{ type: 'text', text: JSON.stringify({ hearing: true, heard: [{ npub: 'npub1abcdefghijk', seconds: 2, at: '2026-12-02T20:00:00Z', base64: btoa('RIFFfake') }] }) }] };
    return { content: [{ type: 'text', text: 'ok ' + p.name }] };
  } };
  VEC.chans = VEC.chans || {}; VEC.chans['chan-1'] = { community_id: 'comm-1' };
});
const vt = (a, scope) => E(async ([x, sc]) => { if (sc) window.cur.vecScope = sc; else delete window.cur.vecScope; window.cur.vec = { chat_id: 'chan-1', is_group: true }; try { return String(await vectorTool(x)); } catch (e) { return 'ERR ' + e.message; } }, [a, scope]);
const last = () => E(() => window.__calls.at(-1));

// her own chat: everything, with the host's names and arguments
let r = await vt({ action: 'set_status', status: 'brewing tea' });
let c = await last();
ok(/ok set_status/.test(r) && c.tool === 'set_status' && c.args.status === 'brewing tea', 'set_status: her status, as the host sends it');
await vt({ action: 'emoji_subscribe', naddr: 'naddr1pack' }); c = await last();
ok(c.tool === 'subscribe_emoji_pack' && c.args.naddr === 'naddr1pack', 'emoji_subscribe: a pack by its naddr');
await vt({ action: 'give_role', npub: 'npub1someone', role_id: 'r1' }); c = await last();
ok(c.tool === 'give_role' && c.args.community_id === 'comm-1' && c.args.role_id === 'r1' && /^npub1/.test(c.args.npub), 'give_role: the community found from the channel she is in, the member, the role');
await vt({ action: 'pins' }); c = await last();
ok(c.tool === 'list_pins' && c.args.channel_id === 'chan-1' && c.args.community_id === 'comm-1', 'pins: this channel by default');
await vt({ action: 'pin', message_id: 'm9', unpin: true }); c = await last();
ok(c.tool === 'unpin_message' && c.args.message_id === 'm9', 'pin with unpin: takes the pin off');
await vt({ action: 'timeout', npub: 'npub1someone', minutes: 5 }); c = await last();
ok(c.tool === 'timeout_member' && c.args.minutes === 5, 'timeout: minutes');
await vt({ action: 'audit_log', limit: 999 }); c = await last();
ok(c.tool === 'get_audit_log' && c.args.limit === 200, 'audit_log: at most 200');
r = await vt({ action: 'voice_listen' });
const heardPath = JSON.parse(r).heard[0].path;
ok(/^\/attachments\/vector\/voice\/2026-12-02\/.*\.wav$/.test(heardPath) && await E((p) => vfs.isFile(p), heardPath), 'voice_listen: what was said is saved as a WAV in her vault (no transcription here)');
await E(() => vfs.write('/voice/hello.wav', new Uint8Array([82, 73, 70, 70]), { mkdirs: true }));
await vt({ action: 'voice_say', path: '/voice/hello.wav' }); c = await last();
ok(c.tool === 'voice_say' && c.args.name === 'hello.wav' && c.args.base64 === btoa('RIFF'), 'voice_say: a WAV from her vault, sent as the host sends it');

// who may use what
r = await vt({ action: 'emoji' }, 'public');
ok(/ok list_emojis/.test(r), 'someone else\'s chat: the emoji list works');
r = await vt({ action: 'give_role', npub: 'npub1x', role_id: 'r1' }, 'public');
ok(/not available/.test(r), 'someone else\'s chat: managing roles does not');
r = await vt({ action: 'create_role', name: 'Helpers' }, 'admin');
ok(/ok create_role/.test(r), 'an admin\'s chat: managing works');
r = await vt({ action: 'delete_role', role_id: 'r1' }, 'admin');
ok(/not available|only for/.test(r), 'an admin\'s chat: a heavy action (delete_role) does not');
r = await vt({ action: 'set_status', status: 'hi' }, 'admin');
ok(/not available|only for/.test(r), 'and her own status stays hers');

// an older bridge without these
await E(() => window.__unknown.add('get_community_roles'));
r = await vt({ action: 'roles' });
ok(/doesn't offer roles/.test(r) && /Lucky's SDK/.test(r), 'an older bridge: it says plainly that it does not offer that: ' + r.slice(0, 120));

// her model sees them
const def = await E(() => { const d = VEC_TOOL_DEFS.find((t) => t.name === 'vector'); return { en: d.parameters.properties.action.enum, props: Object.keys(d.parameters.properties) }; });
ok(['set_status', 'emoji', 'roles', 'categories', 'pins', 'timeout', 'audit_log', 'voice_say', 'voice_listen', 'unban', 'grant_admin'].every((k) => def.en.includes(k)) && ['status', 'naddr', 'role_id', 'minutes'].every((k) => def.props.includes(k)), 'her tool lists the new actions and what they take');

await done();
