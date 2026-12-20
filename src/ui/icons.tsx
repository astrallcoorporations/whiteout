import type { ReactNode } from 'react';
import type { Callout } from '../GameEvents';

function Icon({ children, size = 28 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CALLOUT_ICONS: Record<Callout['type'], ReactNode> = {
  cable: (
    <Icon>
      <path d="M2 5l20 3M12 6.500V11" />
      <path d="M5 11h14v8H5z" fill="currentColor" />
    </Icon>
  ),
  ramp: (
    <Icon>
      <path d="M2 19h17V10C15 16 9 18 2 19z" fill="currentColor" />
    </Icon>
  ),
  bigRamp: (
    <Icon>
      <path d="M2 20h14V9C13 16 8 19 2 20z" fill="currentColor" />
      <path d="M20 11V3M17 6l3-3 3 3" />
    </Icon>
  ),
  logs: (
    <Icon>
      <path d="M6 9h14v7H6z" fill="currentColor" />
      <ellipse cx="5.5" cy="12.5" rx="2.5" ry="3.5" />
      <path d="M2 20h20" />
    </Icon>
  ),
  crevasse: (
    <Icon>
      <path d="M1 8h7l-1 5 2 3-1 5H1zM23 8h-7l1 5-2 3 1 5h7z" fill="currentColor" />
      <path d="M8 5c2-2 6-2 8 0" />
    </Icon>
  ),
  gates: (
    <Icon>
      <path d="M5 21V4M19 21V4" />
      <path d="M5 4h5v5H5zM19 4h-5v5h5z" fill="currentColor" />
    </Icon>
  ),
  bends: (
    <Icon>
      <path d="M7 22v-5c0-5 10-4 10-9V3M13 6l4-4 4 4" />
    </Icon>
  ),
  tunnel: (
    <Icon>
      <path d="M2 20V12a10 9 0 0 1 20 0v8h-5v-7a5 5 0 0 0-10 0v7z" fill="currentColor" />
    </Icon>
  ),
};

export const CameraIcon = () => (
  <Icon size={22}>
    <path d="M3 7h4l2-3h6l2 3h4v13H3z" />
    <circle cx="12" cy="13" r="4" />
  </Icon>
);

export const SoundIcon = ({ muted }: { muted: boolean }) => (
  <Icon size={22}>
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" />}
  </Icon>
);

export const SpinIcon = ({ right = false }: { right?: boolean }) => (
  <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
    <g transform={right ? 'translate(24 0) scale(-1 1)' : undefined} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 8a8.5 8.5 0 1 1-1 7" />
      <path d="M4 3v6h6" />
    </g>
  </svg>
);

export const PauseIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true">
    <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
  </svg>
);
