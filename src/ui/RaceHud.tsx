import type { ReactNode, Ref } from 'react';
import { TALON, type GameScene } from '../GameScene';
import type { Callout, GameState, Mode, Rating, Tick } from '../GameEvents';
import { keyFor, keyName, type Keys, type Move } from '../keys';
import { RIVALS } from '../Rival';
import type { Track } from '../tracks';
import { HoldButton } from './HoldButton';
import { EndlessMap, MiniMap } from './MiniMap';
import { CALLOUT_ICONS, CameraIcon, PauseIcon, RewindIcon } from './icons';
import { Peak } from './Wordmark';
import './race.css';

type Hint = NonNullable<Tick['hint']>;
const HINTS: Hint[] = ['steer', 'jump', 'rocket', 'trick', 'look', 'drift', 'fly', 'ghost', 'rival', 'hex', 'hit'];

const TOUCH_HINTS: Record<Hint, string> = {
  steer: 'Slide your thumb to steer',
  jump: 'Tap Jump',
  rocket: 'Jump again for a rocket',
  trick: 'Hold Jump in the air for a trick',
  look: 'Hold Look back',
  drift: 'Hold Drift in a turn, then let go',
  fly: 'Slide your thumb: up dives, down climbs. Fly the rings',
  ghost: 'That is your best run. Beat it',
  rival: "That is your friend's run. Beat it",
  hex: 'That is the Hex run. Beat it',
  hit: 'Tap Kick, or hold it to pull them off',
};

/** The same advice, naming whichever keys the player has chosen. */
function keyHint(hint: Hint, keys: Keys): ReactNode {
  const k = (move: Move) => <kbd>{keyName(keyFor(keys, move))}</kbd>;
  switch (hint) {
    case 'steer': return <>{k('KeyA')}{k('KeyD')} to steer</>;
    case 'jump': return <>{k('Space')} to jump</>;
    case 'rocket': return <>{k('Space')} again for a rocket</>;
    case 'trick': return <>Hold {k('KeyW')} or {k('KeyS')} to flip, let go to land</>;
    case 'look': return <>Hold {k('KeyB')} to look back</>;
    case 'drift': return <>Hold {k('KeyS')} in a turn, let go to shoot out</>;
    case 'fly': return <>{k('KeyW')} dive {k('KeyS')} climb {k('KeyA')}{k('KeyD')} turn. Fly the rings</>;
    case 'hit': return <>Tap {k('KeyQ')}{k('KeyE')} to kick, hold to pull them off</>;
    default: return TOUCH_HINTS[hint];
  }
}

/** What you can do, the key for it, and its picture. A ring round each one shows it recharging. */
const ABILITIES = [
  ['shield', 'Shield', 'Auto', 'M24 12l9 3.500v7c0 6-4 10-9 12.500-5-2.500-9-6.500-9-12.500v-7z'],
  ['rocket', 'Rocket', 'Space', 'M24 11c4 3 5.500 7 5.500 11.500L27.500 27h-7l-2-4.500C18.500 18 20 14 24 11zM18 24l-4 6 4.500-1.500M30 24l4 6-4.500-1.500M22 29l2 6 2-6z'],
  ['hover', 'Hover', 'ShiftLeft', 'M10 25c5-7 10-8 14-4 4-4 9-3 14 4-5-2-9-2-11 1l-3 4-3-4c-2-3-6-3-11-1z'],
  ['focus', 'Focus', 'KeyF', 'M11 24c4-6 8-9 13-9s9 3 13 9c-4 6-8 9-13 9s-9-3-13-9zM24 19.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z'],
] as const;

const CALLOUTS = Object.keys(CALLOUT_ICONS) as Callout['type'][];

interface RaceHudProps {
  mount: Ref<HTMLDivElement>;
  /** Called when a new map goes in, so the view can find its parts. */
  rescan: (slot: HTMLDivElement | null) => void;
  state: GameState;
  mode: Mode;
  keys: Keys;
  clean: boolean;
  track: Track | null;
  colors: string[];
  rating: (Rating & { id: number }) | null;
  press: (button: Parameters<GameScene['press']>[0], down: boolean) => void;
  onPause: () => void;
  onCamera: () => void;
}

