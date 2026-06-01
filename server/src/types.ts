export type ScrapeProgress = {
  status: 'idle' | 'running' | 'complete' | 'error';
  currentLetter: string | null;
  lettersDone: number;
  totalLetters: number;
  playersScanned: number;
  matchesFound: number;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  snapshotPath: string | null;
  hasSnapshot: boolean;
};

export type PlayerIndexSnapshot = {
  scrapedAt: string;
  source: string;
  playerCount: number;
  players: PlayerRecord[];
};

export type PlayerRecord = {
  name: string;
  playerId: string;
  url: string;
  letter: string;
};

export type FaqQuestionStat = {
  /** Normalized question template with `{player}` placeholder. */
  question: string;
  playerCount: number;
};

export type FaqAggregationSnapshot = {
  aggregatedAt: string;
  /** Triple-a players included in this aggregation. */
  playerCount: number;
  /** Triple-a matches we are working toward (full set). */
  playersTarget: number;
  /** Profile HTML files saved on disk (may be less than playerCount until complete). */
  pagesCached: number;
  /** Unique normalized questions, sorted alphabetically. */
  uniqueQuestions: string[];
  /** Per-question counts, sorted by playerCount desc then question asc. */
  questions: FaqQuestionStat[];
};

export type FaqPagesManifest = {
  scrapedAt: string;
  source: string;
  playerCount: number;
  players: Pick<PlayerRecord, 'playerId' | 'name' | 'letter'>[];
};

export type FaqScrapeProgress = {
  status: 'idle' | 'running' | 'in_progress' | 'complete' | 'error';
  /** Set when status is running or in_progress. */
  inProgressMode: 'currently' | 'waiting' | null;
  /** Network fetch of profile HTML, or local parse/aggregate. */
  phase: 'idle' | 'fetching' | 'parsing';
  /** In-run progress for the active phase. */
  playersTotal: number;
  playersDone: number;
  /** Triple-a match count (denominator for cached / aggregated). */
  playersTarget: number;
  /** Profile HTML files on disk. */
  pagesCached: number;
  /** Players in the latest aggregation snapshot. */
  playersAggregated: number;
  currentPlayer: string | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  hasPageCache: boolean;
  hasAggregation: boolean;
};
