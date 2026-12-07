import { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import { DARK_THEMES, THEMES, THEME_CHANGED, applyTheme, readTheme, saveTheme, type ThemeId } from '../lib/themes';
import './ThemeMenu.css';

/** Topbar button that opens the list of visual themes. */
export function ThemeMenu() {
  const [theme, setTheme] = useState<ThemeId>(readTheme);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyTheme(theme);
    const sync = () => setTheme(readTheme());
    window.addEventListener(THEME_CHANGED, sync);
    // "Match system" follows the OS live; keep the browser chrome color in step.
    const media = matchMedia('(prefers-color-scheme: dark)');
    const onSystem = () => { if (readTheme() === 'system') applyTheme('system'); };
    media.addEventListener('change', onSystem);
    return () => { window.removeEventListener(THEME_CHANGED, sync); media.removeEventListener('change', onSystem); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); root.current?.querySelector<HTMLButtonElement>('.theme-trigger')?.focus(); } };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    root.current?.querySelector<HTMLButtonElement>('.theme-option[aria-checked=true]')?.focus();
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const choose = (id: ThemeId) => { saveTheme(id); setTheme(id); setOpen(false); };
  const Icon = theme === 'system' ? Palette : DARK_THEMES.has(theme) ? Moon : Sun;

  return <div className="theme-menu-root" ref={root}>
    <button className="icon-button theme-trigger" title="Theme" aria-label="Theme" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(value => !value)}><Icon size={17} /></button>
    {open && <div className="theme-menu" role="radiogroup" aria-label="Theme">
      <div className="theme-menu-heading">THEME</div>
      {THEMES.map(option => <button key={option.id} role="radio" aria-checked={theme === option.id} className="theme-option" onClick={() => choose(option.id)}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          const buttons = [...root.current!.querySelectorAll<HTMLButtonElement>('.theme-option')];
          const index = buttons.indexOf(event.currentTarget);
          buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length].focus();
        }}>
        {/* Swatches show each theme's real colors, so they are inline (the CSS colors are themed). */}
        <span className="theme-swatch" aria-hidden="true" style={{ background: option.id === 'system' ? `linear-gradient(135deg, ${option.swatch[0]} 50%, ${option.swatch[1]} 50%)` : option.swatch[0], borderColor: option.id === 'system' ? '#c6d0b8' : option.swatch[1] }}>
          {option.id !== 'system' && <span style={{ background: option.swatch[1] }} />}<span style={{ background: option.swatch[2] }} />
        </span>
        <span className="theme-option-text"><strong>{option.name}</strong><small>{option.description}</small></span>
        {theme === option.id && <Check size={15} className="theme-check" />}
      </button>)}
    </div>}
  </div>;
}
