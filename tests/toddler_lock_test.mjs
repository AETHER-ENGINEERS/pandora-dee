// The toddler tool-lock (app/toddler_lock.py, her hardening brief item 2): with the lock on, a tool first asks for the
// adult passcode; the right one wakes her tools for a while, a wrong or cancelled one runs nothing and tells her they're
// sleeping; with the lock off, nothing asks. The passcode is kept only as a salted hash. Synthetic passcode only.
import { start } from './_harness.mjs';
const { page, ok, done } = await start();
const E = (fn, a) => page.evaluate(fn, a);

// set the lock as the moon chip would: a salt, the hash, lock on
await E(async () => { S.toddlerSalt = 'testsalt'; S.toddlerHash = await toddlerHash('tide-4242', 'testsalt'); S.toddlerLock = true; __toddler.until = 0; toddlerChip(); });
ok(await E(() => toddlerSleeping() && /TOOLS SLEEPING/.test(document.querySelector('#chipToddler').textContent)), 'lock on: her tools are sleeping, and the moon chip says so');
ok(await E(() => !JSON.stringify(S).includes('tide-4242')), 'the passcode itself is never kept, only its salted hash');

// a tool while sleeping: the passcode box appears; a wrong passcode runs nothing
const wrong = E(async () => { try { await toddlerGate('read'); return 'ran'; } catch (e) { return e.message; } });
await page.waitForSelector('input[aria-label="passcode"]'); await page.fill('input[aria-label="passcode"]', 'nope'); await page.keyboard.press('Enter');
ok(/tools are sleeping/i.test(await wrong), 'a wrong passcode: nothing runs, and she is told her tools are sleeping');

const cancelled = E(async () => { try { await toddlerGate('the shell'); return 'ran'; } catch (e) { return e.message; } });
await page.waitForSelector('input[aria-label="passcode"]'); await page.click('button[data-no]');
ok(/tools are sleeping/i.test(await cancelled), 'cancelled: nothing runs');

// the right passcode wakes them, and for a while nothing asks again
const right = E(async () => { try { await toddlerGate('read'); return 'ran'; } catch (e) { return e.message; } });
await page.waitForSelector('input[aria-label="passcode"]'); await page.fill('input[aria-label="passcode"]', 'tide-4242'); await page.keyboard.press('Enter');
ok(await right === 'ran' && await E(() => !toddlerSleeping()), 'the right passcode wakes her tools');
ok(await E(async () => { await toddlerGate('write'); return !document.querySelector('input[aria-label="passcode"]'); }), 'awake: the next tool runs without asking again');

// several tools at once while sleeping: one passcode box, not one each
await E(() => { __toddler.until = 0; });
const many = E(async () => Promise.all([1, 2, 3].map(() => toddlerGate('read').then(() => 'ran', () => 'no'))));
await page.waitForSelector('input[aria-label="passcode"]');
ok(await E(() => document.querySelectorAll('input[aria-label="passcode"]').length === 1), 'tools asked for together share one passcode box');
await page.fill('input[aria-label="passcode"]', 'tide-4242'); await page.keyboard.press('Enter');
ok((await many).every((r) => r === 'ran'), 'and one right passcode lets them all run');

// lock off: nothing asks
await E(() => { S.toddlerLock = false; __toddler.until = 0; toddlerChip(); });
ok(await E(async () => { await toddlerGate('read'); return !toddlerSleeping() && !document.querySelector('input[aria-label="passcode"]'); }), 'lock off: tools run, nothing asks');

await done();
