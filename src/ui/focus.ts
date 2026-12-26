/**
 * Moving round the menus without a mouse, the way a console game does it.
 *
 * Any screen marked `data-nav` takes the keyboard while it is up: arrows go to the nearest thing in that direction,
 * Enter presses it, Esc presses whatever is marked `data-back`. The last `data-nav` in the page is on top. While none
 * is up every key goes to the game. `data-nav="keys"` leaves the controller to the game underneath.
 */
type Way = 'up' | 'down' | 'left' | 'right';

const KEYS: Record<string, Way> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
};
const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"]), a[href], input:not(:disabled), [tabindex="0"]';

let held = false;
/** The last thing touched was a key or a controller, so the player needs to see where they are. */
let blind = true;
/** Something else is listening for a key, such as choosing a new one in the settings. */
export const holdFocus = (on: boolean) => {
  held = on;
};

const layer = (): HTMLElement | null => {
  const all = document.querySelectorAll<HTMLElement>('[data-nav]');
  return all[all.length - 1] ?? null;
};
const stops = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
const inside = (root: HTMLElement) => (document.activeElement instanceof HTMLElement && root.contains(document.activeElement) && document.activeElement !== root ? document.activeElement : null);

export function focusFirst(root: HTMLElement) {
  const first = root.querySelector<HTMLElement>('[data-first]:not(:disabled)') ?? stops(root)[0];
  first?.focus({ preventScroll: true });
}

/** A new page is up. Put a player without a mouse on the thing they most likely want. */
export function arrive(page: HTMLElement) {
  if (blind) focusFirst(page);
}

/** Over to the next section along the top. */
function turn(root: HTMLElement, by: 1 | -1) {
  const tabs = [...root.querySelectorAll<HTMLElement>('[data-tab]')];
  const at = tabs.findIndex((t) => t.hasAttribute('aria-current'));
  tabs[at + by]?.click();
}

/** The nearest thing that way: straight ahead beats close by. */
function step(root: HTMLElement, way: Way) {
  const from = inside(root);
  if (!from) return focusFirst(root);
  const a = from.getBoundingClientRect();
  const tall = way === 'up' || way === 'down';
  const sign = way === 'down' || way === 'right' ? 1 : -1;
  const middle = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height / 2] as const;
  const [ax, ay] = middle(a);
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const el of stops(root)) {
    if (el === from) continue;
    const r = el.getBoundingClientRect();
    const [x, y] = middle(r);
    const along = (tall ? y - ay : x - ax) * sign;
    if (along < 4) continue;
    // Side by side things overlap across the way we are going. Only what is off to the side pays for it.
    const gap = tall ? Math.max(0, r.left - a.right, a.left - r.right) : Math.max(0, r.top - a.bottom, a.top - r.bottom);
    const off = tall ? Math.abs(x - ax) : Math.abs(y - ay);
    const cost = along + gap * 3 + off * 0.18 + (tall ? 0 : gap > 0 ? 160 : 0);
    if (cost < least) {
      least = cost;
      best = el;
    }
  }
  best?.focus({ preventScroll: true });
  best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function back(root: HTMLElement): boolean {
  const b = root.querySelector<HTMLElement>('[data-back]');
  b?.click();
  return !!b;
}

function onKey(e: KeyboardEvent) {
  if (held) return;
  const root = layer();
  if (!root) return;
  blind = true;
  const at = e.target;
  const writing = at instanceof HTMLInputElement && at.type !== 'range';
  const sliding = at instanceof HTMLInputElement && at.type === 'range';
  // Whatever happens in a menu stays in the menu: neither game hears it.
  const mine = () => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  if (e.code === 'Escape' || (e.code === 'KeyP' && !writing)) {
    mine();
    if (!e.repeat) back(root);
    return;
  }
  const way = KEYS[e.code];
  if (way && !(writing && (e.code.startsWith('Key') || way === 'left' || way === 'right')) && !(sliding && (way === 'left' || way === 'right'))) {
    mine();
    step(root, way);
    return;
  }
  if (sliding && /^Key[AD]$/.test(e.code)) return e.stopImmediatePropagation();
  if (writing) return e.stopImmediatePropagation();
  if (e.code === 'KeyQ' || e.code === 'KeyE') {
    mine();
    return turn(root, e.code === 'KeyE' ? 1 : -1);
  }
  if (/^(Enter|NumpadEnter|Space)$/.test(e.code)) {
    e.stopImmediatePropagation();
    if (e.repeat) return e.preventDefault();
    if (inside(root)) return;
    e.preventDefault();
    const go = root.querySelector<HTMLElement>('[data-first]:not(:disabled)');
    go?.focus({ preventScroll: true });
    go?.click();
  }
}

// --- Controller -------------------------------------------------------------------------------

const PAD: [Way | 'press' | 'back' | 'last' | 'next', (p: Gamepad) => boolean][] = [
  ['up', (p) => !!p.buttons[12]?.pressed || (p.axes[1] ?? 0) < -0.6],
  ['down', (p) => !!p.buttons[13]?.pressed || (p.axes[1] ?? 0) > 0.6],
  ['left', (p) => !!p.buttons[14]?.pressed || (p.axes[0] ?? 0) < -0.6],
  ['right', (p) => !!p.buttons[15]?.pressed || (p.axes[0] ?? 0) > 0.6],
  ['press', (p) => !!p.buttons[0]?.pressed],
  ['back', (p) => !!p.buttons[1]?.pressed],
  ['last', (p) => !!p.buttons[4]?.pressed],
  ['next', (p) => !!p.buttons[5]?.pressed],
];
const WAYS = { up: 1, down: 1, left: 1, right: 1 };
const since = new Map<string, number>();

function pollPad() {
  let pad: Gamepad | null | undefined;
  try {
    pad = navigator.getGamepads().find((p) => p?.connected);
  } catch {
    return; // The page hosting the game can forbid controllers.
  }
  if (!pad) return;
  const root = layer();
  const now = performance.now();
  for (const [what, down] of PAD) {
    if (!down(pad)) {
      since.delete(what);
      continue;
    }
    const was = since.get(what);
    // Buttons carried in from the run do nothing until they are let go.
    if (!root || root.dataset['nav'] === 'keys') {
      since.set(what, Infinity);
      continue;
    }
    if (was !== undefined && (!(what in WAYS) || now < was)) continue;
    since.set(what, now + (was === undefined ? 380 : 120));
    blind = true;
    if (what === 'back') back(root);
    else if (what === 'last' || what === 'next') turn(root, what === 'next' ? 1 : -1);
    else if (what === 'press') {
      const at = inside(root);
      if (at) at.click();
      else focusFirst(root);
    } else step(root, what);
  }
}

let started = false;
export function startFocus() {
  if (started) return;
  started = true;
  // Capture on the window runs before either game's own listeners.
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', () => (blind = false), true);
  let timer = 0;
  const listen = () => {
    timer ||= window.setInterval(pollPad, 50);
  };
  window.addEventListener('gamepadconnected', listen);
  try {
    if (navigator.getGamepads().some((p) => p?.connected)) listen();
  } catch {
    /* no controllers here */
  }
}
