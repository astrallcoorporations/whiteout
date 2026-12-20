import { pingText, type Ping } from '../Friends';
import { pick } from './Home';

interface ToastProps {
  ping: Ping;
  onJoin: (() => void) | null;
  onGone: () => void;
}

/** Somebody wants you. Slides in, waits, and takes itself away. */
export function Toast({ ping, onJoin, onGone }: ToastProps) {
  return (
    <div className="toast" role="status" onAnimationEnd={(e) => e.target === e.currentTarget && onGone()}>
      <span>{pingText(ping)}</span>
      {onJoin && (
        <button type="button" onClick={pick(onJoin)}>
          {ping.room ? 'Join' : 'See'}
        </button>
      )}
    </div>
  );
}
