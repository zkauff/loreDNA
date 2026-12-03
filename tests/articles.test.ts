import { describe, expect, it } from 'vitest';
import { seedProject } from '../src/data';
import { blankTemplate, createArticle, getTemplates, starterTemplates, templateFromArticle } from '../src/lib/articles';
import type { ArticleTemplate } from '../src/types';

function spellTemplate(): ArticleTemplate {
  return {
    ...blankTemplate(),
    name: 'Spell',
    kind: 'Spell',
    description: 'Reusable magic rules',
    subtitle: 'A practiced working',
    summary: 'Describe the spell’s effect.',
    body: ['Describe how the spell is performed.'],
    facts: [{ label: 'Cost', value: 'One memory' }],
  };
}

describe('article creation', () => {
  it('creates a generic draft with no inherited identity or starter content', () => {
    const first = createArticle('  A new idea  ');
    const second = createArticle('A new idea');
    expect(first).toMatchObject({
      name: 'A new idea', kind: 'Article', status: 'draft', aliases: [], relatedIds: [],
      subtitle: '', summary: '', body: [], facts: [],
    });
    expect(first.id).toBeTruthy();
    expect(second.id).not.toBe(first.id);
    expect(first.id).not.toBe(first.name);
  });

  it.each(['Spell', 'Relationship'])('supports an author-defined %s type', (kind) => {
    const template = { ...spellTemplate(), kind: ` ${kind} ` };
    const article = createArticle('An original article', template);
    expect(article.kind).toBe(kind);
    expect(article.subtitle).toBe(template.subtitle);
    expect(article.summary).toBe(template.summary);
    expect(article.body).toEqual(template.body);
    expect(article.facts).toEqual(template.facts);
    expect(article.id).not.toBe(template.id);
    expect(article.status).toBe('draft');
  });

  it('copies template content independently for each article', () => {
    const template = spellTemplate();
    const first = createArticle('First', template);
    const second = createArticle('Second', template);
    template.body[0] = 'Changed template body';
    template.facts[0].value = 'Changed template cost';
    first.body.push('Article-specific detail');
    first.facts[0].label = 'Article-specific label';
    expect(first.facts[0].value).toBe('One memory');
    expect(first.body[0]).toBe('Describe how the spell is performed.');
    expect(second.body).toEqual(['Describe how the spell is performed.']);
    expect(second.facts).toEqual([{ label: 'Cost', value: 'One memory' }]);
  });

  it('rejects empty article titles and template names or types', () => {
    expect(() => createArticle('  ')).toThrow('Article title is required');
    expect(() => createArticle('Name', { ...spellTemplate(), kind: '  ' })).toThrow('Article type is required');
    expect(() => createArticle('Name', { ...spellTemplate(), name: '  ' })).toThrow('Template name is required');
  });
});

describe('author templates', () => {
  it('starts a blank template with a fresh ID and editable fields', () => {
    const first = blankTemplate();
    expect(first).toMatchObject({ name: '', kind: 'Article', description: '', subtitle: '', summary: '', body: [], facts: [] });
    expect(first.id).toBeTruthy();
    expect(blankTemplate().id).not.toBe(first.id);
  });

  it('copies article content without identity, aliases, relationships, or canon status', () => {
    const article = { ...createArticle('Wind binding', spellTemplate()), status: 'canon' as const, aliases: ['Binding'], relatedIds: ['mara'] };
    const template = templateFromArticle(article);
    expect(template).toMatchObject({ name: 'Spell template', kind: 'Spell', subtitle: article.subtitle, summary: article.summary });
    expect(template.id).not.toBe(article.id);
    expect(templateFromArticle(article).id).not.toBe(template.id);
    expect(template.description).not.toContain(article.name);
    for (const field of ['aliases', 'relatedIds', 'status', 'color']) {
      expect(template).not.toHaveProperty(field);
    }
    template.body[0] = 'New starter';
    template.facts[0].value = 'A year';
    expect(article.body[0]).toBe('Describe how the spell is performed.');
    expect(article.facts[0].value).toBe('One memory');
    expect(() => templateFromArticle({ ...article, kind: ' ' })).toThrow('Article type is required');
  });

  it('offers independent starter templates for legacy projects and preserves an explicit empty list', () => {
    const legacy = structuredClone(seedProject);
    delete legacy.templates;
    const templates = getTemplates(legacy);
    expect(templates.map((template) => template.name)).toEqual(['Character', 'Location']);
    templates[0].facts[0].label = 'Changed';
    expect(getTemplates(legacy)).toEqual(starterTemplates);
    expect(legacy).not.toHaveProperty('templates');
    expect(getTemplates({ ...legacy, templates: [] })).toEqual([]);
  });

  it('returns independent copies of saved custom templates', () => {
    const saved = spellTemplate();
    const project = { ...seedProject, templates: [saved] };
    const templates = getTemplates(project);
    templates[0].body.push('Edited');
    templates[0].facts[0].value = 'Edited';
    expect(saved.body).toHaveLength(1);
    expect(saved.facts[0].value).toBe('One memory');
    expect(getTemplates(project)[0].kind).toBe('Spell');
  });
});
