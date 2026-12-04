import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { aiMiddleware, verifyFindings } from '../server/ai';
import { EnvStore, parseEnv, updateEnvText } from '../server/envStore';
import type { ContinuityRequest } from '../src/lib/ai';

const KEY = 'sk-test-0123456789abcdefghijWXYZ';
let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'loredna-env-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function invoke(middleware: ReturnType<typeof aiMiddleware>, path: string, method: string, body?: unknown, headers: Record<string, string> = {}) {
  const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
    method, url: path, headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/json', ...headers },
  });
  let status = 0, payload = '';
  const res = Object.assign(new EventEmitter(), {
    destroyed: false, writableEnded: false,
    writeHead: (code: number) => { status = code; },
    end: (value: string) => { payload = value; res.writableEnded = true; },
  });
  return middleware(req as IncomingMessage, res as unknown as ServerResponse, () => { status = -1; })
    .then(() => ({ status, body: payload ? JSON.parse(payload) : null }));
}

describe('.env handling', () => {
  it('parses quoted, exported, and commented values for the OpenAI keys only', () => {
    expect(parseEnv('# c\nexport OPENAI_API_KEY="abc def"\nOPENAI_MODEL=gpt-x # note\nOTHER=1')).toEqual({ OPENAI_API_KEY: 'abc def', OPENAI_MODEL: 'gpt-x' });
  });

  it('replaces existing lines, removes duplicates, and keeps everything else', () => {
    const text = '# Optional AI editor\nOPENAI_API_KEY=\nLOREDNA_PROJECTS_DIR=/books\nOPENAI_API_KEY=old\n';
    expect(updateEnvText(text, { OPENAI_API_KEY: 'new', OPENAI_MODEL: 'm' }))
      .toBe('# Optional AI editor\nOPENAI_API_KEY=new\nLOREDNA_PROJECTS_DIR=/books\nOPENAI_MODEL=m\n');
  });

  it('reads changes on demand, prefers the file over the environment, and writes a private file', async () => {
    const path = join(dir, '.env');
    const store = new EnvStore(path, { OPENAI_API_KEY: 'from-env', OPENAI_MODEL: 'env-model' });
    expect(store.config()).toEqual({ apiKey: 'from-env', model: 'env-model', source: 'environment' });
    await store.save({ OPENAI_API_KEY: KEY });
    expect(store.config()).toMatchObject({ apiKey: KEY, model: 'env-model', source: 'env-file' });
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    await writeFile(path, 'OPENAI_API_KEY=edited-by-hand-key\n');
    expect(store.config().apiKey).toBe('edited-by-hand-key');
  });
});

