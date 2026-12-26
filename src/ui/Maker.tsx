import { useState, type CSSProperties, type ReactNode } from 'react';
import { LIMITS, type PieceKind } from '../alpine/custom';
import { REGIONS, type AlpineApi, type MakerState } from '../alpine/types';
import { at } from './bits';
import { BinIcon, LIGHT_ICONS, MinusIcon, PIECE_ICONS, PlusIcon, RedoIcon, TurnIcon, UndoIcon } from './icons';
import { LIGHTS } from './mode';
import { useNode } from './node';
import { useShelf } from './shelf';
import './maker.css';

type Tool = { icon: keyof typeof PIECE_ICONS; name: string; kind: PieceKind | 'start'; size?: number };
/** Everything you can put down, in the order most people need it. */
const TOOLS: { name: string; tools: Tool[] }[] = [
  {
    name: 'Course',
    tools: [
      { icon: 'start', name: 'Start', kind: 'start' },
      { icon: 'gate', name: 'Gate', kind: 'gate' },
      { icon: 'surprise', name: 'Surprise', kind: 'surprise' },
      { icon: 'flag', name: 'Flag', kind: 'flag' },
    ],
  },
  {
    name: 'Snow',
    tools: [
      { icon: 'jump', name: 'Jump', kind: 'jump' },
      { icon: 'big', name: 'Big jump', kind: 'jump', size: 2.2 },
      { icon: 'roller', name: 'Rollers', kind: 'roller' },
      { icon: 'mound', name: 'Mound', kind: 'mound' },
      { icon: 'bowl', name: 'Bowl', kind: 'bowl' },
      { icon: 'pipe', name: 'Half-pipe', kind: 'pipe' },
    ],
  },
  {
    name: 'Mountain',
    tools: [
      { icon: 'fir', name: 'Fir', kind: 'fir' },
      { icon: 'grove', name: 'Grove', kind: 'grove' },
      { icon: 'rock', name: 'Rock', kind: 'rock' },
      { icon: 'glade', name: 'Clearing', kind: 'glade' },
      { icon: 'cabin', name: 'Cabin', kind: 'cabin' },
    ],
  },
];
const PINS = LIMITS.gates + 1;

interface MakerProps {
  api: AlpineApi;
  touch: boolean;
  onChange: (s: MakerState) => void;
  onRide: () => void;
  onPost: () => void;
  onLeave: () => void;
}

const Hint = ({ keys, children }: { keys: string[]; children: ReactNode }) => (
  <span>
    {keys.map((k) => (
      <kbd key={k}>{k}</kbd>
    ))}
    {children}
  </span>
);

