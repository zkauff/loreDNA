import { describe, expect, it } from 'vitest';
import { seedProject } from '../src/data';
import { analyzeContinuity, plainText, projectFingerprint, sceneReferencesArticle, wordCount } from '../src/lib/continuity';

const fresh = () => structuredClone(seedProject);

describe('article references and backlinks', () => {
  const mara = seedProject.articles.find(article => article.id === 'mara')!;
  const sceneWith = (html: string) => ({ ...seedProject.scenes[0], html });

  it('recognizes an explicit article link without a name or alias in its label', () => {
    expect(sceneReferencesArticle(sceneWith('<p><a href="#article-mara" data-article-id="mara">the ferryman’s daughter</a></p>'), mara)).toBe(true);
    expect(sceneReferencesArticle(sceneWith("<p><A class='article-mention' DATA-ARTICLE-ID = 'mara'>she</A></p>"), mara)).toBe(true);
  });

  it('decodes escaped attribute IDs exactly once without treating text as markup', () => {
    const article = { ...mara, id: 'person&"one', name: 'Absent', aliases: [] };
    expect(sceneReferencesArticle(sceneWith('<a data-article-id="person&amp;&quot;one">she</a>'), article)).toBe(true);
    expect(sceneReferencesArticle(sceneWith('<a data-article-id="person&#38;&#x22;one">she</a>'), article)).toBe(true);
    expect(sceneReferencesArticle(sceneWith('<a data-article-id="person&amp;amp;&quot;one">she</a>'), article)).toBe(false);
    expect(sceneReferencesArticle(sceneWith('<a data-article-id="&#999999999999;">she</a>'), article)).toBe(false);
  });

  it('ignores lookalike attributes, attribute text, non-anchor tags, and hidden content', () => {
    for (const html of [
      '<a data-other-article-id="mara">she</a>',
      '<a title=" data-article-id=\'mara\'">she</a>',
      '<span data-article-id="mara">she</span>',
      '<a-widget data-article-id="mara">she</a-widget>',
      '<span title="<a data-article-id=\'mara\'>">she</span>',
      '<a href="#article-mara">she</a>',
      '<!-- <a data-article-id="mara">she</a> -->',
      '<script>const value = \'<a data-article-id="mara">she</a>\';</script>',
    ]) expect(sceneReferencesArticle(sceneWith(html), mara)).toBe(false);
  });

  it('matches complete names and aliases with case, punctuation, or possessives', () => {
    for (const html of ['<p>MARA VENN arrived.</p>', '<p>“Mara,” he said.</p>', '<p>Mara’s key.</p>', '<p>She saw Mara.</p>']) {
      expect(sceneReferencesArticle(sceneWith(html), mara)).toBe(true);
    }
  });

  it('does not find aliases inside longer words or Unicode words', () => {
    for (const html of ['<p>A marathon.</p>', '<p>Amara returned.</p>', '<p>éMara and Maraé</p>', '<p>Mara2 and _Mara</p>']) {
      expect(sceneReferencesArticle(sceneWith(html), mara)).toBe(false);
    }
    const iven = seedProject.articles.find(article => article.id === 'iven')!;
    expect(sceneReferencesArticle(sceneWith('<p>She had given him the key.</p>'), iven)).toBe(false);
  });

  it('treats regex punctuation in aliases literally and ignores blank aliases', () => {
    const article = { ...mara, name: 'Absent', aliases: ['', '  ', 'Dr. Vale (II)'] };
    expect(sceneReferencesArticle(sceneWith('<p>Dr. Vale (II) arrived.</p>'), article)).toBe(true);
    expect(sceneReferencesArticle(sceneWith('<p>DrX Vale II arrived.</p>'), article)).toBe(false);
    expect(sceneReferencesArticle(sceneWith('<p>An empty room.</p>'), article)).toBe(false);
  });
});

