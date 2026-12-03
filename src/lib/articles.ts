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

/** Templates are copied once; later template edits never rewrite an article. */
export function createArticle(name: string, template?: ArticleTemplate): Article {
  const title = requiredText(name, 'Article title');
  const kind = requiredText(template?.kind ?? 'Article', 'Article type');
  if (template) requiredText(template.name, 'Template name');
  return {
    id: crypto.randomUUID(),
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
