/** A tap leans this far at once, and no further until the key has been down a moment. */
const FIRST = 0.5;
/** Seconds of holding a key until it means everything you have got. */
const FULL = 0.4;

/**
 * Keys are all or nothing; skis are not. Turns a left/right key into a stick: a tap is a nudge, a held key leans in
 * further and further, letting go stands you up at once, and changing sides carries straight over.
 */
export class KeyStick {
  value = 0;
  private side = 0;
  private held = 0;

  step(dt: number, key: number): number {
    const side = Math.sign(key);
    if (side !== this.side) {
      // Straight from one side to the other: they mean it, so start further in.
      this.held = side && this.side ? FULL * 0.3 : 0;
      this.side = side;
    }
    this.held += dt;
    const t = Math.min(1, this.held / FULL);
    const want = side * (FIRST + (1 - FIRST) * t * t * (3 - 2 * t));
    const rate = (want * this.value < 0 || Math.abs(want) < Math.abs(this.value) ? 13 : 8) * dt;
    this.value += Math.max(-rate, Math.min(rate, want - this.value));
    return this.value;
  }

  clear() {
    this.value = this.side = this.held = 0;
  }
}

/** How much tighter a slide turns than the edges could at the same speed, and the most it ever turns, radians a second. */
const TIGHTER = 1.2;
const SPIN_OUT = 3;
/** Stand up straight for this long and the slide is over. */
export const LAPSE = 0.6;
/** Seconds the skis take to come back in line afterwards. You go where you were going, and steering works all through it. */
export const SETTLE = 0.28;

/**
 * A slide goes where the stick says, the same as an edge does, only tighter. The tails hanging out are what it looks
 * like, never what steers. `edge` is how fast the edges could turn you, `side` is the one they were last on and `idle` how long the stick has been left alone.
 * Returns how far the skis point off the path, radians, and how fast the path bends, radians a second. Right is positive.
 */
export function slideShape(steer: number, edge: number, side: number, idle: number): { out: number; bend: number } {
  const k = Math.abs(steer);
  return { out: k > 0.1 ? Math.sign(steer) * (0.36 + 0.46 * k) : side * 0.36 * Math.max(0, 1 - idle / LAPSE), bend: steer * Math.min(SPIN_OUT, edge * TIGHTER) };
}
