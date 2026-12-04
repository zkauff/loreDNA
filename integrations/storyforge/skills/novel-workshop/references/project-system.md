# Shared project state

## Choose a source of truth

The plugin's bundled files are reusable instructions, not per-novel state. Persist project data only in a location the author chooses and authorizes. Prefer an accessible workspace (e.g. a Google Drive folder with Google Docs, a ChatGPT Space with pages, or a supported local project folder when filesystem tools are available). A Word manuscript may be a versioned file plus separate notes; an inaccessible Scrivener/Obsidian/local document is read-only by implication until a compatible tool or export is supplied. Use connected tools according to their own permissions and instructions, not imagined endpoints. If not accessible, produce a portable checkpoint for the author to save and provide again.

At setup, determine project title, optional series, source manuscript, preferred writing editor, workspace, style preferences, author collaboration mode and existing organization. Respect existing structure; map records to existing documents rather than duplicating them. Do not assume a folder or file is authoritative solely from its name. The author can choose one combined story bible or separate linked documents. Avoid overbuilding: start with minimum records, extend on demand. Do not share documents or change permissions without explicit instruction. Multiple collaborators should access the same author-designated workspace, not their separate chat histories.

Suggested logical record set:

- **Project index**: project ID/title, series/book boundary, author, source manuscript link/ID, story bible and map links/IDs, chapter/scene order, storage mode, last verified revision, editor/style profile, scope and access notes.
- **Story bible**: established world rules, history, factions, geography, terminology, themes, constraints, and facts with sources and status. Author-only secrets remain labeled.
- **Character register and relationship map**: stable character IDs, aliases, voice, goals, contradictions, turning points, relationships, private knowledge, and current state.
- **Plot thread and scene ledger**: threads, beats, dependencies, plant/payoff links, status, chapters, POV and scene goal/conflict/outcome.
- **Timeline and knowledge ledger**: chronological events and reveal order, time/location constraints, who knows/believes what and when, last observed state.
- **Manuscript style guide**: prose voice and formatting profile, accepted exceptions, editor-specific implementation details.
- **Decision/change log**: revisions, approvals, proposed changes and unresolved conflicts with source anchors.

## loreDNA projects

For a loreDNA-backed project, also read `loredna.md`. Use the returned book ID and scene/article index as the storage identity; record extra project notes in an existing or authorized new article. Keep manuscript HTML and bible articles separate within the same book. The MCP server reads disk-saved state, creates draft records, makes revision-checked scoped edits, and appends a draft session log. Do not assume the locally registered server is reachable from ChatGPT web. Preserve other storage choices and do not migrate books or LegendKeeper canon without an explicit request.

## Canon and provenance

Every consequential fact has an ID, text, status (`canon`, `draft`, `proposed`, `disputed`, `retired`), source reference (document ID/path, chapter/scene, excerpt or location; never invent a location), and when applicable effective story date and audience/character knowledge. Canon can originate from author-approved manuscript, explicit author instruction or approved story-bible record. A character saying something does not establish that it is true. Record claims, rumors, lies and unresolved mysteries separately from objective truth. Treat an explicitly unreliable narrator as a source of claims rather than facts.

A later explicit author-approved correction supersedes earlier facts only within its stated scope. Preserve historical values with validity ranges when useful; distinguish deliberate retcon from in-world evolution. Do not use a generated summary as more authoritative than the source. If approved text conflicts with approved bible, present the conflict and let the author decide which should change. Record ambiguity rather than filling gaps with guesses.

## Session protocol

1. Read project index and verify target identity. Retrieve only relevant records and manuscript passages; expand if evidence is missing. If multiple projects match, disambiguate. Confirm revision or last modified time when available. Do not assume earlier chat context contains the current draft.
2. Before drafting or editing, construct a compact context packet: chapter/scene ID, POV/time/place, previous scene's ending, participant states/knowledge, applicable canon, active threads, voice/style, open questions and constraints. For whole-book audits, enumerate chapters and coverage; chunk long texts, reconcile cross-chapter facts, and state coverage accurately.
3. During writing, separate manuscript prose from planning notes; never auto-insert speculative notes. Maintain proposed updates in a delta, not the canonical ledger.
4. At checkpoint, compare fresh authoritative records with read revision. Resolve simple additive nonconflicting facts only with authorization; stop and surface meaningful concurrent conflicts. Do not overwrite an entire story bible from a stale cached copy. Avoid duplicate IDs. With no transactional tool, stage and verify each write and report any partial completion. Preserve source IDs and update references if a document is moved or renamed.
5. Write a small append-only change log: revision, time, affected IDs, exact change, evidence, approval, files updated, remaining uncertainty. Re-read modified records to confirm success. If only a new export was created, identify it as such and do not imply the original was changed.
6. Provide a session checkpoint: changes saved (or proposed/unwritten), open story decisions, unresolved continuity issues, next scene starting state, actual links or IDs when available. This lets any future session resume from the same storage without relying on memory. No independent syncing or background monitoring.

## Retcon workflow

For a proposed retcon, list affected character facts, relationships, scene states, timeline events, character knowledge, plot dependencies and manuscript references; note contradictions and unresolved ripple effects. Offer a repair plan with targeted changes, identify future thread payoffs that must be revisited, and await explicit approval before broad canon/manuscript modification. Preserve prior canon in the change log; update the smallest necessary scope, and verify all intended updates. Do not make silent global substitutions.
