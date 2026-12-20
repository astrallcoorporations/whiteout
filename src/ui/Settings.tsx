import { useState, type ReactNode } from 'react';
import type { Mode } from '../GameEvents';

export interface Sound {
  music: number;
  effects: number;
}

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
}

const LOOKS = ['Auto', 'Fast', 'Good', 'Sharp', 'Max'];

type Device = 'laptop' | 'phone' | 'controller';

const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

/** These moves are the whole game. The rest is one small line underneath. */
const CONTROLS: Record<Device, [string, ReactNode][]> = {
  laptop: [
    ['Steer', <><Key>A</Key><Key>D</Key></>],
    ['Push', <><Key>W</Key>tap fast, hold to tuck</>],
    ['Jump', <Key>Space</Key>],
    ['Drift', <><Key>Shift</Key>hold in a turn</>],
    ['Gliding', <><Key>W</Key>dive<Key>S</Key>climb</>],
    ['Kick', <><Key>Q</Key><Key>E</Key>tap</>],
    ['Pull off', <><Key>Q</Key><Key>E</Key>hold</>],
    ['Flips', <><Key>W</Key><Key>S</Key>hold, let go to land</>],
    ['Spins', <><Key>Q</Key><Key>E</Key>in the air</>],
    ['Style', <><Key>G</Key><Key>X</Key>in the air</>],
    ['Adrenaline', <><Key>R</Key>when the bar is full</>],
  ],
  phone: [
    ['Steer', 'Slide your left thumb'],
    ['Jump', 'Jump button'],
    ['Drift', 'Hold Drift in a turn'],
    ['Gliding', 'Thumb up dives, down climbs'],
    ['Kick', 'Tap Kick'],
    ['Pull off', 'Hold Kick'],
    ['Tricks', 'Hold Jump in the air'],
    ['Adrenaline', 'Tap the bar when it is full'],
  ],
  controller: [
    ['Steer', 'Left stick'],
    ['Jump', <Key>A</Key>],
    ['Drift', <><Key>B</Key>hold in a turn</>],
    ['Gliding', 'Stick up dives, down climbs'],
    ['Kick', <><Key>LB</Key><Key>RB</Key>tap</>],
    ['Pull off', <><Key>LB</Key><Key>RB</Key>hold</>],
    ['Tricks', <><Key>A</Key>hold in the air</>],
  ],
};

const MORE: Record<Device, string> = {
  laptop: 'Hold W on the snow to tuck. Press Space again in the air for a rocket. B looks back, F focuses, C changes camera, H hides everything on screen, Esc pauses.',
  phone: 'Steer while you hold Jump to choose the trick. Press Jump again in the air for a rocket.',
  controller: 'Steer while you hold A to choose the trick. Press A again in the air for a rocket. Right stick looks back, X slows time, Y changes camera, Start pauses.',
};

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
export function Settings({ mode, sound, onMode, onSound, clean, onClean, graphics, onGraphics }: SettingsProps) {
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
      <dl>
        {CONTROLS[shown].map(([what, how]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{how}</dd>
          </div>
        ))}
      </dl>
      <p>{MORE[shown]}</p>
    </div>
  );
}
