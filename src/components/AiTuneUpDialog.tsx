import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import { Check, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import { AI_LIMITS, TUNE_UP_MODES, getAiStatus, suggestTuneUp, type AiStatus, type TuneUpMode, type TuneUpSuggestion } from '../lib/ai';
import { applyPassageRewrite, mapPassage, relevantCanon, type SelectedPassage } from '../lib/tuneUp';
import type { Article } from '../types';
import { Modal } from './Modal';
import './AiTuneUpDialog.css';

export function AiTuneUpDialog({ editor, passage, articles, onClose }: {
  editor: Editor; passage: SelectedPassage; articles: Article[]; onClose: () => void;
}) {
  const [mode, setMode] = useState<TuneUpMode>('polish');
  const [direction, setDirection] = useState('');
  const [includeCanon, setIncludeCanon] = useState(true);
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [statusLoading, setStatusLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestion, setSuggestion] = useState<TuneUpSuggestion | null>(null);
  const [stale, setStale] = useState(false);
  const anchor = useRef(passage);
  const request = useRef<AbortController | null>(null);
  const suggestionRef = useRef<HTMLElement>(null);
  const directionId = useId();
  const canon = relevantCanon(passage, articles);
  const tooLong = passage.text.length > AI_LIMITS.selection;

  useEffect(() => {
    const controller = new AbortController();
    setStatusLoading(true);
    getAiStatus(controller.signal).then(result => { if (!controller.signal.aborted) setStatus(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not check AI setup.'); })
      .finally(() => { if (!controller.signal.aborted) setStatusLoading(false); });
    return () => controller.abort();
  }, [statusAttempt]);

  useEffect(() => {
    const track = ({ transaction }: { transaction: Transaction }) => {
      anchor.current = mapPassage(anchor.current, transaction);
      if (anchor.current.invalid) { setStale(true); request.current?.abort(); setBusy(false); }
    };
    editor.on('transaction', track);
    return () => { editor.off('transaction', track); request.current?.abort(); };
  }, [editor]);

  useEffect(() => { if (suggestion) suggestionRef.current?.focus({ preventScroll: false }); }, [suggestion]);

  function close() {
    request.current?.abort();
    onClose();
    if (!editor.isDestroyed) editor.commands.focus();
  }

  async function generate() {
    if (busy || stale || tooLong || !status?.configured) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(''); setSuggestion(null);
    try {
      const result = await suggestTuneUp({ selection: passage.text, before: passage.before, after: passage.after,
        mode, direction, canon: includeCanon ? canon : [] }, controller.signal);
      if (!controller.signal.aborted && !anchor.current.invalid) setSuggestion(result);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not suggest a rewrite. Please try again.');
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }

  function apply() {
    if (!suggestion || busy || editor.isDestroyed) return;
    const transaction = applyPassageRewrite(editor.state, anchor.current, suggestion.rewrite, articles);
    if (!transaction) { setStale(true); return; }
    // Close the review before dispatching the author's approved edit.
    onClose();
    editor.view.dispatch(transaction);
    editor.view.dispatch(closeHistory(editor.state.tr));
    editor.commands.focus();
  }

  return createPortal(<Modal title="AI editor tune up" className="ai-tune-up" onClose={close}>
    <div className="ai-scroll">
    <p className="ai-intro">A fresh phrasing. Still your story.</p>
    <div className="ai-style-grid" role="group" aria-label="Editing style">
      {Object.entries(TUNE_UP_MODES).map(([key, option]) => <button type="button" key={key}
        aria-pressed={mode === key} disabled={busy} onClick={() => { setMode(key as TuneUpMode); setSuggestion(null); }}>
        <strong>{option.label}</strong><span>{option.description}</span>
      </button>)}
    </div>
    <label className="ai-direction" htmlFor={directionId}>Your direction <span>(optional)</span>
      <textarea id={directionId} rows={2} maxLength={AI_LIMITS.direction} value={direction} disabled={busy}
        placeholder="e.g. Keep it understated, with a little more tension…"
        onChange={event => { setDirection(event.target.value); setSuggestion(null); }} />
    </label>
    {canon.length > 0 && <label className="ai-canon"><input type="checkbox" checked={includeCanon} disabled={busy}
      onChange={event => { setIncludeCanon(event.target.checked); setSuggestion(null); }} />
      <span>Use relevant canon <small>{canon.map(note => note.name).join(' · ')}</small></span>
    </label>}
    <div className={`ai-comparison ${suggestion ? 'has-suggestion' : ''}`}>
      <section aria-label="Original passage"><div className="ai-passage-heading">YOUR ORIGINAL <span>{passage.text.trim().split(/\s+/).length} words</span></div>
        <p className="ai-prose">{passage.text}</p></section>
      {suggestion && <section ref={suggestionRef} tabIndex={-1} aria-label="Suggested rewrite" className="ai-proposal">
        <div className="ai-passage-heading"><span><Sparkles size={13} /> SUGGESTED PHRASING</span></div>
        <p className="ai-prose">{suggestion.rewrite}</p>
        <p className="ai-explanation">{suggestion.explanation}</p>
      </section>}
      {busy && <div className="ai-working" role="status"><LoaderCircle size={22} className="ai-spin" />
        <strong>Finding another way to say it…</strong><span>Your original stays just as it is.</span></div>}
    </div>
    {!statusLoading && status && !status.configured && <div className="ai-setup" role="status">
      <strong>Connect OpenAI to start editing</strong>
      <p>Copy <code>.env.example</code> to <code>.env</code> in the loreDNA folder, add your <code>OPENAI_API_KEY</code>, then restart the local server. The browser never receives your key.</p>
      <button type="button" onClick={() => { setError(''); setStatusAttempt(value => value + 1); }}><RefreshCw size={13} /> Check setup again</button>
    </div>}
    {tooLong && <p className="ai-error" role="alert">Select a shorter passage (up to 6,000 characters) to tune up.</p>}
    {stale && <p className="ai-error" role="alert">This passage changed while the editor was open. Close this window and select it again.</p>}
    {error && <div className="ai-error" role="alert">{error}
      {!status && <button type="button" onClick={() => { setError(''); setStatusAttempt(value => value + 1); }}>Retry connection</button>}
    </div>}
    <p className="ai-disclosure">{statusLoading ? 'Checking AI setup…' : 'Powered by OpenAI.'} Suggesting sends this selection, nearby prose{includeCanon && canon.length ? ', and the listed canon notes' : ''} to OpenAI. Nothing changes until you apply it.</p>
    </div>
    <div className="ai-footer">
      <button type="button" className="ai-secondary" onClick={close}>Keep original</button>
      <div className="ai-footer-actions">
        {busy ? <button type="button" className="ai-secondary" onClick={() => { request.current?.abort(); setBusy(false); }}>Cancel request</button>
          : <button type="button" className={suggestion ? 'ai-secondary' : 'ai-primary'}
            disabled={statusLoading || !status?.configured || tooLong || stale} onClick={generate}>
            {suggestion ? <RefreshCw size={15} /> : <Sparkles size={15} />}{suggestion ? 'Try another' : 'Suggest rewrite'}
          </button>}
        {suggestion && <button type="button" className="ai-primary" disabled={stale || busy} onClick={apply}><Check size={16} /> Apply suggestion</button>}
      </div>
    </div>
    {suggestion && <p className="ai-undo-note">Applies only to your selection. Undo is always available in the editor.</p>}
  </Modal>, document.body);
}
