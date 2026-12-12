// Reads .env and writes assets/js/env.js so the browser can read DRIVE_API_KEY.
// Usage: npm run build:env
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = {};
try {
  for (const line of readFileSync(resolve(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  console.warn('No .env found — writing an empty env.js (the work feed will show "not configured").');
}

const exposed = { DRIVE_API_KEY: env.DRIVE_API_KEY || '' };
const out = resolve(root, 'assets/js/env.js');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `window.ENV = ${JSON.stringify(exposed)};\n`);
console.log(`env.js written — DRIVE_API_KEY ${exposed.DRIVE_API_KEY ? 'set' : 'MISSING'}`);
