import type { Ref } from 'react';
import type { AlpineApi, PerfInfo } from '../../alpine/types';
import { HoldButton } from '../HoldButton';
import { PauseIcon } from '../icons';
import { useNode } from '../node';
import { Peak } from '../Wordmark';
import { MOUNTAIN_KEYS } from './keys';
import './hud.css';

interface HudProps {
  mount: Ref<HTMLDivElement>;
  /** A new number for every run, so the key hints come back at the start of each. */
  run: number;
  live: boolean;
  touch: boolean;
  clean: boolean;
  api: AlpineApi | null;
  onPause: () => void;
}

const DRAG = 64; // px of thumb travel for full lock

/** On a phone: the left thumb steers and spins, the right one jumps. In the air it flips and grabs instead. */
function Touch({ api, onPause }: { api: AlpineApi; onPause: () => void }) {
  // The thumb is followed here, straight into the game, without asking React to draw anything.
  const steer = useNode<HTMLDivElement>(
    (zone) => {
      const stick = zone.firstElementChild as HTMLElement;
      const dot = stick.firstElementChild as HTMLElement;
      let id = -1;
      let from = 0;
      const down = (e: PointerEvent) => {
        if (id >= 0) return;
        id = e.pointerId;
        zone.setPointerCapture(id);
        from = e.clientX;
        const box = zone.getBoundingClientRect();
        stick.style.transform = `translate(${from - box.left}px, ${e.clientY - box.top}px)`;
        stick.style.opacity = '1';
        dot.style.transform = 'none';
      };
      const move = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        const by = Math.max(-1, Math.min(1, (e.clientX - from) / DRAG));
        dot.style.transform = `translateX(${by * DRAG}px)`;
        api.touch({ steer: by });
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        id = -1;
        stick.style.opacity = '0';
        api.touch({ steer: 0 });
      };
      zone.addEventListener('pointerdown', down);
      zone.addEventListener('pointermove', move);
      zone.addEventListener('pointerup', up);
      zone.addEventListener('pointercancel', up);
      return () => api.touch({ steer: 0, jump: false, brake: false, tuck: false, boost: false, trick: 0, flip: 0, grab: false });
    },
    [api],
  );
  return (
    <div className="thumbs">
      <div className="zone" ref={steer}>
        <div className="stick">
          <i />
        </div>
      </div>
      <div className="ground">
        <HoldButton className="pad tuck" label="Tuck" onHold={(on) => api.touch({ tuck: on })}>
          Tuck
        </HoldButton>
        <HoldButton className="pad brake" label="Brake" onHold={(on) => api.touch({ brake: on })}>
          Brake
        </HoldButton>
        <HoldButton className="pad main" label="Jump" onHold={(on) => api.touch({ jump: on })}>
          Jump
        </HoldButton>
      </div>
      <div className="sky">
        <HoldButton className="pad up" label="Front flip" onHold={(on) => api.touch({ flip: on ? 1 : 0 })}>
          Front
        </HoldButton>
        <HoldButton className="pad left" label="Mute grab" onHold={(on) => api.touch({ trick: on ? -1 : 0 })}>
          Mute
        </HoldButton>
        <HoldButton className="pad right" label="Tail grab" onHold={(on) => api.touch({ trick: on ? 1 : 0 })}>
          Tail
        </HoldButton>
        <HoldButton className="pad down" label="Back flip" onHold={(on) => api.touch({ flip: on ? -1 : 0 })}>
          Back
        </HoldButton>
      </div>
      <HoldButton className="pad boost" label="Boost" onHold={(on) => api.touch({ boost: on })}>
        Boost
      </HoldButton>
      <HoldButton className="round" label="Pause" onHold={(on) => on && onPause()}>
        <PauseIcon />
      </HoldButton>
    </div>
  );
}

