import type { ReactNode } from 'react';
import type { Progress } from '../../alpine/types';
import { arrive } from '../focus';
import { GearIcon } from '../icons';
import { useNode } from '../node';
import { Peak, Wordmark } from '../Wordmark';
import './menu.css';
import './pages.css';

export type Page = 'play' | 'freeride' | 'racing' | 'freestyle' | 'challenges' | 'endless' | 'customise' | 'progression' | 'multiplayer' | 'settings' | 'community' | 'newmap';
type Section = 'play' | 'community' | 'customise' | 'progression' | 'multiplayer' | 'settings';

const SECTIONS: [Section, string][] = [
  ['play', 'Play'],
  ['community', 'Community'],
  ['customise', 'Customise'],
  ['progression', 'Progression'],
  ['multiplayer', 'Multiplayer'],
  ['settings', 'Settings'],
];

/** Everything behind the five cards belongs to Play. */
export const sectionOf = (page: Page): Section => (page === 'newmap' ? 'community' : undefined) ?? SECTIONS.find(([id]) => id === page)?.[0] ?? 'play';

interface MenuProps {
  page: Page;
  onPage: (page: Page) => void;
  name: string;
  onName: () => void;
  progress: Progress;
  touch: boolean;
  children: ReactNode;
}

/** The frame round every page: the name, the sections, who you are, and the way back. */
export function Menu({ page, onPage, name, onName, progress, touch, children }: MenuProps) {
  const section = sectionOf(page);
  // The bright line under the sections slides to the one you are in, and follows it when the window changes size.
  const line = useNode<HTMLElement>(
    (el) => {
      const nav = el.parentElement!;
      const place = () => {
        const on = nav.querySelector<HTMLElement>('[aria-current]');
        if (on) el.style.transform = `translateX(${on.offsetLeft}px) scaleX(${on.offsetWidth / el.offsetWidth})`;
      };
      place();
      const watch = new ResizeObserver(place);
      watch.observe(nav);
      return () => watch.disconnect();
    },
    [section],
  );
  const body = useNode<HTMLDivElement>((el) => arrive(el), [page]);
  const up: Page = section === page ? 'play' : section;
  return (
    <div className="menu" data-page={page} data-nav>
      <header>
        <button type="button" className="home" aria-label="Talonfall, main menu" onClick={() => onPage('play')}>
          <Wordmark />
        </button>
        <nav className="tabs" aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <button key={id} type="button" data-tab aria-current={section === id ? 'page' : undefined} onClick={() => onPage(id)}>
              {label}
            </button>
          ))}
          <i ref={line} />
        </nav>
        <div className="who">
          <button type="button" className="chip" aria-label={`${name}, level ${progress.level}. Change name`} onClick={onName}>
            <span className="tile">
              <Peak />
            </span>
            <b>{name}</b>
            <small>Lv. {progress.level}</small>
            <span className="bar">
              <i style={{ transform: `scaleX(${progress.into})` }} />
            </span>
          </button>
          <button type="button" className="gear" aria-label="Settings" onClick={() => onPage('settings')}>
            <GearIcon />
          </button>
        </div>
      </header>

      <div key={page} ref={body}>
        {children}
      </div>

      <footer>
        {page !== 'play' && (
          <button type="button" data-back onClick={() => onPage(up)}>
            {!touch && <kbd>ESC</kbd>}
            Back
          </button>
        )}
        {!touch && (
          <>
            <span className="hint">
              <kbd>ENTER</kbd>
              Select
            </span>
            <span className="hint">
              <kbd>Q</kbd>
              <kbd>E</kbd>
              Sections
            </span>
          </>
        )}
        <em aria-hidden="true">
          Discover. Ride. Survive.
          <Peak />
        </em>
      </footer>
    </div>
  );
}
