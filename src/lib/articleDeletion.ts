import type { Project } from '../types';
import { sceneReferencesArticle } from './continuity';

export interface ArticleDeletionImpact {
  /** Direct subpages, which move up to the deleted page's parent. */
  subpages: number;
  /** Other articles that list this one as a connection. */
  connections: number;
  /** Chapters that mention or link to the article. */
  chapters: number;
}

export function articleDeletionImpact(project: Project, id: string): ArticleDeletionImpact {
  const article = project.articles.find(a => a.id === id);
  if (!article) return { subpages: 0, connections: 0, chapters: 0 };
  return {
    subpages: project.articles.filter(a => a.parentId === id).length,
    connections: project.articles.filter(a => a.id !== id && a.relatedIds.includes(id)).length,
    chapters: project.scenes.filter(scene => sceneReferencesArticle(scene, article)).length,
  };
}

/** Keeps the words, removes only the link markup pointing at the deleted article. */
export function unlinkArticleInHtml(html: string, id: string): string {
  if (!html.includes('data-article-id')) return html;
  const container = document.createElement('div');
  container.innerHTML = html;
  const anchors = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[data-article-id]'))
    .filter(anchor => anchor.getAttribute('data-article-id') === id);
  if (!anchors.length) return html;
  for (const anchor of anchors) anchor.replaceWith(...Array.from(anchor.childNodes));
  return container.innerHTML;
}

/**
 * Removes one article without disturbing the rest of the book: subpages move up a level,
 * connections to it are dropped, and manuscript links become plain text. Prose is unchanged.
 */
export function deleteArticle(project: Project, id: string): Project {
  const article = project.articles.find(a => a.id === id);
  if (!article) throw new Error('That article is no longer in this book.');
  const parentId = article.parentId ?? null;
  const articles = project.articles
    .filter(a => a.id !== id)
    .map(a => {
      const reparent = a.parentId === id;
      const related = a.relatedIds.includes(id);
      if (!reparent && !related) return a;
      return { ...a, ...(reparent ? { parentId } : {}), ...(related ? { relatedIds: a.relatedIds.filter(r => r !== id) } : {}) };
    });
  const scenes = project.scenes.map(scene => {
    const html = unlinkArticleInHtml(scene.html, id);
    return html === scene.html ? scene : { ...scene, html };
  });
  return { ...project, articles, scenes };
}
