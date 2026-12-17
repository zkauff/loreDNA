import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs the whole test suite against a throwaway MariaDB container.
const cwd = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env, LOREDNA_TEST_DB_PORT: process.env.LOREDNA_TEST_DB_PORT || '33069' };
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd, env });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
};
const compose = (...args) => run('docker', ['compose', '-f', 'compose.test.yaml', ...args]);
try {
  process.exitCode = compose('up', '-d', '--wait')
    || run(process.execPath, [fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url)), 'run', ...process.argv.slice(2)]);
} finally { compose('down', '-v'); }
