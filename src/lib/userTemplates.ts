import { isTemplateList } from './storage';
import type { ArticleTemplate } from '../types';

/** Templates for every book, with the revision the next save must be based on. */
export interface UserTemplates { templates: ArticleTemplate[]; revision: string }

export async function loadUserTemplates(): Promise<UserTemplates> {
  const response = await fetch('/api/templates', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  const body = await response.json().catch(() => null);
  if (!response.ok || !isTemplateList(body?.templates) || typeof body.revision !== 'string') {
    throw new Error(body?.error || 'The templates for all your books could not be opened.');
  }
  return { templates: body.templates, revision: body.revision };
}

export async function saveUserTemplates(templates: ArticleTemplate[], baseRevision: string): Promise<UserTemplates> {
  const response = await fetch('/api/templates', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': baseRevision }, body: JSON.stringify(templates), signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || typeof body?.revision !== 'string') throw new Error(body?.error || 'The template could not be saved. Please try again.');
  return { templates, revision: body.revision };
}
