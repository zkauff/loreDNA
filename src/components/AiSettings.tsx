import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Check, Eye, EyeOff, KeyRound, LoaderCircle, Trash2 } from 'lucide-react';
import { API_KEY_PATTERN, MODEL_PATTERN, getAiStatus, removeAiKey, saveAiSettings, type AiStatus } from '../lib/ai';
import { Modal } from './Modal';
import './AiSettings.css';

const CHANGED = 'loredna:ai-settings-changed';

/** Shared AI status: every consumer refreshes when settings are saved anywhere in the app. */
export function useAiStatus() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getAiStatus(controller.signal)
      .then(result => { if (!controller.signal.aborted) { setStatus(result); setError(''); } })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not check AI setup.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, [refresh]);
  return { status, loading, error, refresh };
}

const announce = () => window.dispatchEvent(new Event(CHANGED));

/** Paste-a-key form. The key goes to the local loreDNA server, which saves it to .env. */
export function AiKeyForm({ status, onSaved }: { status: AiStatus | null; onSaved?: () => void }) {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(status?.model ?? '');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const keyId = useId();
  const modelId = useId();
  useEffect(() => { if (status?.model) setModel(current => current || status.model); }, [status?.model]);

  const trimmedKey = apiKey.trim();
  const trimmedModel = model.trim();
  const modelChanged = !!trimmedModel && trimmedModel !== status?.model;
  const keyProblem = trimmedKey && !API_KEY_PATTERN.test(trimmedKey) ? 'That does not look like a complete API key.' : '';
  const modelProblem = trimmedModel && !MODEL_PATTERN.test(trimmedModel) ? 'Use letters, numbers, dots, dashes, or colons.' : '';

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || keyProblem || modelProblem || (!trimmedKey && !modelChanged)) return;
    setBusy('save'); setError(''); setMessage('');
    try {
      const result = await saveAiSettings({ ...(trimmedKey ? { apiKey: trimmedKey } : {}), ...(modelChanged ? { model: trimmedModel } : {}) });
      setApiKey(''); setReveal(false);
      setMessage(result.warning ?? (trimmedKey ? 'Key verified and saved to .env.' : 'Model saved to .env.'));
      announce(); onSaved?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the key.'); }
    finally { setBusy(null); }
  }

  async function remove() {
    if (busy) return;
    setBusy('remove'); setError(''); setMessage('');
    try {
      const result = await removeAiKey();
      setMessage(result.warning ?? 'Key removed from .env.');
      announce();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove the key.'); }
    finally { setBusy(null); }
  }

  return <form className="ai-key-form" onSubmit={save}>
    <div className={`ai-key-status ${status?.configured ? 'connected' : ''}`} role="status">
      {status?.configured ? <Check size={15} /> : <KeyRound size={15} />}
      <span>{!status ? 'Checking AI setup…' : status.configured
        ? <>Connected · key {status.keyHint} {status.source === 'environment' ? '(from the server environment)' : '(saved in .env)'}</>
        : 'No OpenAI key yet'}</span>
      {status?.configured && status.source === 'env-file' && <button type="button" className="ai-key-remove" onClick={remove} disabled={!!busy}>
        {busy === 'remove' ? <LoaderCircle size={13} className="spin" /> : <Trash2 size={13} />}Remove</button>}
    </div>
    <label htmlFor={keyId}>{status?.configured ? 'Replace API key' : 'OpenAI API key'}</label>
    <div className="ai-key-input">
      <input id={keyId} type={reveal ? 'text' : 'password'} autoComplete="off" spellCheck={false} placeholder="sk-…"
        value={apiKey} onChange={event => setApiKey(event.target.value)} aria-invalid={!!keyProblem} />
      <button type="button" className="icon-button" aria-label={reveal ? 'Hide key' : 'Show key'} onClick={() => setReveal(value => !value)}>
        {reveal ? <EyeOff size={15} /> : <Eye size={15} />}</button>
    </div>
    {keyProblem && <p className="ai-key-problem">{keyProblem}</p>}
    <label htmlFor={modelId}>Model</label>
    <input id={modelId} spellCheck={false} value={model} onChange={event => setModel(event.target.value)} aria-invalid={!!modelProblem} />
    {modelProblem && <p className="ai-key-problem">{modelProblem}</p>}
    <p className="ai-key-help">Create a key at platform.openai.com under API keys. loreDNA checks it with OpenAI, then saves it to <code>.env</code> in your loreDNA folder, which Git ignores. The key stays on this computer, is never sent to the browser again, and usage is billed to your OpenAI account.</p>
    {error && <p className="ai-key-error" role="alert">{error}</p>}
    {message && <p className="ai-key-message" role="status">{message}</p>}
    <div className="ai-key-actions">
      <button type="submit" className="review-button" disabled={!!busy || !!keyProblem || !!modelProblem || (!trimmedKey && !modelChanged)}>
        {busy === 'save' ? <LoaderCircle size={15} className="spin" /> : <Check size={15} />}{busy === 'save' ? 'Checking key…' : trimmedKey ? 'Verify and save' : 'Save model'}
      </button>
    </div>
  </form>;
}

export function AiSettingsDialog({ onClose }: { onClose: () => void }) {
  const { status, error } = useAiStatus();
  return <Modal title="AI settings" onClose={onClose} className="ai-settings-modal">
    <div className="ai-settings-body">
      <p className="modal-description">AI powers passage tune-ups and the deeper continuity review. Everything else in loreDNA works without it.</p>
      {error && !status ? <p className="ai-key-error" role="alert">{error}</p> : <AiKeyForm status={status} />}
    </div>
  </Modal>;
}
