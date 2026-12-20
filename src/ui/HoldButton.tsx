import type { PointerEvent, ReactNode } from 'react';

interface Props {
  className: string;
  label: string;
  onHold: (down: boolean) => void;
  children: ReactNode;
}

/** A game button: reacts on touch-down, always releases, and never takes keyboard focus. */
export function HoldButton({ className, label, onHold, children }: Props) {
  const set = (down: boolean) => (e: PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.classList.toggle('held', down);
    onHold(down);
  };
  return (
    <button
      type="button"
      tabIndex={-1}
      className={className}
      aria-label={label}
      onPointerDown={set(true)}
      onPointerUp={set(false)}
      onPointerCancel={set(false)}
      onPointerLeave={(e) => e.currentTarget.classList.contains('held') && set(false)(e)}
      onMouseDown={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}
