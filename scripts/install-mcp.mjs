import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) throw new Error('Run this installer with Node.js 22.13 or newer.');
const args = ['mcp', 'add', 'loredna'];
// Database settings come from this checkout's .env, so no password is copied into the host's config.
args.push('--', process.execPath, '--import', fileURLToPath(new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url)), fileURLToPath(new URL('../server/mcp-stdio.ts', import.meta.url)));
const result = spawnSync('codex', args, { stdio: 'inherit', shell: false });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
