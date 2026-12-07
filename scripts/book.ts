/**
 * Command-line access to loreDNA book files, for agents and scripts that edit the JSON directly.
 *
 *   npm run book -- list
 *   npm run book -- outline <book-id>
 *   npm run book -- checkout <book-id> [working-file]
 *   npm run book -- check <working-file>
 *   npm run book -- commit <working-file>
 *
 * Writes go through the same ProjectFiles service the app and MCP use: validation, the shared
 * per-book lock, a revision check against the checked-out version, a prior-version backup in
 * projects/.history/, an atomic replace, and a verifying reread.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { ProjectFiles, RevisionConflict } from '../server/projects';
import { parseProjectJson } from '../src/lib/storage';
import { validArticleHierarchy } from '../src/lib/bibleOrganization';
import { wordCount } from '../src/lib/continuity';
import type { Project } from '../src/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = process.env.LOREDNA_PROJECTS_DIR ? resolve(process.env.LOREDNA_PROJECTS_DIR) : join(root, 'projects');
const files = new ProjectFiles(directory);

type Base = { bookId: string; revision: string; checkedOutAt: string };
const baseFile = (working: string) => `${working}.base`;
const serialize = (project: Project) => `${JSON.stringify(project, null, 2)}\n`;

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** Specific reasons a working copy would be rejected, so they can be fixed. */
function problems(raw: string): { errors: string[]; warnings: string[]; project?: Project } {
  const errors: string[] = [];
  const warnings: string[] = [];
  let value: any;
  try { value = JSON.parse(raw); } catch (error) { return { errors: [`Not valid JSON: ${(error as Error).message}`], warnings }; }
  const str = (v: unknown) => typeof v === 'string';
  const strs = (v: unknown) => Array.isArray(v) && v.every(str);
  const facts = (v: unknown) => Array.isArray(v) && v.every(f => f && str(f.label) && str(f.value));
  if (value?.version !== 1) errors.push('"version" must be 1.');
  if (!str(value?.title) || !str(value?.subtitle)) errors.push('"title" and "subtitle" must be strings.');
  if (value?.coverColor !== undefined && !(str(value.coverColor) && /^#[0-9a-f]{6}$/i.test(value.coverColor))) errors.push('"coverColor" must be a #rrggbb color.');
  const scenes: any[] = Array.isArray(value?.scenes) ? value.scenes : [];
  if (!scenes.length) errors.push('"scenes" must be a non-empty array.');
  scenes.forEach((s, i) => {
    const where = `scenes[${i}]${str(s?.title) ? ` (“${s.title}”)` : ''}`;
    for (const key of ['id', 'title', 'subtitle', 'pov', 'location', 'storyTime', 'html']) if (!str(s?.[key])) errors.push(`${where}: "${key}" must be a string.`);
    if (str(s?.id) && !s.id.trim()) errors.push(`${where}: "id" must not be empty.`);
    if (!Number.isInteger(s?.chapter) || s.chapter < 1) errors.push(`${where}: "chapter" must be a positive integer.`);
    else if (s.chapter !== i + 1) warnings.push(`${where}: "chapter" is ${s.chapter} but it is in position ${i + 1}. Chapter numbers should follow array order.`);
    if (str(s?.html) && /<(script|style|iframe)\b/i.test(s.html)) errors.push(`${where}: html contains a <script>, <style> or <iframe> tag.`);
    if (str(s?.html) && (s.html.match(/<p\b/g)?.length ?? 0) !== (s.html.match(/<\/p>/g)?.length ?? 0)) warnings.push(`${where}: html has unbalanced <p> tags.`);
  });
  const duplicates = (items: any[], label: string) => {
    const seen = new Set<string>();
    for (const item of items) { if (seen.has(item?.id)) errors.push(`Duplicate ${label} id "${item.id}".`); seen.add(item?.id); }
  };
  duplicates(scenes, 'scene');
  const articles: any[] = Array.isArray(value?.articles) ? value.articles : (errors.push('"articles" must be an array.'), []);
  const articleIds = new Set(articles.map(a => a?.id));
  articles.forEach((a, i) => {
    const where = `articles[${i}]${str(a?.name) ? ` (“${a.name}”)` : ''}`;
    for (const key of ['id', 'name', 'kind', 'subtitle', 'summary', 'color']) if (!str(a?.[key])) errors.push(`${where}: "${key}" must be a string.`);
    for (const key of ['id', 'name', 'kind']) if (str(a?.[key]) && !a[key].trim()) errors.push(`${where}: "${key}" must not be empty.`);
    for (const key of ['aliases', 'body', 'relatedIds']) if (!strs(a?.[key])) errors.push(`${where}: "${key}" must be an array of strings.`);
    if (!facts(a?.facts)) errors.push(`${where}: "facts" must be an array of { "label": string, "value": string }.`);
    if (a?.status !== undefined && a.status !== 'draft' && a.status !== 'canon') errors.push(`${where}: "status" must be "draft" or "canon".`);
    if (a?.tags !== undefined && !(strs(a.tags) && a.tags.every((t: string) => t.trim()))) errors.push(`${where}: "tags" must be non-empty strings.`);
    if (a?.pinned !== undefined && typeof a.pinned !== 'boolean') errors.push(`${where}: "pinned" must be true or false.`);
    if (a?.parentId && !articleIds.has(a.parentId)) errors.push(`${where}: parentId "${a.parentId}" is not an article in this book.`);
    if (strs(a?.relatedIds)) for (const id of a.relatedIds) if (!articleIds.has(id)) warnings.push(`${where}: relatedIds has "${id}", which is not an article in this book.`);
  });
  duplicates(articles, 'article');
  if (!errors.length && !validArticleHierarchy(articles)) errors.push('Article parents form a cycle (a page is nested inside itself or one of its subpages).');
  if (value?.templates !== undefined) {
    if (!Array.isArray(value.templates)) errors.push('"templates" must be an array when present.');
    else duplicates(value.templates, 'template');
  }
  const project = parseProjectJson(raw);
  if (!project && !errors.length) errors.push('loreDNA rejected this project (check templates: each needs id, name, kind, description, subtitle, summary, body and facts).');
  return { errors, warnings, project: project ?? undefined };
}

/** Human-readable list of what changed between two versions of a book. */
function changes(before: Project, after: Project): string[] {
  const lines: string[] = [];
  if (before.title !== after.title) lines.push(`Title: “${before.title}” → “${after.title}”`);
  if (before.subtitle !== after.subtitle) lines.push(`Subtitle changed`);
  const oldScenes = new Map(before.scenes.map(s => [s.id, s]));
  const newIds = new Set(after.scenes.map(s => s.id));
  for (const scene of after.scenes) {
    const old = oldScenes.get(scene.id);
    if (!old) { lines.push(`+ Chapter ${scene.chapter} “${scene.title}” added (${wordCount(scene.html)} words)`); continue; }
    const fields = (['title', 'subtitle', 'pov', 'location', 'storyTime'] as const).filter(k => old[k] !== scene[k]);
    const delta = wordCount(scene.html) - wordCount(old.html);
    if (old.html !== scene.html) fields.push(`text (${delta >= 0 ? '+' : ''}${delta} words)` as never);
    if (old.chapter !== scene.chapter) fields.push(`moved from chapter ${old.chapter}` as never);
    if (fields.length) lines.push(`~ Chapter ${scene.chapter} “${scene.title}”: ${fields.join(', ')}`);
  }
  for (const scene of before.scenes) if (!newIds.has(scene.id)) lines.push(`- Chapter “${scene.title}” removed`);
  const oldArticles = new Map(before.articles.map(a => [a.id, a]));
  const newArticleIds = new Set(after.articles.map(a => a.id));
  for (const article of after.articles) {
    const old = oldArticles.get(article.id);
    if (!old) { lines.push(`+ Article “${article.name}” (${article.kind}, ${article.status ?? 'canon'}) added`); continue; }
    const keys = [...new Set([...Object.keys(old), ...Object.keys(article)])] as (keyof typeof article)[];
    const changed = keys.filter(k => JSON.stringify(old[k]) !== JSON.stringify(article[k]));
    if (changed.length) lines.push(`~ Article “${article.name}”: ${changed.join(', ')}`);
  }
  for (const article of before.articles) if (!newArticleIds.has(article.id)) lines.push(`- Article “${article.name}” removed`);
  if (JSON.stringify(before.templates) !== JSON.stringify(after.templates)) lines.push('~ Templates changed');
  return lines;
}

/** The app links article names on every save; do the same so the book is consistent immediately. */
async function linkArticles(project: Project): Promise<Project> {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  // The linker parses manuscript HTML with ProseMirror, which needs a DOM.
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, Node: dom.window.Node, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement, DocumentFragment: dom.window.DocumentFragment });
  if (!('navigator' in globalThis)) Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  const { linkProjectArticles } = await import('../src/lib/articleLinks');
  return linkProjectArticles(project);
}