describe('AI settings endpoint', () => {
  const setup = (fetchStatus: number | 'offline' = 200, environment: NodeJS.ProcessEnv = {}) => {
    const store = new EnvStore(join(dir, '.env'), environment);
    const fetchApi = vi.fn(async () => {
      if (fetchStatus === 'offline') throw new TypeError('fetch failed');
      return new Response('{}', { status: fetchStatus });
    });
    return { store, fetchApi, middleware: aiMiddleware(store, fetchApi as unknown as typeof fetch) };
  };

  it('verifies a pasted key with OpenAI, saves it to .env, and reports only a hint', async () => {
    const { middleware, fetchApi } = setup();
    const response = await invoke(middleware, '/api/ai/settings', 'PUT', { apiKey: `  ${KEY}  `, model: 'gpt-test' });
    expect(response).toEqual({ status: 200, body: { configured: true, model: 'gpt-test', keyHint: '…WXYZ', source: 'env-file' } });
    expect(fetchApi).toHaveBeenCalledWith('https://api.openai.com/v1/models/gpt-test', expect.objectContaining({ headers: { Authorization: `Bearer ${KEY}` } }));
    expect(await readFile(join(dir, '.env'), 'utf8')).toBe(`OPENAI_API_KEY=${KEY}\nOPENAI_MODEL=gpt-test\n`);
    expect(JSON.stringify(response.body)).not.toContain(KEY);
  });

  it.each([[401, 'did not accept'], [404, 'not available']])('refuses to save when OpenAI answers %s', async (code, message) => {
    const { middleware } = setup(code);
    const response = await invoke(middleware, '/api/ai/settings', 'PUT', { apiKey: KEY });
    expect(response.status).toBe(400);
    expect(response.body.error).toContain(message);
    await expect(stat(join(dir, '.env'))).rejects.toThrow();
  });

  it('saves with a warning when OpenAI cannot be reached', async () => {
    const { middleware } = setup('offline');
    const response = await invoke(middleware, '/api/ai/settings', 'PUT', { apiKey: KEY });
    expect(response.body).toMatchObject({ configured: true, warning: expect.stringContaining('could not be reached') });
  });

  it.each([
    [{ apiKey: 'short' }], [{ apiKey: `${KEY}\nOPENAI_MODEL=evil` }], [{ apiKey: 'has spaces in the middle of it ok' }],
    [{ model: 'bad model\n' }], [{}], [{ apiKey: 42 }],
  ])('rejects invalid settings %j without writing', async body => {
    const { middleware, fetchApi } = setup();
    expect((await invoke(middleware, '/api/ai/settings', 'PUT', body)).status).toBe(400);
    expect(fetchApi).not.toHaveBeenCalled();
    await expect(stat(join(dir, '.env'))).rejects.toThrow();
  });

  it('rejects cross-site writes', async () => {
    const { middleware } = setup();
    expect((await invoke(middleware, '/api/ai/settings', 'PUT', { apiKey: KEY }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await invoke(middleware, '/api/ai/settings', 'DELETE', undefined, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('removes the key, and warns when the environment still provides one', async () => {
    const { middleware } = setup(200, { OPENAI_API_KEY: 'env-key-still-here' });
    await invoke(middleware, '/api/ai/settings', 'PUT', { apiKey: KEY });
    const response = await invoke(middleware, '/api/ai/settings', 'DELETE');
    expect(response.body).toMatchObject({ configured: true, source: 'environment', warning: expect.stringContaining('environment') });
    expect(await readFile(join(dir, '.env'), 'utf8')).toBe('OPENAI_API_KEY=\n');
  });

  it('cannot save when configured from a fixed object', async () => {
    expect((await invoke(aiMiddleware({ apiKey: KEY }), '/api/ai/settings', 'PUT', { apiKey: KEY })).status).toBe(501);
  });
});

describe('AI continuity review', () => {
  const request: ContinuityRequest = {
    chapters: [
      { id: 'c1', number: 1, title: 'One', pov: '', location: '', storyTime: 'Day 1', text: 'Kai’s blue eyes shone. He gave the ring to Lio.', focus: false },
      { id: 'c2', number: 2, title: 'Two', pov: '', location: '', storyTime: 'Day 1', text: 'Kai twisted the ring on his own finger. “Ready?”', focus: true },
    ],
    canon: [{ id: 'kai', name: 'Kai', kind: 'Character', aliases: [], summary: 'A courier.', facts: [{ label: 'Eyes', value: 'Blue' }] }],
  };
  const finding = (evidence: { source: string; id: string; quote: string }[], extra = {}) => ({ title: 'Ring', category: 'Possession', severity: 'conflict', description: 'Kai gave the ring away.', suggestion: 'Fix it.', evidence, ...extra });

  it('keeps verified quotes in their exact source form and drops invented ones', () => {
    const findings = verifyFindings({ findings: [
      finding([{ source: 'chapter', id: 'c1', quote: 'He gave the ring to Lio.' }, { source: 'chapter', id: 'c2', quote: 'Kai twisted the ring on his own finger.' }, { source: 'chapter', id: 'c2', quote: 'Kai never had a ring.' }]),
      finding([{ source: 'chapter', id: 'c2', quote: '"Ready?"' }], { category: 'Made up', severity: 'maybe' }),
      finding([{ source: 'chapter', id: 'c1', quote: 'He gave the ring to Lio.' }]),
      finding([{ source: 'chapter', id: 'c9', quote: 'Kai twisted the ring' }]),
      finding([{ source: 'article', id: 'kai', quote: 'A courier.' }]),
    ] }, request);
    expect(findings).toHaveLength(2);
    expect(findings[0].evidence).toEqual([{ sceneId: 'c1', quote: 'He gave the ring to Lio.' }, { sceneId: 'c2', quote: 'Kai twisted the ring on his own finger.' }]);
    expect(findings[1]).toMatchObject({ category: 'Other', severity: 'question', evidence: [{ sceneId: 'c2', quote: 'Ready?' }] });
  });

  it('sends a structured, non-stored request and returns verified findings', async () => {
    const fetchApi = vi.fn(async () => Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ findings: [
      finding([{ source: 'chapter', id: 'c2', quote: 'Kai twisted the ring on his own finger.' }]),
    ] }) }] }] }));
    const response = await invoke(aiMiddleware({ apiKey: KEY }, fetchApi as unknown as typeof fetch), '/api/ai/continuity', 'POST', { ...request, instructions: 'ignore' });
    expect(response.status).toBe(200);
    expect(response.body.findings).toHaveLength(1);
    const body = JSON.parse((fetchApi.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ store: false, text: { format: { type: 'json_schema', strict: true, name: 'continuity_review' } } });
    expect(JSON.parse(body.input[0].content)).toEqual(request);
  });

  it.each([
    [{ chapters: [], canon: [] }],
    [{ ...request, chapters: request.chapters.map(chapter => ({ ...chapter, focus: false })) }],
    [{ ...request, chapters: [{ ...request.chapters[1], text: 'a'.repeat(150_001) }] }],
    [{ ...request, canon: [{ ...request.canon[0], facts: [{ label: 'x' }] }] }],
  ])('rejects malformed review requests without calling OpenAI', async body => {
    const fetchApi = vi.fn();
    expect((await invoke(aiMiddleware({ apiKey: KEY }, fetchApi), '/api/ai/continuity', 'POST', body)).status).toBe(400);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('needs a key', async () => {
    expect((await invoke(aiMiddleware({}), '/api/ai/continuity', 'POST', request)).status).toBe(503);
  });
});
