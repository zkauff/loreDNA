# loreDNA proof of concept

A local writing workspace combining a manuscript editor, story bible, and continuity review. Built with React, TypeScript, Vite, and Tiptap. Core writing features need no account, API key, or separate LegendKeeper installation. Optional AI editing uses your own OpenAI API key.

## Storyforge integration

Use Storyforge with the local loreDNA MCP to read your saved books, search canon and scenes, apply scoped edits, and keep session checkpoints. See [MCP_SETUP.md](./MCP_SETUP.md) for installation, tools, verification, and the separate ChatGPT web tunnel setup. The MCP does not need an AI API key.

Writes from the app and MCP use database locks and revision checks. After a Storyforge edit, use **Export your writing → Load latest saved book**. Export any unsaved tab edits before loading; stale saves are rejected rather than replacing a newer book revision.

## Run

Install **Node.js 22.13 or newer** (with npm), Git, and Docker, then run:

```sh
git clone https://github.com/zkauff/loreDNA.git
cd loreDNA
npm ci
cp .env.example .env   # then set LOREDNA_DB_PASSWORD in .env
docker compose up -d --wait
npm run dev
```

Docker is only used to run MariaDB. To use a MariaDB server you already have (10.6 or newer; tested with 11.8), skip the `docker compose` step, create an empty `utf8mb4` database and a user with full access to it, and put its host, port, name, user and password in `.env`. loreDNA creates its tables on first use.

**Upgrading from a version that saved JSON files?** Run `npm run db:import` once, before opening the app. It copies every book and earlier version from `projects/` into MariaDB, leaves the files unchanged, and never replaces a book already in the database. Until then the app shows a reminder instead of opening an empty library.

Open **http://127.0.0.1:5173/**. A fresh checkout starts with the original fictional demo, **The Salt Archive**. Create your own book from the book menu. Your books are saved in your MariaDB database. `.env`, exported backups and local QA captures are excluded from Git. No author's saved story files are distributed in this repository.

To check, build, and serve the production version:

```sh
npm test
npm run build
npm run preview
```

The production build is in `dist/`. `npm run preview` serves it at **http://127.0.0.1:4173/**, including the same book API. Serving only the static `dist/` folder does not provide book storage or the AI endpoint. Both servers bind to this computer's loopback interface; this prototype is intended for local use.

On systems with Bash, `bash scripts/run.sh` is an optional launcher that installs missing dependencies and starts the development server. Pass `build`, `test`, or `preview` to run those commands.

## Try the complete workflow

1. Read and edit **The Salt Archive**, a fictional three-chapter manuscript, in continuous or chapter view. Bold, italic, undo, and redo work.
2. Click a linked character or place to inspect its bible article. Select manuscript text to reveal a floating bold/italic/link toolbar; **Link article** opens a searchable article picker.
3. Open the story bible, follow its related articles and chapter backlinks, and edit an article's name, type, aliases, summary, prose, fields, connections, and canon status. Use **Save article** to keep changes.
4. Click **Check continuity**. The seeded project returns three findings from its story bible facts, each with source passages. Click evidence to open the article or highlight the manuscript paragraph. Mark a deliberate exception **intentional**, or restore it later.
5. Change “Mara’s brown eyes” to “Mara’s grey eyes” in chapter one. The review becomes stale; rerunning the check removes that finding. Changing the character article's Eyes fact also changes the check's result.
6. Search with the sidebar control or Ctrl/Cmd+K. Chapter results show a highlighted excerpt and match count; arrow keys and Enter choose a result, which opens and highlights that passage. Use focus mode (Ctrl/Cmd+.) to hide the surrounding panels; Escape restores them. Ctrl/Cmd+/ lists every keyboard shortcut.
7. Use the sidebar export icon for a plain-text manuscript, complete JSON backup, or backup restoration. Restoring a backup or resetting the sample explicitly asks before replacing the current project.

## Your book library

