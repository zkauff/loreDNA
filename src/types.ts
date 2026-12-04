import type { ContinuityCategory } from './lib/ai';

/** Authors can define their own article types, such as Spell or Relationship. */
export type ArticleKind = string;

export interface Article {
  id: string;
  name: string;
  aliases: string[];
  kind: ArticleKind;
  subtitle: string;
  summary: string;
  body: string[];
  facts: { label: string; value: string }[];
  relatedIds: string[];
  color: string;
  /** Older projects without a status are treated as canon. */
  status?: 'draft' | 'canon';
  /** Organization is independent of story relationships and canon. */
  parentId?: string | null;
  tags?: string[];
  pinned?: boolean;
}

/** Reusable starter content, deliberately separate from article identity and canon. */
export interface ArticleTemplate {
  id: string;
  name: string;
  kind: ArticleKind;
  description: string;
  subtitle: string;
  summary: string;
  body: string[];
  facts: { label: string; value: string }[];
}

export interface Scene {
  id: string;
  chapter: number;
  title: string;
  subtitle: string;
  pov: string;
  location: string;
  storyTime: string;
  html: string;
}

export interface Project {
  version: 1;
  title: string;
  subtitle: string;
  /** Optional hex color for the book cover; older books use a stable default. */
  coverColor?: string;
  scenes: Scene[];
  articles: Article[];
  /** Missing means use starter templates; an empty array means none. */
  templates?: ArticleTemplate[];
}

export interface Evidence {
  sceneId?: string;
  articleId?: string;
  label: string;
  quote: string;
}

export interface Finding {
  id: string;
  title: string;
  category: ContinuityCategory;
  severity: 'conflict' | 'question';
  description: string;
  evidence: Evidence[];
  suggestion: string;
  /** Local rule checks or the optional AI review. Older saved findings have none. */
  source?: 'rules' | 'ai';
}

export interface Review {
  fingerprint: string;
  checkedAt: string;
  sceneIds: string[];
  findings: Finding[];
  dismissedIds: string[];
  /** Present when the AI review was requested for this check. */
  ai?: { model: string; requests: number; completed: number; error?: string };
}
