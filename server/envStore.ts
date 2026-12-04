import { chmod, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { statSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

export interface AiConfig { apiKey?: string; model?: string }
export type KeySource = 'env-file' | 'environment' | null;

const KEYS = ['OPENAI_API_KEY', 'OPENAI_MODEL'] as const;
type Key = typeof KEYS[number];

/** Minimal dotenv parsing for the two keys loreDNA owns; other lines are left untouched. */
export function parseEnv(text: string): Partial<Record<Key, string>> {
  const values: Partial<Record<Key, string>> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || !(KEYS as readonly string[]).includes(match[1])) continue;
    let value = match[2];
    const quoted = value.match(/^(['"])(.*)\1$/);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, '');
    values[match[1] as Key] = value.trim();
  }
  return values;
}

/** Replace or append KEY=value lines, preserving comments and unrelated settings. */
export function updateEnvText(text: string, updates: Partial<Record<Key, string>>): string {
  const lines = text ? text.split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const [key, value] of Object.entries(updates) as [Key, string][]) {
    const pattern = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
    const index = lines.findIndex(line => pattern.test(line));
    const next = `${key}=${value}`;
    if (index >= 0) {
      lines[index] = next;
      // Later duplicates would win in dotenv; remove them.
      for (let i = lines.length - 1; i > index; i--) if (pattern.test(lines[i])) lines.splice(i, 1);
    } else lines.push(next);
  }
  return lines.join('\n') + '\n';
}

/**
 * Reads OPENAI_* from a .env file on demand, so a key saved from the app (or edited
 * by hand) takes effect without restarting the server. A value in the .env file wins
 * over the process environment, matching Vite's loadEnv precedence for env files.
 */
export class EnvStore {
  private cache?: { mtimeMs: number; size: number; values: Partial<Record<Key, string>> };
  constructor(readonly path: string, private environment: NodeJS.ProcessEnv = process.env) {}

  private fileValues(): Partial<Record<Key, string>> {
    try {
      const info = statSync(this.path);
      if (this.cache && this.cache.mtimeMs === info.mtimeMs && this.cache.size === info.size) return this.cache.values;
      const values = parseEnv(readFileSync(this.path, 'utf8'));
      this.cache = { mtimeMs: info.mtimeMs, size: info.size, values };
      return values;
    } catch { this.cache = undefined; return {}; }
  }

  config(): AiConfig & { source: KeySource } {
    const file = this.fileValues();
    const fileKey = file.OPENAI_API_KEY?.trim();
    const envKey = this.environment.OPENAI_API_KEY?.trim();
    return {
      apiKey: fileKey || envKey || undefined,
      model: file.OPENAI_MODEL?.trim() || this.environment.OPENAI_MODEL?.trim() || undefined,
      source: fileKey ? 'env-file' : envKey ? 'environment' : null,
    };
  }

  async save(updates: Partial<Record<Key, string>>) {
    let text = '';
    try { text = await readFile(this.path, 'utf8'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const existed = await stat(this.path).then(() => true, () => false);
    const temp = `${this.path}.${randomUUID()}.tmp`;
    await writeFile(temp, updateEnvText(text, updates), { mode: 0o600 });
    await rename(temp, this.path);
    // Tighten permissions on an existing file too: it holds a credential.
    if (existed) await chmod(this.path, 0o600).catch(() => {});
    this.cache = undefined;
  }
}
