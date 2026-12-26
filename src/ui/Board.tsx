import { scoreToTime, type Ranking } from '../ranking';
import { clock } from '../tracks';

/** Today's five best, with yours marked. */
export function Board({ ranking, empty, offline }: { ranking: Ranking | null; empty?: string; offline?: string }) {
  const note = !ranking ? offline : ranking.top.length === 0 ? empty : undefined;
  if (!ranking || ranking.top.length === 0) return note ? <p className="note">{note}</p> : null;
  const show = (score: number) => (ranking.board === 'today' ? clock(scoreToTime(score)) : `${score.toLocaleString()}${ranking.board === 'endless' ? ' m' : ''}`);
  return (
    <ol className="ranks">
      {ranking.top.map((r) => (
        <li key={r.rank} data-you={r.you || undefined}>
          <span>{r.rank}</span>
          <span>{r.name}</span>
          <b>{show(r.score)}</b>
        </li>
      ))}
    </ol>
  );
}