- Click the book cover/title at the upper left to open **Your books**. The menu shows each book’s cover, title, subtitle, chapter/word counts, and a check on the current book. Search by title or subtitle. Arrow keys navigate, Enter selects, and Escape or clicking outside closes the menu.
- **Book details** in the book menu, or the settings icon beside the manuscript title, renames the current book or changes its subtitle. The book keeps its original ID, which comes from the title it was created with (`testing-story`, then `testing-story-1` for another book with that title).
- Each book reopens where you left it in this browser: manuscript or bible, the selected chapter and article, and continuous or chapter view.
- Covers are solid colors. Use **Book color** in the book menu to pick a swatch or a custom color for the current book; it autosaves with the project and travels with JSON backups. You can also choose a color when creating a book.
- **New book** starts a separate manuscript with one blank chapter, an empty story bible, and independent starter templates. **Import book** adds an existing JSON backup as another book without replacing any current book.
- **Delete book** in the book menu permanently removes the current book with its chapters, articles, its own templates and its earlier versions. It asks you to type the title first and offers **Export backup**; there is no undo. Other books and shared templates are unaffected. If you delete your last book, the library stays empty until you create another. Storyforge cannot delete books.
- Books live in MariaDB. To add several JSON backups at once, run `npm run db:import -- <folder>` and reload. See `projects/README.md` for filename requirements.
- Switching waits for current manuscript changes to be saved. Unsaved article forms still ask whether to keep editing or discard. Each book opens with its own editor state, articles, templates, and a fresh continuity review. The last selected book reopens on reload.
- The first visit migrates the old browser-saved project into its own book without deleting its old browser copy; deleting that book removes the old copy too. A fresh library with no existing project opens the fictional sample.
- Export/restore and sample reset apply only to the current book. To add a backup without replacing anything, use **Import book** in the book menu.

## Organizing the story bible

- **Delete** on an article asks first and says what will change: its subpages move up to its parent, other articles' connections to it are removed, and manuscript links to it become plain text. Prose is never changed. Deletion cannot be undone; export a backup first if you might want it back.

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

Drag chapters in the sidebar to reorder them, or use the pencil for details, order and deletion. In **Chapter** view, previous/next buttons at the end of each chapter move through the book. The status bar shows the current chapter's word count and how many words the book has gained or lost since you opened it. Saving is automatic; Ctrl/Cmd+S saves immediately.

The chapter toolbar provides bold, italic, underline, strikethrough, 8–72 pt text, alignment, bulleted and numbered lists, block quotes, and line spacing. Paragraphs start with a half-inch first-line indent; toggle it off for individual paragraphs. Lists and centered/right-aligned paragraphs do not indent. New paragraphs inherit the current settings. The reset formatting button restores 12 pt text and 1.5 spacing while keeping article links. Standard keyboard shortcuts work, including Ctrl/Cmd+B, I, U, Z and Shift+Z.

**Page view · PDF** opens a read-only, paginated view of the current manuscript. Choose the whole book or current chapter, US Letter or A4, and a zoom level; use the arrows to turn pages. **Download PDF** downloads the exact document shown. **Back to editor** returns to writing. You can also reach it through **Export your writing → PDF manuscript**. Manual page breaks are available in the toolbar or with Ctrl/Cmd+Enter; new chapters start on a new page. PDFs contain manuscript text and chapter headings, without story-bible notes, reference links, or scene planning metadata.

Font sizes, paragraph settings, lists, and page breaks survive autosave and JSON backups. AI replacements retain shared emphasis/font size and the first selected paragraph’s settings. PDF creation and rendering happen in the browser; the fonts and PDF libraries are served locally and load when needed. The bundled Liberation Serif fonts include their SIL Open Font License in `public/fonts/LICENSE.txt`.

## AI editor tune up

Highlight a passage in the manuscript and click **AI editor tune up**, next to **Link article**. Choose **Light polish**, **Tighten**, **More vivid**, or **Natural dialogue**, optionally add your own direction, then click **Suggest rewrite**. Review the original and suggestion together. **Try another** requests a fresh version; **Keep original** dismisses it; **Apply suggestion** replaces only the captured passage. One Undo restores the original, including its formatting and links.

