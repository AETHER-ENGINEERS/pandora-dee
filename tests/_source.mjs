// A source file of the app as the build puts it together: a module that lists its parts (one
// /*@@leaf PATH@@*/ line per part) reads as the parts joined, the same way app/build.py joins them.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const APP = fileURLToPath(new URL('../app/', import.meta.url));
export function appSource(rel) {
  const text = fs.readFileSync(APP + rel, 'utf8').replace(/\r\n/g, '\n');
  return text.replace(/^\/\*@@leaf ([\w./-]+)@@\*\/\n/gm, (_, part) => appSource(part));
}
