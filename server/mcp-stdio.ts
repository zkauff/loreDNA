import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openLibrary } from './library';
import { createLoreDnaServer } from './mcp';

const server = createLoreDnaServer(openLibrary(fileURLToPath(new URL('..', import.meta.url))));
await server.connect(new StdioServerTransport());
