import { scoreToTime, type Ranking } from '../ranking';
import { clock } from '../tracks';

/** Today's best, with your own place on top. */
export function Board({ ranking, empty }: { ranking: Ranking | null; empty?: string }) {
  if (!ranking || ranking.top.length === 0) return empty ? <p className="ranking">{empty}</p> : null;
  const show = (score: number) => (ranking.board === 'today' ? clock(scoreToTime(score)) : score.toLocaleString());
  return (
    <div className="ranking">
      <p>{ranking.rank ? `You are #${ranking.rank.toLocaleString()} today` : 'Best today'}</p>
      <ol>
        {ranking.top.map((r) => (
          <li key={r.rank} className={r.you ? 'you' : undefined}>
            <span>{r.rank}</span>
            <span>{r.name}</span>
            <b>{show(r.score)}</b>
          </li>
        ))}
      </ol>
    </div>
  );
}
