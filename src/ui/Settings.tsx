import { useRef, useState, type ReactNode } from 'react';
import type { Quality } from '../alpine/types';
import type { Mode } from '../GameEvents';
import { DEFAULT_CONTROLS, SIZES, bind, canBind, keyFor, keyName, type Controls, type Keys, type Move } from '../keys';
import { MOUNTAIN_KEYS } from './alpine/keys';
import { Head, Line, Seg, Slide } from './bits';
import { holdFocus } from './focus';
import { QUALITIES } from './mode';
import { useNode } from './node';

export interface Sound {
  music: number;
  effects: number;
  /** 0..1: how much the camera shakes with speed and hits. Missing means full. */
  shake?: number;
  /** How the rivals talk: with voices, bubbles only, or not at all. Missing means voices. */
  chatter?: 'voice' | 'text' | 'off';
}

export interface SettingsProps {
  mode: Mode;
  sound: Sound;
  onMode: (mode: Mode) => void;
  onSound: (sound: Sound) => void;
  /** Races: 0 is automatic, then 1 to 4 from smoothest to best looking. */
  graphics: number;
  onGraphics: (level: number) => void;
  /** The open mountain. */
  quality: Quality;
  onQuality: (quality: Quality) => void;
  perf: boolean;
  onPerf: (on: boolean) => void;
  /** Nothing on screen while you ski. */
  clean: boolean;
  onClean: (on: boolean) => void;
  controls: Controls;
  onControls: (controls: Controls) => void;
}

type Device = 'laptop' | 'phone' | 'controller';

const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

const CONTROLS: Record<Exclude<Device, 'laptop'>, [string, ReactNode][]> = {
  phone: [
    ['Steer', 'Slide your other thumb'],
    ['Jump', 'Jump button'],
    ['Tricks', 'Hold Jump in the air, steer to choose'],
    ['Rocket', 'Jump again in the air'],
    ['Drift', 'Hold Drift in a turn'],
    ['Kick', 'Tap Kick, hold to pull them off'],
    ['Dive', 'Into cracked ice'],
    ['Air boost', 'Boost in the air, once a jump'],
    ['Adrenaline', 'Tap the bar when it is full'],
    ['Rewind', 'Tap Rewind after a crash'],
    ['Gliding', 'Thumb up dives, down climbs'],
  ],
  controller: [
    ['Steer', 'Left stick'],
    ['Jump', <><Key>A</Key>again for a rocket</>],
    ['Tricks', <><Key>A</Key>hold in the air, steer to choose</>],
    ['Drift', <><Key>B</Key><Key>RT</Key>hold in a turn</>],
    ['One ski', <><Key>LT</Key>hold for a sharper carve</>],
    ['Kick', <><Key>LB</Key><Key>RB</Key>tap, hold to pull them off</>],
    ['Dive', <><Key>D-pad down</Key>smash ice</>],
    ['Air boost', <><Key>D-pad up</Key>once a jump</>],
    ['Slow time', <><Key>X</Key>rewinds after a crash</>],
    ['Camera', <><Key>Y</Key>right stick looks back</>],
    ['Pause', <Key>Start</Key>],
  ],
};

/** What each key does, with a name for the screen reader when two share a row. */
const KEYBOARD: [string, [Move, string][], string][] = [
  ['Steer', [['KeyA', 'Steer left'], ['KeyD', 'Steer right']], ''],
  ['Push', [['KeyW', 'Push']], 'hold to tuck, flip or dive'],
  ['Slow, drift', [['KeyS', 'Slow down or drift'], ['ShiftLeft', 'Slow down or drift, second key']], 'hold in a turn to drift. S backflips in the air'],
  ['Jump', [['Space', 'Jump']], 'again for a rocket'],
  ['One ski', [['KeyC', 'One ski']], 'hold for a sharper carve'],
  ['Kick', [['KeyQ', 'Kick left'], ['KeyE', 'Kick right']], 'hold to pull, spin in the air'],
  ['Style', [['KeyG', 'Grab'], ['KeyX', 'Special trick']], 'in the air'],
  ['Dive', [['KeyZ', 'Dive']], 'smash ice'],
  ['Adrenaline', [['KeyR', 'Adrenaline']], 'when full; rewinds a crash'],
  ['Focus', [['KeyF', 'Focus']], 'slows time'],
  ['Look back', [['KeyB', 'Look back']], ''],
  ['Camera', [['KeyV', 'Switch camera']], ''],
];

