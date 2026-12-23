// Collects the licenses of everything that ships inside the app. Part of npm run package.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PACKAGES = [
  ...['react', 'react-dom', 'scheduler', 'framer-motion', 'motion-dom', 'motion-utils'],
  ...['zustand', 'zod', '@fontsource-variable/hanken-grotesk', 'sherpa-onnx-node'],
  ...['unpdf', 'ts-fsrs', '@modelcontextprotocol/client', '@modelcontextprotocol/core'],
  ...['@opentelemetry/api', 'cross-spawn', 'eventsource-parser', 'isexe', 'path-key'],
  ...['pkce-challenge', 'shebang-command', 'shebang-regex', 'which'],
];
const parts = PACKAGES.map((name) => {
  const folder = join('node_modules', name);
  const { version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const file = readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry));
  const apache = join('node_modules', 'typescript', 'LICENSE.txt');
  if (!file && license !== 'Apache-2.0') throw new Error(`No license text for ${name}`);
  if (!file && !existsSync(apache)) throw new Error('No Apache license text');
  // sherpa-onnx names its license but leaves out the text. TypeScript has the same license.
  const text = readFileSync(file ? join(folder, file) : apache, 'utf8').trim();
  return `${name} ${version} (${license})\n\n${text}`;
});
const intro = `Link includes the software below. Electron and Chromium list theirs in LICENSES.chromium.html.
The speech model is Moonshine Tiny by Useful Sensors (MIT). It is downloaded only if you ask for it.
unpdf contains PDF.js by Mozilla (Apache-2.0), and the MCP client contains Ajv (MIT).`;
writeFileSync('out/THIRD_PARTY_NOTICES.txt', [intro, ...parts].join(`\n\n${'-'.repeat(72)}\n\n`));