async function readWorking(path: string): Promise<{ raw: string; base: Base }> {
  if (!existsSync(path)) fail(`No working copy at ${path}. Run checkout first.`);
  if (!existsSync(baseFile(path))) fail(`${baseFile(path)} is missing, so the starting revision is unknown. Check the book out again and reapply your edits.`);
  return { raw: await readFile(path, 'utf8'), base: JSON.parse(await readFile(baseFile(path), 'utf8')) as Base };
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'list') {
    const library = await files.list();
    for (const { id, project, revision } of library.projects) {
      const words = project.scenes.reduce((sum, s) => sum + wordCount(s.html), 0);
      console.log(`${id}\t“${project.title}”\t${project.scenes.length} chapters · ${words.toLocaleString()} words · ${project.articles.length} articles\trev ${revision.slice(0, 12)}`);
    }
    if (library.warning) console.log(`! ${library.warning}`);
    if (!library.projects.length) console.log(`No books in ${directory}.`);
  } else if (command === 'outline') {
    const [id] = args;
    if (!id) fail('Usage: outline <book-id>');
    const { project, revision } = await files.read(id);
    console.log(`“${project.title}” — ${project.subtitle}\nbook ${id} · revision ${revision}\n\nCHAPTERS`);
    for (const s of project.scenes) console.log(`  ${s.chapter}. [${s.id}] ${s.title}${s.pov ? ` · POV ${s.pov}` : ''}${s.storyTime ? ` · ${s.storyTime}` : ''} · ${wordCount(s.html)} words`);
    console.log('\nSTORY BIBLE');
    const byParent = new Map<string | null, Project['articles']>();
    for (const a of [...project.articles].sort((x, y) => x.name.localeCompare(y.name))) byParent.set(a.parentId ?? null, [...(byParent.get(a.parentId ?? null) ?? []), a]);
    const print = (parent: string | null, depth: number) => {
      for (const a of byParent.get(parent) ?? []) {
        console.log(`${'  '.repeat(depth + 1)}[${a.id}] ${a.name} · ${a.kind} · ${a.status ?? 'canon'}${a.aliases.length ? ` · aka ${a.aliases.join(', ')}` : ''}`);
        print(a.id, depth + 1);
      }
    };
    print(null, 0);
    if (project.templates?.length) console.log(`\nTEMPLATES\n${project.templates.map(t => `  ${t.name} (${t.kind}): ${t.facts.map(f => f.label).join(', ')}`).join('\n')}`);
  } else if (command === 'checkout') {
    const [id, out = join(directory, '.work', `${id}.json`)] = args;
    if (!id) fail('Usage: checkout <book-id> [working-file]');
    const path = resolve(out);
    if (existsSync(path) && !args.includes('--force')) fail(`${path} already exists. Commit or delete it first (or pass --force to discard it).`);
    const { project, revision } = await files.read(id);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, serialize(project), { mode: 0o600 });
    await writeFile(baseFile(path), JSON.stringify({ bookId: id, revision, checkedOutAt: new Date().toISOString() } satisfies Base), { mode: 0o600 });
    console.log(`✓ Checked out “${project.title}” at revision ${revision.slice(0, 12)}\n  Edit: ${path}`);
  } else if (command === 'check' || command === 'commit') {
    const path = resolve(args.find(a => !a.startsWith('--')) ?? fail(`Usage: ${command} <working-file>`));
    const { raw, base } = await readWorking(path);
    const { errors, warnings, project } = problems(raw);
    for (const w of warnings) console.log(`! ${w}`);
    if (errors.length || !project) fail(`The working copy is not a valid loreDNA book:\n  ${errors.join('\n  ')}`);
    const current = await files.read(base.bookId);
    const summary = changes(current.project, project);
    if (current.revision !== base.revision) {
      fail(`“${current.project.title}” was saved by the app or another tool after checkout (${base.revision.slice(0, 12)} → ${current.revision.slice(0, 12)}). Nothing was written.\n  Check the book out again (to a new file, or with --force) and reapply your edits to the latest version.`);
    }
    if (!summary.length) { console.log('No changes to save.'); process.exit(0); }
    console.log(`Changes to “${project.title}”:\n  ${summary.join('\n  ')}`);
    if (command === 'check') { console.log('✓ Valid. Run commit to save.'); process.exit(0); }
    const linked = args.includes('--no-link') ? project : await linkArticles(project);
    const revision = await files.save(base.bookId, linked, false, base.revision, true);
    const verified = await files.read(base.bookId);
    if (verified.revision !== revision) fail('The save could not be verified: the file changed again immediately. Run outline to inspect it.');
    await writeFile(path, serialize(linked), { mode: 0o600 });
    await writeFile(baseFile(path), JSON.stringify({ ...base, revision, checkedOutAt: new Date().toISOString() } satisfies Base), { mode: 0o600 });
    console.log(`✓ Saved and verified. Revision ${revision.slice(0, 12)}. Previous version backed up in ${join(directory, '.history')}.`);
    console.log('  In an open loreDNA tab, use Export your writing → Load latest saved book to see the changes.');
  } else {
    console.log('Usage: npm run book -- <list | outline <book-id> | checkout <book-id> [file] [--force] | check <file> | commit <file> [--no-link]>');
    process.exit(command ? 1 : 0);
  }
} catch (error) {
  if (error instanceof RevisionConflict) fail('The book changed while saving. Nothing was written. Check it out again and reapply your edits.');
  const code = (error as NodeJS.ErrnoException).code;
  fail(code === 'ENOENT' ? 'Book not found. Run list to see book ids.' : error instanceof Error ? error.message : String(error));
}

