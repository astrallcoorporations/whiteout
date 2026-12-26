import type { ReactNode } from 'react';
import type { Callout } from '../GameEvents';
import type { PieceKind } from '../alpine/custom';
import type { Light } from '../alpine/types';

/**
 * One family: solid shapes cut at the angles of the peak in the wordmark, on a 48 grid.
 * Strokes, where a shape needs them, are all the same weight.
 */
function Solid({ children, box = 48 }: { children: ReactNode; box?: number }) {
  return (
    <svg className="icon" viewBox={`0 0 ${box} ${box}`} fill="currentColor" fillRule="evenodd" stroke="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const Line = ({ d, w = 4 }: { d: string; w?: number }) => <path d={d} fill="none" stroke="currentColor" strokeWidth={w} />;

export const MountainIcon = () => (
  <Solid>
    <path d="M25 9L46 40H31L27.500 34L30 27.500L25.500 21L20.500 30.500L17.800 26.400L19.600 19Z" />
    <path d="M14.200 20.500L20 29.500L24.500 25.500L22.500 33L27 40H2Z" />
  </Solid>
);

/** A flag in the wind: four columns, each lifted by the wave. */
const WAVE = [0, 2.6, 1.600, -1.800, -1.400];
const CHECKS = Array.from({ length: 12 }, (_, n) => {
  const c = n % 4;
  const r = Math.floor(n / 4);
  if ((c + r) % 2) return '';
  const x = (i: number) => 13 + i * 8;
  const y = (i: number, j: number) => 9 + j * 7.400 + WAVE[i]!;
  return `M${x(c)} ${y(c, r)}L${x(c + 1)} ${y(c + 1, r)}V${y(c + 1, r + 1)}L${x(c)} ${y(c, r + 1)}Z`;
}).join('');
const EDGE = `M13 ${9 + WAVE[0]!}L21 ${9 + WAVE[1]!}L29 ${9 + WAVE[2]!}L37 ${9 + WAVE[3]!}L45 ${9 + WAVE[4]!}V${31.200 + WAVE[4]!}L37 ${31.200 + WAVE[3]!}L29 ${31.200 + WAVE[2]!}L21 ${31.200 + WAVE[1]!}L13 ${31.200 + WAVE[0]!}Z`;
export const FlagIcon = () => (
  <Solid>
    <path d={CHECKS} />
    <path d={EDGE} fill="none" stroke="currentColor" strokeWidth="1.800" />
    <Line d="M11 6L5 43" w={3} />
  </Solid>
);

export const TrickIcon = () => (
  <Solid>
    <circle cx="29.500" cy="8.500" r="4.600" />
    <path d="M27 14.500L31.500 18L28.500 28L20.500 27.500L21.500 17.500Z" />
    <Line d="M29.500 17.500L36.500 20L42 14.500M23.500 17L15.500 15L9.500 20.500" w={3.800} />
    <Line d="M26.500 27L31.500 33.500L28.500 41M22 27L16 32L17.500 38.500" w={4.600} />
    <Line d="M20 45.500L39 39.500M8 42.500L27 36.500" w={2.600} />
  </Solid>
);

export const StarIcon = () => (
  <Solid>
    <path d="M24 5L29.700 17.600L43.500 19.200L33.300 28.600L36 42.200L24 35.500L12 42.200L14.700 28.600L4.500 19.200L18.300 17.600Z" />
  </Solid>
);

export const EndlessIcon = () => (
  <Solid>
    <Line d="M24 24C19 17 16 14.500 12 14.500A9.500 9.500 0 0 0 12 33.500C16 33.500 19 31 24 24C29 17 32 14.500 36 14.500A9.500 9.500 0 0 1 36 33.500C32 33.500 29 31 24 24Z" w={4.800} />
  </Solid>
);

const TOOTH = Array.from({ length: 8 }, (_, i) => {
  const p = (deg: number, r: number) => {
    const a = ((i * 45 + deg) * Math.PI) / 180;
    return `${(24 + Math.sin(a) * r).toFixed(2)} ${(24 - Math.cos(a) * r).toFixed(2)}`;
  };
  return `${i ? 'L' : 'M'}${p(-13.500, 15)}L${p(-9, 20)}L${p(9, 20)}L${p(13.500, 15)}`;
}).join('');
export const GearIcon = () => (
  <Solid>
    <path d={`${TOOTH}ZM24 16.500A7.500 7.500 0 1 0 24 31.500A7.500 7.500 0 1 0 24 16.500Z`} />
  </Solid>
);

export const TrophyIcon = () => (
  <Solid>
    <path d="M14 6H34V22A10 10 0 0 1 26 31.500V37H32L34 42H14L16 37H22V31.500A10 10 0 0 1 14 22Z" />
    <Line d="M14 10.500H6.500C6.500 19 9 23 14.500 24M34 10.500H41.500C41.500 19 39 23 33.500 24" w={3.400} />
  </Solid>
);

export const PersonIcon = () => (
  <Solid>
    <circle cx="24" cy="15" r="9" />
    <path d="M6.500 42C6.500 32 13.500 27.500 24 27.500S41.500 32 41.500 42Z" />
  </Solid>
);

export const FriendsIcon = () => (
  <Solid>
    <circle cx="17" cy="16" r="7.500" />
    <path d="M2.500 40C2.500 31 8 27 17 27S31.500 31 31.500 40Z" />
    <path d="M29 23.200A7.500 7.500 0 1 0 27.500 9.700A12 12 0 0 1 29 23.200ZM35.500 40H45.500C45.500 32 41.500 27.500 33.500 27C35 30 35.500 34 35.500 40Z" />
  </Solid>
);

export const LockIcon = () => (
  <Solid>
    <path d="M9 21H39V43H9ZM24 27A3.500 3.500 0 0 0 22 33.400V38H26V33.400A3.500 3.500 0 0 0 24 27Z" />
    <Line d="M15 21V15A9 9 0 0 1 33 15V21" />
  </Solid>
);

export const FlameIcon = () => (
  <Solid>
    <path d="M26 3C27 13 38 17 38 30A14 14 0 0 1 10 30C10 23 14 19 16 14C18.500 17 19.500 19 19.500 22C24 18 26.500 11 26 3ZM24 42A6.500 6.500 0 0 0 30.500 35C30.500 31 27 29.500 25 26C24.500 30 17.500 30 17.500 36A6.500 6.500 0 0 0 24 42Z" />
  </Solid>
);

export const JacketIcon = () => (
  <Solid>
    <path d="M17 5L24 9.500L31 5L41 10.500L46 28L39 30.500L36.500 24V43H26V13L24 14.500L22 13V43H11.500V24L9 30.500L2 28L7 10.500Z" />
  </Solid>
);

export const SkisIcon = () => (
  <Solid>
    <Line d="M9 42L29 9C30.500 6.500 33 6 35 7M20 44L40 11C41.500 8.500 43.500 8 45 9" w={4.200} />
    <Line d="M11 29L17.500 33M22 31L28.500 35" w={2.800} />
  </Solid>
);

export const SledgeIcon = () => (
  <Solid>
    <path d="M7 20H38L42 25.500H7Z" />
    <Line d="M5 38H36C42 38 45 34.500 44.500 29.500M14 26V37M30 26V37" w={3.400} />
  </Solid>
);

export const SleighIcon = () => (
  <Solid>
    <path d="M5 10C10 10 12 14 13 19C20 22 28 20 31 12L41 15C41 26 34 32 23 32C12 32 6 26 5 10Z" />
    <Line d="M6 40H36C42 40 45 37 45 32M16 32V39M30 31V39" w={3.200} />
  </Solid>
);

export const BoltIcon = () => (
  <Solid>
    <path d="M28 3L9 27H21L18 45L39 19H26Z" />
  </Solid>
);

export const LinkIcon = () => (
  <Solid>
    <Line d="M20 28A8 8 0 0 0 31.500 28L39 20.500A8 8 0 0 0 27.500 9L24 12.500M28 20A8 8 0 0 0 16.500 20L9 27.500A8 8 0 0 0 20.500 39L24 35.500" w={4.200} />
  </Solid>
);

export const KeyIcon = () => (
  <Solid>
    <path d="M4 13H44V37H4ZM8.500 17.500V22H13V17.500ZM17 17.500V22H21.500V17.500ZM25.500 17.500V22H30V17.500ZM34 17.500V22H39.500V17.500ZM12 28V32.500H36V28Z" />
  </Solid>
);

export const SoundIcon = () => (
  <Solid>
    <path d="M5 17H14L25 7V41L14 31H5Z" />
    <Line d="M31 17A10 10 0 0 1 31 31M36.500 11A18 18 0 0 1 36.500 37" w={3.600} />
  </Solid>
);

export const ScreenIcon = () => (
  <Solid>
    <path d="M4 8H44V35H28V39H34V43H14V39H20V35H4ZM8.500 12.500V30.500H39.500V12.500Z" />
  </Solid>
);

export const TickIcon = () => (
  <Solid>
    <Line d="M9 25L20 36L40 13" w={5.500} />
  </Solid>
);

export const CrossIcon = () => (
  <Solid>
    <Line d="M12 12L36 36M36 12L12 36" w={5} />
  </Solid>
);

export const PlusIcon = () => (
  <Solid>
    <Line d="M24 9V39M9 24H39" w={4} />
  </Solid>
);

export const CameraIcon = () => (
  <Solid>
    <path d="M4 14H13L17 8H31L35 14H44V40H4ZM24 18A8.500 8.500 0 1 0 24 35A8.500 8.500 0 1 0 24 18Z" />
  </Solid>
);

export const PauseIcon = () => (
  <Solid>
    <path d="M12 8H20V40H12ZM28 8H36V40H28Z" />
  </Solid>
);

export const HeartIcon = () => (
  <Solid>
    <path d="M24 42L7 25.500A10.500 10.500 0 0 1 7 10.500A10.500 10.500 0 0 1 22 10.700L24 12.800L26 10.700A10.500 10.500 0 0 1 41 10.500A10.500 10.500 0 0 1 41 25.500Z" />
  </Solid>
);

export const UndoIcon = () => (
  <Solid>
    <path d="M18 5V31L4 18Z" />
    <Line d="M16 18H29A10 10 0 0 1 29 39H16" w={5} />
  </Solid>
);

export const RedoIcon = () => (
  <Solid>
    <path d="M30 5V31L44 18Z" />
    <Line d="M32 18H19A10 10 0 0 0 19 39H32" w={5} />
  </Solid>
);

/** Round to the left. Mirrored for the other way. */
export const TurnIcon = () => (
  <Solid>
    <path d="M4 14L20 12L12 27Z" />
    <Line d="M12 20A15 15 0 1 1 13 35" w={5} />
  </Solid>
);

export const MinusIcon = () => (
  <Solid>
    <path d="M8 21H40V27H8Z" />
  </Solid>
);

export const BinIcon = () => (
  <Solid>
    <path d="M18 5H30V9H41V14H7V9H18ZM10 18H38L35.500 43H12.500Z" />
  </Solid>
);

export const RewindIcon = () => (
  <Solid>
    <path d="M23 10V38L5 24ZM43 10V38L25 24Z" />
  </Solid>
);

const RAYS = Array.from({ length: 8 }, (_, i) => {
  const a = (i * Math.PI) / 4;
  const at = (r: number) => `${(24 + Math.sin(a) * r).toFixed(1)} ${(24 - Math.cos(a) * r).toFixed(1)}`;
  return `M${at(15)}L${at(20)}`;
}).join('');
export const LIGHT_ICONS: Record<Light, ReactNode> = {
  golden: (
    <Solid>
      <path d="M12 31A12 12 0 0 1 36 31Z" />
      <Line d="M4 37H44M24 8V13M9.500 14L13 17.500M38.500 14L35 17.500" w={3.200} />
    </Solid>
  ),
  day: (
    <Solid>
      <circle cx="24" cy="24" r="9.500" />
      <Line d={RAYS} w={3.200} />
    </Solid>
  ),
  overcast: (
    <Solid>
      <path d="M13 37A9 9 0 0 1 12 19.200A12.500 12.500 0 0 1 35.500 17.500A10 10 0 0 1 35 37Z" />
    </Solid>
  ),
  storm: (
    <Solid>
      <path d="M13 28A8 8 0 0 1 12 12.200A12.500 12.500 0 0 1 35.500 11.500A8.500 8.500 0 0 1 35 28Z" />
      <Line d="M14 34L12.500 38M24 34L22 41M34 34L32.500 38" w={3.200} />
    </Solid>
  ),
  aurora: (
    <Solid>
      <Line d="M8 8C6 18 14 20 12 34M20 6C17 18 27 21 24 38M33 7C30 17 40 20 37 33" w={4} />
      <Line d="M6 43H42" w={3} />
    </Solid>
  ),
};

/** Everything you can put on the mountain, as it looks from the side. */
export const PIECE_ICONS: Record<PieceKind | 'start' | 'big', ReactNode> = {
  start: (
    <Solid>
      <path d="M24 44L10 23H19V5H29V23H38Z" />
    </Solid>
  ),
  gate: (
    <Solid>
      <path d="M6 6H10.500V43H6ZM37.500 6H42V43H37.500ZM12 9L22 14.500L12 20ZM36 9L26 14.500L36 20Z" />
    </Solid>
  ),
  surprise: (
    <Solid>
      <path d="M24 26L32 33L24 44L16 33Z" />
      <Line d="M4 24C10 19 38 19 44 24M12 14C18 10.500 30 10.500 36 14M19 6C22 4.500 26 4.500 29 6" w={3.600} />
    </Solid>
  ),
  jump: (
    <Solid>
      <path d="M3 41C17 40 28 33 34 22V41Z" />
      <path d="M39 8L43.500 20L31.500 15.500Z" />
    </Solid>
  ),
  big: (
    <Solid>
      <path d="M3 43C19 41 33 28 38 6V43Z" />
    </Solid>
  ),
  roller: (
    <Solid>
      <path d="M2 38C7 38 6 23 11 23S15 34 18.500 34S21 23 25 23S29 34 32 34S34 23 38 23S42 38 46 38Z" />
    </Solid>
  ),
  mound: (
    <Solid>
      <path d="M2 40C14 40 14 14 24 14S34 40 46 40Z" />
    </Solid>
  ),
  bowl: (
    <Solid>
      <path d="M2 13H8C16 13 14 33 24 33S32 13 40 13H46V42H2Z" />
    </Solid>
  ),
  pipe: (
    <Solid>
      <path d="M3 8H11C11 24 14 31 24 31S37 24 37 8H45V42H3Z" />
    </Solid>
  ),
  fir: (
    <Solid>
      <path d="M24 3L34 17H29.500L38 29H32L40 40H27V45H21V40H8L16 29H10L18.500 17H14Z" />
    </Solid>
  ),
  grove: (
    <Solid>
      <path d="M15 9L22.500 20.500H19.500L26 31.500H17.500V41H12.500V31.500H4L10.500 20.500H7.500ZM34 15L40.500 25H38L44 34.500H36.500V43H31.500V34.500H28.500L25 28.500L30 25H27.500Z" />
    </Solid>
  ),
  rock: (
    <Solid>
      <path d="M4 40L11 21L22 27L20 40ZM13.500 18L26 8L34 17L24.500 24ZM25 27.500L36.500 19.500L44 40H23Z" />
    </Solid>
  ),
  glade: (
    <Solid>
      <Line d="M24 6A18 18 0 0 1 36.700 11.300M42 24A18 18 0 0 1 36.700 36.700M24 42A18 18 0 0 1 11.300 36.700M6 24A18 18 0 0 1 11.300 11.300" w={4} />
      <path d="M20 26H28L29.500 32H18.500Z" />
    </Solid>
  ),
  cabin: (
    <Solid>
      <path d="M24 6L46 24L42.500 28L24 13L5.500 28L2 24ZM24 17L39 29V42H28V31H20V42H9V29Z" />
    </Solid>
  ),
  flag: (
    <Solid>
      <path d="M11 4H16V44H11ZM18 7L41 14.500L18 23Z" />
    </Solid>
  ),
};

/** What is coming up on the course, for the co-driver's callouts. */
export const CALLOUT_ICONS: Record<Callout['type'], ReactNode> = {
  cable: (
    <Solid>
      <Line d="M4 10L44 5M24 8V18" w={3.400} />
      <path d="M9 18H39V38H9ZM14 23V29H21.500V23ZM26.500 23V29H34V23Z" />
    </Solid>
  ),
  ramp: (
    <Solid>
      <path d="M4 39H40V18C32 30 20 36 4 37Z" />
    </Solid>
  ),
  bigRamp: (
    <Solid>
      <path d="M4 41H32V18C27 32 16 39 4 39.500Z" />
      <Line d="M40 24V7M33.500 13.500L40 7L46 13.500" w={3.600} />
    </Solid>
  ),
  logs: (
    <Solid>
      <path d="M12 18H42V33H12Z" />
      <path d="M12 17A4.500 8.500 0 1 0 12 34A4.500 8.500 0 1 0 12 17ZM12 21.500A2 4 0 1 1 12 29.500A2 4 0 1 1 12 21.500Z" />
      <Line d="M4 41H44" w={3.200} />
    </Solid>
  ),
  crevasse: (
    <Solid>
      <path d="M2 16H16L14 26L18 32L16 42H2ZM46 16H32L34 26L30 32L32 42H46Z" />
      <Line d="M15 10C20 5 28 5 33 10" w={3.400} />
    </Solid>
  ),
  gates: (
    <Solid>
      <path d="M9 8H20V20H9ZM39 8H28V20H39Z" />
      <Line d="M9 43V7M39 43V7" w={3.600} />
    </Solid>
  ),
  bends: (
    <Solid>
      <Line d="M14 44V34C14 24 34 26 34 16V6M26 13L34 5L42 13" w={4.600} />
    </Solid>
  ),
  tunnel: (
    <Solid>
      <path d="M4 40V25A20 18 0 0 1 44 25V40H34V27A10 10 0 0 0 14 27V40Z" />
    </Solid>
  ),
};
