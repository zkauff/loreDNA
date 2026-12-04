# loreDNA proof of concept

A local writing workspace combining a manuscript editor, story bible, and continuity review. Built with React, TypeScript, Vite, and Tiptap. Core writing features need no account, API key, or separate LegendKeeper installation. Optional AI editing uses your own OpenAI API key.

## Storyforge integration

Use Storyforge with the local loreDNA MCP to read your saved books, search canon and scenes, apply scoped edits, and keep session checkpoints. See [MCP_SETUP.md](./MCP_SETUP.md) for installation, tools, verification, and the separate ChatGPT web tunnel setup. The MCP does not need an AI API key.

Writes from the app and MCP use shared locks and revision checks. After a Storyforge edit, use **Export your writing → Load latest saved book**. Export any unsaved tab edits before loading; stale saves are rejected rather than replacing a newer book revision.

## Run

Install **Node.js 22.13 or newer** (with npm) and Git, then run:

```sh
git clone https://github.com/zkauff/loreDNA.git
cd loreDNA
npm ci
npm run dev
```

Open **http://127.0.0.1:5173/**. A fresh checkout starts with the original fictional demo, **The Salt Archive**. Create your own book from the book menu. Your books are saved locally in `projects/` and are excluded from Git, along with exported backups and local QA captures. No author's saved story files are distributed in this repository.

To check, build, and serve the production version:

```sh
npm test
npm run build
npm run preview
```

The production build is in `dist/`. `npm run preview` serves it at **http://127.0.0.1:4173/**, including the same local JSON file service. Serving only the static `dist/` folder does not provide book storage or the AI endpoint. Both servers bind to this computer's loopback interface; this prototype is intended for local use.

On systems with Bash, `bash scripts/run.sh` is an optional launcher that installs missing dependencies and starts the development server. Pass `build`, `test`, or `preview` to run those commands.

## Try the complete workflow

1. Read and edit **The Salt Archive**, a fictional three-chapter manuscript, in continuous or chapter view. Bold, italic, undo, and redo work.
2. Click a linked character or place to inspect its bible article. Select manuscript text to reveal a floating bold/italic/link toolbar; **Link article** opens a searchable article picker.
3. Open the story bible, follow its related articles and chapter backlinks, and edit an article's name, type, aliases, summary, prose, fields, connections, and canon status. Use **Save article** to keep changes.
4. Click **Check continuity**. The seeded project returns three findings, each with source passages. Click evidence to open the article or highlight the manuscript paragraph. Mark a deliberate exception **intentional**, or restore it later.
5. Change “Mara’s brown eyes” to “Mara’s grey eyes” in chapter one. The review becomes stale; rerunning the check removes that finding. Changing the character article's Eyes fact also changes the check's result.
6. Search with the sidebar control or Ctrl/Cmd+K. Use focus mode to hide the surrounding panels; Escape restores them.
7. Use the sidebar export icon for a plain-text manuscript, complete JSON backup, or backup restoration. Restoring a backup or resetting the sample explicitly asks before replacing the current project.

## Your book library

- Click the book cover/title at the upper left to open **Your books**. The menu shows each book’s cover, title, subtitle, chapter/word counts, and a check on the current book. Search by title or subtitle. Arrow keys navigate, Enter selects, and Escape or clicking outside closes the menu.
- Covers are solid colors. Use **Book color** in the book menu to pick a swatch or a custom color for the current book; it autosaves with the project and travels with JSON backups. You can also choose a color when creating a book.
- **New book** starts a separate manuscript with one blank chapter, an empty story bible, and independent starter templates. **Import book** adds an existing JSON backup as another book without replacing any current book.
- Books live as individual JSON files in `projects/`. The application displays their titles, never file paths. You can also add valid backups to that folder while the app is closed and reload. See `projects/README.md` for filename requirements.
- Switching waits for current manuscript changes to reach disk. Unsaved article forms still ask whether to keep editing or discard. Each book opens with its own editor state, articles, templates, and a fresh continuity review. The last selected book reopens on reload.
- The first visit migrates the old browser-saved project into its own file without deleting its old browser copy. A fresh library with no existing project opens the fictional sample.
- Export/restore and sample reset apply only to the current book. To add a backup without replacing anything, use **Import book** in the book menu.

