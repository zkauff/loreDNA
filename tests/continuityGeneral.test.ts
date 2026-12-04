import { describe, expect, it } from 'vitest';
import { analyzeContinuity, plainText, sentences } from '../src/lib/continuity';
import { continuityBatches, toReviewFindings } from '../src/lib/aiContinuity';
import { locateQuote } from '../src/lib/quotes';
import type { Article, Project, Scene } from '../src/types';

const article = (id: string, name: string, kind: string, facts: [string, string][], extra: Partial<Article> = {}): Article => ({
  id, name, kind, aliases: [], subtitle: '', summary: '', body: [], relatedIds: [], color: '#777',
  facts: facts.map(([label, value]) => ({ label, value })), status: 'canon', ...extra,
});
const scene = (chapter: number, ...paragraphs: string[]): Scene => ({
  id: `c${chapter}`, chapter, title: `Chapter ${chapter}`, subtitle: '', pov: '', location: '', storyTime: '',
  html: paragraphs.map(text => `<p>${text}</p>`).join(''),
});
const book = (articles: Article[], scenes: Scene[]): Project => ({ version: 1, title: 'Test', subtitle: '', articles, scenes });

describe('continuity checks on an original book', () => {
  it('compares eye and hair color with canon facts, including facts written as descriptions', () => {
    const project = book([
      article('elena', 'Elena Sorrel', 'Character', [['Eye color', 'Hazel']], { aliases: ['Elena'] }),
      article('tomas', 'Tomas', 'Character', [['Appearance', 'Tall, with red hair and a scar']]),
    ], [
      scene(1, 'Elena’s hazel eyes narrowed.', 'Tomas’s long, auburn hair was tied back.'),
      scene(2, 'Elena had bright green eyes that missed nothing.', 'Tomas’s black hair dripped with rain.'),
    ]);
    const findings = analyzeContinuity(project);
    expect(findings.map(finding => finding.id)).toEqual(['eyes-elena-c2', 'hair-tomas-c2']);
    expect(findings.every(finding => finding.severity === 'conflict' && finding.category === 'Fact conflict')).toBe(true);
    expect(findings[0].evidence[0].quote).toBe('Elena had bright green eyes that missed nothing.');
    expect(findings[1].evidence[1]).toMatchObject({ articleId: 'tomas', quote: 'Tall, with red hair and a scar' });
  });

  it('flags a description that drifts from the first one when the bible has no fact, even for drafts', () => {
    const project = book([article('wren', 'Wren', 'Character', [], { status: 'draft' })], [
      scene(1, 'Wren’s blue eyes caught the lamplight.'),
      scene(2, 'Nothing about her had changed.'),
      scene(3, 'Wren’s brown eyes were wet.'),
    ]);
    const [finding] = analyzeContinuity(project);
    expect(finding).toMatchObject({ id: 'eyes-wren-c3', severity: 'question', category: 'Character' });
    expect(finding.description).toContain('Chapter 1');
    expect(analyzeContinuity(project, ['c1', 'c2'])).toEqual([]);
  });

  it('does not confuse a different character’s description or a synonym', () => {
    const project = book([article('ash', 'Ash', 'Character', [['Hair', 'Silver']])], [
      scene(1, 'Ash’s white hair was cropped short.', 'Ashley’s black hair fell loose.'),
    ]);
    expect(analyzeContinuity(project)).toEqual([]);
  });

  it('tracks any object article through loss, use, and recovery', () => {
    const blade = article('sunblade', 'the Sunblade', 'Weapon', [], { aliases: ['Sunblade'] });
    const project = book([blade], [
      scene(1, 'Kael threw the Sunblade into the chasm.'),
      scene(2, 'At dawn Kael drew the Sunblade and charged.'),
      scene(3, 'Kael recovered the Sunblade from the ash.'),
      scene(4, 'He struck the gate with the Sunblade.'),
    ]);
    const findings = analyzeContinuity(project);
    expect(findings.map(finding => finding.id)).toEqual(['sunblade-possession-c2']);
    expect(findings[0].evidence.map(evidence => evidence.sceneId)).toEqual(['c1', 'c2']);
  });

  it('ignores ordinary handling of an object that was never lost', () => {
    const project = book([article('map', 'Star map', 'Item', [])], [
      scene(1, 'She dropped the star map on the table.'),
      scene(2, 'She used the star map to find north.'),
    ]);
    expect(analyzeContinuity(project)).toEqual([]);
  });

  it('checks “cannot” rules from any canon article, and respects negation', () => {
    const project = book([article('veil', 'Veilcraft', 'Magic system', [['Limit', 'Veilcraft cannot heal mortal wounds.']])], [
      scene(1, 'Veilcraft could not heal mortal wounds, and everyone knew it.'),
      scene(2, 'The veilcraft healed his mortal wound in seconds.'),
    ]);
    const findings = analyzeContinuity(project);
    expect(findings.map(finding => [finding.id, finding.category])).toEqual([['rule-veil-Limit-c2', 'World rule']]);
    project.articles[0].status = 'draft';
    expect(analyzeContinuity(project)).toEqual([]);
  });

  it('flags a dead character who speaks after their death, but not memories of them', () => {
    const father = article('aldric', 'Aldric', 'Character', [['Status', 'Dead']]);
    const project = book([father], [
      scene(1, 'Aldric said the tide would turn.', 'Aldric died before the bells rang.'),
      scene(2, 'She remembered how Aldric laughed at storms.'),
      scene(3, 'Aldric nodded from the doorway.'),
    ]);
    const findings = analyzeContinuity(project);
    expect(findings.map(finding => finding.id)).toEqual(['death-aldric-c3']);
    expect(findings[0].evidence[1]).toMatchObject({ sceneId: 'c1', quote: 'Aldric died before the bells rang.' });
  });

  it('uses a death chapter from the fact, and skips uncertain fates', () => {
    const scenes = [scene(1, 'Mira smiled at him.'), scene(2, 'Rain.'), scene(3, '“Go,” said Mira.')];
    expect(analyzeContinuity(book([article('mira', 'Mira', 'Character', [['Fate', 'Killed in chapter 2']])], scenes)).map(f => f.id)).toEqual(['death-mira-c3']);
    expect(analyzeContinuity(book([article('mira', 'Mira', 'Character', [['Fate', 'Presumed dead']])], scenes))).toEqual([]);
  });

  it('quotes whole sentences that exist verbatim in the manuscript', () => {
    const text = plainText('<p>“Wait,” she said. Dr. Vale left!</p><p>Then nothing…</p>');
    for (const sentence of sentences(text)) expect(text).toContain(sentence);
  });
});

