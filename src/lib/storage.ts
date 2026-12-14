import type { Article, ArticleTemplate, Project, Scene } from '../types';
import { validArticleHierarchy } from './bibleOrganization';

// Retain the original key for compatibility with existing browser projects.
const STORAGE_KEY = 'storykeeper-project-v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function hasStrings(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === 'string');
}

function hasNonemptyStrings(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === 'string' && value[key].trim().length > 0);
}

function hasFacts(value: unknown): value is Article['facts'] {
  return Array.isArray(value)
    && value.every((fact) => isRecord(fact) && hasStrings(fact, ['label', 'value']));
}

function isScene(value: unknown): value is Scene {
  return isRecord(value)
    && hasStrings(value, ['id', 'title', 'subtitle', 'pov', 'location', 'storyTime', 'html'])
    && (value.id as string).trim().length > 0
    && typeof value.chapter === 'number'
    && Number.isInteger(value.chapter)
    && value.chapter > 0;
}

function isArticle(value: unknown): value is Article {
  return isRecord(value)
    && hasStrings(value, ['id', 'name', 'kind', 'subtitle', 'summary', 'color'])
    && hasNonemptyStrings(value, ['id', 'name', 'kind'])
    && (value.status === undefined || value.status === 'draft' || value.status === 'canon')
    && (value.parentId === undefined || value.parentId === null || (typeof value.parentId === 'string' && value.parentId.trim().length > 0))
    && (value.tags === undefined || (isStringArray(value.tags) && value.tags.every(tag => tag.trim().length > 0)))
    && (value.pinned === undefined || typeof value.pinned === 'boolean')
    && isStringArray(value.aliases)
    && isStringArray(value.body)
    && isStringArray(value.relatedIds)
    && hasFacts(value.facts);
}

function isTemplate(value: unknown): value is ArticleTemplate {
  return isRecord(value)
    && hasStrings(value, ['description', 'subtitle', 'summary'])
    && hasNonemptyStrings(value, ['id', 'name', 'kind'])
    && isStringArray(value.body)
    && hasFacts(value.facts);
}

function hasUniqueIds(items: { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

export function isTemplateList(value: unknown): value is ArticleTemplate[] {
  return Array.isArray(value) && value.every(isTemplate) && hasUniqueIds(value);
}

function isProject(value: unknown): value is Project {
  return isRecord(value)
    && value.version === 1
    && hasStrings(value, ['title', 'subtitle'])
    && (value.coverColor === undefined || (typeof value.coverColor === 'string' && /^#[0-9a-f]{6}$/i.test(value.coverColor)))
    && Array.isArray(value.scenes)
    && value.scenes.length > 0
    && value.scenes.every(isScene)
    && hasUniqueIds(value.scenes)
    && Array.isArray(value.articles)
    && value.articles.every(isArticle)
    && hasUniqueIds(value.articles)
    && validArticleHierarchy(value.articles)
    && (value.templates === undefined || isTemplateList(value.templates));
}

/** Imported backups use the same shape checks as saved browser projects. */
export function parseProjectJson(raw: string): Project | null {
  try {
    const project: unknown = JSON.parse(raw);
    return isProject(project) ? project : null;
  } catch {
    return null;
  }
}

/** Loading never writes: callers should avoid an initial autosave after a warning. */
export function loadProject(fallback: Project): { project: Project; warning?: string } {
  try {
    const stored = globalThis.localStorage.getItem(STORAGE_KEY);
    if (stored === null) return { project: structuredClone(fallback) };
    const project: unknown = JSON.parse(stored);
    if (!isProject(project)) {
      return {
        project: structuredClone(fallback),
        warning: 'The saved project has an unsupported or damaged format. The demo is open; the saved data has been left untouched.',
      };
    }
    return { project };
  } catch {
    return {
      project: structuredClone(fallback),
      warning: 'The saved project could not be read. The demo is open; any existing saved data has been left untouched. Export a backup to keep your work.',
    };
  }
}

export function saveProject(project: Project): boolean {
  try {
    if (!isProject(project)) return false;
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

export function clearProject(): boolean {
  try {
    globalThis.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function decodeEntity(entity: string, code: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…',
  };
  if (!code.startsWith('#')) return named[code] ?? entity;
  const numeric = code.startsWith('#x') || code.startsWith('#X')
    ? Number.parseInt(code.slice(2), 16)
    : Number.parseInt(code.slice(1), 10);
  return Number.isFinite(numeric) && numeric > 0 && numeric <= 0x10ffff
    && !(numeric >= 0xd800 && numeric <= 0xdfff)
    ? String.fromCodePoint(numeric)
    : entity;
}

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity);
}

export function manuscriptHtmlAsText(html: string): string {
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<\/li\s*>/gi, '\n')
    .replace(/<\/(?:p|div|h[1-6]|blockquote|ul|ol|tr)\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function manuscriptAsText(project: Project): string {
  const heading = [project.title, project.subtitle].filter(Boolean).join('\n');
  const scenes = project.scenes.map((scene) =>
    `Chapter ${scene.chapter} — ${scene.title}\n\n${manuscriptHtmlAsText(scene.html)}`,
  );
  return `${[heading, ...scenes].join('\n\n\n')}\n`;
}

function filename(project: Project): string {
  return project.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'loreDNA';
}

function download(contents: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // A short delay lets the browser start the download before the URL is released.
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadProject(project: Project): void {
  download(`${JSON.stringify(project, null, 2)}\n`, `${filename(project)}-backup.json`, 'application/json;charset=utf-8');
}

export function downloadManuscript(project: Project): void {
  download(manuscriptAsText(project), `${filename(project)}-manuscript.txt`, 'text/plain;charset=utf-8');
}