## Organizing the story bible

- **By type** groups existing articles automatically into collapsible sections. **Pages** shows a nested hierarchy. Both views sort names alphabetically; each book remembers its view and expanded sections in this browser.
- **Move** on an article opens a searchable parent-page picker. Choose **Top level** to remove its parent. You can also drag a sidebar page onto another page, or onto the page-count row to move it to the top level. A branch keeps all its subpages and story connections; cycles and parents outside the book are rejected.
- **New subpage** creates a draft beneath the current article, with the same optional templates as a top-level page. Breadcrumbs and the **Subpages** list let you move through the hierarchy.
- **Pin page**, or the pin beside a sidebar entry, adds it to **Pinned** for quick access. A pin is a shortcut; it does not move or duplicate the page.
- Add comma-separated **Tags** in **Edit article**. The bible filter searches names, aliases, prose, fields and tags; start a search with `#` to search tags only. Click an article's tag to filter the sidebar. Use **All / Draft / Canon** to narrow results; matching subpages retain their ancestors for context.
- The right-hand **Page explorer** provides section jumps, parent/subpage navigation and connected pages, including incoming connections. **Details & fields** can be expanded when needed without pushing the article text behind a long facts table.
- Hierarchy describes where a page is filed, independently of its story relationships or canon status. Organizing a page never promotes a draft or rewrites its prose. Existing flat books open without a migration or automatic content changes.
- Optional article fields `parentId`, `tags`, and `pinned` travel with JSON backups and are available through the loreDNA MCP. Browser-only navigation preferences do not change the book.

## Manuscript links

- Select words in the manuscript to show the floating formatting toolbar. Open **Link article**, search by article title or alias, and choose a result. Arrow keys and Enter work in the picker; Escape closes it. On an existing link, the toolbar offers **Change link** and **Remove article link**.
- Manuscript autosave links matching article titles and aliases throughout the book. Saving changes to an article's name or aliases also refreshes automatic references in every chapter, including chapters that are not currently open.
- Matching is case-insensitive and uses whole words: `Iven` does not match inside `given`. Longer names win over shorter overlapping aliases. Names split across bold or italic text still match; matches do not cross paragraphs or hard breaks. Unicode canonical equivalents match, while accent differences require aliases.
- If two articles share a matching name or alias, that span stays unlinked until the author chooses a target. Manual links keep their chosen target even if the text matches another article. Old saved links are treated as manual.
- Removing a link explicitly keeps that passage unlinked on later saves. Selecting it and linking manually clears that preference. These choices and automatic link metadata persist in project backups. Automatic links update marks without changing prose, formatting, or the active selection.

## Manuscript editor

The chapter toolbar provides bold, italic, underline, strikethrough, 8–72 pt text, alignment, bulleted and numbered lists, block quotes, and line spacing. Paragraphs start with a half-inch first-line indent; toggle it off for individual paragraphs. Lists and centered/right-aligned paragraphs do not indent. New paragraphs inherit the current settings. The reset formatting button restores 12 pt text and 1.5 spacing while keeping article links. Standard keyboard shortcuts work, including Ctrl/Cmd+B, I, U, Z and Shift+Z.

**Page view · PDF** opens a read-only, paginated view of the current manuscript. Choose the whole book or current chapter, US Letter or A4, and a zoom level; use the arrows to turn pages. **Download PDF** downloads the exact document shown. **Back to editor** returns to writing. You can also reach it through **Export your writing → PDF manuscript**. Manual page breaks are available in the toolbar or with Ctrl/Cmd+Enter; new chapters start on a new page. PDFs contain manuscript text and chapter headings, without story-bible notes, reference links, or scene planning metadata.

Font sizes, paragraph settings, lists, and page breaks survive autosave and JSON backups. AI replacements retain shared emphasis/font size and the first selected paragraph’s settings. PDF creation and rendering happen in the browser; the fonts and PDF libraries are served locally and load when needed. The bundled Liberation Serif fonts include their SIL Open Font License in `public/fonts/LICENSE.txt`.

