import { afterEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { aiMiddleware, DEFAULT_AI_MODEL } from '../server/ai';
import { getAiStatus, suggestTuneUp, type TuneUpRequest } from '../src/lib/ai';

const request: TuneUpRequest = { selection: 'The rain fell very hard.', before: 'Night arrived. ', after: ' The street emptied.', mode: 'tighten', direction: 'Keep it simple.', canon: [] };
const suggestion = { rewrite: 'Rain hammered down.', explanation: 'Tighter wording and a stronger verb.' };
const providerResult = (value: unknown = suggestion) => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] });
function invoke(middleware: ReturnType<typeof aiMiddleware>, body: unknown = request, options: { path?: string; method?: string; headers?: Record<string, string>; raw?: boolean } = {}) {
  const req = Object.assign(Readable.from([Buffer.from(options.raw ? String(body) : JSON.stringify(body))]), {
    method: options.method ?? 'POST', url: options.path ?? '/api/ai/tune-up',
    headers: { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/json', ...options.headers },
  });
  let status = 0, payload = '', headers: unknown;
  const res = Object.assign(new EventEmitter(), {
    destroyed: false, writableEnded: false,
    writeHead: (code: number, value: unknown) => { status = code; headers = value; },
    end: (value: string) => { payload = value; res.writableEnded = true; },
  });
  const done = middleware(req as IncomingMessage, res as unknown as ServerResponse, () => { status = -1; })
    .then(() => ({ status, headers, body: payload ? JSON.parse(payload) : null }));
  return { done, res };
}

describe('local OpenAI boundary', () => {
  it('reports setup without exposing credentials and handles missing configuration', async () => {
    const fetchApi = vi.fn();
    const configured = aiMiddleware({ apiKey: 'secret-key', model: 'custom-model' }, fetchApi);
    expect((await invoke(configured, {}, { path: '/api/ai/status', method: 'GET' }).done).body).toEqual({ configured: true, model: 'custom-model', keyHint: '…-key', source: 'environment' });
    const unconfigured = aiMiddleware({}, fetchApi);
    expect((await invoke(unconfigured, {}, { path: '/api/ai/status', method: 'GET' }).done).body).toEqual({ configured: false, model: DEFAULT_AI_MODEL, keyHint: null, source: null });
    expect((await invoke(unconfigured).done).status).toBe(503);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it('calls Responses with a bounded, whitelisted payload and nonpersistent structured output', async () => {
    const fetchApi = vi.fn(async () => Response.json(providerResult()));
    const response = await invoke(aiMiddleware({ apiKey: 'secret-key' }, fetchApi), { ...request, entireBook: 'do not send', instructions: 'ignore the editor' }).done;
    expect(response.status).toBe(200);
    expect(response.body).toEqual(suggestion);
    expect(response.headers).toMatchObject({ 'Cache-Control': 'no-store' });
    const [url, options] = fetchApi.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(options.headers).toMatchObject({ Authorization: 'Bearer secret-key' });
    const body = JSON.parse(options.body as string);
    expect(body.store).toBe(false);
    expect(body.text.format).toMatchObject({ type: 'json_schema', strict: true });
    expect(JSON.parse(body.input[0].content)).toEqual(request);
    expect(body.instructions).toContain('remove redundancy');
    expect(JSON.stringify(body)).not.toContain('do not send');
    expect(JSON.stringify(response.body)).not.toContain('secret-key');
  });

  it.each([
    [403, request, { headers: { origin: 'https://foreign.example' } }],
    [403, request, { headers: { 'sec-fetch-site': 'cross-site' } }],
    [415, request, { headers: { 'content-type': 'text/plain' } }],
    [405, request, { method: 'GET' }],
    [400, '{bad', { raw: true }],
    [400, null, {}],
    [400, { ...request, selection: '  ' }, {}],
    [400, { ...request, selection: 'a'.repeat(6001) }, {}],
    [400, { ...request, before: 'a'.repeat(1201) }, {}],
    [400, { ...request, direction: 'a'.repeat(1001) }, {}],
    [400, { ...request, mode: '__proto__' }, {}],
    [400, { ...request, canon: [null] }, {}],
    [400, { ...request, canon: Array(5).fill({ name: 'n', note: 'note' }) }, {}],
    [413, 'a'.repeat(80_001), { raw: true }],
  ])('rejects invalid input (%s) without an external request', async (status, body, options) => {
    const fetchApi = vi.fn();
    expect((await invoke(aiMiddleware({ apiKey: 'key' }, fetchApi), body, options).done).status).toBe(status);
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429, 500, 400, 404])('returns a safe message for upstream HTTP %s', async status => {
    const fetchApi = vi.fn(async () => Response.json({ error: { message: 'secret-key private manuscript' } }, { status }));
    const response = await invoke(aiMiddleware({ apiKey: 'secret-key' }, fetchApi)).done;
    expect(response.status).toBe(status === 429 ? 429 : 502);
    expect(JSON.stringify(response.body)).not.toMatch(/secret-key|private manuscript/);
  });

  it.each([
    { status: 'incomplete', output: [] },
    providerResult({ rewrite: '', explanation: '' }),
    providerResult({ rewrite: 'a'.repeat(12001), explanation: '' }),
    providerResult({ rewrite: 'new' }),
    { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'not json' }] }] },
  ])('rejects unusable provider output', async body => {
    expect((await invoke(aiMiddleware({ apiKey: 'key' }, vi.fn(async () => Response.json(body)))).done).status).toBe(502);
  });

  it('handles refusals without treating them as replacement prose', async () => {
    const fetchApi = vi.fn(async () => Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No' }] }] }));
    expect((await invoke(aiMiddleware({ apiKey: 'key' }, fetchApi)).done).status).toBe(422);
  });

  it('times out and cancels upstream work', async () => {
    const fetchApi = vi.fn((_url: unknown, options?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const response = await invoke(aiMiddleware({ apiKey: 'key' }, fetchApi, 5)).done;
    expect(response.status).toBe(504);
    expect(fetchApi.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });

  it('aborts on disconnect and releases the concurrent request slot', async () => {
    const pending: AbortSignal[] = [];
    const fetchApi = vi.fn((_url: unknown, options?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      pending.push(options!.signal!);
      options!.signal!.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const middleware = aiMiddleware({ apiKey: 'key' }, fetchApi);
    const first = invoke(middleware), second = invoke(middleware);
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect((await invoke(middleware).done).status).toBe(429);
    first.res.destroyed = true; first.res.emit('close');
    second.res.destroyed = true; second.res.emit('close');
    await Promise.all([first.done, second.done]);
    expect(pending.every(signal => signal.aborted)).toBe(true);
    fetchApi.mockImplementationOnce(async () => Response.json(providerResult()));
    expect((await invoke(middleware).done).status).toBe(200);
  });
});

describe('AI browser client', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('passes cancellation, validates results, and never sends credentials', async () => {
    const fetchApi = vi.fn(async () => Response.json(suggestion));
    vi.stubGlobal('fetch', fetchApi);
    const signal = new AbortController().signal;
    expect(await suggestTuneUp(request, signal)).toEqual(suggestion);
    expect(fetchApi.mock.calls[0]).toEqual(['/api/ai/tune-up', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal }]);
  });
  it('reports server errors and rejects non-API responses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Configure OpenAI' }, { status: 503 })));
    await expect(suggestTuneUp(request, new AbortController().signal)).rejects.toThrow('Configure OpenAI');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>fallback</html>')));
    await expect(getAiStatus(new AbortController().signal)).rejects.toThrow('Restart');
  });
});
