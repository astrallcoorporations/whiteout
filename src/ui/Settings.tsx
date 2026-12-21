import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { Mode } from '../GameEvents';
import { DEFAULT_CONTROLS, SIZES, bind, canBind, keyFor, keyName, type Controls, type Keys, type Move } from '../keys';

export interface Sound {
  music: number;
  effects: number;
  /** 0..1: how much the camera shakes with speed and hits. Missing means full. */
  shake?: number;
  /** How the rivals talk: with voices, bubbles only, or not at all. Missing means voices. */
  chatter?: 'voice' | 'text' | 'off';
}

const CHATTER = [
  ['voice', 'Voices'],
  ['text', 'Text only'],
  ['off', 'Off'],
] as const;

export interface SettingsProps {
  mode: Mode;
  sound: Sound;
  onMode: (mode: Mode) => void;
  onSound: (sound: Sound) => void;
  /** 0 is automatic, then 1 to 4 from smoothest to best looking. */
  graphics: number;
  onGraphics: (level: number) => void;
  /** Nothing on screen while you ski. */
  clean: boolean;
  onClean: (on: boolean) => void;
  controls: Controls;
  onControls: (controls: Controls) => void;
}

const LOOKS = ['Auto', 'Fast', 'Good', 'Sharp', 'Max'];

type Device = 'laptop' | 'phone' | 'controller';

const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

/** These moves are the whole game. The rest is one small line underneath. */
const CONTROLS: Record<Exclude<Device, 'laptop'>, [string, ReactNode][]> = {
  phone: [
    ['Steer', 'Slide your other thumb'],
    ['Jump', 'Jump button'],
    ['Drift', 'Hold Drift in a turn'],
    ['Gliding', 'Thumb up dives, down climbs'],
    ['Kick', 'Tap Kick'],
    ['Pull off', 'Hold Kick'],
    ['Tricks', 'Hold Jump in the air'],
    ['Nosedive save', 'Tap Dive as you hit the snow'],
    ['Ice smash', 'Hold Dive into cracked ice'],
    ['Adrenaline', 'Tap the bar when it is full'],
    ['Rewind', 'Tap Rewind after a crash'],
    ['Air boost', 'Tap Boost in the air, once a jump'],
  ],
  controller: [
    ['Steer', 'Left stick'],
    ['Jump', <Key>A</Key>],
    ['Drift', <><Key>B</Key><Key>RT</Key>hold in a turn</>],
    ['One ski', <><Key>LT</Key>hold for a sharper, grippier carve</>],
    ['Gliding', 'Stick up dives, down climbs'],
    ['Kick', <><Key>LB</Key><Key>RB</Key>tap</>],
    ['Pull off', <><Key>LB</Key><Key>RB</Key>hold</>],
    ['Tricks', <><Key>A</Key>hold in the air</>],
    ['Nosedive save', <><Key>D-pad ↓</Key>as you hit the snow</>],
    ['Ice smash', <><Key>D-pad ↓</Key>hold into cracked ice</>],
    ['Rewind', <><Key>X</Key>after a crash</>],
    ['Air boost', <><Key>D-pad up</Key>in the air, once a jump</>],
  ],
};

const MORE: Record<Exclude<Device, 'laptop'>, string> = {
  phone: 'Steer while you hold Jump to choose the trick. Press Jump again in the air for a rocket. Tap Dive as a nosedive meets the snow, or hold it into cracked ice.',
  controller: 'Steer while you hold A to choose the trick. Press A again in the air for a rocket. D-pad down saves a nosedive and smashes through ice. Right stick looks back, X slows time, Y changes camera, Start pauses.',
};

/** What each key does, with a name for the screen reader when two share a row. */
const KEYBOARD: [string, [Move, string][], string][] = [
  ['Steer', [['KeyA', 'Steer left'], ['KeyD', 'Steer right']], ''],
  ['Push', [['KeyW', 'Push']], 'hold to tuck, flip or dive'],
  ['Pull', [['KeyS', 'Pull back']], 'hold to backflip or climb'],
  ['Jump', [['Space', 'Jump']], 'again for a rocket'],
  ['Drift', [['ShiftLeft', 'Drift']], 'hold in a turn'],
  ['One ski', [['KeyV', 'One ski']], 'hold: all your weight on the outside ski'],
  ['Kick', [['KeyQ', 'Kick left'], ['KeyE', 'Kick right']], 'hold to pull, spin in the air'],
  ['Style', [['KeyG', 'Grab'], ['KeyX', 'Special trick']], 'in the air'],
  ['Dive', [['KeyZ', 'Dive']], 'save a nosedive, smash through ice'],
  ['Adrenaline', [['KeyR', 'Adrenaline']], 'when the bar is full; rewinds after a crash'],
  ['Focus', [['KeyF', 'Focus']], 'slows time'],
  ['Look back', [['KeyB', 'Look back']], ''],
  ['Camera', [['KeyC', 'Switch camera']], ''],
];

