import type { Article, Evidence, Finding, Project, Scene } from '../types';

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

const evidenceFor = (scene: Scene, quote: string): Evidence => ({ sceneId: scene.id, label: `Chapter ${scene.chapter} · ${scene.title}`, quote });
const factEvidence = (article: Article, fact: { label: string; value: string }): Evidence => ({ articleId: article.id, label: `${article.name} · ${fact.label}`, quote: fact.value });
const isCanon = (article: Article) => article.status !== 'draft';
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BEFORE = '(?<![\\p{L}\\p{N}\\p{M}_])';
const AFTER = '(?![\\p{L}\\p{N}\\p{M}_])';
const WORD = '[\\p{L}\\p{M}’\'-]+';
const NEGATED = /\b(?:not|never|cannot|can['’]t|couldn['’]t|didn['’]t|doesn['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|unable|failed|nor|no longer|if|whether|might|unless)\b/i;

/** Split collapsed plain text into sentences that remain exact substrings of it. */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?…][”"’)]?)\s+(?=[“"‘(\p{Lu}\p{N}])/u).map(sentence => sentence.trim()).filter(Boolean);
}

/** One alternation for an article's name and aliases, longest first, with Unicode word boundaries. */
function namesPattern(names: string[]): string | null {
  const cleaned = [...new Set(names.map(name => name.normalize('NFC').replace(/\s+/g, ' ').trim()).filter(name => name.length > 1))]
    .sort((a, b) => b.length - a.length);
  if (!cleaned.length) return null;
  return `${BEFORE}(?:${cleaned.map(name => escape(name).replace(/ /g, '\\s+')).join('|')})${AFTER}`;
}
const articleNames = (article: Article) => [article.name, ...article.aliases];

interface ScannedScene { scene: Scene; index: number; sentences: string[] }
interface Mention { entry: ScannedScene; sentence: string }
interface Scan { scenes: ScannedScene[]; mentioning(names: string[]): Mention[] }

const TOKEN = /[\p{L}\p{N}\p{M}_]+/gu;

/**
 * Index sentences by word once, so each article only examines the sentences that
 * contain the first word of one of its names. This keeps large casts fast.
 */
function scanProject(project: Project): Scan {
  const scenes = project.scenes.map((scene, index) => ({ scene, index, sentences: sentences(plainText(scene.html)) }));
  const refs: Mention[] = [];
  const byWord = new Map<string, number[]>();
  for (const entry of scenes) for (const sentence of entry.sentences) {
    const ref = refs.push({ entry, sentence }) - 1;
    for (const [word] of sentence.toLowerCase().matchAll(TOKEN)) {
      const list = byWord.get(word);
      if (!list) byWord.set(word, [ref]);
      else if (list[list.length - 1] !== ref) list.push(ref);
    }
  }
  return {
    scenes,
    mentioning(names) {
      const firstWords = new Set(names.map(name => name.normalize('NFC').toLowerCase().match(TOKEN)?.[0]).filter((word): word is string => !!word));
      const lists = [...firstWords].map(word => byWord.get(word) ?? []).filter(list => list.length);
      if (lists.length === 1) return lists[0].map(ref => refs[ref]);
      return [...new Set(lists.flat())].sort((a, b) => a - b).map(ref => refs[ref]);
    },
  };
}

// ---------------------------------------------------------------------------
// Physical descriptions: eye and hair color, against canon facts and earlier chapters.

const ATTRIBUTES = [
  { key: 'eyes', noun: 'eyes?', label: /\beyes?\b|\beye\s*colou?r/i, thing: 'eye color',
    colors: { grey: 'grey', gray: 'grey', brown: 'brown', blue: 'blue', green: 'green', hazel: 'hazel', amber: 'amber', gold: 'amber', golden: 'amber', black: 'black', violet: 'violet', purple: 'violet', silver: 'silver', red: 'red' } },
  { key: 'hair', noun: 'hair', label: /\bhair\b/i, thing: 'hair color',
    colors: { black: 'black', brown: 'brown', chestnut: 'brown', blonde: 'blonde', blond: 'blonde', golden: 'blonde', fair: 'blonde', flaxen: 'blonde', red: 'red', auburn: 'red', ginger: 'red', copper: 'red', grey: 'grey', gray: 'grey', silver: 'grey', white: 'grey' } },
] as const;
type Attribute = typeof ATTRIBUTES[number];

