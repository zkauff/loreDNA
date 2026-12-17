# loreDNA connection

Use this workflow when the author chooses loreDNA. loreDNA stores each book in a local MariaDB database as ordered scenes, manuscript HTML, bible articles and templates. Storyforge supplies the writing workflow; the loreDNA MCP supplies access to saved books. The plugin package contains no manuscript or credentials.

## Discover and resume

1. Discover the actual `loredna_*` tools. Call `loredna_status`, then `loredna_list_books`. If no tools are loaded, do not claim a live connection. A locally configured MCP is available in its local host; ChatGPT web needs a connected remote MCP or private Secure MCP Tunnel. A plugin skill upload alone does not connect the local library. A fresh chat may be needed after setup.
2. Choose the author's book by its returned ID; ask only when several books fit and the conversation does not establish which one. Never substitute a sample or another book. Do not initialize, import, migrate from LegendKeeper, or change the source of truth merely because loreDNA is available.
3. Call `loredna_get_book` for the title, revision, ordered scene IDs and article IDs/status. Use `loredna_search` to locate relevant evidence, then read the exact articles and scenes. Search excerpts are pointers, not complete audit evidence. Page `loredna_read_scene` with `next_offset` until null for complete scene coverage; record any gaps.
4. Build the usual Storyforge context packet from those sources. Cite book ID, scene/article ID and the read revision. Only content already saved is visible. Ask the author to finish a pending loreDNA save if their latest passage is absent.

## Record mapping

| Storyforge record | loreDNA storage |
| --- | --- |
| Project identity / chapter index | Returned book ID, revision and ordered scene index |
| World bible / characters | Articles, aliases, facts, relatedIds and canon status |
| Plot threads / timeline / knowledge ledger | Author-approved custom article kinds and structured facts/body text |
| Voice / formatting guide | A dedicated style-guide article; existing scene HTML remains authoritative for formatting |
| Checkpoint / decisions / unresolved questions | Draft `Storyforge session log` article, appended by the checkpoint tool |

Use existing records when present. `relatedIds` must refer to articles in this same book. Native article status supports only `draft` and `canon`; legacy articles without a status mean canon. Preserve `proposed`, `disputed`, `retired`, temporal validity, spoilers and POV knowledge as explicit labeled facts/body notes. Do not invent unsupported status values or treat draft log notes as approved canon.

## Authorized edits

Read the latest relevant record and keep its book revision. Pass that revision as `expected_revision` for each write. Use the returned new revision for the next write only after accounting for the previous change. If a conflict occurs, reread and reconcile; never automatically replace the expected revision and retry stale content. Authorization persists from the author's request; do not request repeated approval for the same scoped edit.

- `loredna_create_article` creates a draft. Supply only the intended fields and valid related IDs. Generated brainstorming always stays draft.
- `loredna_update_article` patches specified fields and preserves others. Explicit author approval is required before promoting a draft to canon; cite that instruction in `canon_approval`. Changes to an existing canonical record must also be grounded in the author's authorized change, never an inference presented as fact. Record provenance in facts/body or the session log.
- `loredna_replace_scene_text` replaces one exact plain-text passage within one formatting run. Read scene HTML first. It preserves surrounding tags and escapes inserted text. Ambiguous matches and edits across formatting boundaries fail. Use loreDNA's editor for those edits; do not bypass this limitation with a whole-book rewrite or lose intentional marks/links. Rich typography, PDF export, chapter structure changes and arbitrary HTML edits are outside this MCP's write tools.
- `loredna_append_checkpoint` appends a summary, sources, unresolved decisions and next-scene state to the draft session log. Record which facts were explicitly approved and which remain proposed. It never establishes canon by itself.

Writes keep the prior version in the database's `book_history` table and verify the resulting revision. After each substantive write, reread the affected article or scene. If a response is uncertain or `verified` is false, inspect current state before retrying creation or append operations to prevent duplicates. Report partial completion precisely.

An already-open loreDNA tab does not live-refresh from MCP writes. Tell the author to use **Export your writing → Load latest saved book**. This offers a backup before discarding unsaved tab edits. Revision checks reject stale browser saves, including recovered drafts, rather than overwrite Storyforge changes. Reloading the browser alone may recover the older unsaved draft; use the explicit load control to resolve it.

## Missing live access

With no `loredna_*` tools, use an explicitly supplied loreDNA JSON backup for read-only analysis and proposed deltas. Say that the live book is unchanged. Do not edit local files through unrelated services, fabricate an endpoint, use a LegendKeeper tool against loreDNA, or claim background synchronization. Setup and verification instructions are maintained in the loreDNA repository's `MCP_SETUP.md`.