/** Building a map: the mountain is the page, and everything you need sits round its edge. */
export function MakerScreen({ api, touch, onChange, onRide, onPost, onLeave }: MakerProps) {
  const [s, setS] = useState<MakerState>(() => api.maker!.state);
  const [big, setBig] = useState(false);
  const shelf = useShelf();
  const maker = api.maker!;
  // The numbers standing on the snow move every frame, so they go straight to the page.
  const mount = useNode<HTMLDivElement>(
    (root) => {
      const pins = [...root.children] as HTMLElement[];
      const was: string[] = [];
      const stop = [
        api.on('maker', (now) => {
          setS(now);
          onChange(now);
        }),
        api.on('pins', (list) => {
          const { clientWidth: w, clientHeight: h } = root;
          pins.forEach((el, i) => {
            const p = list[i];
            const now = p ? `translate(${Math.round(p.x * w)}px, ${Math.round(p.y * h)}px)` : '';
            if (now === was[i]) return;
            was[i] = now;
            el.style.opacity = p ? '1' : '0';
            if (!p) return;
            el.style.transform = now;
            const b = el.firstElementChild as HTMLElement;
            if (b.textContent !== p.text) b.textContent = p.text;
            el.dataset['tone'] = p.tone;
          });
        }),
      ];
      return () => stop.forEach((f) => f());
    },
    [api],
  );
  const { map, chosen } = s;
  const held = TOOLS.flatMap((g) => g.tools).find((t) => t.kind === s.tool && !!t.size === big);
  const count = map.pieces.length;
  const out = !!shelf.draft && shelf.upToDate(shelf.draft);
  const say = s.problem ?? (out ? 'Posted. Everybody can ride it' : map.time ? 'Ridden clean. It can go out' : 'Ride it clean once, then you can post it');
  return (
    <div className="maker" data-touch={touch || undefined}>
      <div className="pins" ref={mount} aria-hidden="true">
        {Array.from({ length: PINS }, (_, i) => (
          <span key={i}>
            <b />
          </span>
        ))}
      </div>

      <header className="in" style={at(0)}>
        <button type="button" className="btn leave" onClick={onLeave}>
          Exit
        </button>
        <label className="title-in">
          <span className="hush">Map name</span>
          <input
            type="text"
            value={map.name}
            maxLength={LIMITS.name}
            spellCheck={false}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => maker.name(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
          />
        </label>
        <p className="status" role="status" data-ready={!s.problem || undefined}>
          {shelf.note || say}
        </p>
        <div className="does">
          <button type="button" className="tool" aria-label="Undo" disabled={!s.undo} onClick={() => maker.undo()}>
            <UndoIcon />
          </button>
          <button type="button" className="tool" aria-label="Redo" disabled={!s.redo} onClick={() => maker.redo()}>
            <RedoIcon />
          </button>
          <button type="button" className={map.time && !out ? 'btn' : 'cta'} disabled={!!s.problem} onClick={onRide}>
            Ride it
          </button>
          <button type="button" className={map.time && !out ? 'cta' : 'btn'} disabled={!!s.problem || !map.time || shelf.posting || out} onClick={onPost}>
            {shelf.posting ? 'Posting' : out ? 'Posted' : shelf.draft?.posted ? 'Post changes' : 'Post it'}
          </button>
        </div>
      </header>

      <aside className="where in" style={at(1)}>
        <h3>Fly to</h3>
        <button type="button" onClick={() => maker.visit('start')}>
          The start
        </button>
        {[...REGIONS]
          .sort((a, b) => b.altitude - a.altitude)
          .map((r) => (
            <button key={r.id} type="button" onClick={() => maker.visit(r.id)}>
              {r.name}
            </button>
          ))}
        <h3>Light</h3>
        <div className="lights" role="group" aria-label="Light">
          {LIGHTS.map(([id, name]) => (
            <button key={id} type="button" className="tool" aria-label={name} aria-pressed={map.light === id} onClick={() => maker.light(id)}>
              {LIGHT_ICONS[id]}
            </button>
          ))}
        </div>
      </aside>

      {(chosen || held) && (
        <aside className="piece">
          <h3>{held ? held.name : chosen!.name}</h3>
          <div className="row">
            <button type="button" className="tool" aria-label="Turn left" disabled={!held && !chosen!.turns} onClick={() => maker.turn(1)}>
              <TurnIcon />
            </button>
            <button type="button" className="tool flip" aria-label="Turn right" disabled={!held && !chosen!.turns} onClick={() => maker.turn(-1)}>
              <TurnIcon />
            </button>
            <button type="button" className="tool" aria-label="Smaller" disabled={!held && chosen!.share === null} onClick={() => maker.resize(-1)}>
              <MinusIcon />
            </button>
            <button type="button" className="tool" aria-label="Bigger" disabled={!held && chosen!.share === null} onClick={() => maker.resize(1)}>
              <PlusIcon />
            </button>
            {held ? (
              <button type="button" className="link" onClick={() => maker.use(null)}>
                Put away
              </button>
            ) : (
              chosen!.kind !== 'start' && (
                <button type="button" className="tool bad" aria-label="Remove" onClick={() => maker.remove()}>
                  <BinIcon />
                </button>
              )
            )}
          </div>
          {!held && chosen!.share !== null && (
            <span className="bar">
              <i style={{ transform: `scaleX(${0.06 + chosen!.share * 0.94})` } as CSSProperties} />
            </span>
          )}
        </aside>
      )}

      <footer className="in" style={at(2)}>
        <div className="palette">
          {TOOLS.map((g) => (
            <section key={g.name} aria-label={g.name}>
              {g.tools.map((t) => {
                const on = held === t;
                const full = t.kind !== 'start' && (count >= LIMITS.pieces || (t.kind === 'gate' && s.gates >= LIMITS.gates));
                return (
                  <button
                    key={t.name}
                    type="button"
                    aria-pressed={on}
                    disabled={full}
                    onClick={() => {
                      setBig(!!t.size);
                      maker.use(on ? null : t.kind, t.size);
                    }}
                  >
                    {PIECE_ICONS[t.icon]}
                    {t.name}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
        <p className="hints">
          {touch ? (
            <span>Tap to place. Drag to move. Two fingers to zoom and turn</span>
          ) : (
            <>
              <Hint keys={['W', 'A', 'S', 'D']}>Fly</Hint>
              <Hint keys={['Wheel']}>Zoom</Hint>
              <Hint keys={['Right drag']}>Look round</Hint>
              <Hint keys={['Q', 'E']}>Turn piece</Hint>
              <Hint keys={['Z', 'X']}>Size</Hint>
              <Hint keys={['Del']}>Remove</Hint>
              <Hint keys={['Ctrl', 'Z']}>Undo</Hint>
            </>
          )}
          <em>
            {s.gates} of {LIMITS.gates} gates, {count} of {LIMITS.pieces} pieces
          </em>
        </p>
      </footer>
    </div>
  );
}