## AI editor tune up

Highlight a passage in the manuscript and click **AI editor tune up**, next to **Link article**. Choose **Light polish**, **Tighten**, **More vivid**, or **Natural dialogue**, optionally add your own direction, then click **Suggest rewrite**. Review the original and suggestion together. **Try another** requests a fresh version; **Keep original** dismisses it; **Apply suggestion** replaces only the captured passage. One Undo restores the original, including its formatting and links.

To enable it:

```sh
cp .env.example .env
```

Set `OPENAI_API_KEY` in that local file, then restart the development or preview server. `OPENAI_MODEL` defaults to `gpt-6.1-terra` and can be changed to a model available to your account that supports the Responses API and structured outputs. The local server holds the key; the browser never receives it. Never use a `VITE_` prefix for secrets. `.env` files are ignored by Git; the empty `.env.example` is safe to share. API usage is billed to your OpenAI account.

Only clicking **Suggest rewrite** or **Try another** sends content to OpenAI: the selection (up to 6,000 characters), up to 1,200 surrounding characters on each side, your editing direction, and optionally up to four relevant established-canon notes (900 characters each). Matching notes are listed in the dialog and can be excluded. Draft articles and unrelated books are excluded. Suggestions are session-only until applied. Requests use `store: false`; this disables API response retrieval storage, not all provider retention. See the [Responses API documentation](https://developers.openai.com/api/reference/resources/responses/methods/create) and [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

Closing the dialog or cancelling aborts the request. A changed passage invalidates the saved selection, so a late response cannot overwrite different text. Replacement prose is inserted as text, never executable markup. Shared emphasis is retained and automatic article links are refreshed; mixed emphasis and manual links within the rewritten passage may need adjusting. Missing credentials, timeouts, refusals, and API errors leave the manuscript unchanged. No fallback or simulated AI responses are used in the app.

## Articles and templates

- **New article** in the sidebar always starts blank. The adjacent arrow offers **New character**, **New location**, and any templates you create.
- Open **Templates** in the story bible to create, edit, duplicate, or delete a template. Choose its name, article type, field labels, default values, and optional starter text. Types are unrestricted: Spell, Relationship, Organization, or anything else the author needs.
- Templates copy their starting content into each new article. Editing or deleting a template does not modify existing articles. **Save as template** turns an existing article's type, fields, and text into another starting point; it does not inherit identity, aliases, connections, or canon status.
- New articles begin as **Draft**. Promote them to **Established canon** in the article editor. The sample fact and world-rule checks exclude draft entries; the manuscript possession check is independent of bible status. Custom types and fields are editable but do not add new AI checks to the limited demo engine.
- Article and template forms require an explicit save. Unsaved changes are protected when navigating away or closing their editor. Saved project changes persist to the local book file automatically, with browser recovery for pending changes. Templates are included in JSON project backups, and older backups without templates or canon status remain supported.

## What the continuity demo actually does

The **Check continuity** feature remains a local rules demo, separate from the OpenAI passage editor. Its visible “Demo engine · local rules” label distinguishes these checks from an AI review. Three deterministic rules inspect the actual current content:

- Mara's explicit eye-color description versus her structured **Eyes** fact.
- Explicit loss of the brass key followed by use without a recognized recovery (reported as a question).
- An explicit memory-restoration passage versus saltbinding's structured **Memory** rule.

Rules recognize specific phrases and do not understand arbitrary prose, unreliable narration, flashbacks, or inferred off-page events. Fixing a rule's trigger is not evidence that the whole story is consistent. Chapter checks use the other chapters for context but report affected passages only within the selected scope. Review coverage, time, and stale state are shown. Intentional exceptions apply to that review; rerunning produces a fresh review.

## Data and persistence

- Manuscript edits and saved article/template changes autosave to one JSON file per book in `projects/` after a short debounce. Writes are serialized and replace files atomically. The local Vite development/preview server provides the file API; no external service is involved.
- Pending changes also receive a per-book browser recovery copy. A reload recovers it and retries the file save. Failed saves are visible and prevent switching away; **Try saving again** retries, and export remains available. Closing with pending changes prompts the browser’s unsaved-work warning. Browser recovery depends on available localStorage; it is not a backup.
- Invalid project files are preserved and reported. Book files are excluded from source control. Back up the `projects/` folder or export individual books. Multiple browser tabs and Storyforge can use the same library. Saves require the last read revision; a conflict preserves the browser draft and rejects the stale save. Edits are not automatically merged. Use Load latest saved book after exporting unsaved work to resolve a conflict.
- JSON backups contain editable chapter HTML, bible articles, facts, links, and author-defined templates. Imports validate the full shape and require confirmation. Text export removes editor link markup and preserves paragraphs. DOCX/EPUB export is not implemented.
- Continuity reviews are session-only and run locally. Manuscript content is sent to OpenAI only when you request an AI rewrite, as described above. Google Fonts supplies the optional display fonts; serif/system fallbacks remain usable without it.

## Structure

- `src/LibraryApp.tsx`: library loading, active-book selection, and file-save coordination.
- `src/components/ProjectPicker.tsx`: searchable book menu, covers, and new-book dialog.
- `src/lib/projects.ts`: file API client, legacy migration, last-book preference, and draft recovery.
- `server/projects.ts`: validated local JSON file service for both development and production preview.
- `src/App.tsx`: workspace, navigation, search, bible editing, review state, import/export controls.
- `src/components/ManuscriptEditor.tsx`: Tiptap editor, reference marks, evidence decorations.
- `src/components/ManuscriptSelectionMenu.tsx`: floating formatting toolbar and searchable article picker.
- `src/components/AiTuneUpDialog.tsx`: editing styles, scoped context, suggestion comparison, and explicit apply/dismiss.
- `src/lib/tuneUp.ts`: mapped passage anchors, canon selection, safe replacement, and undo boundaries.
- `server/ai.ts`: server-only OpenAI Responses integration, validation, timeouts, and cancellation.
- `src/lib/articleMatching.ts`: Unicode-aware name/alias matching and ambiguity handling.
- `src/lib/articleLinks.ts`: reference marks, unlink preferences, and whole-book link refresh on save.
- `src/components/ArticleTools.tsx`: article creation, article editor, and template library.
- `src/lib/articles.ts`: blank articles, starter templates, and independent content copies.
- `src/components/BibleNavigator.tsx`: type groups, page tree, pins, filters, move picker, breadcrumbs and page explorer.
- `src/lib/bibleOrganization.ts`: hierarchy validation, safe subtree moves, search and tag normalization.
- `src/data.ts`: fictional manuscript and seven interconnected bible articles.
- `src/lib/continuity.ts`: sample checks, reference detection, text extraction, revision fingerprint.
- `src/lib/storage.ts`: defensive persistence, validated backup parsing, and downloads.
- `tests/`: continuity, source-linking, and storage/export regression tests.

## Deliberate scope

This prototype demonstrates the writing/review loop and a customizable story bible. Adding chapters, article deletion, AI-inferred references, AI continuity review, accounts, server synchronization, multi-user editing, timeline/graph views, and production-grade long-document performance are future work. Link hover previews currently use text tooltips.

For a future whole-book AI review, retain revisioned source anchors, separate approved facts from inferred proposals, and evaluate findings against known contradictions and intentional exceptions. Whole-book coverage must be tracked explicitly.

## Verification

`npm test` runs regression tests covering continuity rules, Unicode and ambiguous name matching, article links, template independence, legacy backups, separate book files, atomic writes, request validation, browser migration, failed-save recovery, safe AI request handling, selection anchoring, and undoable passage replacement. AI tests mock OpenAI; they do not make paid requests. `npm run build` runs strict TypeScript checks and creates the production bundle.

The main writing, library, template, linking, import/export, and review flows have also been checked in desktop and mobile browsers. Local QA exports and screenshots are intentionally excluded from the repository because they can contain story content.