/** Press a key on screen, then the one you want instead. */
function Keyboard({ keys, onKeys }: { keys: Keys; onKeys: (keys: Keys) => void }) {
  const [asking, setAsking] = useState<Move | null>(null);
  const stop = useRef<(() => void) | null>(null);
  // Stop listening if the panel closes halfway.
  const panel = useNode<HTMLDivElement>(() => () => stop.current?.(), []);
  const ask = (move: Move) => {
    stop.current?.();
    const hear = (e: KeyboardEvent) => {
      // Before the game or the menu gets to see it.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== 'Escape' && !canBind(e.code)) return;
      stop.current?.();
      if (e.code !== 'Escape') onKeys(bind(keys, move, e.code));
    };
    holdFocus(true);
    window.addEventListener('keydown', hear, true);
    stop.current = () => {
      window.removeEventListener('keydown', hear, true);
      holdFocus(false);
      stop.current = null;
      setAsking(null);
    };
    setAsking(move);
  };
  return (
    <div ref={panel}>
      <p className="note" role="status">
        {asking ? 'Press the new key, or Esc to keep it' : 'Choose a key to change it. M mutes, H hides everything'}
      </p>
      <dl className="moves">
        {KEYBOARD.map(([what, moves, note]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              {moves.map(([move, name]) => (
                <button key={move} type="button" className="key" aria-label={`${name}: ${keyName(keyFor(keys, move))}`} aria-pressed={asking === move} onClick={() => (asking === move ? stop.current?.() : ask(move))}>
                  <kbd>{asking === move ? '?' : keyName(keyFor(keys, move))}</kbd>
                </button>
              ))}
              {note}
            </dd>
          </div>
        ))}
      </dl>
      {Object.keys(keys).length > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => {
            stop.current?.();
            onKeys(DEFAULT_CONTROLS.keys);
          }}
        >
          Reset keys
        </button>
      )}
    </div>
  );
}

/** On a phone there is nothing to choose: it is touch. */
const TOUCH_ONLY = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

const pct = (v: number) => Math.round(v * 100);

/** Sound and picture. Also in the pause menu, so a change can be judged against the mountain behind it. */
export function Basics({ sound, onSound, graphics, onGraphics, quality, onQuality, perf, onPerf, clean, onClean }: SettingsProps) {
  return (
    <>
      <section>
        <Head>Sound and feel</Head>
        <Slide name="Music" value={pct(sound.music)} onChange={(v) => onSound({ ...sound, music: v / 100 })} />
        <Slide name="Effects" value={pct(sound.effects)} onChange={(v) => onSound({ ...sound, effects: v / 100 })} />
        <Slide name="Camera shake" value={pct(sound.shake ?? 1)} onChange={(v) => onSound({ ...sound, shake: v / 100 })} />
        <Line name="Rivals">
          <Seg
            label="Rival chatter"
            value={sound.chatter ?? 'voice'}
            onPick={(chatter) => onSound({ ...sound, chatter })}
            options={[
              { id: 'voice', name: 'Voices' },
              { id: 'text', name: 'Text' },
              { id: 'off', name: 'Off' },
            ]}
          />
        </Line>
      </section>
      <section>
        <Head>Picture</Head>
        <Line name="Mountain">
          <Seg label="Mountain graphics" value={quality} onPick={onQuality} options={QUALITIES.map(([id, name]) => ({ id, name }))} />
        </Line>
        <Line name="Races">
          <Seg label="Race graphics" value={graphics} onPick={onGraphics} options={['Auto', 'Fast', 'Good', 'Sharp', 'Max'].map((name, id) => ({ id, name }))} />
        </Line>
        <Line name="On screen">
          <Seg
            label="On-screen display"
            value={clean}
            onPick={onClean}
            options={[
              { id: false, name: 'Everything' },
              { id: true, name: 'Just ride' },
            ]}
          />
        </Line>
        <Line name="Performance">
          <Seg
            label="Performance readout"
            value={perf}
            onPick={onPerf}
            options={[
              { id: false, name: 'Hidden' },
              { id: true, name: 'Show' },
            ]}
          />
        </Line>
      </section>
    </>
  );
}

export function ControlsSection({ mode, onMode, controls, onControls }: SettingsProps) {
  const [shown, setShown] = useState<Device>(TOUCH_ONLY ? 'phone' : mode);
  return (
    <>
      <section>
        <Head>Races</Head>
        {!TOUCH_ONLY && (
          <Seg<Device>
            label="Play with"
            value={shown}
            onPick={(d) => {
              setShown(d);
              // Controllers work alongside either layout.
              if (d !== 'controller') onMode(d);
            }}
            options={[
              { id: 'laptop', name: 'Keyboard' },
              { id: 'phone', name: 'Touch' },
              { id: 'controller', name: 'Controller' },
            ]}
          />
        )}
        {shown === 'phone' && (
          <>
            <Slide name="Button size" min={SIZES[0] * 100} max={SIZES[1] * 100} value={pct(controls.size)} onChange={(v) => onControls({ ...controls, size: v / 100 })} />
            <Line name="Buttons on the">
              <Seg
                label="Side the buttons are on"
                value={controls.left}
                onPick={(left) => onControls({ ...controls, left })}
                options={[
                  { id: true, name: 'Left' },
                  { id: false, name: 'Right' },
                ]}
              />
            </Line>
          </>
        )}
        {shown === 'laptop' ? (
          <Keyboard keys={controls.keys} onKeys={(keys) => onControls({ ...controls, keys })} />
        ) : (
          <dl className="moves">
            {CONTROLS[shown].map(([what, how]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      {shown === 'laptop' && (
        <section>
          <Head>Open mountain</Head>
          <dl className="moves short">
            {MOUNTAIN_KEYS.map((k) => (
              <div key={k.name}>
                <dt>{k.name}</dt>
                <dd>
                  {k.keys.map((x) => (
                    <kbd key={x}>{x}</kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </>
  );
}
