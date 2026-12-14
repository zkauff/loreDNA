import { freeId, slug } from './ids';
import type { Article, ArticleTemplate, Project } from '../types';

/** Starter types are suggestions, not a fixed list of supported article kinds. */
export const starterTemplates: ArticleTemplate[] = [
  {
    id: 'template-character',
    name: 'Character',
    kind: 'Character',
    description: 'Start with a character’s role, motivation, and defining details.',
    subtitle: '',
    summary: '',
    body: [],
    facts: [
      { label: 'Role', value: '' },
      { label: 'Age', value: '' },
      { label: 'Goal', value: '' },
      { label: 'Appearance', value: '' },
    ],
  },
  {
    id: 'template-location',
    name: 'Location',
    kind: 'Location',
    description: 'Capture a setting’s geography, atmosphere, and story significance.',
    subtitle: '',
    summary: '',
    body: [],
    facts: [
      { label: 'Region', value: '' },
      { label: 'Atmosphere', value: '' },
      { label: 'Significance', value: '' },
    ],
  },
];

export function getTemplates(project: Project): ArticleTemplate[] {
  return structuredClone(project.templates ?? starterTemplates);
}

/** Where a template is offered: only in its own book, or in every book in the author's library. */
export type TemplateScope = 'book' | 'user';

const content = ({ name, kind, description, subtitle, summary, body, facts }: ArticleTemplate) =>
  JSON.stringify([name, kind, description, subtitle, summary, body, facts.map(({ label, value }) => [label, value])]);
export const sameTemplateName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Every book begins with its own starters. An unedited one only gets in the way of a same-named shared or replacement template. */
export function withoutReplacedStarters(templates: ArticleTemplate[], replacements: ArticleTemplate[]): ArticleTemplate[] {
  return templates.filter(template => !(starterTemplates.some(starter => content(starter) === content(template))
    && replacements.some(other => other.id !== template.id && sameTemplateName(other.name, template.name))));
}

/** The templates to offer in a book, grouped by scope. */
export function visibleTemplates(project: Project, userTemplates: ArticleTemplate[]): Record<TemplateScope, ArticleTemplate[]> {
  return { book: withoutReplacedStarters(getTemplates(project), userTemplates), user: userTemplates };
}

/** Replaces the template with the same ID, or adds it. */
export const putTemplate = (templates: ArticleTemplate[], saved: ArticleTemplate) =>
  templates.some(t => t.id === saved.id) ? templates.map(t => t.id === saved.id ? saved : t) : [...templates, saved];

/** An unsaved template starts unnamed so the author can choose its purpose. */
export function blankTemplate(): ArticleTemplate {
  return {
    id: crypto.randomUUID(),
    name: '',
    kind: 'Article',
    description: '',
    subtitle: '',
    summary: '',
    body: [],
    facts: [],
  };
}

function requiredText(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required.`);
  return trimmed;
}

/** The article that Storyforge appends its checkpoints to. */
export const SESSION_LOG_ID = 'storyforge-session-log';

/** The article's name, numbered when taken. Renaming an article keeps its ID, so links to it still work. */
export function newArticleId(project: Project, name: string): string {
  // An imported book can still point at an article it no longer has. Reusing that ID would
  // silently connect those old links to the new article.
  return freeId(slug(name, 'article'), id => id === SESSION_LOG_ID
    || project.articles.some(article => article.id === id || article.relatedIds.includes(id))
    || project.scenes.some(scene => scene.html.includes(`data-article-id="${id}"`)));
}

/** Templates are copied once; later template edits never rewrite an article. */
export function createArticle(project: Project, name: string, template?: ArticleTemplate): Article {
  const title = requiredText(name, 'Article title');
  const kind = requiredText(template?.kind ?? 'Article', 'Article type');
  if (template) requiredText(template.name, 'Template name');
  return {
    id: newArticleId(project, title),
    name: title,
    aliases: [],
    kind,
    subtitle: template?.subtitle ?? '',
    summary: template?.summary ?? '',
    body: [...(template?.body ?? [])],
    facts: (template?.facts ?? []).map((fact) => ({ ...fact })),
    relatedIds: [],
    color: '#7b8b72',
    status: 'draft',
  };
}

/** Identity, aliases, relationships, color, and canon status are never inherited. */
export function templateFromArticle(article: Article): ArticleTemplate {
  const kind = requiredText(article.kind, 'Article type');
  return {
    id: crypto.randomUUID(),
    name: `${kind} template`,
    kind,
    description: `Reusable starting point for ${kind.toLowerCase()} articles.`,
    subtitle: article.subtitle,
    summary: article.summary,
    body: [...article.body],
    facts: article.facts.map((fact) => ({ ...fact })),
  };
}