function colorPattern(attribute: Attribute) {
  return Object.keys(attribute.colors).sort((a, b) => b.length - a.length).join('|');
}
const colorClass = (attribute: Attribute, color: string) => (attribute.colors as Record<string, string>)[color.toLowerCase()];

/** The color a canon article's facts establish, e.g. "Eyes: Grey" or "Appearance: green eyes, red hair". */
function establishedColor(article: Article, attribute: Attribute) {
  const colors = new RegExp(`${BEFORE}(${colorPattern(attribute)})${AFTER}`, 'iu');
  for (const fact of article.facts) {
    if (attribute.label.test(fact.label) && !/\bhair\b/i.test(fact.label) === (attribute.key === 'eyes')) {
      const match = fact.value.match(colors);
      if (match) return { fact, color: colorClass(attribute, match[1]) };
    }
  }
  const described = new RegExp(`${BEFORE}(${colorPattern(attribute)})[\\s-]+${attribute.noun}${AFTER}`, 'iu');
  for (const fact of article.facts) {
    const match = fact.value.match(described);
    if (match) return { fact, color: colorClass(attribute, match[1]) };
  }
  return undefined;
}

function descriptionChecks(project: Project, scan: Scan, selected: Set<string>): Finding[] {
  const findings: Finding[] = [];
  for (const attribute of ATTRIBUTES) {
    const cue = attribute.key === 'eyes' ? /\beye/i : /\bhair/i;
    if (!scan.scenes.some(entry => entry.sentences.some(sentence => cue.test(sentence)))) continue;
    for (const article of project.articles) {
      const names = namesPattern(articleNames(article));
      if (!names) continue;
      const colors = colorPattern(attribute);
      const pattern = new RegExp(`(?:${names}[’']s?\\s+(?:${WORD},?\\s+){0,2}?|${names}\\s+(?:had|has)\\s+(?:${WORD},?\\s+){0,2}?)(${colors})\\s+${attribute.noun}${AFTER}`, 'iu');
      const seen: { entry: ScannedScene; sentence: string; color: string; raw: string }[] = [];
      for (const { entry, sentence } of scan.mentioning(articleNames(article))) {
        if (!cue.test(sentence)) continue;
        const match = sentence.match(pattern);
        if (match) seen.push({ entry, sentence, color: colorClass(attribute, match[1]), raw: match[1].toLowerCase() });
      }
      if (!seen.length) continue;
      const canon = isCanon(article) ? establishedColor(article, attribute) : undefined;
      const reported = new Set<string>();
      for (const description of seen) {
        const { entry } = description;
        if (!selected.has(entry.scene.id) || reported.has(entry.scene.id)) continue;
        if (canon && description.color !== canon.color) {
          reported.add(entry.scene.id);
          findings.push({
            id: `${attribute.key}-${article.id}-${entry.scene.id}`, title: `${article.name}’s ${attribute.thing} has changed`,
            category: 'Fact conflict', severity: 'conflict', source: 'rules',
            description: `This passage describes ${article.name}’s ${attribute.key} as ${description.raw}, while the approved ${canon.fact.label.toLowerCase()} fact says ${canon.fact.value}.`,
            evidence: [evidenceFor(entry.scene, description.sentence), factEvidence(article, canon.fact)],
            suggestion: `Align the description with ${article.name}’s article, or update the approved fact if the change is intentional.`,
          });
        } else if (!canon) {
          // No approved fact: compare with the first description in the manuscript.
          const first = seen[0];
          if (description === first || description.color === first.color) continue;
          reported.add(entry.scene.id);
          findings.push({
            id: `${attribute.key}-${article.id}-${entry.scene.id}`, title: `${article.name}’s ${attribute.thing} varies`,
            category: 'Character', severity: 'question', source: 'rules',
            description: `${article.name}’s ${attribute.key} are described as ${description.raw} here, but as ${first.raw} in Chapter ${first.entry.scene.chapter}.`,
            evidence: [evidenceFor(entry.scene, description.sentence), evidenceFor(first.entry.scene, first.sentence)],
            suggestion: `Pick one and add it as a fact (for example “${attribute.key === 'eyes' ? 'Eyes' : 'Hair'}: ${first.raw}”) on ${article.name}’s article so later chapters are checked against it.`,
          });
        }
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Objects: used after being lost or destroyed, with no recovery in between.

const ITEM_KIND = /\b(?:object|item|artifact|artefact|weapon|relic|possession|tool|treasure|heirloom|key|device)s?\b/i;
const DETERMINER = '(?:(?:the|a|an|her|his|their|its|my|your|our)\\s+)?';

const itemNames = (article: Article) => articleNames(article).map(name => name.trim().replace(/^(?:the|a|an)\s+/i, '')).filter(name => name.length > 2);
function itemPattern(article: Article): string | null {
  const names = namesPattern(itemNames(article));
  return names && `${DETERMINER}${names}`;
}

function possessionChecks(project: Project, scan: Scan, selected: Set<string>): Finding[] {
  const findings: Finding[] = [];
  for (const article of project.articles) {
    if (!ITEM_KIND.test(article.kind)) continue;
    const item = itemPattern(article);
    if (!item) continue;
    const mentions = new RegExp(item, 'iu');
    const recovered = new RegExp(`\\b(?:recovered|retrieved|found|regained|reclaimed|repaired|mended|reforged|took\\s+back|got\\s+back)\\s+(?:back\\s+)?${item}|\\b(?:fished|dug|pulled)\\s+${item}\\s+(?:out|up|free)|${item}\\s+(?:was|had\\s+been)\\s+(?:recovered|retrieved|found|returned|repaired|mended|reforged)`, 'iu');
    const gone = new RegExp(`\\b(?:lost|destroyed|shattered|smashed|melted|burned|burnt|surrendered)\\s+${item}|\\b(?:dropped|threw|tossed|flung|hurled|cast)\\s+${item}[^.!?]{0,40}?\\b(?:into|overboard|away)\\b|${item}\\s+(?:was|had\\s+been)\\s+(?:lost|destroyed|shattered|smashed|broken|melted|burned|burnt|stolen)`, 'iu');
    const used = new RegExp(`\\b(?:used|wielded|drew|raised|swung|brandished|inserted|unsheathed|wore|held\\s+up)\\s+${item}|\\b(?:unlocked|opened|struck|cut|stabbed|pried|freed|sealed|killed|wounded)\\b[^.!?]{0,60}?\\bwith\\s+${item}`, 'iu');
    let loss: { scene: Scene; quote: string } | undefined;
    const reported = new Set<string>();
    for (const { entry: { scene }, sentence } of scan.mentioning(itemNames(article))) {
      if (!mentions.test(sentence)) continue;
      if (recovered.test(sentence)) loss = undefined;
      else if (gone.test(sentence)) loss = { scene, quote: sentence };
      else if (loss && used.test(sentence) && selected.has(scene.id) && !reported.has(scene.id)) {
        // Keep reading: a later recovery still matters for subsequent scenes.
        reported.add(scene.id);
        findings.push({
          id: `${article.id}-possession-${scene.id}`, title: `${article.name} is used after it was lost`,
          category: 'Possession', severity: 'question', source: 'rules',
          description: `${article.name} appears to be used here, but an earlier passage loses or destroys it, and no recovery was found in between.`,
          evidence: [evidenceFor(loss.scene, loss.quote), evidenceFor(scene, sentence)],
          suggestion: `Show how ${article.name} was recovered, change this scene, or mark this intentional. Explicit phrases like “recovered the ${article.name.toLowerCase()}” clear this check.`,
        });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Rules: a canon fact says the subject "cannot <verb> <thing>", and the prose shows it doing so.

const IRREGULAR: Record<string, string[]> = {
  bring: ['brought'], make: ['made'], give: ['gave', 'given'], take: ['took', 'taken'], see: ['saw', 'seen'], speak: ['spoke', 'spoken'],
  break: ['broke', 'broken'], find: ['found'], keep: ['kept'], hold: ['held'], tell: ['told'], wake: ['woke', 'woken'], bind: ['bound'],
  undo: ['undid', 'undone'], fly: ['flew', 'flown'], swim: ['swam', 'swum'], run: ['ran'], come: ['came'], go: ['went', 'gone'],
  lie: ['lied', 'lay'], feel: ['felt'], leave: ['left'], bear: ['bore', 'borne'], cross: ['crossed'], read: ['read'], write: ['wrote', 'written'],
  heal: ['healed'], know: ['knew', 'known'], hear: ['heard'], sing: ['sang', 'sung'], drink: ['drank', 'drunk'], eat: ['ate', 'eaten'],
};
const RULE_STOP = new Set(['them', 'their', 'that', 'this', 'with', 'from', 'into', 'than', 'more', 'ones', 'someone', 'something', 'anything', 'anyone', 'other', 'others', 'what', 'which', 'without', 'unless', 'once', 'already', 'ever', 'again', 'those', 'these', 'been', 'being', 'have', 'also', 'only', 'even', 'each', 'every', 'when', 'while']);
const NOT_ACTIONS = new Set(['be', 'have', 'do', 'happen', 'exist', 'change', 'work', 'last']);

function verbForms(verb: string): string[] {
  const forms = new Set([verb, `${verb}s`, `${verb}es`, `${verb}ing`, ...(IRREGULAR[verb] ?? [])]);
  if (verb.endsWith('e')) { forms.add(`${verb}d`); forms.add(`${verb.slice(0, -1)}ing`); }
  else if (/[^aeiou]y$/.test(verb)) { forms.add(`${verb.slice(0, -1)}ied`); forms.add(`${verb.slice(0, -1)}ies`); }
  else { forms.add(`${verb}ed`); if (/[^aeiou][aeiou][bdgklmnprt]$/.test(verb)) forms.add(`${verb}${verb.at(-1)}ed`); }
  return [...forms];
}

function ruleChecks(project: Project, scan: Scan, selected: Set<string>): Finding[] {
  const findings: Finding[] = [];
  const prohibition = /\b(?:cannot|can['’]t|can\s+not|could\s+not|couldn['’]t|does\s+not|doesn['’]t|do\s+not|don['’]t|will\s+not|won['’]t|never|(?:is|are)\s+unable\s+to)\s+([a-z]+)\s+([^.;:!?]+)/i;
  for (const article of project.articles) {
    if (!isCanon(article)) continue;
    const subject = namesPattern(articleNames(article));
    if (!subject) continue;
    const subjectPattern = new RegExp(subject, 'iu');
    for (const fact of article.facts) {
      const match = fact.value.match(prohibition);
      if (!match) continue;
      const verb = match[1].toLowerCase();
      if (NOT_ACTIONS.has(verb)) continue;
      const stems = [...new Set((match[2].toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter(word => !RULE_STOP.has(word)).map(word => word.slice(0, 5)))];
      if (!stems.length) continue;
      const verbPattern = new RegExp(`${BEFORE}(?:${verbForms(verb).join('|')})${AFTER}`, 'iu');
      const needed = Math.max(1, Math.ceil(stems.length / 2));
      const stemPatterns = new Map(stems.map(stem => [stem, new RegExp(`${BEFORE}${escape(stem)}`, 'u')]));
      const reported = new Set<string>();
      for (const { entry: { scene }, sentence } of scan.mentioning(articleNames(article))) {
        if (!selected.has(scene.id)) continue;
        if (reported.has(scene.id) || !subjectPattern.test(sentence) || !verbPattern.test(sentence) || NEGATED.test(sentence) || sentence.includes('?')) continue;
        const lower = sentence.toLowerCase();
        if (stems.filter(stem => stemPatterns.get(stem)!.test(lower)).length < needed) continue;
        reported.add(scene.id);
        findings.push({
          id: `rule-${article.id}-${fact.label}-${scene.id}`, title: `${article.name} may break an established rule`,
          category: 'World rule', severity: 'question', source: 'rules',
          description: `This passage seems to show ${article.name} doing something its approved “${fact.label}” fact rules out.`,
          evidence: [evidenceFor(scene, sentence), factEvidence(article, fact)],
          suggestion: 'Reframe the passage, establish an exception in the story bible, or revise the rule.',
        });
      }
    }
  }
  return findings;
}

// ---------------------------------------------------------------------------
// Deaths: a character the bible marks dead keeps speaking or acting later on.

const DEATH_LABEL = /\b(?:status|alive|fate|death|died|deceased|condition|state)\b/i;
const DEAD_VALUE = /\b(?:dead|deceased|died|killed|slain|murdered|executed)\b/i;
const UNCERTAIN = /\b(?:not|presumed|believed|rumou?red|maybe|possibly|perhaps|unknown|missing|undead|faked|feigned)\b/i;
const DEATH_EVENT = /\b(?:died|dies|was\s+killed|was\s+slain|was\s+murdered|was\s+executed|breathed\s+(?:his|her|their|its)\s+last|lay\s+dead|was\s+dead)\b/i;
const ACTS = '(?:said|says|asked|asks|replied|answered|whispered|shouted|called|laughed|smiled|grinned|nodded|walked|ran|entered|stood|sat|turned|looked|spoke|told|took|gave|opened|arrived|reached)';
const NOT_PRESENT = /\b(?:remember(?:ed|s)?|memor(?:y|ies)|recall(?:ed|s)?|dream(?:ed|t|s)?|ghost|spirit|vision|once|used\s+to|had\s+(?:been|said|told|given)|would\s+have|letter|wrote|written|portrait|grave|funeral|corpse|body)\b/i;

function deathChecks(project: Project, scan: Scan, selected: Set<string>): Finding[] {
  const findings: Finding[] = [];
  for (const article of project.articles) {
    if (!isCanon(article)) continue;
    const fact = article.facts.find(candidate => DEATH_LABEL.test(candidate.label) && DEAD_VALUE.test(candidate.value) && !UNCERTAIN.test(candidate.value));
    if (!fact) continue;
    const names = namesPattern(articleNames(article));
    if (!names) continue;
    const named = new RegExp(names, 'iu');
    const mentions = scan.mentioning(articleNames(article));
    let death: { index: number; evidence: Evidence } | undefined;
    const chapter = fact.value.match(/\bchapter\s+(\d+)/i);
    if (chapter) {
      const index = scan.scenes.findIndex(entry => entry.scene.chapter === Number(chapter[1]));
      if (index >= 0) death = { index, evidence: factEvidence(article, fact) };
    } else if (/\bbefore\b.*\b(?:story|book|opening|start|begins?|chapter\s+1)\b/i.test(fact.value)) {
      death = { index: -1, evidence: factEvidence(article, fact) };
    } else {
      const event = mentions.find(({ sentence }) => named.test(sentence) && DEATH_EVENT.test(sentence) && !NEGATED.test(sentence));
      if (event) death = { index: event.entry.index, evidence: evidenceFor(event.entry.scene, event.sentence) };
    }
    if (!death) continue;
    const acting = new RegExp(`${names}\\s+(?:\\p{L}+ly\\s+)?${ACTS}${AFTER}|\\b(?:said|asked|replied|whispered)\\s+${names}`, 'iu');
    const reported = new Set<string>();
    for (const { entry, sentence } of mentions) {
      if (entry.index <= death.index || !selected.has(entry.scene.id) || reported.has(entry.scene.id)) continue;
      if (!acting.test(sentence) || NOT_PRESENT.test(sentence)) continue;
      reported.add(entry.scene.id);
      findings.push({
        id: `death-${article.id}-${entry.scene.id}`, title: `${article.name} appears after their death`,
        category: 'Character', severity: 'question', source: 'rules',
        description: `${article.name} seems to speak or act here, but ${death.evidence.sceneId ? 'an earlier chapter shows their death' : 'their article marks them as dead'}.`,
        evidence: [evidenceFor(entry.scene, sentence), death.evidence],
        suggestion: 'Make this a memory or flashback, give the line to someone else, or update the article if they survived.',
      });
    }
  }
  return findings;
}

/**
 * Transparent, local continuity checks driven by your own story bible facts:
 * eye and hair color, lost objects, "cannot" rules, and characters who have died.
 * Selected scenes are the affected passages; context always includes the whole book.
 */
export function analyzeContinuity(project: Project, sceneIds?: string[]): Finding[] {
  const selected = new Set(sceneIds ?? project.scenes.map(scene => scene.id));
  if (!selected.size) return [];
  const scan = scanProject(project);
  return [
    ...descriptionChecks(project, scan, selected),
    ...possessionChecks(project, scan, selected),
    ...ruleChecks(project, scan, selected),
    ...deathChecks(project, scan, selected),
  ];
}
