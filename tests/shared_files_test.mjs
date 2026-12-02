// Files people send her on Vector or Discord (app/modules/attach.js): markdown, text and code come into her turn as
// their text, a Mini App as its name, files and page, capped so one big file can't crowd out the chat; audio and
// other files stay an [attachment] line. Synthetic files only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

const k = await E(() => [sharedKind('notes.md', 'md'), sharedKind('a.py', ''), sharedKind('x', '', 'text/markdown'), sharedKind('doc.pdf', 'pdf'), sharedKind('game.xdc', 'xdc'), sharedKind('voice.ogg', 'ogg'), sharedKind('pic.png', 'png')]);
ok(JSON.stringify(k) === '["text","text","text","pdf","xdc",null,null]', 'which files she can read: ' + JSON.stringify(k));

const md = await E(() => sharedFileText('plan.md', 'text', new TextEncoder().encode('# Plan\n- gig leads in the north\n- a bike courier app')));
ok(/--- plan\.md ---\n# Plan\n- gig leads in the north/.test(md) && /--- end of plan\.md ---$/.test(md), 'a markdown file comes in as its text');

const big = await E(() => sharedFileText('big.txt', 'text', new TextEncoder().encode('x'.repeat(40000))));
ok(big.length < 31000 && /10000 more characters not shown/.test(big), 'a big file is capped, and says how much was left out');

const xdc = await E(async () => {
  const enc = (s) => new TextEncoder().encode(s);
  const zip = zipStore({ 'manifest.toml': enc('name = "Tide Tracker"\n'), 'index.html': enc('<!doctype html><title>Tide</title><script src="app.js"></script>'), 'app.js': enc('console.log(1)') });
  return sharedFileText('tides.xdc', 'xdc', zip instanceof Uint8Array ? zip : new Uint8Array(await new Blob([zip]).arrayBuffer()));
});
ok(/a Mini App: Tide Tracker, 3 files/.test(xdc) && /Files: app\.js, index\.html, manifest\.toml/.test(xdc) && /<title>Tide<\/title>/.test(xdc), 'a Mini App comes in as its name, its files and the start of its page: ' + xdc.slice(0, 160));

await done();
