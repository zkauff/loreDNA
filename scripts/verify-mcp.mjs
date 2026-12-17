import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const client = new Client({ name: 'loredna-verifier', version: '1.0.0' });
const transport = new StdioClientTransport({ command: process.execPath,
  args: ['--import', fileURLToPath(new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url)), fileURLToPath(new URL('../server/mcp-stdio.ts', import.meta.url))],
  cwd: root, env: Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith('LOREDNA_'))), stderr: 'inherit' });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  if (tools.length !== 10) throw new Error('Expected ten loreDNA tools.');
  const result = await client.callTool({ name: 'loredna_status', arguments: {} });
  if (result.isError || !result.structuredContent?.connected) throw new Error(result.structuredContent?.error ?? 'Library status check failed.');
  console.log(JSON.stringify({ verified: true, transport: 'stdio', tools: tools.map(t => t.name), status: result.structuredContent }, null, 2));
} finally { await client.close(); }
