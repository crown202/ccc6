// The build output is the app itself, deployed as its source: plain-JS
// files copied verbatim into dist/, which the service declaration's
// directory form ships whole.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const file of ['server.mjs', 'service.mjs']) {
  cpSync(path.join(root, file), path.join(dist, file));
}
console.log('built dist/');
