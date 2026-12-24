import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { flattenTokens, tokensCss } from '../server/store/tokens.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FROM = path.join(ROOT, '.flipbook', 'tokens.json');
export const TO = path.join(ROOT, 'src', 'flipbook', 'tokens.generated.css');

export const appTokens = (text) =>
  tokensCss(flattenTokens(JSON.parse(text)))
    .replace(/[ \t]*\/\*[\s\S]*?\*\//g, '')
    .replace(/\n{2,}/g, '\n')
    .trimStart();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync(TO, appTokens(fs.readFileSync(FROM, 'utf8')));
  console.log(`Wrote ${path.relative(ROOT, TO)} from ${path.relative(ROOT, FROM)}`);
}
