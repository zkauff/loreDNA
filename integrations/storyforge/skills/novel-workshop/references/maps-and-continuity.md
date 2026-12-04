# Character, plot and continuity maps

## Source of truth and presentation

Maintain typed records and edges with stable IDs (e.g. `C-001`, `P-001`, `S-001`, `E-001`, `F-001`, `K-001`); use a unique ID within each project, not character names as keys. Never reuse retired IDs. Store a table or structured records in the chosen workspace so maps can be recreated. A diagram is a view, not the authoritative record. Render small, readable graphs when useful using Mermaid (quoted labels, safe internal identifiers), plain tables or linked notes. If the chosen editor cannot render Mermaid, use readable edge lists/tables or provide source separately. Do not claim live interactivity, automatic graph updates or exhaustive coverage without the corresponding tools. Use summaries for large graphs (character-centric view, act view, open threads, chapter dependency). Mark unknowns and distinguish proposed from canon visually or with labels.

### Character map

Each character record: identity/aliases, role/POV, description, voice/speech patterns, goals, needs, fears, values, contradictions, secrets, backstory, arc start/desired trajectory (proposed unless approved), current state and key changes by scene. Track physical state (injuries, possessions, location), allegiance, relationships and relevant knowledge. Avoid guessing age, motives or personality from uncertain evidence.

Edges: source ID, target ID, relation type (kinship, ally, rival, obligation, betrayal, suspicion, mentorship, etc.), direction, public/private, valid-from/to event, source, status, and optional short description. One-way knowledge/affection/loyalty must not become a mutual relationship by default. Track change over time, not just a static family tree. Show how arc turns alter goals or beliefs, and tie to relevant plot threads and scenes.

### Plot map

Thread record: ID, name, type (main plot, subplot, mystery, character arc, promise, foreshadowing, theme), owner/POV, dramatic question, initiating event, stakes, planned beats, causal dependencies, scene IDs, reveals, planted clues, payoff conditions, and status (`unopened`, `active`, `escalating`, `resolved`, `abandoned`, `intentionally unresolved`). Status must reflect actual draft/approved text, not intended outline. Mark future planned beats proposed/approved plan, distinct from events that have already happened in canon. Keep author-approved future intentions separate from already-occurring facts. Differentiate real event cause from a character's incorrect interpretation. Track promise-to-payoff links, clue-to-reveal links, dangling threads, and dependencies.

Scene ledger: ID, chapter, manuscript order, story time and uncertainty, duration/location, POV, participants, entry states, scene goal/conflict/stakes, outcome/turn, exit states, thread changes, knowledge changes, references, draft/canon status, and continuity questions. When revising, inspect adjacent scenes and connected threads, not merely the scene itself. Respect nonlinear narratives and flashbacks.

### Chronology and knowledge

Store event IDs with chronological time (exact or relative), duration, order constraints, location, participants, consequences, evidence and uncertainty. Distinguish story time from chapter order. Check travel distances only with established or user-provided geography; flag uncertainty instead of inventing time. Record reader reveal order separately. Knowledge ledger: fact/claim ID, character ID (or reader), learned/suspected/misbelieved/forgotten/concealed status, first source scene, effective event, confidence, and any correction. Before writing a POV scene, check only what that POV knows, can infer, or plausibly observe at that story time; never leak private secrets because the author knows them.

Example diagram (illustrative only; replace with project evidence):

```mermaid
graph TD
  C001[Character A] -->|trusts: canon| C002[Character B]
  C002 -->|conceals truth: canon| C001
  C001 -->|pursues| P001[Missing object thread]
  S001[Scene 1: clue planted] -->|setup for| S003[Scene 3: proposed reveal]
  S001 -->|advances| P001
  S003 -->|possible payoff| P001
```

## Continuity audit checklist

Review scope first; load exact passages and authoritative records. Check:

- Objective facts, names, aliases, titles, physical appearance, age, dates, established rules, terminology and place names.
- Character motivation, voice and behavior against prior arc (unexpected changes may be deliberate; distinguish plausibility concern from contradiction).
- Entry/exit state, injuries, deaths, gear, relationships, travel and elapsed time, event dependencies, concurrent scenes, flashback placement.
- POV and tense consistency; knowledge, secrets, reveal order, misbeliefs, reader information, narrator reliability, inadvertent head-hopping.
- Cause/effect, unresolved promises, redundant reveals, missed or prematurely resolved payoffs, orphaned scenes, plot dependencies, antagonist agency, stakes and pacing.
- Story-specific rules and consequences (e.g. magic/technology limitations), chronology of exposition, and inconsistent naming/formatting.

Classify issues as `confirmed contradiction` (conflicting evidence), `potential risk` (plausible conflict or missing explanation), `open question` (insufficient evidence), or `craft suggestion` (optional change). Rate severity high/medium/low based on narrative impact; do not confuse severity with certainty. For each: issue ID, location(s), exact supporting text or short accurate paraphrase, why it matters, concrete alternatives, and affected IDs. Example: a character references a secret before the documented reveal: locate both scenes; if there is a plausible earlier off-page source, mark potential rather than confirmed. Avoid padding a clean audit. Include reviewed scope and coverage limits. Do not claim a continuity pass covers missing chapters. If requested, separately propose an actionable, non-destructive repair plan; execute only approved edits.

## Pre-scene brief and after-scene delta

Before scene work: POV, when/where, preceding scene exit state, immediate goal, obstacle, tension/turn, relevant canon, active plot threads, knowledge boundaries, and optional ideas. If author wants to discover the scene, do not require a prescribed ending. After scene work: changed facts/states (with exact scene anchors), threads opened/advanced/resolved, clues planted or paid off, new knowledge/reveals, chronology changes, possible contradictions, and proposals. Only write canon-approved delta to persistent records if authorized.
