import type { Article } from '../types';

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.map(tag => tag.trim().replace(/^#+/, '').trim()).filter(tag => {
    const key = tag.toLocaleLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Ancestors first, including the page itself. Safe even for unsaved malformed input. */
export function articlePath(articles: Article[], id: string): Article[] {
  const byId = new Map(articles.map(article => [article.id, article]));
  const path: Article[] = [];
  const seen = new Set<string>();
  let article = byId.get(id);
  while (article && !seen.has(article.id)) {
    path.push(article);
    seen.add(article.id);
    article = article.parentId ? byId.get(article.parentId) : undefined;
  }
  return path.reverse();
}

export function descendants(articles: Article[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const article of articles) {
    if (article.parentId) children.set(article.parentId, [...(children.get(article.parentId) ?? []), article.id]);
  }
  const found = new Set<string>();
  const pending = [...(children.get(id) ?? [])];
  while (pending.length) {
    const child = pending.pop()!;
    if (found.has(child)) continue;
    found.add(child);
    pending.push(...(children.get(child) ?? []));
  }
  return found;
}

/** Reject missing parents and cycles at every persistence boundary. Legacy flat books remain valid. */
export function validArticleHierarchy(articles: Article[]): boolean {
  const byId = new Map(articles.map(article => [article.id, article]));
  const complete = new Set<string>();
  for (const article of articles) {
    const path = new Set<string>();
    let id: string | null | undefined = article.id;
    while (id && !complete.has(id)) {
      if (path.has(id) || !byId.has(id)) return false;
      path.add(id);
      id = byId.get(id)!.parentId;
    }
    path.forEach(value => complete.add(value));
  }
  return true;
}

export function moveArticle(articles: Article[], id: string, parentId: string | null): Article[] {
  if (!articles.some(article => article.id === id)) throw new Error('That article is no longer in this book.');
  if (parentId && !articles.some(article => article.id === parentId)) throw new Error('Choose a parent page in this book.');
  if (id === parentId || (parentId && descendants(articles, id).has(parentId))) {
    throw new Error('A page cannot be moved inside itself or one of its subpages.');
  }
  return articles.map(article => article.id === id ? { ...article, parentId } : article);
}

export function articleMatches(article: Article, query: string, status = 'all'): boolean {
  if (status !== 'all' && (article.status ?? 'canon') !== status) return false;
  const q = query.trim().toLocaleLowerCase();
  if (q.startsWith('#')) return (article.tags ?? []).some(tag => tag.toLocaleLowerCase().includes(q.slice(1)));
  return !q || [article.name, article.kind, ...article.aliases, ...(article.tags ?? []), article.subtitle,
    article.summary, ...article.body, ...article.facts.map(fact => `${fact.label} ${fact.value}`)]
    .join('\n').toLocaleLowerCase().includes(q);
}

/** Keep ancestors in filtered trees so matching pages never lose their context. */
export function visibleArticleIds(articles: Article[], query: string, status = 'all'): Set<string> {
  const visible = new Set<string>();
  for (const article of articles) {
    if (articleMatches(article, query, status)) articlePath(articles, article.id).forEach(item => visible.add(item.id));
  }
  return visible;
}

export function sortedArticles(articles: Article[]): Article[] {
  return [...articles].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || a.id.localeCompare(b.id));
}
