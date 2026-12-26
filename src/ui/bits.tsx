import type { CSSProperties, ReactNode } from 'react';
import { MountainIcon, SkisIcon, SledgeIcon } from './icons';
import { Peak } from './Wordmark';

/** Where a part comes in the entrance of its page. */
export const at = (i: number) => ({ '--i': i }) as CSSProperties;

/** The foot of every screen that lies over a run. */
export const Strip = () => (
  <div className="strip in" style={at(4)} aria-hidden="true">
    <span>
      <Peak />
      Talonfall
    </span>
    <span>
      <SkisIcon />
      Ski
    </span>
    <span>
      <SledgeIcon />
      Sledge
    </span>
    <span>
      <MountainIcon />
      Explore
    </span>
    <em>Discover. Ride. Survive.</em>
  </div>
);

export const Head = ({ children, note }: { children: ReactNode; note?: ReactNode }) => (
  <h3 className="head">
    {note && <small>{note}</small>}
    {children}
  </h3>
);

/** A number with what it is underneath. */
export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="fact">
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

export interface Choice<T> {
  id: T;
  name: ReactNode;
  label?: string;
  icon?: ReactNode;
  /** What it takes to open it. */
  locked?: string;
}

/** Pick one of a few, side by side. */
export function Seg<T extends string | number | boolean>({ label, options, value, onPick }: { label: string; options: Choice<T>[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" disabled={!!o.locked} aria-pressed={value === o.id} aria-label={o.label} onClick={() => onPick(o.id)}>
          {o.icon}
          <span>
            {o.name}
            {o.locked && <small> {o.locked}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Pick one of a few pictures. */
export function Tiles<T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; name: string; image: string }[]; value: T; onPick: (id: T) => void }) {
  return (
    <div className="tiles" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
          <span className="shot">
            <img src={o.image} alt="" draggable={false} />
          </span>
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function Slide({ name, value, min = 0, max = 100, step = 5, text, onChange }: { name: string; value: number; min?: number; max?: number; step?: number; text?: string; onChange: (v: number) => void }) {
  return (
    <label className="slide">
      <span>{name}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} style={{ '--at': (value - min) / (max - min) } as CSSProperties} onChange={(e) => onChange(Number(e.currentTarget.value))} />
      <b>{text ?? value}</b>
    </label>
  );
}

/** A setting with its name on the left and the choice on the right. */
export const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="line">
    <span>{name}</span>
    {children}
  </div>
);
