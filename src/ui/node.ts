import { useCallback, useRef, type DependencyList } from 'react';

/**
 * A ref that runs `work` when its element lands on the page, or when `deps` change, and tidies up after itself.
 * Effects are banned here, so everything that needs the real element (timers, measuring, counting up) goes through this.
 */
export function useNode<T extends Element>(work: (el: T) => void | (() => void), deps: DependencyList) {
  const stop = useRef<(() => void) | void>(undefined);
  return useCallback((el: T | null) => {
    stop.current?.();
    stop.current = el ? work(el) : undefined;
  }, deps);
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Count a number up inside its own element, quick then settling. */
export function countUp(el: Element, to: number, show: (n: number) => string, ms = 1100, wait = 0): () => void {
  if (calm() || to === 0) {
    el.textContent = show(to);
    return () => undefined;
  }
  let frame = 0;
  let from = 0;
  el.textContent = show(0);
  const step = (now: number) => {
    from ||= now + wait;
    const t = Math.min(1, Math.max(0, (now - from) / ms));
    el.textContent = show(to * (1 - Math.pow(1 - t, 4)));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  // A tab that is not being drawn gets no frames. The number still has to arrive.
  const sure = setTimeout(() => (el.textContent = show(to)), wait + ms + 400);
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(sure);
  };
}
