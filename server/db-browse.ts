import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { connector, databaseConfig } from './database';

type Row = Record<string, unknown>;
/** Columns that fit in a terminal; opening one record shows all of them. */
const LISTS: Record<string, { columns: string; order: string; key: string }> = {
  users: { columns: 'id, name, created_at', order: 'id', key: 'id' },
  books: { columns: 'id, user_id, title, updated_at', order: 'id', key: 'id' },
  scenes: { columns: 'book_id, id, chapter, title, pov', order: 'book_id, position', key: 'id' },
  articles: { columns: 'book_id, id, name, kind, status', order: 'book_id, position', key: 'id' },
  article_templates: { columns: 'book_id, id, name, kind', order: 'book_id, position', key: 'id' },
  user_templates: { columns: 'id, user_id, name, kind', order: 'user_id, position', key: 'id' },
  book_history: { columns: 'book_id, user_id, revision, saved_at', order: 'book_id, saved_at', key: 'revision' },
};
const HELP = `
  tables                      list tables and row counts
  books                       list a table: users, books, scenes, articles,
                              article_templates, user_templates or book_history
  scenes <book-id>            only that book's rows
  scenes <book-id> <id>       one full record, with long text
  describe <table>            show a table's columns
  SELECT ...                  any read-only SQL, on one line
  help, exit
`;

const config = databaseConfig(fileURLToPath(new URL('../.env', import.meta.url)));
const connection = await connector(() => config)().catch(error => {
  console.error(`Could not open ${config.database} at ${config.host}:${config.port}: ${error.sqlMessage ?? error.message}`);
  process.exit(1);
});
// The app may be saving at the same time, so this session can look but not change anything.
await connection.query('SET SESSION TRANSACTION READ ONLY');
// Show times on this computer's clock even when the server runs in UTC, as the container does.
const minutes = -new Date().getTimezoneOffset();
const two = (value: number) => String(Math.trunc(value)).padStart(2, '0');
await connection.query('SET time_zone = ?', [`${minutes < 0 ? '-' : '+'}${two(Math.abs(minutes) / 60)}:${two(Math.abs(minutes) % 60)}`]);

const short = (key: string, value: unknown) => {
  if (value instanceof Date) return value.toLocaleString();
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'string') return value;
  // Identifiers stay whole so they can be copied into the next command.
  if (/(^|_)id$|^revision$/.test(key)) return value;
  const line = value.replace(/\s+/g, ' ');
  return line.length > 36 ? `${line.slice(0, 35)}…` : line;
};
function printRows(rows: Row[]) {
  if (rows.length) console.table(rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, short(key, value)]))));
  console.log(`${rows.length} row(s)`);
}
function printRecord(row: Row) {
  for (const [key, value] of Object.entries(row)) console.log(`\x1b[1m${key}\x1b[0m: ${value instanceof Date ? value.toLocaleString() : value}`);
}

async function run(input: string) {
  const [command, bookId, ...rest] = input.split(/\s+/);
  if (command === 'help') { console.log(HELP); return; }
  if (command === 'tables') {
    const tables = (await connection.query<Row[]>('SHOW TABLES')).map(row => String(Object.values(row)[0]));
    const counts: Row[] = [];
    for (const table of tables) counts.push({ table, ...(await connection.query<Row[]>(`SELECT COUNT(*) AS row_count FROM \`${table}\``))[0] });
    printRows(counts);
  } else if (LISTS[command]) {
    const { columns, order, key } = LISTS[command];
    const id = rest.join(' ');
    const owned = columns.startsWith('book_id');
    const single = id || (!owned && bookId);
    const where = [bookId && `${owned ? 'book_id' : 'id'} = ?`, id && `${key} = ?`].filter(Boolean).join(' AND ');
    // Within one book, its ID on every row is only noise.
    const shown = single ? '*' : bookId ? columns.replace('book_id, ', '') : columns;
    const rows = await connection.execute<Row[]>(`SELECT ${shown} FROM ${command} ${where && `WHERE ${where}`} ORDER BY ${order}`, [bookId, id].filter(Boolean));
    if (single && rows.length === 1) printRecord(rows[0]); else printRows(rows);
  } else {
    const result = await connection.query(input);
    if (Array.isArray(result)) printRows(result); else console.log('Done.');
  }
}
const attempt = (input: string) => run(input).then(() => true, error => { console.error(error.sqlMessage ?? error.message); return false; });

const once = process.argv.slice(2).join(' ').trim();
if (once) { if (!await attempt(once)) process.exitCode = 1; }
else {
  console.log(`Browsing ${config.database} at ${config.host}:${config.port} (read-only)\n${HELP}`);
  const lines = createInterface({ input: process.stdin, output: process.stdout, prompt: 'loredna> ' });
  let open = true;
  lines.on('close', () => { open = false; });
  lines.prompt();
  for await (const line of lines) {
    const input = line.trim().replace(/;$/, '');
    if (input === 'exit' || input === 'quit') break;
    if (input) await attempt(input);
    // Ctrl+D or the end of piped input can arrive while a query is running.
    if (open) lines.prompt();
  }
  lines.close();
}
await connection.end();
