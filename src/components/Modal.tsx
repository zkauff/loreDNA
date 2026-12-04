import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function Modal({ title, children, onClose, className = '' }: {
  title: string; children: ReactNode; onClose: () => void; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    // React's autoFocus runs while the dialog is still closed, so showModal() would otherwise
    // land on the close button. Start typing in the dialog's first text field instead.
    element?.querySelector<HTMLElement>('input:not([type=hidden],[type=checkbox],[type=radio],[type=color],:disabled), textarea:not(:disabled)')?.focus();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className={`modal ${className}`} aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="modal-top"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>
    {children}
  </dialog>;
}