/** Everything on screen during a race. HudView fills it in every frame; React only draws it once. */
export function RaceHud({ mount, rescan, state, mode, keys, clean, track, colors, rating, press, onPause, onCamera }: RaceHudProps) {
  const touch = mode === 'phone';
  const key = (move: Move) => keyName(keyFor(keys, move));
  return (
    <div ref={mount} className="hud" data-state={state} data-clean={clean || undefined}>
      <div className="play-layer">
        <Peak className="stamp" />
        <div className="film" />
        <div className="tape" />

        <div className="standing">
          <p className="place" data-hud="placeBox">
            <b data-hud="place">1</b>
            <small data-hud="field">/{RIVALS.length + 1}</small>
          </p>
          <p className="distance" data-hud="distance" />
        </div>

        <div className="tally">
          <b className="score" data-hud="score">
            0
          </b>
          <span className="combo" data-hud="combo" />
          <div className="letters" aria-hidden="true">
            {[...TALON].map((c, i) => (
              <b key={i} data-hud={`letter${i}`}>
                {c}
              </b>
            ))}
          </div>
        </div>

        <div className="danger">
          <p>
            <span data-hud="dangerLabel" />
            <b data-hud="dangerValue" />
          </p>
          <div className="danger-track">
            <i data-hud="dangerFill" />
          </div>
        </div>

        <div className="callout">
          {CALLOUTS.map((c) => (
            <span key={c} className="callout-icon" data-icon={c}>
              {CALLOUT_ICONS[c]}
            </span>
          ))}
          <b data-hud="nextDistance" />
        </div>

        <div className="map-slot" key={track?.id ?? 'endless'} ref={rescan}>
          {track ? <MiniMap track={track} colors={colors} /> : <EndlessMap colors={colors} />}
        </div>

        <p className="watching">
          Watching <b data-hud="watching" />
          {!touch && (
            <small>
              <kbd>Space</kbd> Next racer
            </small>
          )}
        </p>

        {RIVALS.map((r, i) => (
          <div key={r.name} className="say" data-hud={`say${i + 1}`}>
            <div className="say-card" data-hud={`say${i + 1}Card`}>
              <b data-hud={`say${i + 1}Name`} />
              <p>
                <span data-hud={`say${i + 1}Text`} />
                <span className="rest" data-hud={`say${i + 1}Rest`} />
              </p>
            </div>
          </div>
        ))}
        <div className="talk" data-hud="talk">
          <div className="say-card" data-hud="talkCard">
            <b data-hud="talkName" />
            <small className="radio">Radio</small>
            <p>
              <span data-hud="talkText" />
              <span className="rest" data-hud="talkRest" />
            </p>
          </div>
        </div>

        <div className="lesson">
          {HINTS.map((h) => (
            <p key={h} data-for={h}>
              {touch ? TOUCH_HINTS[h] : keyHint(h, keys)}
            </p>
          ))}
        </div>

        <div className="dive-cue" aria-hidden="true">
          <b className="dive-jump">{touch ? 'Jump' : key('Space')}</b>
          <span className="dive-jump">Boost up</span>
        </div>

        <div className="trick">
          <span data-hud="trick" />
          <b data-hud="trickPoints" />
        </div>
        <p className="near" data-hud="near" />

        <div className="rewind">
          <HoldButton className="btn" label="Rewind" onHold={(down) => down && press('rewind', true)}>
            <RewindIcon />
            Rewind
            {!touch && <kbd>{key('KeyR')}</kbd>}
            <small data-hud="rewindLeft" />
          </HoldButton>
        </div>

        <div className="speedo">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <path className="rest" d="M71.95 177.050A82 82 0 0 1 121.22 20.790" />
            <path className="rage-arc" pathLength={100} data-hud="rageArc" d="M46.090 177A94 94 0 0 1 124.330 9.200" />
            <path className="dial-fill" pathLength={100} data-hud="speedArc" d="M52.970 167.170A82 82 0 0 1 121.22 20.790" />
          </svg>
          <b data-hud="speed">0</b>
          <small>km/h</small>
        </div>

        <HoldButton className="rage" label="Adrenaline" onHold={(down) => press('rage', down)}>
          {touch ? 'Adrenaline' : <kbd>{key('KeyR')}</kbd>}
          {!touch && 'Adrenaline'}
        </HoldButton>

        <div className="abilities">
          {ABILITIES.map(([id, name, move, icon]) => (
            <div key={id} className="ability" data-ability={id} role="img" aria-label={name}>
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <circle className="ring-back" cx="24" cy="24" r="21" />
                <circle className="ring" cx="24" cy="24" r="21" pathLength={100} data-hud={`${id}Ring`} transform="rotate(-90 24 24)" />
                <path d={icon} />
              </svg>
              {!touch && <span>{move === 'Auto' ? move : key(move)}</span>}
            </div>
          ))}
        </div>

        <div className="utility">
          <HoldButton className="round" label="Pause" onHold={(down) => down && onPause()}>
            <PauseIcon />
          </HoldButton>
          {touch && (
            <HoldButton className="round" label="Switch camera" onHold={(down) => down && onCamera()}>
              <CameraIcon />
            </HoldButton>
          )}
        </div>

        {touch && (
          <div className="touch">
            <div className="stick" data-hud="stick">
              <i data-hud="stickDot" />
            </div>
            <HoldButton className="pad drift" label="Drift" onHold={(down) => press('brake', down)}>
              Drift
            </HoldButton>
            <HoldButton className="look-back" label="Look back" onHold={(down) => press('look', down)}>
              Look back
            </HoldButton>
            <HoldButton className="pad hit" label="Kick" onHold={(down) => press('hit', down)}>
              Kick
            </HoldButton>
            <HoldButton className="pad nudge" label="Air boost" onHold={(down) => down && press('nudge', true)}>
              Boost
            </HoldButton>
            <HoldButton className="pad dive" label="Dive" onHold={(down) => press('dive', down)}>
              Dive
            </HoldButton>
            <HoldButton className="pad main" label="Jump" onHold={(down) => press('jump', down)}>
              Jump
            </HoldButton>
          </div>
        )}

        {rating && (
          <div key={rating.id} className="rating" data-level={rating.level} data-tone={rating.tone}>
            <b>{rating.title}</b>
            <span>{rating.detail}</span>
          </div>
        )}
      </div>

      {state === 'playing' && track && (
        <div className="intro">
          <h2>{track.name}</h2>
          <p>{track.about}</p>
        </div>
      )}
    </div>
  );
}
