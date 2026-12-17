import type { Connection } from 'mariadb';
import type { ArticleTemplate, Project } from '../src/types';

type Row = Record<string, unknown>;
type Kind = 'plain' | 'flag' | 'json';
interface Table { name: string; columns: [key: string, column: string, kind?: Kind][] }

const BOOKS: Table = { name: 'books', columns: [
  ['version', 'format_version'], ['title', 'title'], ['subtitle', 'subtitle'], ['coverColor', 'cover_color'],
] };
const CHILDREN = {
  scenes: { name: 'scenes', columns: [
    ['id', 'id'], ['chapter', 'chapter'], ['title', 'title'], ['subtitle', 'subtitle'], ['pov', 'pov'],
    ['location', 'location'], ['storyTime', 'story_time'], ['html', 'html'],
  ] },
  articles: { name: 'articles', columns: [
    ['id', 'id'], ['name', 'name'], ['aliases', 'aliases', 'json'], ['kind', 'kind'], ['subtitle', 'subtitle'],
    ['summary', 'summary'], ['body', 'body', 'json'], ['facts', 'facts', 'json'], ['relatedIds', 'related_ids', 'json'],
    ['color', 'color'], ['status', 'status'], ['parentId', 'parent_id'], ['tags', 'tags', 'json'], ['pinned', 'pinned', 'flag'],
  ] },
  templates: { name: 'article_templates', columns: [
    ['id', 'id'], ['name', 'name'], ['kind', 'kind'], ['description', 'description'], ['subtitle', 'subtitle'],
    ['summary', 'summary'], ['body', 'body', 'json'], ['facts', 'facts', 'json'],
  ] },
} satisfies Record<string, Table>;
const USER_TEMPLATES: Table = { name: 'user_templates', columns: CHILDREN.templates.columns };

/** Column values followed by `extra`: unknown fields, and explicit nulls (NULL means absent). */
function encode(table: Table, item: object): unknown[] {
  const fields = item as Row;
  const known = new Set(table.columns.map(([key]) => key));
  const extra = Object.entries(fields).filter(([key, value]) => value !== undefined && (value === null || !known.has(key)));
  return [
    ...table.columns.map(([key, , kind]) => fields[key] == null ? null : kind === 'json' ? JSON.stringify(fields[key]) : fields[key]),
    extra.length ? JSON.stringify(Object.fromEntries(extra)) : null,
  ];
}

function decode(table: Table, row: Row): Row {
  const fields = table.columns.filter(([, column]) => row[column] !== null).map(([key, column, kind]) => [
    key, kind === 'json' ? JSON.parse(row[column] as string) : kind === 'flag' ? Boolean(row[column]) : row[column],
  ]);
  return { ...(row.extra === null ? {} : JSON.parse(row.extra as string)), ...Object.fromEntries(fields) };
}

function assemble(book: Row, usesStarterTemplates: boolean, children: Record<keyof typeof CHILDREN, Row[]>): Project {
  const { templates, ...rest } = children;
  return { ...book, ...rest, ...(usesStarterTemplates ? {} : { templates }) } as unknown as Project;
}

/** UTF-8 cannot store half of a surrogate pair, which a pasted or truncated string can contain. */
const storable = <T>(value: T): T => JSON.parse(JSON.stringify(value), (_key, item) =>
  typeof item === 'string' ? item.replace(/\p{Surrogate}/gu, '\uFFFD') : item);

function through(table: Table, item: object): Row {
  const values = encode(table, item);
  return decode(table, Object.fromEntries([...table.columns.map(([, column]) => column), 'extra'].map((column, index) => [column, values[index]])));
}

/** The templates exactly as they will be read back. */
export const normalizeTemplates = (templates: ArticleTemplate[]) =>
  storable(templates).map(item => through(USER_TEMPLATES, item)) as unknown as ArticleTemplate[];

/** The project exactly as it will be read back, so saved and reread revisions agree. */
export function normalizeProject(project: Project): Project {
  const clean = storable(project);
  const { scenes, articles, templates, ...book } = clean;
  return assemble(through(BOOKS, book), templates === undefined, {
    scenes: scenes.map(item => through(CHILDREN.scenes, item)),
    articles: articles.map(item => through(CHILDREN.articles, item)),
    templates: (templates ?? []).map(item => through(CHILDREN.templates, item)),
  });
}