describe('story bible continuity checks on the sample book', () => {
  it('finds the three seeded issues and quotes current evidence', () => {
    const findings = analyzeContinuity(seedProject);
    expect(findings.map(finding => finding.category)).toEqual(['Fact conflict', 'Possession', 'World rule']);
    expect(findings.map(finding => finding.severity)).toEqual(['conflict', 'question', 'question']);
    for (const finding of findings) {
      for (const evidence of finding.evidence) {
        if (evidence.sceneId) {
          const scene = seedProject.scenes.find(candidate => candidate.id === evidence.sceneId)!;
          expect(plainText(scene.html)).toContain(evidence.quote);
        }
      }
    }
  });

  it('clears the eye conflict when the manuscript is repaired', () => {
    const project = fresh();
    project.scenes[0].html = project.scenes[0].html.replace('Mara’s brown eyes', 'Mara’s grey eyes');
    expect(analyzeContinuity(project).some(finding => finding.category === 'Fact conflict')).toBe(false);
  });

  it('clears the eye conflict when the current bible fact changes', () => {
    const project = fresh();
    project.articles.find(article => article.id === 'mara')!.facts.find(fact => fact.label === 'Eyes')!.value = 'Brown';
    expect(analyzeContinuity(project).some(finding => finding.category === 'Fact conflict')).toBe(false);
  });

  it('clears the possession question after explicit recovery before use', () => {
    const project = fresh();
    project.scenes[2].html = '<p>Mara recovered the brass key from the ferryman’s net.</p>' + project.scenes[2].html;
    expect(analyzeContinuity(project).some(finding => finding.category === 'Possession')).toBe(false);
  });

  it('keeps the possession question if recovery happens after use', () => {
    const project = fresh();
    project.scenes[2].html += '<p>Mara recovered the brass key from the ferryman’s net.</p>';
    expect(analyzeContinuity(project).some(finding => finding.category === 'Possession')).toBe(true);
  });

  it('tracks later recovery after a finding so subsequent scenes do not inherit a false loss', () => {
    const project = fresh();
    project.scenes[2].html += '<p>Mara recovered the brass key from the ferryman’s net.</p>';
    project.scenes.push({
      ...project.scenes[2], id: 'chapter-4', chapter: 4,
      html: '<p>Mara unlocked the archive door with the brass key.</p>',
    });
    const possessions = analyzeContinuity(project).filter(finding => finding.category === 'Possession');
    expect(possessions).toHaveLength(1);
    expect(possessions[0].id).toBe('brass-key-possession-chapter-3');
    expect(analyzeContinuity(project, ['chapter-4'])).toEqual([]);
  });

  it('clears the possession question when its loss or use evidence is removed', () => {
    for (const [index, passage] of [[1, 'Mara dropped the brass key into the river.'], [2, 'Mara unlocked the archive door with the brass key.']] as const) {
      const project = fresh();
      project.scenes[index].html = project.scenes[index].html.replace(passage, 'Mara paused.');
      expect(analyzeContinuity(project).some(finding => finding.category === 'Possession')).toBe(false);
    }
  });

  it('clears the world rule conflict when the prose no longer claims restoration', () => {
    const project = fresh();
    project.scenes[2].html = project.scenes[2].html.replace('restored Mara’s lost memory', 'showed Mara a preserved witness account');
    expect(analyzeContinuity(project).some(finding => finding.category === 'World rule')).toBe(false);
  });

  it('respects a changed bible rule instead of retaining the seed rule', () => {
    const project = fresh();
    project.articles.find(article => article.id === 'saltbinding')!.facts.find(fact => fact.label === 'Memory')!.value = 'Saltbinding can restore lost memories.';
    expect(analyzeContinuity(project).some(finding => finding.category === 'World rule')).toBe(false);
  });

  it('limits affected passages to the selected scene but uses earlier context', () => {
    const findings = analyzeContinuity(seedProject, ['chapter-3']);
    expect(findings.map(finding => finding.category)).toEqual(['Possession', 'World rule']);
    expect(findings[0].evidence[0].sceneId).toBe('chapter-2');
    expect(analyzeContinuity(seedProject, ['chapter-1']).map(finding => finding.category)).toEqual(['Fact conflict']);
    expect(analyzeContinuity(seedProject, ['chapter-2'])).toEqual([]);
    expect(analyzeContinuity(seedProject, [])).toEqual([]);
  });

  it('updates evidence excerpts after surrounding prose changes', () => {
    const project = fresh();
    project.scenes[0].html = project.scenes[0].html.replace('caught the last light', 'watched the approaching rain');
    expect(analyzeContinuity(project)[0].evidence[0].quote).toContain('watched the approaching rain');
    expect(analyzeContinuity(project)[0].evidence[0].quote).not.toContain('caught the last light');
  });

  it('invalidates a review when manuscript, article facts, or order changes', () => {
    const original = projectFingerprint(seedProject);
    const manuscript = fresh();
    manuscript.scenes[1].html += '<p>Rain began.</p>';
    const bible = fresh();
    bible.articles[0].facts[0].value = '28';
    const order = fresh();
    order.scenes.reverse();
    expect(projectFingerprint(fresh())).toBe(original);
    for (const project of [manuscript, bible, order]) expect(projectFingerprint(project)).not.toBe(original);
  });

  it('does not treat draft bible entries as established facts', () => {
    const project = fresh();
    project.articles.find(article => article.id === 'mara')!.status = 'draft';
    project.articles.find(article => article.id === 'saltbinding')!.status = 'draft';
    expect(analyzeContinuity(project).map(finding => finding.category)).toEqual(['Possession']);
    project.articles.find(article => article.id === 'mara')!.status = 'canon';
    expect(analyzeContinuity(project).some(finding => finding.category === 'Fact conflict')).toBe(true);
  });

  it('keeps a review current when only article templates change', () => {
    const project = fresh();
    const original = projectFingerprint(project);
    project.templates = [];
    expect(projectFingerprint(project)).toBe(original);
    delete project.templates;
    expect(projectFingerprint(project)).toBe(original);
  });

  it('counts manuscript words without markup or encoded punctuation', () => {
    expect(plainText('<p>Mara &amp; Elias</p><p>the &#x41;rchive</p>')).toBe('Mara & Elias the Archive');
    expect(wordCount('<p>Mara’s <a href="#">brass key</a>.</p>')).toBe(3);
    const count = seedProject.scenes.reduce((total, scene) => total + wordCount(scene.html), 0);
    expect(count).toBeGreaterThanOrEqual(900);
    expect(count).toBeLessThanOrEqual(1200);
  });
});