To enable it, click the key icon (**AI settings**) in the top bar, or use the setup box in the tune-up dialog, and paste your OpenAI API key. loreDNA checks the key against the selected model with OpenAI, then saves `OPENAI_API_KEY` (and `OPENAI_MODEL`, if you change it) to `.env` in the loreDNA folder, created with owner-only permissions. A rejected key or unavailable model is not saved. **Remove** blanks the key in `.env`. Changes take effect immediately; no restart is needed. You can also edit `.env` by hand (`cp .env.example .env`); the server rereads it on each request. A key set in the environment that starts loreDNA is used when `.env` has none.

`OPENAI_MODEL` defaults to `gpt-6.1-terra` and can be any model available to your account that supports the Responses API and structured outputs. The local server holds the key; the browser only ever sees its last four characters. Vite's own `.env` loading is turned off (`envDir: false`) so saving a key does not restart the server or reload the page; never use a `VITE_` prefix for secrets. `.env` files are ignored by Git; the empty `.env.example` is safe to share. API usage is billed to your OpenAI account.

Only clicking **Suggest rewrite** or **Try another** sends content to OpenAI: the selection (up to 6,000 characters), up to 1,200 surrounding characters on each side, your editing direction, and optionally up to four relevant established-canon notes (900 characters each). Matching notes are listed in the dialog and can be excluded. Draft articles and unrelated books are excluded. Suggestions are session-only until applied. Requests use `store: false`; this disables API response retrieval storage, not all provider retention. See the [Responses API documentation](https://developers.openai.com/api/reference/resources/responses/methods/create) and [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

Closing the dialog or cancelling aborts the request. A changed passage invalidates the saved selection, so a late response cannot overwrite different text. Replacement prose is inserted as text, never executable markup. Shared emphasis is retained and automatic article links are refreshed; mixed emphasis and manual links within the rewritten passage may need adjusting. Missing credentials, timeouts, refusals, and API errors leave the manuscript unchanged. No fallback or simulated AI responses are used in the app.

## Articles and templates

- **New article** in the sidebar always starts blank. The adjacent arrow offers **New character**, **New location**, and any templates you create.
- Open **Templates** in the story bible to create, edit, duplicate, or delete a template. Choose its name, article type, field labels, default values, and optional starter text. Types are unrestricted: Spell, Relationship, Organization, or anything else the author needs.
- **Available in** decides where a template is offered. **This book only** suits something like a magic spell; **All my books** suits types many stories need, like technologies. Change it later by editing the template. Moving one to a single book removes it from the others, and articles already made from it never change.
- New books still start with their own Character and Location templates. If you share a template with the same name, it takes the place of any copy you have not edited.
- “All my books” means every book owned by the same user. loreDNA has no accounts yet, so today that is every book you create.
- Templates copy their starting content into each new article. Editing or deleting a template does not modify existing articles. **Save as template** turns an existing article's type, fields, and text into another starting point; it does not inherit identity, aliases, connections, or canon status.
- New articles begin as **Draft**. Promote them to **Established canon** in the article editor. Continuity checks compare the manuscript only with canon articles' facts; drafts are still used to notice a description that changes between chapters. Possession checks apply to any article whose type names an object (Object, Item, Weapon, Artifact, Relic, Tool…).
- Article and template forms require an explicit save. Unsaved changes are protected when navigating away or closing their editor. Saved project changes persist to the database automatically, with browser recovery for pending changes. A book’s own templates are included in its JSON backup (templates for all your books are only in `npm run db:export`), and older backups without templates or canon status remain supported.

## What the continuity check does

**Check continuity** always runs story bible checks on this computer, driven by your own articles rather than the sample book:

- **Eye and hair color.** “Elena’s green eyes” or “Tomas had black hair” is compared with a canon fact labelled *Eyes*, *Eye color* or *Hair*, or with a fact that describes it (“Appearance: red hair, a scar”). Close synonyms count as a match (auburn/red, silver/grey). With no fact, a description that differs from the first one in the manuscript is raised as a question.
- **Lost objects.** For object-type articles: lost, destroyed, or thrown into/away, then used (“drew the Sunblade”, “unlocked … with the key”) before any recovery. Reported as a question.
- **“Cannot” rules.** Any canon fact like “Veilcraft cannot heal mortal wounds” is checked against sentences that name the subject, use that verb, and mention the same thing, unless the sentence is negated or hypothetical. Reported as a question.
- **Deaths.** A canon character whose *Status*, *Fate*, or similar fact says dead, who later speaks or acts. The death point comes from “chapter 12” in the fact, “before the story”, or the first “X died” / “X was killed” sentence in the manuscript. Memories, dreams, and letters are ignored.

These are pattern checks on explicit sentences; they do not understand pronouns, implication, or off-page events. Adding facts to your articles is the best way to widen what they catch.

**Also run an AI review** (in the Review panel, once a key is set) sends the chapters in scope to OpenAI for a broader reading: timelines, travel, relationships, knowledge, and anything else the rules miss. Each request includes the chapters under review, as much of the preceding text as fits for context, and canon articles those chapters mention, plus every world-rule-like article; draft articles are never sent. Long books are split into several requests of up to about 150,000 characters each, with progress shown and a **Cancel review** button. Every AI finding must quote its evidence; the server discards findings whose quotes are not found verbatim (allowing for curly quotes and spacing) in the text that was sent, or that cite only context chapters. AI findings carry an **AI** label and skip passages a story bible check already reported. If the AI fails partway, the panel says so and keeps the story bible findings. Requests use `store: false`. Chapter checks use the other chapters for context but report affected passages only within the selected scope. Review coverage, time, and stale state are shown. Intentional exceptions apply to that review; rerunning produces a fresh review.

## Data and persistence

- Manuscript edits and saved article/template changes autosave to MariaDB after a short debounce. Each save is one transaction that updates only the changed chapters, articles and templates. The local Vite development/preview server provides the book API; the browser never connects to the database.
- Tables: `users`, `books`, `scenes` (chapters), `articles`, `article_templates` (for one book), `user_templates` (for all your books), and `book_history` (versions replaced by Storyforge edits). Lists such as aliases and facts are JSON columns. **Delete book** in the app also removes the book’s history; deleting a row from `books` in SQL removes its chapters, articles and templates but keeps its history.
- Books, shared templates and history each have a `user_id`, and the server only reads and writes the current user’s rows. Until accounts exist, that is always the `local` user. Databases from before this are upgraded automatically at the next start, with everything assigned to `local`.
- A new chapter’s ID is its number when you add it (`chapter-3`, or `chapter-3-1` if that is taken). Reordering changes the number but not the ID, so notes that cite a chapter stay correct. A new article’s ID comes from its name in the same way (`magic-spell`, then `magic-spell-1`) and stays the same if you rename it.
- `npm run db:browse` opens a read-only prompt for looking through those tables, including while the app is running. Type `help` there for commands.
- Pending changes also receive a per-book browser recovery copy. A reload recovers it and retries the save. Failed saves are visible and prevent switching away; **Try saving again** retries, and export remains available. Closing with pending changes prompts the browser’s unsaved-work warning. Browser recovery depends on available localStorage; it is not a backup.
- Damaged books are left untouched and reported. `npm run db:export` writes every book, earlier version and shared template as JSON to a new folder in `backups/`; `npm run db:import -- <folder>` restores it into an empty database. `docker compose down -v` deletes the database, so export first. Multiple browser tabs and Storyforge can use the same library. Saves require the last read revision; a conflict preserves the browser draft and rejects the stale save. Edits are not automatically merged. Use Load latest saved book after exporting unsaved work to resolve a conflict.
- JSON backups contain editable chapter HTML, bible articles, facts, links, and author-defined templates. Imports validate the full shape and require confirmation. Text export removes editor link markup and preserves paragraphs. DOCX/EPUB export is not implemented.
- Continuity reviews are session-only. Story bible checks run locally. Manuscript content is sent to OpenAI only when you request an AI rewrite or turn on **Also run an AI review**, as described above. Google Fonts supplies the optional display fonts; serif/system fallbacks remain usable without it.

## Structure

- `src/LibraryApp.tsx`: library loading, active-book selection, and save coordination.
- `src/components/ProjectPicker.tsx`: searchable book menu, covers, and new-book dialog.
- `src/lib/projects.ts`: book API client, legacy migration, last-book preference, and draft recovery.
- `server/projects.ts`: validated book store (transactions, revisions, history) and its HTTP API for both development and production preview.
- `server/database.ts`: MariaDB settings, connection and table definitions.
- `server/bookRows.ts`: lossless mapping between a book and its database rows.
- `server/bookFiles.ts`, `server/books-cli.ts`: JSON import and export commands.
- `src/App.tsx`: workspace, navigation, search, bible editing, review state, import/export controls.
- `src/components/ManuscriptEditor.tsx`: Tiptap editor, reference marks, evidence decorations.
- `src/components/ManuscriptSelectionMenu.tsx`: floating formatting toolbar and searchable article picker.
- `src/components/AiTuneUpDialog.tsx`: editing styles, scoped context, suggestion comparison, and explicit apply/dismiss.
- `src/lib/tuneUp.ts`: mapped passage anchors, canon selection, safe replacement, and undo boundaries.
- `server/ai.ts`: server-only OpenAI Responses integration (tune-ups, continuity review, key verification), validation, quote verification, timeouts, and cancellation.
- `server/envStore.ts`: reads and atomically updates the OpenAI settings in `.env`.
- `src/components/AiSettings.tsx`: AI settings dialog, key form, and shared AI status.
- `src/lib/aiContinuity.ts`: splits a review into bounded AI requests and labels AI findings.
- `src/lib/quotes.ts`: tolerant quote matching that returns the exact source text.
- `src/lib/articleMatching.ts`: Unicode-aware name/alias matching and ambiguity handling.
- `src/lib/articleLinks.ts`: reference marks, unlink preferences, and whole-book link refresh on save.
- `src/components/ArticleTools.tsx`: article creation, article editor, and template library.
- `src/lib/articles.ts`: blank articles, starter templates, template scopes, and independent content copies.
- `src/lib/userTemplates.ts`: API client for templates shared by all books.
- `src/components/BibleNavigator.tsx`: type groups, page tree, pins, filters, move picker, breadcrumbs and page explorer.
- `src/lib/bibleOrganization.ts`: hierarchy validation, safe subtree moves, search and tag normalization.
- `src/lib/articleDeletion.ts`: safe article deletion (reparenting, connection cleanup, manuscript unlinking).
- `src/lib/search.ts`: story search with per-chapter match counts and passage excerpts.
- `src/lib/workspaceState.ts`: per-book, browser-only memory of where the author left off.
- `src/components/WorkspaceDialogs.tsx`: book details, book and article deletion, and keyboard shortcut dialogs.
- `src/data.ts`: fictional manuscript and seven interconnected bible articles.
- `src/lib/continuity.ts`: story bible continuity checks, reference detection, text extraction, revision fingerprint.
- `src/lib/storage.ts`: defensive persistence, validated backup parsing, and downloads.
- `tests/`: continuity, source-linking, and storage/export regression tests.

## Deliberate scope

This prototype demonstrates the writing/review loop and a customizable story bible. AI-inferred references, accounts, server synchronization, multi-user editing, timeline/graph views, and production-grade long-document performance are future work. Link hover previews currently use text tooltips.

The AI continuity review has no evaluation set yet: it has not been measured against known contradictions or intentional exceptions, and intentional marks are not remembered between reviews.

## Verification

`npm test` runs regression tests covering continuity rules, Unicode and ambiguous name matching, article links, template independence, legacy backups, request validation, browser migration, failed-save recovery, safe AI request handling, selection anchoring, and undoable passage replacement. AI tests mock OpenAI; they do not make paid requests. Database tests are skipped unless a test server is available: `npm run test:db` runs the whole suite, including storage, import/export and MCP tests, against a disposable MariaDB container that is separate from your books. `npm run build` runs strict TypeScript checks and creates the production bundle.

The main writing, library, template, linking, import/export, and review flows have also been checked in desktop and mobile browsers. Local QA exports and screenshots are intentionally excluded from the repository because they can contain story content.
