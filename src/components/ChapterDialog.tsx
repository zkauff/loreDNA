import { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { ChapterDetails } from '../lib/chapters';
import { wordCount } from '../lib/continuity';
import type { Scene } from '../types';
import { Modal } from './Modal';

const blank: ChapterDetails = { title: '', subtitle: '', pov: '', location: '', storyTime: '' };
const labels: [keyof ChapterDetails, string][] = [
  ['title', 'Chapter title'], ['subtitle', 'Subtitle'], ['pov', 'Point of view'], ['location', 'Location'], ['storyTime', 'Story time'],
];

/** Without a scene this creates a chapter; with one it edits, moves, or deletes it. */
export function ChapterDialog({ scene, total, onSave, onMove, onDelete, onClose }: {
  scene?: Scene; total: number; onSave: (details: ChapterDetails) => void;
  onMove: (offset: -1 | 1) => void; onDelete: () => void; onClose: () => void;
}) {
  const [details, setDetails] = useState<ChapterDetails>(() => scene
    ? { title: scene.title, subtitle: scene.subtitle, pov: scene.pov, location: scene.location, storyTime: scene.storyTime }
    : blank);
  const [confirming, setConfirming] = useState(false);
  return <Modal title={scene ? `Chapter ${scene.chapter}` : 'New chapter'} onClose={onClose}>
    <form className="bible-form modal-form" onSubmit={e => { e.preventDefault(); onSave(details); }}>
      {labels.map(([key, label]) => <label key={key}>{label}<input autoFocus={key === 'title'} required={key === 'title'} value={details[key]} onChange={e => setDetails({ ...details, [key]: e.target.value })} /></label>)}
      {scene && <div className="chapter-actions">
        <button type="button" className="secondary-button" disabled={scene.chapter <= 1} onClick={() => onMove(-1)}><ArrowUp size={14} />Move earlier</button>
        <button type="button" className="secondary-button" disabled={scene.chapter >= total} onClick={() => onMove(1)}><ArrowDown size={14} />Move later</button>
        <button type="button" className="secondary-button" disabled={total < 2} title={total < 2 ? 'A book needs at least one chapter' : undefined} onClick={() => setConfirming(true)}><Trash2 size={14} />Delete chapter</button>
      </div>}
      {scene && confirming && <div className="form-error" role="alert">
        <p>Delete “{scene.title}” and its {wordCount(scene.html).toLocaleString()} words? This cannot be undone. Export a backup first if you might want it.</p>
        <div className="chapter-actions"><button type="button" className="secondary-button" onClick={() => setConfirming(false)}>Keep chapter</button><button type="button" className="danger-button" onClick={onDelete}>Delete permanently</button></div>
      </div>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="review-button">{scene ? 'Save details' : 'Add chapter'}</button></div>
    </form>
  </Modal>;
}
