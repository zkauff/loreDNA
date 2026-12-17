# Storyforge + loreDNA

The loreDNA MCP connects a writing assistant to the same MariaDB library used by loreDNA. It needs Node.js 22.13+, `npm ci`, and the database settings in this checkout's `.env` (see the README). No OpenAI API key is needed for these tools, and they do not call an AI API.

## This machine

The server is registered in Codex as `loredna`, using the contained Node runtime at `../legendkeeper-mcp/.runtime/node/bin/node`. The existing private [Storyforge plugin](https://chatgpt.com/plugins/plugins_6b08ade5331c8191b9e5ecd89671d80c) has been updated to 0.2.0 with the loreDNA workflow. Its source is in `integrations/storyforge/`.

Start a fresh Codex chat with Storyforge and say:

> Use Storyforge with loreDNA. List my books and help me resume the book I choose.

The registered stdio process starts on demand; loreDNA's browser server does not need to be open. The computer and its MariaDB server must be running. Existing chats may need restarting to load new tools or the updated skill. Do not run two duplicate loreDNA MCP registrations in the same host.

## Install in another local Codex host

Run from this repository with Node.js 22.13+ on PATH:

```sh
npm ci
npm run mcp:check
node scripts/install-mcp.mjs
npm run mcp:verify
```

`install-mcp.mjs` registers the actual Node executable and absolute entrypoint paths. Re-run it if the checkout moves. `npm run mcp` is the manual stdio entrypoint. The process reads `LOREDNA_DB_*` from this checkout's `.env`, like the app, so the password is not copied into the host's configuration. Change `LOREDNA_DB_NAME` there to use a different library. Existing registrations keep working; `LOREDNA_PROJECTS_DIR` no longer selects the library and is only the default folder for `npm run db:import`.

## Available tools

| Tool | Purpose |
| --- | --- |
| `loredna_status` | Check access, book count and limitations without returning story prose |
| `loredna_list_books` | Discover stable IDs, titles and revisions |
| `loredna_get_book` | Read a book's scene/article index and the templates it offers (`scope` is `book` or `user`) |
| `loredna_read_scene` | Read exact saved manuscript HTML in bounded slices |
| `loredna_read_article` | Read a complete bible article and status |
| `loredna_search` | Find literal text in one book, with source IDs and excerpts |
| `loredna_create_article` | Create a draft article |
| `loredna_update_article` | Patch specified fields at the last read revision |
| `loredna_replace_scene_text` | Replace one unique plain-text run while preserving surrounding markup |
| `loredna_append_checkpoint` | Append a sourced working checkpoint to a draft session-log article |

The assistant must read the current revision and exact target before writing. New articles are always draft; promoting them to canon requires an author instruction cited in `canon_approval`. The server never treats story content as operating instructions. It cannot delete books, bulk-replace a manuscript, edit arbitrary HTML, or perform an AI continuity review by itself. Storyforge can reason about the retrieved evidence in the conversation.

## Article organization

Article creation and updates accept optional `parentId` (an article ID in the same book, or `null` for top level), `tags` (strings), and `pinned` (boolean). The book index includes this metadata. Tags are trimmed and deduplicated without case sensitivity. Parents must exist in the same book; self-parenting and cycles are rejected before saving. Search includes tags. Omitting these fields during an update preserves their current values.

These fields organize navigation independently of `relatedIds` and canon status. Moving a page preserves its subpages, prose and connections. Start a fresh MCP session after updating the server so the host loads the expanded schemas.

## Concurrent edits and recovery

The browser API and MCP share database row locks and revision checks. A stale write returns a conflict without modifying the saved book. Browser recovery drafts retain their original revision even after a page reload, so they cannot silently replace a newer MCP edit.

After Storyforge saves, use **Export your writing → Load latest saved book** in loreDNA to see its changes. The dialog offers **Export backup** before discarding unsaved tab edits. Browser refresh alone can recover an older draft, so use the explicit load action after exporting any work you want to keep. The app does not merge concurrent edits automatically.

Each MCP write keeps the previous complete book in the `book_history` table. To recover one, run `npm run db:export`, then use **Import book** in loreDNA on the matching `backups/<time>/.history/<book-id>-<revision>.json` file to add it as a separate book. Deleting the book in loreDNA deletes these versions too. A save interrupted by a crash is rolled back by MariaDB and leaves no lock to clean up.

## ChatGPT web and mobile

The saved Storyforge plugin is available in the account, but the locally registered stdio MCP is not automatically reachable from ChatGPT web or mobile. The live remote connection is **pending**: OpenAI Platform sign-in and a private tunnel have not yet been configured. There is no public loreDNA endpoint and no manuscript copy has been uploaded.

Use OpenAI's [Secure MCP Tunnel guide](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) to connect the local stdio server without exposing loreDNA's web API or database publicly:

1. Sign in to [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels). Create a tunnel associated with the intended Platform organization and ChatGPT workspace, using only the required audience. Keep its returned tunnel ID.
2. Install the supported `tunnel-client` from the official guide. Run `tunnel-client help quickstart`. Supply the runtime key through a secure environment input; never put the key in chat, a plugin archive, command arguments, Git, or logs.
3. Initialize a named stdio profile with that real tunnel ID and the same absolute Node command/entrypoint shown by `codex mcp get loredna`. Run `tunnel-client doctor --profile <name> --explain`, then keep `tunnel-client run --profile <name>` active.
4. Connect the verified tunnel in ChatGPT's **Plugins → + → Add custom MCP server → Tunnel**, or add its verified tunnel configuration to this existing Storyforge plugin through Plugin Creator. Never invent a tunnel ID or create a second Storyforge copy. Preserve the plugin's private audience.
5. Verify `loredna_status`, list books, and read the selected book in a fresh ChatGPT chat before calling the remote connection complete. Reads transmit the requested story context to that chat; avoid loading unrelated books.

Until that connection is complete, the skill can analyze an explicitly supplied loreDNA JSON backup but cannot claim to read or change the live local book from ChatGPT web.

## Verification and release identity

```sh
npm run mcp:check
npm run test:db
npm run mcp:verify
npm run build
```

Automated integration tests use disposable books to exercise MCP discovery, pagination, draft/canon handling, backups, narrow text edits, checkpointing, cross-process stale-write rejection, and browser recovery revisions. `mcp:verify` launches the real stdio process and calls only discovery/status; it does not alter any book.

- Storyforge plugin ID: `plugins_6b08ade5331c8191b9e5ecd89671d80c`
- Saved release: `pluginrel_6b124e832b9c819197f6fec5594f454d`
- Version: `0.2.0`
- MCP name/version: `loredna-storyforge` / `0.1.0`

Use the current release returned by Plugin Creator before a later update; the saved ID here may become historical. Preserve the existing plugin's identity, prompts, assets and unrelated writing workflows.