/** Call inside a transaction so all four tables come from one snapshot. `null` marks undecodable rows. */
export async function readRows(connection: Connection, userId: string, id?: string): Promise<{ id: string; project: Project | null }[]> {
  const wanted = `user_id = ? ${id === undefined ? '' : 'AND id = ?'}`;
  const values = id === undefined ? [userId] : [userId, id];
  const books = await connection.execute<Row[]>(`SELECT * FROM books WHERE ${wanted} ORDER BY id`, values);
  const grouped = {} as Record<keyof typeof CHILDREN, Map<string, Row[]>>;
  for (const [key, table] of Object.entries(CHILDREN)) {
    const rows = await connection.execute<Row[]>(`SELECT * FROM ${table.name} WHERE book_id IN (SELECT id FROM books WHERE ${wanted}) ORDER BY book_id, position`, values);
    const byBook = new Map<string, Row[]>();
    for (const row of rows) {
      const list = byBook.get(row.book_id as string);
      if (list) list.push(row); else byBook.set(row.book_id as string, [row]);
    }
    grouped[key as keyof typeof CHILDREN] = byBook;
  }
  return books.map(book => {
    const bookId = book.id as string;
    const children = (key: keyof typeof CHILDREN) => (grouped[key].get(bookId) ?? []).map(row => decode(CHILDREN[key], row));
    try {
      return { id: bookId, project: assemble(decode(BOOKS, book), Boolean(book.uses_starter_templates), {
        scenes: children('scenes'), articles: children('articles'), templates: children('templates'),
      }) };
    } catch { return { id: bookId, project: null }; }
  });
}

/** Deletes, adds and updates rows so the table matches `after`, leaving unchanged rows alone. */
async function syncRows(connection: Connection, table: Table, owner: 'book_id' | 'user_id', ownerId: string, before: { id: string }[], after: { id: string }[]) {
  const encodeAll = (items: { id: string }[]) => new Map(items.map((item, position) => [item.id, [position, ...encode(table, item)]]));
  const old = encodeAll(before);
  const next = encodeAll(after);
  for (const id of old.keys()) {
    if (!next.has(id)) await connection.execute(`DELETE FROM ${table.name} WHERE ${owner} = ? AND id = ?`, [ownerId, id]);
  }
  const columns = ['position', ...table.columns.map(([, column]) => column), 'extra'];
  const upsert = `INSERT INTO ${table.name} (${owner}, ${columns.join(', ')}) VALUES (?${', ?'.repeat(columns.length)})
    ON DUPLICATE KEY UPDATE ${columns.map(column => `${column} = VALUES(${column})`).join(', ')}`;
  for (const [id, values] of next) {
    if (JSON.stringify(old.get(id)) !== JSON.stringify(values)) await connection.execute(upsert, [ownerId, ...values]);
  }
}

/** `null` means a row could not be decoded. Pass `lock` when the same transaction will write. */
export async function readTemplateRows(connection: Connection, userId: string, lock = false): Promise<ArticleTemplate[] | null> {
  const rows = await connection.execute<Row[]>(`SELECT * FROM user_templates WHERE user_id = ? ORDER BY position, id ${lock ? 'FOR UPDATE' : ''}`, [userId]);
  try { return rows.map(row => decode(USER_TEMPLATES, row)) as unknown as ArticleTemplate[]; } catch { return null; }
}

export const writeTemplateRows = (connection: Connection, userId: string, templates: ArticleTemplate[], previous: ArticleTemplate[]) =>
  syncRows(connection, USER_TEMPLATES, 'user_id', userId, previous, templates);

/** Creates the book for its owner, or updates only the rows that differ from `previous`. Check ownership first when updating. */
export async function writeRows(connection: Connection, userId: string, id: string, project: Project, previous?: Project) {
  const { scenes: _scenes, articles: _articles, templates, ...book } = project;
  const bookColumns = [...BOOKS.columns.map(([, column]) => column), 'extra', 'uses_starter_templates'];
  const bookValues = [...encode(BOOKS, book), templates === undefined];
  if (previous) {
    await connection.execute(`UPDATE books SET ${bookColumns.map(column => `${column} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...bookValues, id]);
  } else {
    await connection.execute(`INSERT INTO books (id, user_id, ${bookColumns.join(', ')}) VALUES (?, ?${', ?'.repeat(bookColumns.length)})`, [id, userId, ...bookValues]);
  }
  for (const [key, table] of Object.entries(CHILDREN) as [keyof typeof CHILDREN, Table][]) {
    await syncRows(connection, table, 'book_id', id, previous?.[key] ?? [], project[key] ?? []);
  }
}
