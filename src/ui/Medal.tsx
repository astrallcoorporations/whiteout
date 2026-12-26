import { PEAK } from './Wordmark';

const METALS = [
  { name: 'No medal', light: 'rgba(222,233,252,0.10)', dark: 'rgba(222,233,252,0.05)', rim: 'rgba(222,233,252,0.42)', mark: 'rgba(222,233,252,0.34)' },
  { name: 'Gold', light: '#ffe2a0', dark: '#d58a2c', rim: '#fff3d0', mark: '#6b3c06' },
  { name: 'Silver', light: '#f4f8ff', dark: '#93a4bf', rim: '#ffffff', mark: '#3b4963' },
  { name: 'Bronze', light: '#f0b48a', dark: '#a35a34', rim: '#ffdcc4', mark: '#4f2310' },
] as const;

/** A struck coin with the peak on it, for a finishing place. An empty socket for 0. */
export function Medal({ place, size = 3 }: { place: number; size?: number }) {
  const n = place > 0 && place < 4 ? place : 0;
  const m = METALS[n]!;
  return (
    <svg className="medal" viewBox="0 0 48 48" style={{ width: `${size}rem`, height: `${size}rem` }} role="img" aria-label={m.name}>
      <defs>
        <linearGradient id={`metal${n}`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={m.light} />
          <stop offset="1" stopColor={m.dark} />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="21.500" fill={`url(#metal${n})`} stroke={m.rim} strokeWidth={n ? 1.6 : 1.4} />
      {n > 0 && <circle cx="24" cy="24" r="17.500" fill="none" stroke={m.mark} strokeOpacity="0.35" strokeWidth="1" />}
      <path transform="translate(9.500 14.800) scale(0.0232)" d={PEAK} fill={m.mark} />
    </svg>
  );
}

/** The secret medal above gold: a dark hexagon with three talon slashes. */
export function HexMedal({ size = 3 }: { size?: number }) {
  return (
    <svg className="medal" viewBox="0 0 48 48" style={{ width: `${size}rem`, height: `${size}rem` }} role="img" aria-label="Hex">
      <path d="M24 2.500l18.600 10.750v21.500L24 45.500 5.400 34.750v-21.500z" fill="#170a2b" stroke="#d3a1ff" strokeWidth="1.800" strokeLinejoin="round" />
      <path d="M24 7.500l14.300 8.250v16.500L24 40.500 9.700 32.250v-16.500z" fill="none" stroke="#d3a1ff" strokeOpacity="0.45" />
      <path d="M16.500 34l6-18M22.500 36.500l6.500-20M29 34.500l4.500-13" fill="none" stroke="#f1ddff" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
  );
}

/** A time medal: 1 bronze, 2 silver, 3 gold, 4 hex, 0 an empty socket. */
export function TimeMedal({ tier, size = 3 }: { tier: number; size?: number }) {
  return tier >= 4 ? <HexMedal size={size} /> : <Medal place={tier > 0 ? 4 - tier : 0} size={size} />;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** What somebody wears, laid out: jacket, collar and trousers in their colours. */
export function Kit({ outfit }: { outfit: { jacket: number; trim: number; trousers: number } }) {
  return (
    <svg className="kit-pic" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M15.500 28H32.500L34.500 46H26L24 35L22 46H13.500Z" fill={hex(outfit.trousers)} />
      <path d="M17.500 5.500L24 9L30.500 5.500L39.500 10L44 26L37.500 28L35 21.500V31H13V21.500L10.500 28L4 26L8.500 10Z" fill={hex(outfit.jacket)} />
      <path d="M17.500 5.500L24 9L30.500 5.500L28 3H20ZM13 27.500H35V31H13ZM4 26L10.500 28L11.300 25.900L4.700 23.500ZM44 26L37.500 28L36.700 25.900L43.300 23.500Z" fill={hex(outfit.trim)} />
      <path d="M24 9V31" stroke="rgba(0,0,0,0.35)" strokeWidth="1" fill="none" />
    </svg>
  );
}

const JACKET = 'M18 6L24 9.500L30 6L39 9.500L45 27L38.500 30L35.500 22V41H12.500V22L9.500 30L3 27L9 9.500Z';
const MARKS = [
  null,
  <path key="s" d="M0 17H48V21H0ZM0 24H48V28H0ZM0 31H48V35H0Z" />,
  <path key="c" d="M8 20L24 31L40 20V26L24 37L8 26Z" />,
  <path key="m" d="M10 12l7-3 4 5-3 5-7-1zM27 14l6-3 6 5-4 6-6-2zM15 26l7-3 5 4-3 6-8-1zM29 31l6-3 3 5-3 6-6-2zM5 22l4-2 2 5-4 4zM39 22l4-1 2 5-4 3z" />,
  <path key="h" d="M24 0H48V48H24Z" />,
];

/** A jacket laid out flat: hood, storm flap, chest pocket, cuffs. `pattern` is one of the designs the shader draws. */
export function JacketPic({ jacket, trim, pattern = 0 }: { jacket: number; trim: number; pattern?: number }) {
  const id = `jacket-${pattern}-${jacket}`;
  return (
    <svg className="kit-pic" viewBox="0 0 48 46" aria-hidden="true">
      <clipPath id={id}>
        <path d={JACKET} />
      </clipPath>
      <path d={JACKET} fill={hex(jacket)} />
      <g clipPath={`url(#${id})`}>
        <g fill={hex(trim)}>{MARKS[pattern]}</g>
        <path d="M0 0H15L12.500 22V46H0ZM35.500 22L33 0H48V46H35.500Z" fill="rgba(0,0,0,0.16)" />
        <path d="M12 38H36V42H12ZM3 27L9.500 30L10.600 27L4 24ZM45 27L38.500 30L37.400 27L44 24Z" fill={hex(trim)} />
      </g>
      <path d="M17 6.500Q24 0 31 6.500L28.500 11.500L24 9.500L19.500 11.500Z" fill={hex(jacket)} />
      <path d="M17 6.500Q24 0 31 6.500L28.500 11.500L24 9.500L19.500 11.500Z" fill="rgba(0,0,0,0.3)" />
      <path d="M24 9.500V41M28 17.500H33M15.500 31L20 33.500M32.500 31L28 33.500" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
    </svg>
  );
}

/** Ski trousers laid out flat: waist, cargo pockets, knees, gaiters. */
export const TrousersPic = ({ trousers }: { trousers: number }) => (
  <svg className="kit-pic" viewBox="0 0 48 46" aria-hidden="true">
    <path d="M14 3H34L38 43H26.500L24 17L21.500 43H10Z" fill={hex(trousers)} />
    <path d="M14 3H34L34.300 7H13.700Z" fill="rgba(0,0,0,0.4)" />
    <path d="M10.300 40H21.800L21.500 43H10ZM26.200 40H37.700L38 43H26.500Z" fill="rgba(0,0,0,0.45)" />
    <path d="M12.200 18L18 19L17.300 26L11.500 25ZM35.800 18L30 19L30.700 26L36.500 25Z" fill="rgba(255,255,255,0.14)" stroke="rgba(0,0,0,0.4)" strokeWidth="0.9" />
    <path d="M24 7V17M12.500 31L20 30M35.500 31L28 30" fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth="1" />
  </svg>
);

/** Skis stood on end, in the colour that comes with the jacket, with the mark on the tips. */
export const SkisPic = ({ trim }: { trim: number }) => (
  <svg className="kit-pic" viewBox="0 0 48 46" aria-hidden="true">
    {[14, 26].map((x) => (
      <g key={x} transform={`translate(${x} 0)`}>
        <path d="M0 8Q0 1 4 1Q8 1 8 8L7 23L8 41Q8 45 4 45Q0 45 0 41L1 23Z" fill="#eef3fb" />
        <path d="M0 8Q0 1 4 1Q8 1 8 8L7.500 15.500L5.500 12.500L4 14.500L2 11.500L0.500 14Z" fill={hex(trim)} />
        <path d="M1.200 32L4 29L6.800 33L8 41Q8 45 4 45Q0 45 0 41Z" fill={hex(trim)} />
        <path d="M2 20H6V27H2Z" fill="#1a2233" />
        <path transform="translate(1.300 4.200) scale(0.0045)" d={PEAK} fill="#fff" />
      </g>
    ))}
  </svg>
);

/** What goes on the head: the race helmet in the jacket's trim, a bobble hat, the horns. */
export const HatPic = ({ index, trim }: { index: number; trim: number }) => (
  <svg className="kit-pic" viewBox="0 0 48 46" aria-hidden="true">
    {index === 1 ? (
      <>
        <circle cx="24" cy="8" r="5.500" fill="#f4f8ff" />
        <path d="M8 34C8 20 14 12 24 12S40 20 40 34Z" fill="#d8453b" />
        <path d="M9.500 25L14 21L19 25L24 21L29 25L34 21L38.500 25L39.300 28.500L34 25L29 29L24 25L19 29L14 25L8.700 28.500Z" fill="#f4f8ff" />
        <path d="M6 32H42V41H6Z" fill="#f4f8ff" />
      </>
    ) : index === 2 ? (
      <>
        <path d="M9 28C2 26 0 16 4 7C6 14 10 18 15 19ZM39 28C46 26 48 16 44 7C42 14 38 18 33 19Z" fill="#f0e6cf" />
        <path d="M9 34C9 20 15 12 24 12S39 20 39 34Z" fill="#8f9aad" />
        <path d="M21.500 11H26.500V34H21.500ZM7 32H41V38H7Z" fill="#b98a3c" />
      </>
    ) : (
      <>
        <path d="M7 30C7 14 14 6 25 6S42 15 42 28L40 33H15L13 40H9Z" fill={hex(trim)} />
        <path d="M16 20H43L42 32H20Q16 32 16 28Z" fill="#141c2e" />
        <path d="M19 22.500H40.500L39.700 29.500H22Q19 29.500 19 27Z" fill="#4f9df0" />
        <path d="M27 22.500H33L29 29.500H23Z" fill="rgba(255,255,255,0.5)" />
        <path d="M20 10L30 9M17 14L34 12.500" fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth="1.4" />
      </>
    )}
  </svg>
);
