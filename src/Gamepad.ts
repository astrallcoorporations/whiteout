export type PadAction = 'jump' | 'brake' | 'one' | 'focus' | 'hitL' | 'hitR' | 'view' | 'look' | 'rage' | 'dive' | 'pause' | 'up' | 'down' | 'back' | 'ride';

/** Standard-mapping buttons: A jumps, B or the right trigger drifts, the left trigger stands on one ski, the d-pad down dives, bumpers kick and grab, X slows time, Y swaps the camera, pressing the right stick looks back and the left one spends adrenaline. */
const BUTTONS: [PadAction, number[]][] = [
  ['jump', [0]],
  ['brake', [1, 7]],
  ['one', [6]],
  ['hitL', [4]],
  ['hitR', [5]],
  ['focus', [2]],
  ['view', [3]],
  ['look', [11]],
  ['rage', [10]],
  ['pause', [9]],
  ['back', [8]],
  ['up', [12]],
  ['down', [13]],
  ['dive', [13]],
  ['ride', [14, 15]],
];
const DEAD_ZONE = 0.14;

/** Polls the first connected controller and reports presses and releases. */
export class PadInput {
  steer = 0;
  pitch = 0;
  private down = new Set<PadAction>();

  poll(on: (action: PadAction, down: boolean) => void): void {
    const pad = this.find();
    const axis = (i: number) => {
      const v = pad?.axes[i] ?? 0;
      return Math.abs(v) < DEAD_ZONE ? 0 : (v - Math.sign(v) * DEAD_ZONE) / (1 - DEAD_ZONE);
    };
    const held = (i: number) => !!pad?.buttons[i]?.pressed;
    this.steer = axis(0) || Number(held(15)) - Number(held(14));
    this.pitch = axis(1);
    for (const [action, ids] of BUTTONS) {
      const stick = (action === 'up' && this.pitch < -0.6) || (action === 'down' && this.pitch > 0.6);
      const now = ids.some(held) || stick;
      if (now === this.down.has(action)) continue;
      if (now) this.down.add(action);
      else this.down.delete(action);
      on(action, now);
    }
  }

  private find(): Gamepad | null {
    try {
      return navigator.getGamepads().find((p) => p?.connected) ?? null;
    } catch {
      // The page hosting the game can forbid controllers.
      return null;
    }
  }
}