/** The open mountain while you ride. React draws it once; AlpineHudView fills it in. */
export function AlpineHud({ mount, run, live, touch, clean, api, onPause }: HudProps) {
  return (
    <div ref={mount} className="ride" data-live={live || undefined} data-clean={clean || undefined} data-goal="no">
      <div className="closing" data-a="danger" />

      <div className="goal">
        <Peak />
        <h2 data-a="goalTitle" />
        <p data-a="goalLine">
          <i />
          <span data-a="goal" />
        </p>
      </div>

      <div className="tally">
        <p className="score">
          <b data-a="score">0</b> <span data-a="unit">pts</span>
        </p>
        <p className="gain" data-a="gain" />
        <div className="chain">
          <b data-a="multi">x1</b>
          <span className="bar">
            <i data-a="left" />
          </span>
        </div>
      </div>

      <div className="watch">
        <b data-a="clock" />
        <span data-a="gates" />
      </div>
      <p className="chase">
        <span data-a="slide" />
        {!touch && (
          <small>
            Look back <kbd>F</kbd>
          </small>
        )}
      </p>

      <div className="marker" data-a="marker">
        <div>
          <svg viewBox="0 0 24 14" aria-hidden="true">
            <path d="M1 1h22L12 13z" />
          </svg>
          <b data-a="metres" />
          <i />
        </div>
      </div>

      <p className="now" data-a="trick">
        <b data-a="trickName" /> <span data-a="trickAir" />
      </p>
      <ol className="feed" data-a="feed">
        {[0, 1, 2, 3].map((i) => (
          <li key={i}>
            <span />
            <b />
          </li>
        ))}
      </ol>

      <div className="speed">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <path className="rest" d="M52.970 167.170A82 82 0 1 1 147.030 167.170" />
          <path className="arc" data-a="arc" pathLength={100} d="M52.970 167.170A82 82 0 1 1 147.030 167.170" />
          <path className="rest" d="M59.850 157.340A70 70 0 1 1 140.150 157.340" />
          <path className="rush" data-a="rush" pathLength={100} d="M59.850 157.340A70 70 0 1 1 140.150 157.340" />
        </svg>
        <b data-a="kmh">0</b>
        <small>km/h</small>
        <em data-a="way" />
      </div>

      {!touch && (
        <ul className="keys" key={run}>
          {MOUNTAIN_KEYS.filter((k) => k.hint).map((k) => (
            <li key={k.name}>
              {k.hint}
              {k.keys.map((x) => (
                <kbd key={x}>{x}</kbd>
              ))}
            </li>
          ))}
        </ul>
      )}
      {touch && live && api && <Touch api={api} onPause={onPause} />}
    </div>
  );
}

/** Frames per second and where the time goes. Off unless asked for. */
export function PerfReadout({ api }: { api: AlpineApi | null }) {
  const box = useNode<HTMLPreElement>(
    (el) => {
      if (!api) {
        // The races do not measure themselves, so count what the screen gets.
        let frames = 0;
        let id = requestAnimationFrame(function count() {
          frames++;
          id = requestAnimationFrame(count);
        });
        let from = performance.now();
        const timer = setInterval(() => {
          const now = performance.now();
          el.textContent = `${Math.round((frames * 1000) / (now - from))} fps`;
          frames = 0;
          from = now;
        }, 1000);
        return () => {
          cancelAnimationFrame(id);
          clearInterval(timer);
        };
      }
      return api.on('perf', (p: PerfInfo) => {
        el.textContent =
          `${Math.round(p.fps)} fps  ${p.frame.toFixed(1)} ms\n` +
          `cpu ${p.cpu.toFixed(1)}  gpu ${p.gpu ? p.gpu.toFixed(1) : '-'}\n` +
          `${p.calls} calls  ${(p.triangles / 1e6).toFixed(2)}M tris\n` +
          `${p.trees} trees  ${p.chunks} chunks\n` +
          `${p.quality}  ${Math.round(p.scale * 100)}%`;
      });
    },
    [api],
  );
  return <pre ref={box} className="perf" />;
}
