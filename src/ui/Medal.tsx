const METALS = [
  { name: 'No medal', face: 'none', rim: 'rgba(255,255,255,0.38)', star: 'rgba(255,255,255,0.3)', ribbon: ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.1)'] },
  { name: 'Gold medal', face: '#ffc933', rim: '#fff0a8', star: '#a86a00', ribbon: ['#e3273a', '#a3142a'] },
  { name: 'Silver medal', face: '#c9d5e6', rim: '#ffffff', star: '#66758f', ribbon: ['#2f7bf0', '#1a4fae'] },
  { name: 'Bronze medal', face: '#d98a4c', rim: '#ffd0a0', star: '#7c3f14', ribbon: ['#23a06b', '#136a45'] },
] as const;

/** A medal for a finishing place, or an empty socket for 0. */
export function Medal({ place, size = 30, label }: { place: number; size?: number; label?: number }) {
  const m = METALS[place > 0 && place < 4 ? place : 0]!;
  return (
    <svg className="medal" viewBox="0 0 40 52" width={size * 0.77} height={size} role="img" aria-label={m.name}>
      <path d="M8 0h10l6 17-9 5z" fill={m.ribbon[0]} />
      <path d="M32 0H22l-6 17 9 5z" fill={m.ribbon[1]} />
      <circle cx="20" cy="34" r="16" fill={m.face} stroke={m.rim} strokeWidth="2.5" />
      {place > 0 && <circle cx="20" cy="34" r="11.5" fill="none" stroke={m.star} strokeOpacity="0.45" strokeWidth="1.2" />}
      {label ? (
        <text x="20" y="41" textAnchor="middle" fontSize="20" fontWeight="800" fill={place > 0 ? m.star : '#ffffff'}>
          {label}
        </text>
      ) : (
        <path d="M20 25l2.7 5.8 6.3.7-4.700 4.300 1.300 6.200L20 38.900 14.400 42l1.300-6.200L11 31.500l6.300-.7z" fill={m.star} />
      )}
    </svg>
  );
}

/** Stars won, out of three. */
export function Stars({ count, size, of = 3 }: { count: number; size: number; of?: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" width={size} height={size}>
          <path d="M12 1.500l3.200 7 7.600.8-5.700 5.100 1.600 7.500L12 18l-6.700 3.900 1.600-7.500L1.200 9.300l7.600-.8z" fill={i < count ? '#ffd21f' : 'rgba(255,255,255,0.2)'} />
        </svg>
      ))}
    </span>
  );
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** A racer from the chest up: helmet, goggles and jacket in their colours. */
export function Face({ outfit }: { outfit: { jacket: number; trim: number } }) {
  return (
    <svg className="face" viewBox="0 0 44 44" aria-hidden="true">
      <path d="M0 0h44v44H0z" fill="#8ea3bd" />
      <path d="M2 44c1-10 9-14 20-14s19 4 20 14z" fill={hex(outfit.jacket)} />
      <path d="M15 24h14v9c-4 3-10 3-14 0z" fill="#d9a27a" />
      <path d="M9 21C9 10 14 5 22 5s13 5 13 16c0 2-1 4-2 5H11c-1-1-2-3-2-5z" fill={hex(outfit.trim)} />
      <path d="M11 17h22v6c0 3-3 4-6 4-2 0-3-2-5-2s-3 2-5 2c-3 0-6-1-6-4z" fill="#11151f" />
      <path d="M13 19h18v3c0 2-2 3-4 3s-3-2-5-2-3 2-5 2-4-1-4-3z" fill="#ff9a2e" />
    </svg>
  );
}

/** The secret medal above gold: a dark hexagon with three talon slashes. */
export function HexMedal({ size = 30 }: { size?: number }) {
  return (
    <svg className="medal hex-medal" viewBox="0 0 40 52" width={size * 0.77} height={size} role="img" aria-label="Hex medal">
      <path d="M8 0h10l6 17-9 5z" fill="#2a0d45" />
      <path d="M32 0H22l-6 17 9 5z" fill="#14061f" />
      <path d="M20 17.500l14.300 8.250v16.500L20 50.500 5.700 42.250V25.750z" fill="#1b0930" stroke="#d58bff" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M20 22.500l9.950 5.750v11.500L20 45.500l-9.950-5.750V28.250z" fill="none" stroke="#d58bff" strokeOpacity="0.5" strokeWidth="1.1" />
      <path d="M14.500 41l5-13.500M19 42.500l5.500-15M23.800 41.500l3.700-10" stroke="#f3d2ff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** A time medal: 1 bronze, 2 silver, 3 gold, 4 hex, 0 an empty socket. */
export function TimeMedal({ tier, size = 30 }: { tier: number; size?: number }) {
  return tier >= 4 ? <HexMedal size={size} /> : <Medal place={tier > 0 ? 4 - tier : 0} size={size} />;
}
