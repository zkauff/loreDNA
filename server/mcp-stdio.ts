import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLoreDnaServer } from './mcp';

const directory = process.env.LOREDNA_PROJECTS_DIR
  ? resolve(process.env.LOREDNA_PROJECTS_DIR)
  : fileURLToPath(new URL('../projects', import.meta.url));
const server = createLoreDnaServer(directory);
await server.connect(new StdioServerTransport());
