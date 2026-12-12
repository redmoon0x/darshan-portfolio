// Builds the static site into dist/ for Cloudflare Pages.
// Writes assets/js/env.js from DRIVE_API_KEY (host env var) or a local .env.
import { rmSync, mkdirSync, cpSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'dist');

const env = {};
try {
  for (const line of readFileSync(resolve(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  // No .env — expected in CI, where the value comes from the environment.
}

if (process.env.DRIVE_API_KEY) env.DRIVE_API_KEY = process.env.DRIVE_API_KEY;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(resolve(root, 'index.html'), resolve(out, 'index.html'));
cpSync(resolve(root, 'assets'), resolve(out, 'assets'), { recursive: true });

const exposed = { DRIVE_API_KEY: env.DRIVE_API_KEY || '' };
mkdirSync(resolve(out, 'assets/js'), { recursive: true });
writeFileSync(resolve(out, 'assets/js/env.js'), `window.ENV = ${JSON.stringify(exposed)};\n`);

console.log(`dist/ built — DRIVE_API_KEY ${exposed.DRIVE_API_KEY ? 'set' : 'MISSING'}`);
