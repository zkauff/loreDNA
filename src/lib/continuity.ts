import type { Article, Finding, Project, Scene } from '../types';

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? match;
    const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

function visibleMarkup(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
}

export function plainText(html: string): string {
  return decodeEntities(visibleMarkup(html)
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote)>|<br\s*\/?\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Explicit references survive arbitrary link labels; names also match whole words. */
export function sceneReferencesArticle(scene: Scene, article: Article): boolean {
  // Read only opening anchor tags and complete quoted attributes from editor HTML.
  // Consuming every attribute prevents a title's text from masquerading as an ID.
  const tags = visibleMarkup(scene.html).matchAll(/<[a-z][\w:-]*(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi);
  for (const [anchor] of tags) {
    if (!/^<a(?=[\s/>])/i.test(anchor)) continue;
    const attributes = anchor.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g);
    for (const attribute of attributes) {
      if (attribute[1].toLowerCase() === 'data-article-id'
        && decodeEntities(attribute[2] ?? attribute[3]) === article.id) return true;
    }
  }

  const text = plainText(scene.html).normalize('NFC');
  return [article.name, ...article.aliases].some(candidate => {
    const name = candidate.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (!name) return false;
    const literal = name.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^\\p{L}\\p{N}\\p{M}_])' + literal + '(?![\\p{L}\\p{N}\\p{M}_])', 'iu').test(text);
  });
}

export function wordCount(html: string): number {
  return plainText(html).match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

/** Version every review against all evidence, including bible edits and scene order. */
export function projectFingerprint(project: Project): string {
  const { templates: _templates, coverColor: _coverColor, ...story } = project;
  const input = JSON.stringify(story);
  let first = 2166136261;
  let second = 5381;
  for (let i = 0; i < input.length; i++) {
    first = Math.imul(first ^ input.charCodeAt(i), 16777619);
    second = Math.imul(second, 33) ^ input.charCodeAt(i);
  }
  return `${input.length}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

function excerpt(text: string, match: RegExpMatchArray): string {
  const index = match.index ?? text.indexOf(match[0]);
  const start = Math.max(text.lastIndexOf('. ', index), text.lastIndexOf('! ', index), text.lastIndexOf('? ', index));
  const end = text.slice(index + match[0].length).search(/[.!?](?:\s|$)/);
  return text.slice(start < 0 ? 0 : start + 2, end < 0 ? text.length : index + match[0].length + end + 1).trim();
}

const evidenceFor = (scene: Scene, quote: string) => ({ sceneId: scene.id, label: `Chapter ${scene.chapter} · ${scene.title}`, quote });

/**
 * Three transparent fixture checks, not an AI model or a general continuity engine.
 * The selected scenes are the affected passages; context always includes the book.
 */
export function analyzeContinuity(project: Project, sceneIds?: string[]): Finding[] {
  const selected = new Set(sceneIds ?? project.scenes.map(scene => scene.id));
  const scenes = project.scenes.map(scene => ({ scene, text: plainText(scene.html) }));
  const findings: Finding[] = [];
  const mara = project.articles.find(article => article.id === 'mara' && article.status !== 'draft');
  const eyes = mara?.facts.find(fact => fact.label.toLowerCase() === 'eyes');
  const establishedColor = eyes?.value.match(/\b(grey|gray|brown|blue|green|hazel|amber)\b/i)?.[0].toLowerCase().replace('gray', 'grey');

  if (mara && eyes && establishedColor) {
    for (const { scene, text } of scenes) {
      if (!selected.has(scene.id)) continue;
      const descriptions = [...text.matchAll(/Mara(?: Venn)?[’']s\s+(grey|gray|brown|blue|green|hazel|amber)\s+eyes\b/gi)];
      const conflict = descriptions.find(match => match[1].toLowerCase().replace('gray', 'grey') !== establishedColor);
      if (!conflict) continue;
      findings.push({
        id: `eyes-mara-${scene.id}`, title: 'Mara’s eye color has changed', category: 'Fact conflict', severity: 'conflict',
        description: `This passage describes Mara’s eyes as ${conflict[1].toLowerCase()}, while her approved character fact says ${establishedColor}.`,
        evidence: [evidenceFor(scene, excerpt(text, conflict)), { articleId: mara.id, label: `${mara.name} · ${eyes.label}`, quote: eyes.value }],
        suggestion: 'Align the description with her character article, or update the approved fact if the change is intentional.',
      });
    }
  }

  // Track this demo object's explicit loss/recovery events in manuscript order.
  let loss: { scene: Scene; quote: string } | undefined;
  const reportedPossessionScenes = new Set<string>();
  for (const { scene, text } of scenes) {
    const events = [...text.matchAll(/Mara\s+(?:dropped\s+the\s+brass\s+key\s+into\s+the\s+river|(?:recovered|retrieved|found|regained)\s+the\s+brass\s+key|unlocked\s+the\s+archive\s+door\s+with\s+the\s+brass\s+key)\b/gi)];
    for (const event of events) {
      if (/\bdropped\b/i.test(event[0])) loss = { scene, quote: excerpt(text, event) };
      else if (/\b(recovered|retrieved|found|regained)\b/i.test(event[0])) loss = undefined;
      else if (loss && selected.has(scene.id) && !reportedPossessionScenes.has(scene.id)) {
        findings.push({
          id: `brass-key-possession-${scene.id}`, title: 'The brass key may be missing', category: 'Possession', severity: 'question',
          description: 'Mara uses the brass key after dropping it into the river. This demo did not find an explicit recovery in the intervening passages.',
          evidence: [evidenceFor(loss.scene, loss.quote), evidenceFor(scene, excerpt(text, event))],
          suggestion: 'Add a recovery, change how Mara enters, or mark this intentional. The demo recognizes “Mara recovered the brass key” and similar explicit recovery phrases.',
        });
        // Continue reading this scene: a later recovery affects subsequent scenes,
        // even though it cannot repair the earlier use that produced this finding.
        reportedPossessionScenes.add(scene.id);
      }
    }
  }

  const saltbinding = project.articles.find(article => article.id === 'saltbinding' && article.status !== 'draft');
  const memory = saltbinding?.facts.find(fact => fact.label.toLowerCase() === 'memory');
  const prohibitsRestoration = memory && /\b(?:cannot|can['’]t|can\s+not|does\s+not)\s+restore\s+lost\s+memor(?:y|ies)\b/i.test(memory.value);
  if (saltbinding && memory && prohibitsRestoration) {
    for (const { scene, text } of scenes) {
      if (!selected.has(scene.id)) continue;
      const restoration = text.match(/\bsaltbinding\s+restored\s+Mara[’']s\s+lost\s+memory\b/i);
      if (!restoration) continue;
      findings.push({
        id: `saltbinding-memory-${scene.id}`, title: 'Saltbinding breaks its memory rule', category: 'World rule', severity: 'conflict',
        description: 'The prose explicitly restores Mara’s lost memory, while the approved world rule says saltbinding cannot restore lost memories.',
        evidence: [evidenceFor(scene, excerpt(text, restoration)), { articleId: saltbinding.id, label: `${saltbinding.name} · ${memory.label}`, quote: memory.value }],
        suggestion: 'Make the recollection a preserved witness account, establish an exception, or revise the world rule.',
      });
    }
  }

  return findings;
}
