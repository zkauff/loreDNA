import { CONTINUITY_LIMITS, type AiFinding, type ContinuityCanon, type ContinuityChapter, type ContinuityRequest } from './ai';
import { plainText, sceneReferencesArticle } from './continuity';
import type { Article, Evidence, Finding, Project } from '../types';

const RULE_KIND = /\b(?:rule|magic|law|system|power|curse|religion|custom|technology)\b/i;

function canonEntry(article: Article): ContinuityCanon {
  return {
    id: article.id, name: article.name.slice(0, 160), kind: article.kind.slice(0, 80),
    aliases: article.aliases.slice(0, 20).map(alias => alias.slice(0, 160)),
    summary: article.summary.slice(0, 1500),
    facts: article.facts.slice(0, 40).map(fact => ({ label: fact.label.slice(0, 120), value: fact.value.slice(0, 1000) })),
  };
}

/**
 * Split the review into requests that fit the server's limits. Each request carries the
 * chapters to review ("focus"), as much of the preceding text as fits for context, and
 * the canon articles those chapters mention (plus world rules, which apply everywhere).
 */
export function continuityBatches(project: Project, sceneIds: string[], limits = CONTINUITY_LIMITS): ContinuityRequest[] {
  const wanted = new Set(sceneIds);
  const chapters = project.scenes.map(scene => ({ scene, text: plainText(scene.html).slice(0, limits.chapterText) }));
  const toChapter = ({ scene, text }: typeof chapters[number], focus: boolean, clip?: number): ContinuityChapter => ({
    id: scene.id, number: scene.chapter, title: scene.title.slice(0, 300), pov: scene.pov.slice(0, 300),
    location: scene.location.slice(0, 300), storyTime: scene.storyTime.slice(0, 300),
    // Context chapters may be cut from the front so the most recent prose survives.
    text: clip === undefined ? text : text.slice(text.length - clip), focus,
  });
  // Leave room for earlier chapters as context.
  const focusBudget = Math.floor(limits.totalText * 0.75);
  const groups: number[][] = [];
  let group: number[] = [];
  let size = 0;
  chapters.forEach((chapter, index) => {
    if (!wanted.has(chapter.scene.id)) return;
    const contiguous = !group.length || group[group.length - 1] === index - 1;
    if (group.length && (!contiguous || size + chapter.text.length > focusBudget || group.length >= limits.chapters - 1)) { groups.push(group); group = []; size = 0; }
    group.push(index); size += chapter.text.length;
  });
  if (group.length) groups.push(group);

  const canonArticles = project.articles.filter(article => article.status !== 'draft');
  return groups.map(indices => {
    const focus = indices.map(index => toChapter(chapters[index], true));
    let budget = limits.totalText - focus.reduce((total, chapter) => total + chapter.text.length, 0);
    const context: ContinuityChapter[] = [];
    for (let index = indices[0] - 1; index >= 0 && budget >= 2000 && focus.length + context.length < limits.chapters; index--) {
      const clip = Math.min(chapters[index].text.length, budget);
      context.unshift(toChapter(chapters[index], false, clip));
      budget -= clip;
    }
    const included = [...context, ...focus];
    const scenes = included.map(chapter => project.scenes.find(scene => scene.id === chapter.id)!);
    const relevant = canonArticles
      .map(article => ({ article, mentions: scenes.filter(scene => sceneReferencesArticle(scene, article)).length, rule: RULE_KIND.test(article.kind) }))
      .filter(entry => entry.mentions || entry.rule)
      .sort((a, b) => Number(b.rule) - Number(a.rule) || b.mentions - a.mentions);
    const canon: ContinuityCanon[] = [];
    let canonSize = 2;
    for (const { article } of relevant) {
      if (canon.length >= limits.canon) break;
      const entry = canonEntry(article);
      const length = JSON.stringify(entry).length + 1;
      if (canonSize + length > limits.canonText) continue;
      canon.push(entry); canonSize += length;
    }
    return { chapters: included, canon };
  });
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return (result >>> 0).toString(36);
}

const overlaps = (a: string, b: string) => a.includes(b) || b.includes(a);

/** Label AI findings for the review panel and drop any that repeat a local finding's passage. */
export function toReviewFindings(project: Project, results: AiFinding[], existing: Finding[]): Finding[] {
  const taken = existing.flatMap(finding => finding.evidence.filter(evidence => evidence.sceneId).map(evidence => evidence.quote));
  const findings: Finding[] = [];
  for (const result of results) {
    const evidence = result.evidence.flatMap((entry): Evidence[] => {
      const scene = entry.sceneId ? project.scenes.find(candidate => candidate.id === entry.sceneId) : undefined;
      const article = entry.articleId ? project.articles.find(candidate => candidate.id === entry.articleId) : undefined;
      if (scene) return [{ sceneId: scene.id, label: `Chapter ${scene.chapter} · ${scene.title}`, quote: entry.quote }];
      if (article) return [{ articleId: article.id, label: article.name, quote: entry.quote }];
      return [];
    });
    const quotes = evidence.filter(entry => entry.sceneId).map(entry => entry.quote);
    if (!quotes.length || quotes.some(quote => taken.some(other => overlaps(quote, other)))) continue;
    const id = `ai-${hash(`${result.title}\n${quotes.join('\n')}`)}`;
    if (findings.some(finding => finding.id === id)) continue;
    taken.push(...quotes);
    findings.push({ id, title: result.title, category: result.category, severity: result.severity, description: result.description,
      suggestion: result.suggestion, evidence, source: 'ai' });
  }
  return findings;
}
