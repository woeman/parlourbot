import './tutorial.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { IconHelp } from '@/ui/icons';
import { startTour } from './tour';

/**
 * The (?) button in a game's top bar: a small menu with this game's lesson and the tour of the house.
 */
export function HelpMenu({ onLesson, gameName }: { onLesson: () => void; gameName: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  const pick = (f: () => void) => () => { setOpen(false); f(); };
  return (
    <span class="help-menu" ref={box}>
      <button class="iconbtn" aria-label="Help" title="How to play, or the tour" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)} data-tut="help"><IconHelp /></button>
      {open && (
        <span class="help-menu__list panel" role="menu">
          <button class="help-menu__item" role="menuitem" onClick={pick(onLesson)}>How to play {gameName}</button>
          <button class="help-menu__item" role="menuitem" onClick={pick(startTour)}>Tour of the house</button>
        </span>
      )}
    </span>
  );
}
