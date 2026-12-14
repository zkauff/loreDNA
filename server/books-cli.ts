import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportBooks, importBooks } from './bookFiles';
import { connector, databaseConfig } from './database';
import { legacyDirectory } from './library';
import { ProjectStore } from './projects';

const root = fileURLToPath(new URL('..', import.meta.url));
const [command, target] = process.argv.slice(2);
try {
  if (command !== 'import' && command !== 'export') throw new Error('Use "npm run db:import -- [folder]" or "npm run db:export -- [folder]".');
  const directory = target ? resolve(target) : command === 'import' ? legacyDirectory(root)
    : join(root, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  const store = new ProjectStore(connector(() => databaseConfig(join(root, '.env'))));
  const report = await (command === 'import' ? importBooks : exportBooks)(store, directory);
  console.log(`${command === 'import' ? 'Imported' : 'Exported'} ${report.books.length} book(s), ${report.versions} earlier version(s) and ${report.templates} template(s) for all books ${command === 'import' ? 'from' : 'to'} ${directory}`);
  for (const id of report.books) console.log(`  ${id}`);
  for (const kept of report.kept) console.log(`Already in the database, not replaced: ${kept}`);
  for (const failure of report.failed) console.error(`Failed: ${failure}`);
  if (report.failed.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
