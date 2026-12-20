/** Move the loading run in index.html on to `share` (0..1). 1 finishes it and opens the game. */
export function bootTo(share: number): void {
  (window as unknown as { __boot?: (share: number) => void }).__boot?.(share);
}
