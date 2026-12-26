import { pingText, type Ping } from '../Friends';

interface ToastProps {
  ping: Ping;
  onJoin: (() => void) | null;
  onGone: () => void;
}

/** Somebody wants you. Slides in, waits, and takes itself away. */
export function Toast({ ping, onJoin, onGone }: ToastProps) {
  return (
    <div className="toast" role="status" onAnimationEnd={(e) => e.target === e.currentTarget && e.animationName === 'toast' && onGone()}>
      <span>{pingText(ping)}</span>
      {onJoin && (
        <button type="button" className="btn" onClick={onJoin}>
          {ping.room ? 'Join' : 'See'}
        </button>
      )}
    </div>
  );
}
