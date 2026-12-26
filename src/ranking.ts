import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { cleanName, playerName } from './player';
import { TODAY, dayNumber } from './tracks';

/** Boards, as named in rundot/leaderboard.config.json. They reset every UTC day. */
export type Board = 'default' | 'today' | 'freeride' | 'freestyle' | 'endless';

export interface RankRow {
  rank: number;
  name: string;
  score: number;
  you: boolean;
}

export interface Ranking {
  board: Board;
  rank: number | null;
  top: RankRow[];
  /** Everyone on the board today. */
  total: number;
}

const MIN_DURATION = 10; // seconds; the board rejects shorter runs
const COOLDOWN = 62_000; // the server ignores submissions closer together than a minute

// Boards rank high scores first, so a race time goes in as what is left of a fixed total.
const TIME_BASE = 10_000_000;
export const timeToScore = (seconds: number): number => TIME_BASE - Math.round(seconds * 1000);
export const scoreToTime = (score: number): number => (TIME_BASE - score) / 1000;

interface Entry {
  score: number;
  duration: number;
}

let lastSubmit = -Infinity;
const posted: Record<Board, number> = { default: 0, today: 0, freeride: 0, freestyle: 0, endless: 0 };
/** Best result still waiting for the cooldown to pass. */
const waiting: Partial<Record<Board, Entry>> = {};
let timer = 0;

async function send(board: Board, entry: Entry): Promise<void> {
  lastSubmit = performance.now();
  const name = playerName();
  const sent = await RundotGameAPI.leaderboard.submitScore({ score: entry.score, duration: Math.round(entry.duration), mode: board, ...(name ? { metadata: { name } } : {}) });
  if (sent.accepted) posted[board] = Math.max(posted[board], entry.score);
  else console.info(`Score not taken by ${board}: ${sent.reason ?? 'no reason given'}`);
}

/** Post what had to wait, one board per cooldown. */
function flushLater() {
  if (timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    const board = (Object.keys(waiting) as Board[])[0];
    const entry = board && waiting[board];
    if (!board || !entry) return;
    delete waiting[board];
    send(board, entry).catch((err: unknown) => console.warn('Score not posted', err));
    if (Object.keys(waiting).length) flushLater();
  }, Math.max(0, COOLDOWN - (performance.now() - lastSubmit)));
}

async function read(board: Board): Promise<Ranking> {
  const page = await RundotGameAPI.leaderboard.getPagedScores({ mode: board, period: 'daily', limit: 5 });
  return {
    board,
    rank: page.playerRank,
    total: page.totalEntries ?? page.entries.length,
    top: page.entries.slice(0, 5).map((e, i) => ({
      rank: e.rank ?? i + 1,
      // The name picked in game rides along with the score. Older entries only have the RUN name.
      name: cleanName(String(e.metadata?.['name'] ?? '')) || e.username,
      score: e.score,
      you: e.rank !== null && e.rank === page.playerRank,
    })),
  };
}

export async function readBoard(board: Board): Promise<Ranking | null> {
  try {
    return await read(board);
  } catch {
    return null;
  }
}

/** Post a result if it beats today's, then read the board back. Null when offline. */
export async function rankRun(board: Board, score: number, duration: number): Promise<Ranking | null> {
  try {
    const entry = { score: Math.floor(score), duration };
    // Past midnight UTC the board has moved on to a new track, so yesterday's time stays off it.
    const stale = board === 'today' && TODAY.id !== `daily-${dayNumber()}`;
    if (!stale && duration >= MIN_DURATION && entry.score > Math.max(posted[board], waiting[board]?.score ?? 0)) {
      if (performance.now() - lastSubmit > COOLDOWN) await send(board, entry);
      else {
        waiting[board] = entry;
        flushLater();
      }
    }
    return await read(board);
  } catch (err) {
    console.warn('Ranking unavailable', err);
    return null;
  }
}
