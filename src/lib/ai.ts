/** Shared bounds keep requests small and keep whole books out of the AI endpoint. */
export const AI_LIMITS = { selection: 6000, context: 1200, direction: 1000, canon: 4, note: 900, rewrite: 12000 };

export const TUNE_UP_MODES = {
  polish: { label: 'Light polish', description: 'Smooth the rhythm. Keep your voice.', instruction: 'Lightly polish clarity, grammar, and sentence rhythm. Make restrained changes.' },
  tighten: { label: 'Tighten', description: 'Less repetition. More momentum.', instruction: 'Tighten the prose: remove redundancy and unnecessary words without losing meaning.' },
  vivid: { label: 'More vivid', description: 'Sharper images, grounded in the scene.', instruction: 'Make existing imagery more concrete and evocative. Do not invent new events or world facts.' },
  dialogue: { label: 'Natural dialogue', description: 'Let the conversation breathe.', instruction: 'Improve dialogue flow, subtext, and rhythm while preserving each speaker’s intent and established voice.' },
} as const;
export type TuneUpMode = keyof typeof TUNE_UP_MODES;
export interface CanonNote { name: string; note: string }
export interface TuneUpRequest {
  selection: string;
  before: string;
  after: string;
  mode: TuneUpMode;
  direction: string;
  canon: CanonNote[];
}
export interface TuneUpSuggestion { rewrite: string; explanation: string }
export interface AiStatus {
  configured: boolean;
  model: string;
  /** Last four characters only, so the author can tell which key is in use. */
  keyHint: string | null;
  /** Where the key came from: the project's .env file, or the server's environment. */
  source: 'env-file' | 'environment' | null;
}
export interface AiSettingsResult extends AiStatus { warning?: string }

export const MODEL_PATTERN = /^[A-Za-z0-9][\w.:-]{0,99}$/;
/** OpenAI keys are a single printable token; this also blocks newlines that could inject .env lines. */
export const API_KEY_PATTERN = /^[\x21-\x7e]{20,300}$/;

export const CONTINUITY_CATEGORIES = ['Fact conflict', 'Possession', 'World rule', 'Character', 'Timeline', 'Other'] as const;
export type ContinuityCategory = typeof CONTINUITY_CATEGORIES[number];
/** Bounds for one AI continuity request; longer books are split into several requests. */
export const CONTINUITY_LIMITS = { chapters: 60, chapterText: 150_000, totalText: 150_000, canon: 300, canonText: 60_000, findings: 30, quote: 600, body: 1_000_000 };
export interface ContinuityChapter {
  id: string; number: number; title: string; pov: string; location: string; storyTime: string; text: string;
  /** Only focus chapters may receive findings; the others are read-only context. */
  focus: boolean;
}
export interface ContinuityCanon { id: string; name: string; kind: string; aliases: string[]; summary: string; facts: { label: string; value: string }[] }
export interface ContinuityRequest { chapters: ContinuityChapter[]; canon: ContinuityCanon[] }
export interface AiFinding {
  title: string; category: ContinuityCategory; severity: 'conflict' | 'question';
  description: string; suggestion: string;
  /** Quotes are verified against the request and returned exactly as they appear in the source. */
  evidence: { sceneId?: string; articleId?: string; quote: string }[];
}

export function isSuggestion(value: unknown): value is TuneUpSuggestion {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.rewrite === 'string' && !!result.rewrite.trim() && result.rewrite.length <= AI_LIMITS.rewrite
    && typeof result.explanation === 'string' && result.explanation.length <= 1200;
}

async function readResponse(response: Response) {
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : 'The AI editor could not connect. Please try again.');
  return result;
}

export async function getAiStatus(signal: AbortSignal): Promise<AiStatus> {
  const result = await readResponse(await fetch('/api/ai/status', { signal, cache: 'no-store' }));
  if (typeof result?.configured !== 'boolean' || typeof result?.model !== 'string') throw new Error('AI setup is unavailable. Restart the local loreDNA server.');
  return result;
}

export async function suggestTuneUp(request: TuneUpRequest, signal: AbortSignal): Promise<TuneUpSuggestion> {
  const result = await readResponse(await fetch('/api/ai/tune-up', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
  }));
  if (!isSuggestion(result)) throw new Error('The AI editor returned an incomplete suggestion. Try again.');
  return result;
}

export async function saveAiSettings(settings: { apiKey?: string; model?: string }): Promise<AiSettingsResult> {
  return readResponse(await fetch('/api/ai/settings', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings), cache: 'no-store',
  }));
}

export async function removeAiKey(): Promise<AiSettingsResult> {
  return readResponse(await fetch('/api/ai/settings', { method: 'DELETE', cache: 'no-store' }));
}

export async function reviewContinuityWithAi(request: ContinuityRequest, signal: AbortSignal): Promise<AiFinding[]> {
  const result = await readResponse(await fetch('/api/ai/continuity', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
  }));
  if (!Array.isArray(result?.findings)) throw new Error('The AI review returned an incomplete answer. Try again.');
  return result.findings;
}
