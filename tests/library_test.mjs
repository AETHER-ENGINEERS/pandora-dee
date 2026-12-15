// Her memory on disk (app/modules/library.js): with a Fae-library connected (an MCP server with pandora-mcp's fae_
// tools), files written under /Pandora are written to the library too, in its Atelier folder; files the browser is
// missing come back from it; nothing outside /Pandora (or binary, or the index) goes; and with none connected it waits.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, arg) => page.evaluate(fn, arg);

// a stand-in Fae-library: pandora-mcp's tools over an in-memory folder
await E(() => {
  window.__lib = new Map();
  const tree = (dir) => { const kids = new Map(); for (const p of __lib.keys()) { if (!p.startsWith(dir + '/')) continue; const [head, ...rest] = p.slice(dir.length + 1).split('/'); if (rest.length) kids.set(head, { name: head, type: 'directory' }); else kids.set(head, { name: head, type: 'file' }); } return [...kids.values()].map(k => k.type === 'directory' ? { ...k, children: tree(dir + '/' + k.name) } : k); };
  const handle = { fae_write_text_file: a => { __lib.set(a.path, a.content); return { ok: true, path: a.path }; },
    fae_read_text_file: a => { if (!__lib.has(a.path)) throw new Error('ENOENT ' + a.path); return { ok: true, path: a.path, content: __lib.get(a.path) }; },
    fae_directory_tree: a => ({ path: a.dir, tree: tree(a.dir) }) };
  window.__libServer = { name: 'pandora', state: 'connected', tools: Object.keys(handle).map(name => ({ name })),
    client: { request: async (method, { name, arguments: args }) => { try { return { content: [{ type: 'text', text: JSON.stringify(handle[name](args)) }] }; } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; } } } };
});
ok(await E(() => !libTool('fae_write_text_file')), 'with no library connected, nothing is waiting on one');
await E(async () => { vfs.write('/Pandora/Memory.md', '# Memory\n\n- before the library\n', { mkdirs: true }); await libFlush(); });
ok(await E(() => __lib.size === 0 && LIB.q.has('/Pandora/Memory.md')), 'a write while none is connected waits its turn');

// connect: what was waiting goes, and so does everything of hers the library doesn't have
await E(async () => { MCP.servers.set('pandora', __libServer); vfs.write('/Pandora/Storybook/Plans.md', '# Plans\n\n## a chapter\nWe planned.\n', { mkdirs: true }); vfs.write('/notes/elsewhere.md', 'not hers', { mkdirs: true }); LIB.restored = false; await libConnect(); await libFlush(); });
const lib = await E(() => Object.fromEntries(__lib));
ok(lib['Atelier/Pandora/Memory.md'] === '# Memory\n\n- before the library\n', 'Memory.md is written to Atelier/Pandora in the library');
ok(lib['Atelier/Pandora/Storybook/Plans.md']?.includes('We planned.'), 'her book is written there too');
ok(!Object.keys(lib).some(k => /elsewhere/.test(k)), 'files outside /Pandora stay in the browser');
// appends go too, as the file's whole current text
await E(async () => { vfs.append('/Pandora/Storybook/Plans.md', '\n## another chapter\nWe built it.\n'); await libFlush(); });
ok(await E(() => __lib.get('Atelier/Pandora/Storybook/Plans.md').includes('We built it.')), 'a new chapter reaches the library');
// the browser loses a file: it comes back
const back = await E(async () => { vfs.rm('/Pandora/Storybook/Plans.md'); LIB.restored = false; const n = await libRestore(); return { n, text: vfs.isFile('/Pandora/Storybook/Plans.md') ? vfs.read('/Pandora/Storybook/Plans.md') : '' }; });
ok(back.n >= 1 && /We built it\./.test(back.text), 'a file the browser lost comes back from the library: ' + JSON.stringify(back.n));
ok(await E(() => __lib.has('Atelier/Pandora/Storybook/Plans.md')), 'nothing is deleted from the library');
// another folder
await E(async () => { S.libraryDir = 'Fae Atelier'; vfs.write('/Pandora/Chronicle.md', '# Chronicle\n'); await libFlush(); });
ok(await E(() => __lib.has('Fae Atelier/Pandora/Chronicle.md')), 'the folder in the library is a setting');
// switched off: nothing goes
await E(async () => { S.libraryOn = false; vfs.write('/Pandora/Memory.md', '# Memory\n\n- off\n'); await libFlush(); S.libraryOn = true; });
ok(await E(() => !/off/.test(__lib.get('Fae Atelier/Pandora/Memory.md') || '')), 'switched off: her memory stays in the browser');
await done();
