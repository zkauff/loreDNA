import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { createConnection, type Connection } from 'mariadb';

export interface DatabaseConfig { host: string; port: number; user: string; password: string; database: string }
export type Connect = () => Promise<Connection>;

/** Reads LOREDNA_DB_* from the process environment, then .env, then local defaults. */
export function databaseConfig(envPath: string, environment: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  let file: NodeJS.Dict<string> = {};
  try { file = parseEnv(readFileSync(envPath, 'utf8')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const value = (key: string, fallback: string) => environment[key] || file[key] || fallback;
  return {
    host: value('LOREDNA_DB_HOST', '127.0.0.1'),
    port: Number(value('LOREDNA_DB_PORT', '3306')),
    user: value('LOREDNA_DB_USER', 'loredna'),
    password: value('LOREDNA_DB_PASSWORD', ''),
    database: value('LOREDNA_DB_NAME', 'loredna'),
  };
}

/**
 * One short-lived connection per operation. Traffic is a single author's autosaves, so a
 * pool would only add idle sockets that keep `vite build` and the MCP process alive.
 */
export const connector = (config: () => DatabaseConfig): Connect => () => createConnection({
  ...config(),
  connectTimeout: 5000,
  // JSON columns are decoded with their table's column list, not by server metadata.
  autoJsonMap: false,
  initSql: [
    // Strict mode turns an oversized value into an error instead of a truncated manuscript.
    "SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION', innodb_lock_wait_timeout = 5",
    'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ',
  ],
});

// IDs compare byte for byte, like the JavaScript that generates and links them.
const ID = 'VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL';
const BOOK_ID = 'VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NOT NULL';
/**
 * Owns everything until loreDNA has accounts. It is also the column default, so an MCP process
 * started before the column existed can keep saving until it is restarted.
 */
export const LOCAL_USER = 'local';
const USER_ID = `VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL`;
const OWNER_ID = `${USER_ID} DEFAULT '${LOCAL_USER}'`;
const OWNED_BY_USER = 'FOREIGN KEY (user_id) REFERENCES users (id)';
const OPTIONS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const OWNED = `PRIMARY KEY (book_id, id), FOREIGN KEY (book_id) REFERENCES books (id) ON DELETE CASCADE`;
const TEMPLATE_FIELDS = `name MEDIUMTEXT NOT NULL,
    kind MEDIUMTEXT NOT NULL,
    description MEDIUMTEXT NOT NULL,
    subtitle MEDIUMTEXT NOT NULL,
    summary MEDIUMTEXT NOT NULL,
    body JSON NOT NULL,
    facts JSON NOT NULL,
    extra JSON NULL`;

/**
 * Free text is MEDIUMTEXT because imported backups do not limit field lengths.
 * `extra` holds fields without a column, so backups round-trip without losing data.
 */
const TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id ${USER_ID} PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_book_deleted_at TIMESTAMP NULL
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS books (
    id ${BOOK_ID} PRIMARY KEY,
    user_id ${OWNER_ID},
    format_version INT UNSIGNED NOT NULL,
    title MEDIUMTEXT NOT NULL,
    subtitle MEDIUMTEXT NOT NULL,
    cover_color CHAR(7) NULL,
    uses_starter_templates BOOLEAN NOT NULL,
    extra JSON NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ${OWNED_BY_USER}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS scenes (
    book_id ${BOOK_ID},
    id ${ID},
    position INT UNSIGNED NOT NULL,
    chapter INT UNSIGNED NOT NULL,
    title MEDIUMTEXT NOT NULL,
    subtitle MEDIUMTEXT NOT NULL,
    pov MEDIUMTEXT NOT NULL,
    location MEDIUMTEXT NOT NULL,
    story_time MEDIUMTEXT NOT NULL,
    html MEDIUMTEXT NOT NULL,
    extra JSON NULL,
    ${OWNED}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS articles (
    book_id ${BOOK_ID},
    id ${ID},
    position INT UNSIGNED NOT NULL,
    name MEDIUMTEXT NOT NULL,
    kind MEDIUMTEXT NOT NULL,
    subtitle MEDIUMTEXT NOT NULL,
    summary MEDIUMTEXT NOT NULL,
    color MEDIUMTEXT NOT NULL,
    status ENUM('draft', 'canon') NULL,
    parent_id ${ID.replace(' NOT NULL', ' NULL')},
    pinned BOOLEAN NULL,
    aliases JSON NOT NULL,
    body JSON NOT NULL,
    facts JSON NOT NULL,
    related_ids JSON NOT NULL,
    tags JSON NULL,
    extra JSON NULL,
    ${OWNED}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS article_templates (
    book_id ${BOOK_ID},
    id ${ID},
    position INT UNSIGNED NOT NULL,
    ${TEMPLATE_FIELDS},
    ${OWNED}
  ) ${OPTIONS}`,
  // Templates offered in every book their owner has.
  `CREATE TABLE IF NOT EXISTS user_templates (
    user_id ${OWNER_ID},
    id ${ID},
    position INT UNSIGNED NOT NULL,
    ${TEMPLATE_FIELDS},
    PRIMARY KEY (user_id, id), ${OWNED_BY_USER}
  ) ${OPTIONS}`,
  // No foreign key to books: earlier versions stay recoverable if a book row is removed in SQL.
  // Deleting a book in the app removes them too.
  `CREATE TABLE IF NOT EXISTS book_history (
    user_id ${OWNER_ID},
    book_id ${BOOK_ID},
    revision CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    document LONGTEXT NOT NULL,
    saved_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, book_id, revision), ${OWNED_BY_USER}
  ) ${OPTIONS}`,
];

/** Columns added since a table was first released. Each is one all-or-nothing statement. */
const ADDED_COLUMNS: [table: string, column: string, changes: string][] = [
  ['books', 'user_id', `ADD COLUMN user_id ${OWNER_ID} AFTER id, ADD ${OWNED_BY_USER}`],
  ['user_templates', 'user_id', `ADD COLUMN user_id ${OWNER_ID} FIRST, DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, id), ADD ${OWNED_BY_USER}`],
  ['book_history', 'user_id', `ADD COLUMN user_id ${OWNER_ID} FIRST, DROP PRIMARY KEY, ADD PRIMARY KEY (user_id, book_id, revision), ADD ${OWNED_BY_USER}`],
  ['users', 'last_book_deleted_at', 'ADD COLUMN last_book_deleted_at TIMESTAMP NULL'],
];

/** Creates missing tables and upgrades older ones. Safe to run at every start, from several processes. */
export async function prepareDatabase(connection: Connection): Promise<void> {
  const name = "MD5(CONCAT('loredna-schema-', DATABASE()))";
  const [{ locked }] = await connection.query<{ locked: unknown }[]>(`SELECT GET_LOCK(${name}, 10) AS locked`);
  if (Number(locked) !== 1) throw new Error('Another process is still preparing the database.');
  try {
    for (const table of TABLES) await connection.query(table);
    await connection.query('INSERT IGNORE INTO users (id, name) VALUES (?, ?)', [LOCAL_USER, 'Local author']);
    for (const [table, column, changes] of ADDED_COLUMNS) {
      const existing = await connection.query<unknown[]>(`SHOW COLUMNS FROM ${table} LIKE '${column}'`);
      if (!existing.length) await connection.query(`ALTER TABLE ${table} ${changes}`);
    }
  } finally { await connection.query(`DO RELEASE_LOCK(${name})`); }
}
