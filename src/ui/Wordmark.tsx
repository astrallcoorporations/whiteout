/**
 * The name and the peak, drawn as shapes so they are sharp at every size and need no font.
 * index.html carries a copy of the same shapes for the loading screen.
 */

/** Two peaks and a ridge, the front one split at the top, with a talon hanging under it. */
export const PEAK =
  'M635 58L960 448L884 522L622 190L628 152L606 190L388 424L346 368Q250 450 218 508L212 478L40 532L186 458L332 300L410 356Z' +
  'M957 348L1104 452L1210 538L1104 534L990 430L960 428L930 382Z' +
  'M668 274C650 306 616 326 613 360Q612 388 620 410C638 380 676 372 680 342L696 304Z';

const T = 'M0 0H78V21H52V100H26V21H0Z';
const A = 'M0 100L29 0H57L86 100H59L43.500 31L27 100Z';
const L = 'M0 0H26V79H63V100H0Z';
const O = 'M28 0H52A28 28 0 0 1 80 28V72A28 28 0 0 1 52 100H28A28 28 0 0 1 0 72V28A28 28 0 0 1 28 0ZM34 21A8 8 0 0 0 26 29V71A8 8 0 0 0 34 79H46A8 8 0 0 0 54 71V29A8 8 0 0 0 46 21Z';
const N = 'M0 0H25L48 58V0H72V100H48L25 42V100H0Z';
const F = 'M0 0H63V21H26V41H55V61H26V100H0Z';

const LETTERS: [string, number][] = [
  [T, 0], [A, 123], [L, 263], [O, 377], [N, 515], [F, 653], [A, 764], [L, 905], [L, 1022],
];

export function Peak({ className = 'peak' }: { className?: string }) {
  return (
    <svg className={className} viewBox="36 52 1178 476" fill="currentColor" aria-hidden="true">
      <path d={PEAK} />
    </svg>
  );
}

/** The full mark: the peak set a little to the left over the name. */
export function Wordmark({ className = 'wordmark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 1108 404" fill="currentColor" fillRule="evenodd" role="img" aria-label="Talonfall">
      <path transform="translate(239 -5) scale(0.392)" d={PEAK} />
      <g transform="translate(22 300) skewX(-12.4)">
        {LETTERS.map(([d, x], i) => (
          <path key={i} transform={`translate(${x} 0)`} d={d} />
        ))}
      </g>
    </svg>
  );
}