describe('AI review preparation', () => {
  const longScene = (chapter: number, words: number) => scene(chapter, Array(words).fill('word').join(' ') + '.');
  const limits = { chapters: 60, chapterText: 150_000, totalText: 20_000, canon: 300, canonText: 60_000, findings: 30, quote: 600, body: 1_000_000 };

  it('splits long books into bounded requests with earlier chapters as read-only context', () => {
    const project = book([
      article('rule', 'Old Law', 'World rule', [['Law', 'No one crosses at night.']]),
      article('kai', 'Kai', 'Character', [['Eyes', 'Blue']]),
      article('draft', 'Draft Person', 'Character', [], { status: 'draft' }),
    ], [longScene(1, 1500), longScene(2, 1500), longScene(3, 1500), longScene(4, 1500)]);
    project.scenes[3].html += '<p>Kai waited.</p>';
    const batches = continuityBatches(project, project.scenes.map(s => s.id), limits);
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) {
      expect(batch.chapters.reduce((total, chapter) => total + chapter.text.length, 0)).toBeLessThanOrEqual(limits.totalText);
      expect(batch.canon.map(entry => entry.id)).not.toContain('draft');
      expect(batch.canon.map(entry => entry.id)).toContain('rule');
    }
    expect(batches.flatMap(batch => batch.chapters.filter(chapter => chapter.focus).map(chapter => chapter.id))).toEqual(['c1', 'c2', 'c3', 'c4']);
    const last = batches.at(-1)!;
    expect(last.chapters[0].focus).toBe(false);
    expect(last.canon.map(entry => entry.id)).toContain('kai');
  });

  it('labels AI findings and drops ones that repeat a local finding', () => {
    const project = book([article('kai', 'Kai', 'Character', [['Eyes', 'Blue']])], [scene(1, 'Kai’s green eyes shone.', 'Kai left at noon and arrived at dawn.')]);
    const local = analyzeContinuity(project);
    const result = toReviewFindings(project, [
      { title: 'Eyes', category: 'Fact conflict', severity: 'conflict', description: 'd', suggestion: 's', evidence: [{ sceneId: 'c1', quote: 'Kai’s green eyes shone.' }] },
      { title: 'Travel time', category: 'Timeline', severity: 'question', description: 'd', suggestion: 's', evidence: [{ sceneId: 'c1', quote: 'Kai left at noon and arrived at dawn.' }, { articleId: 'kai', quote: 'Blue' }] },
    ], local);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ source: 'ai', category: 'Timeline', evidence: [{ label: 'Chapter 1 · Chapter 1' }, { label: 'Kai' }] });
    expect(result[0].id).toMatch(/^ai-/);
  });

  it('locates lightly reformatted quotes and returns the exact source text', () => {
    const source = 'He said, “Don’t   go.” Then he left…';
    expect(locateQuote(source, '"don\'t go."')).toBe('Don’t   go.');
    expect(locateQuote(source, 'He said, "Don\'t go." Then')).toBe('He said, “Don’t   go.” Then');
    expect(locateQuote(source, 'She stayed.')).toBeNull();
    expect(locateQuote(source, 'go')).toBeNull();
  });
});
