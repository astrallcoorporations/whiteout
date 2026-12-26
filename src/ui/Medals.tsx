import { useState, useSyncExternalStore } from 'react';
import { HEX_BY, clearHexRecords, hexExport, hexRecords, isRecording, onRecording, recordingVersion, setRecording, type MedalTimes, type Tier } from '../medals';
import { TODAY, TRACKS, clock } from '../tracks';
import { TimeMedal } from './Medal';

/**
 * Bronze, silver and gold with their times. The fourth slot stays hidden until you hold gold,
 * then shows as ??? with the time to beat, and becomes the Hex medal once you beat it.
 */
export function MedalLadder({ times, best, was, size = 3.4 }: { times: MedalTimes; best: Tier; was?: Tier; size?: number }) {
  // Medals just won this run pop in.
  const fresh = (tier: Tier) => (was !== undefined && tier > was && tier <= best) || undefined;
  const row: [Tier, string, number][] = [
    [1, 'Bronze', times.bronze],
    [2, 'Silver', times.silver],
    [3, 'Gold', times.gold],
  ];
  return (
    <ul className="medal-ladder" aria-label="Medals">
      {row.map(([tier, name, time]) => (
        <li key={tier} data-got={best >= tier || undefined} data-now={fresh(tier)}>
          <TimeMedal tier={best >= tier ? tier : 0} size={size} />
          <span>{name}</span>
          <b>{clock(time)}</b>
        </li>
      ))}
      {best >= 3 && (
        <li className="hex-slot" data-got={best >= 4 || undefined} data-now={fresh(4)}>
          {best >= 4 ? <TimeMedal tier={4} size={size} /> : <i className="mystery" style={{ width: `${size}rem`, height: `${size}rem` }} aria-label="Hidden medal">?</i>}
          <span>{best >= 4 ? 'Hex' : '???'}</span>
          <b>{clock(times.hex)}</b>
        </li>
      )}
    </ul>
  );
}

const useRecording = () => {
  useSyncExternalStore(onRecording, recordingVersion);
  return isRecording();
};

/** Small tag over everything while the Hex runs are being recorded. */
export function HexRecPill() {
  return useRecording() ? <div className="hexrec-pill">HEX REC</div> : null;
}

const NAMES: [string, string][] = [...TRACKS.map((t): [string, string] => [t.id, t.name]), ['daily', `Today (${TODAY.name})`]];

/** Only while recording: your record run on each track, and the file to send in. */
export function HexRecPanel() {
  const on = useRecording();
  const [said, setSaid] = useState('');
  const [sure, setSure] = useState(false);
  if (!on) return null;
  const all = hexRecords();
  const copy = () =>
    navigator.clipboard.writeText(hexExport()).then(
      () => setSaid('Copied'),
      () => setSaid('Could not copy. Use Download'),
    );
  const download = () => {
    const url = URL.createObjectURL(new Blob([hexExport()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'talonfall-hex.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setSaid('Downloaded talonfall-hex.json');
  };
  return (
    <section className="hexrec" aria-label="Hex recording">
      <h3 className="head">Hex recording on</h3>
      <p>Your fastest finish on each race is kept as its Hex time, ghost included.</p>
      <ul>
        {NAMES.map(([id, name]) => {
          const r = all[id];
          return (
            <li key={id} data-none={!r || undefined}>
              <span>{name}</span>
              <b>{r ? (id === 'daily' ? `${clock(r.time)} (${Math.round((r.share ?? 0) * 1000) / 10}% of gold)` : clock(r.time)) : '-:--'}</b>
            </li>
          );
        })}
      </ul>
      <div className="hexrec-actions">
        <button type="button" className="link" onClick={() => void copy()}>
          Copy file
        </button>
        <button type="button" className="link" onClick={download}>
          Download file
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            // Asked in the button itself: RUN plays the game in a sandbox where the browser's own pop-ups never open.
            if (sure) clearHexRecords();
            setSure(!sure);
          }}
        >
          {sure ? `Clear every ${HEX_BY} run? Press again` : 'Clear'}
        </button>
        <button type="button" className="link" onClick={() => setRecording(false)}>
          Stop recording
        </button>
      </div>
      {said && <p>{said}</p>}
    </section>
  );
}