/** Press a key on screen, then the one you want instead. */
function Keyboard({ keys, onKeys }: { keys: Keys; onKeys: (keys: Keys) => void }) {
  const [asking, setAsking] = useState<Move | null>(null);
  const stop = useRef<(() => void) | null>(null);
  // Stop listening if the panel closes halfway.
  const panel = useCallback((el: HTMLDivElement | null) => {
    if (!el) stop.current?.();
  }, []);
  const ask = (move: Move) => {
    stop.current?.();
    const hear = (e: KeyboardEvent) => {
      // Before the game gets to see it.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== 'Escape' && !canBind(e.code)) return;
      stop.current?.();
      if (e.code !== 'Escape') onKeys(bind(keys, move, e.code));
    };
    window.addEventListener('keydown', hear, true);
    stop.current = () => {
      window.removeEventListener('keydown', hear, true);
      stop.current = null;
      setAsking(null);
    };
    setAsking(move);
  };
  return (
    <div ref={panel}>
      <p className="how" role="status">{asking ? 'Press the new key, or Esc to keep it' : 'Choose a key to change it'}</p>
      <dl className="keyboard">
        {KEYBOARD.map(([what, moves, note]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              {moves.map(([move, name]) => (
                <button
                  key={move}
                  type="button"
                  className="key"
                  aria-label={`${name}: ${keyName(keyFor(keys, move))}`}
                  aria-pressed={asking === move}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (asking === move) stop.current?.();
                    else ask(move);
                  }}
                >
                  {asking === move ? '?' : keyName(keyFor(keys, move))}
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
          className="text-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            stop.current?.();
            onKeys(DEFAULT_CONTROLS.keys);
          }}
        >
          Reset keys
        </button>
      )}
      <p>M mutes, H hides everything on screen, Esc pauses.</p>
    </div>
  );
}

/** On a phone there is nothing to choose: it is touch. */
const TOUCH_ONLY = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

const DEVICES: [Device, string][] = [
  ['laptop', 'Keyboard'],
  ['phone', 'Touch'],
  ['controller', 'Controller'],
];

function Volume({ name, value, onChange }: { name: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="volume">
      <span>{name}</span>
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.currentTarget.value) / 100)}
        // Hand the keys back to the game once the slider is let go.
        onPointerUp={(e) => e.currentTarget.blur()}
      />
      <b>{Math.round(value * 100)}</b>
    </label>
  );
}

/** Shared by the home page and the pause menu. */
export function Settings({ mode, sound, onMode, onSound, clean, onClean, graphics, onGraphics, controls, onControls }: SettingsProps) {
  const [shown, setShown] = useState<Device>(TOUCH_ONLY ? 'phone' : mode);
  const show = (d: Device) => {
    setShown(d);
    // Controllers work alongside either layout.
    if (d !== 'controller') onMode(d);
  };
  return (
    <div className="settings">
      <Volume name="Music" value={sound.music} onChange={(music) => onSound({ ...sound, music })} />
      <Volume name="Sound" value={sound.effects} onChange={(effects) => onSound({ ...sound, effects })} />
      <Volume name="Shake" value={sound.shake ?? 1} onChange={(shake) => onSound({ ...sound, shake })} />
      <div className="volume switch">
        <span>Rivals</span>
        <div className="modes" role="group" aria-label="Rival chatter">
          {CHATTER.map(([level, name]) => (
            <button
              key={level}
              type="button"
              aria-pressed={(sound.chatter ?? 'voice') === level}
              onClick={(e) => {
                e.currentTarget.blur();
                onSound({ ...sound, chatter: level });
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <label className="volume graphics">
        <span>Graphics</span>
        <input type="range" min="0" max="4" step="1" value={graphics} aria-valuetext={LOOKS[graphics]} onChange={(e) => onGraphics(Number(e.currentTarget.value))} onPointerUp={(e) => e.currentTarget.blur()} />
        <b>{LOOKS[graphics]}</b>
      </label>
      <div className="volume switch">
        <span>Screen</span>
        <div className="modes" role="group" aria-label="On-screen display">
          {([['Show all', false], ['Just ski', true]] as const).map(([name, on]) => (
            <button
              key={name}
              type="button"
              aria-pressed={clean === on}
              onClick={(e) => {
                e.currentTarget.blur();
                onClean(on);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {!TOUCH_ONLY && <div className="modes" role="group" aria-label="Play with">
        {DEVICES.map(([d, name]) => (
          <button
            key={d}
            type="button"
            aria-pressed={shown === d}
            onClick={(e) => {
              e.currentTarget.blur();
              show(d);
            }}
          >
            {name}
          </button>
        ))}
      </div>}
      {shown === 'phone' && (
        <>
          <label className="volume">
            <span>Buttons</span>
            <input type="range" min={SIZES[0] * 100} max={SIZES[1] * 100} step="5" value={Math.round(controls.size * 100)} aria-label="Button size" onChange={(e) => onControls({ ...controls, size: Number(e.currentTarget.value) / 100 })} onPointerUp={(e) => e.currentTarget.blur()} />
            <b>{Math.round(controls.size * 100)}</b>
          </label>
          <div className="volume switch">
            <span>Side</span>
            <div className="modes" role="group" aria-label="Side the buttons are on">
              {([['Right', false], ['Left', true]] as const).map(([name, left]) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={controls.left === left}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onControls({ ...controls, left });
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {shown === 'laptop' ? <Keyboard keys={controls.keys} onKeys={(keys) => onControls({ ...controls, keys })} /> : <><dl>
        {CONTROLS[shown].map(([what, how]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{how}</dd>
          </div>
        ))}
      </dl>
      <p>{MORE[shown]}</p></>}
    </div>
  );
}
