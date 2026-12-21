/** Which key does what. Every move is known by the key it starts out on. */
export const MOVES = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'ShiftLeft', 'KeyQ', 'KeyE', 'KeyG', 'KeyX', 'KeyR', 'KeyF', 'KeyB', 'KeyC', 'KeyV', 'KeyZ'] as const;
export type Move = (typeof MOVES)[number];

/** Only the moves that have been given another key. */
export type Keys = Partial<Record<Move, string>>;

export interface Controls {
  keys: Keys;
  /** Size of the buttons on a touch screen, where 1 is normal. */
  size: number;
  /** Buttons under the left thumb, steering under the right. */
  left: boolean;
}

export const DEFAULT_CONTROLS: Controls = { keys: {}, size: 1, left: false };
export const SIZES = [0.8, 1.35] as const;

export const keyFor = (keys: Keys, move: Move): string => keys[move] ?? move;

/** Keys the browser or the menus need for themselves. */
export const canBind = (code: string): boolean => code !== '' && !/^(Escape|Enter|NumpadEnter|F\d+|Meta|Control|Alt|ContextMenu|OS|Unidentified)/.test(code);

/** Give a move a key. If another move had it, the two trade places. */
export function bind(keys: Keys, move: Move, code: string): Keys {
  const next: Keys = { ...keys };
  const before = keyFor(keys, move);
  const other = MOVES.find((m) => m !== move && keyFor(keys, m) === code);
  next[move] = code;
  if (other) next[other] = before;
  for (const m of MOVES) if (next[m] === m) delete next[m];
  return next;
}

/** From the key that was pressed to the move it stands for. A key that has lost its move does nothing. */
export function readKeys(keys: Keys): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of MOVES) if (keys[m]) map.set(m, '');
  for (const m of MOVES) map.set(keyFor(keys, m), m);
  return map;
}

const NAMES: Record<string, string> = {
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', CapsLock: 'Caps',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`',
};

export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

/** Whatever was saved, kept only where it still makes sense. */
export function cleanControls(raw: unknown): Controls {
  const c = (raw ?? {}) as Partial<Controls>;
  let keys: Keys = {};
  const used = new Set<string>();
  for (const m of MOVES) {
    const code = c.keys?.[m];
    if (typeof code === 'string' && canBind(code)) keys[m] = code;
    used.add(keyFor(keys, m));
  }
  // Two moves on one key would leave one of them dead.
  if (used.size < MOVES.length) keys = {};
  const size = Number(c.size);
  return { keys, size: size >= SIZES[0] && size <= SIZES[1] ? size : 1, left: c.left === true };
}
