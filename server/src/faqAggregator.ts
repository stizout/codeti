import { log } from './logger.js';
import {
  countSavedPlayerPages,
  hasHtmlForAllPlayers,
  hasPlayerHtml,
  loadFaqPagesManifest,
  loadPlayerHtml,
  saveFaqPagesManifest,
  savePlayerHtml,
} from './faqPageStore.js';
import { fetchPlayerPageHtml, parseFaqFromHtml } from './faqScraper.js';
import { loadFaqSnapshot, saveFaqSnapshot } from './faqStore.js';
import { normalizeQuestion } from './questionUtils.js';
import { runAggregation } from './scraper.js';
import type { FaqAggregationSnapshot, FaqScrapeProgress, PlayerRecord } from './types.js';

const REQUEST_DELAY_MS = 1500;

let faqProgress: FaqScrapeProgress = {
  status: 'idle',
  inProgressMode: null,
  phase: 'idle',
  playersTotal: 0,
  playersDone: 0,
  playersTarget: 0,
  pagesCached: 0,
  playersAggregated: 0,
  currentPlayer: null,
  error: null,
  startedAt: null,
  finishedAt: null,
  hasPageCache: false,
  hasAggregation: false,
};

let cachedFaqAggregation: FaqAggregationSnapshot | null = null;
let faqJobPromise: Promise<FaqAggregationSnapshot> | null = null;

function setPlayersTarget(target: number): void {
  faqProgress.playersTarget = target;
}

function faqErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function refreshFaqCounts(): Promise<void> {
  const pagesCached = await countSavedPlayerPages();
  faqProgress.pagesCached = pagesCached;
  faqProgress.hasPageCache = pagesCached > 0;
  faqProgress.playersAggregated = cachedFaqAggregation?.playerCount ?? 0;
}

function syncFaqWorkflowStatus(): void {
  if (faqProgress.status === 'running' && faqProgress.phase === 'idle' && faqProgress.finishedAt) {
    faqProgress.status = 'idle';
    faqProgress.inProgressMode = null;
  }

  if (faqProgress.status === 'running') {
    faqProgress.inProgressMode = 'currently';
    return;
  }

  const { playersTarget, pagesCached } = faqProgress;

  if (playersTarget > 0 && pagesCached < playersTarget) {
    faqProgress.status = 'in_progress';
    faqProgress.inProgressMode = 'waiting';
    faqProgress.phase = 'idle';
    return;
  }

  if (playersTarget > 0 && pagesCached >= playersTarget && faqProgress.hasAggregation) {
    faqProgress.status = 'complete';
    faqProgress.inProgressMode = null;
    return;
  }

  if (faqProgress.status === 'error') {
    faqProgress.inProgressMode = null;
    return;
  }

  faqProgress.status = 'idle';
  faqProgress.inProgressMode = null;
}

function completeFaqJob(finishedAt: string): void {
  faqProgress.phase = 'idle';
  faqProgress.finishedAt = finishedAt;
  faqProgress.currentPlayer = null;
  faqProgress.status = 'idle';
  syncFaqWorkflowStatus();
}

async function failFaqJob(err: unknown, context?: string): Promise<never> {
  if (context) {
    log.faq.error(context, faqErrorMessage(err));
  }
  faqProgress.status = 'error';
  faqProgress.inProgressMode = null;
  faqProgress.phase = 'idle';
  faqProgress.error = faqErrorMessage(err);
  faqProgress.finishedAt = new Date().toISOString();
  faqProgress.currentPlayer = null;
  await refreshFaqCounts();
  syncFaqWorkflowStatus();
  throw err;
}

function runExclusiveFaqJob(
  label: string,
  work: () => Promise<FaqAggregationSnapshot>,
): Promise<FaqAggregationSnapshot> {
  if (faqJobPromise) {
    log.faq.debug(`${label}: joining existing promise`);
    return faqJobPromise;
  }

  const job = (async (): Promise<FaqAggregationSnapshot> => {
    try {
      return await work();
    } catch (err) {
      return await failFaqJob(err, `${label} failed`);
    }
  })();

  faqJobPromise = job;
  void job.finally(() => {
    faqJobPromise = null;
    log.faq.debug(`${label}: job promise cleared`);
  });

  return job;
}

export function getFaqProgress(): FaqScrapeProgress {
  return { ...faqProgress };
}

export async function getFaqProgressWithCounts(playersTarget?: number): Promise<FaqScrapeProgress> {
  if (playersTarget !== undefined) {
    setPlayersTarget(playersTarget);
  } else if (faqProgress.playersTarget === 0) {
    try {
      const players = await runAggregation(false);
      setPlayersTarget(players.length);
    } catch {
      const manifest = await loadFaqPagesManifest();
      if (manifest) {
        setPlayersTarget(manifest.playerCount);
      }
    }
  }
  await refreshFaqCounts();
  syncFaqWorkflowStatus();
  return getFaqProgress();
}

export function getCachedFaqAggregation(): FaqAggregationSnapshot | null {
  return cachedFaqAggregation;
}

function buildAggregation(players: PlayerRecord[], questionToPlayerIds: Map<string, Set<string>>): FaqAggregationSnapshot {
  const questions = [...questionToPlayerIds.entries()]
    .map(([question, playerIds]) => ({
      question,
      playerCount: playerIds.size,
    }))
    .sort((a, b) => b.playerCount - a.playerCount || a.question.localeCompare(b.question, 'en', { sensitivity: 'base' }));

  const uniqueQuestions = questions.map((q) => q.question).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

  return {
    aggregatedAt: new Date().toISOString(),
    playerCount: players.length,
    playersTarget: faqProgress.playersTarget,
    pagesCached: faqProgress.pagesCached,
    uniqueQuestions,
    questions,
  };
}

// Phase 1: download profile HTML for every triple-a player and save to disk.
async function fetchAllPlayerPages(players: PlayerRecord[], options: { skipCached?: boolean } = {}): Promise<void> {
  const skipCached = options.skipCached ?? true;

  faqProgress.phase = 'fetching';
  faqProgress.playersTotal = players.length;
  faqProgress.playersDone = 0;
  setPlayersTarget(players.length);

  // Player list is written up front so a crash mid-run still records who we are fetching.
  await saveFaqPagesManifest(players);
  log.faq.info(`fetch phase: ${players.length} players (skipCached=${skipCached})`);

  for (const player of players) {
    faqProgress.currentPlayer = player.name;

    if (skipCached && (await hasPlayerHtml(player.playerId))) {
      faqProgress.playersDone += 1;
      await refreshFaqCounts();
      log.faq.debug(`fetch skip (cached) ${player.playerId} ${player.name}`);
      continue;
    }

    const html = await fetchPlayerPageHtml(player.playerId, player.letter);
    await savePlayerHtml(player.playerId, html);
    faqProgress.playersDone += 1;
    await refreshFaqCounts();
    log.faq.info(`fetch saved ${player.playerId} (${faqProgress.playersDone}/${players.length})`);
    await new Promise<void>((resolve) => setTimeout(resolve, REQUEST_DELAY_MS));
  }

  await saveFaqPagesManifest(players);
  await refreshFaqCounts();
  faqProgress.currentPlayer = null;
  log.faq.info(`fetch phase complete: ${faqProgress.pagesCached} pages on disk`);
}

async function playersWithCachedHtml(players: PlayerRecord[]): Promise<PlayerRecord[]> {
  const withHtml: PlayerRecord[] = [];
  for (const player of players) {
    if (await hasPlayerHtml(player.playerId)) {
      withHtml.push(player);
    }
  }
  return withHtml;
}

// Phase 2: read saved HTML, parse FAQ JSON-LD, normalize questions, aggregate counts.
async function parseAndAggregateFromDisk(players: PlayerRecord[]): Promise<FaqAggregationSnapshot> {
  const questionToPlayerIds = new Map<string, Set<string>>();

  faqProgress.phase = 'parsing';
  faqProgress.playersTotal = players.length;
  faqProgress.playersDone = 0;

  if (players.length === 0) {
    throw new Error('No cached FAQ pages to aggregate. Fetch some profile pages first.');
  }

  log.faq.info(`parse phase: ${players.length} players`);

  for (const player of players) {
    faqProgress.currentPlayer = player.name;
    const html = await loadPlayerHtml(player.playerId);
    if (!html) {
      continue;
    }

    const faqs = parseFaqFromHtml(html);
    const seenForPlayer = new Set<string>();

    for (const faq of faqs) {
      const template = normalizeQuestion(faq.question, player.name);
      if (!template || seenForPlayer.has(template)) continue;
      seenForPlayer.add(template);

      let ids = questionToPlayerIds.get(template);
      if (!ids) {
        ids = new Set();
        questionToPlayerIds.set(template, ids);
      }
      ids.add(player.playerId);
    }

    faqProgress.playersDone += 1;
    const { playersDone } = faqProgress;
    if (playersDone === 1 || playersDone % 25 === 0 || playersDone === players.length) {
      log.faq.info(`parse progress ${playersDone}/${players.length} (${player.name})`);
    }
    // Yield so status polling can show incremental parse progress.
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }

  await refreshFaqCounts();
  const snapshot = buildAggregation(players, questionToPlayerIds);
  await saveFaqSnapshot(snapshot);
  cachedFaqAggregation = snapshot;
  faqProgress.hasAggregation = true;
  faqProgress.playersAggregated = snapshot.playerCount;
  faqProgress.currentPlayer = null;
  log.faq.info(`parse complete: ${snapshot.questions.length} question templates, ${snapshot.uniqueQuestions.length} unique`);
  return snapshot;
}

async function runFullFaqPipeline(players: PlayerRecord[], refetchPages: boolean): Promise<FaqAggregationSnapshot> {
  log.faq.info(`pipeline start: ${players.length} players, refetchPages=${refetchPages}`);
  const prev = getFaqProgress();
  setPlayersTarget(players.length);
  await refreshFaqCounts();
  faqProgress = {
    status: 'running',
    inProgressMode: 'currently',
    phase: 'fetching',
    playersTotal: players.length,
    playersDone: 0,
    playersTarget: players.length,
    pagesCached: prev.pagesCached,
    playersAggregated: prev.playersAggregated,
    currentPlayer: null,
    error: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    hasPageCache: prev.hasPageCache,
    hasAggregation: false,
  };

  try {
    const allPagesCached = await hasHtmlForAllPlayers(players);
    const needFetch = refetchPages || !allPagesCached;
    if (needFetch) {
      try {
        await fetchAllPlayerPages(players, { skipCached: !refetchPages });
      } catch (err) {
        const cached = await playersWithCachedHtml(players);
        if (cached.length === 0) {
          throw err;
        }
        const partialMsg =
          err instanceof Error
            ? `${err.message} — aggregating ${cached.length} cached player(s) only.`
            : String(err);
        log.faq.warn(`fetch interrupted: ${partialMsg}`);
        faqProgress.error = partialMsg;
        const snapshot = await parseAndAggregateFromDisk(cached);
        completeFaqJob(snapshot.aggregatedAt);
        log.faq.info('pipeline finished (partial fetch + parse)');
        return snapshot;
      }
    } else {
      log.faq.info('fetch skipped: all player pages already cached');
      faqProgress.hasPageCache = true;
    }

    const toParse = (await hasHtmlForAllPlayers(players)) ? players : await playersWithCachedHtml(players);
    const snapshot = await parseAndAggregateFromDisk(toParse);
    completeFaqJob(snapshot.aggregatedAt);
    log.faq.info('pipeline finished');
    return snapshot;
  } catch (err) {
    log.faq.error('pipeline failed', faqErrorMessage(err));
    throw err;
  }
}

export async function runFaqReparse(): Promise<FaqAggregationSnapshot> {
  log.faq.info('reparse job starting');
  if (faqJobPromise) {
    log.faq.debug('reparse: joining in-flight job');
    return faqJobPromise;
  }

  const manifest = await loadFaqPagesManifest();
  if (!manifest || manifest.players.length === 0) {
    throw new Error('No saved FAQ page cache. Run FAQ aggregation (fetch pages) first.');
  }

  const allPlayers: PlayerRecord[] = manifest.players.map((p) => ({
    ...p,
    url: `https://www.baseball-reference.com/players/${p.letter}/${p.playerId}.shtml`,
  }));

  const players = await playersWithCachedHtml(allPlayers);
  if (players.length === 0) {
    throw new Error('No cached FAQ HTML files found. Fetch some profile pages first.');
  }

  log.faq.info(`reparse: ${players.length} players with cached HTML (of ${allPlayers.length} in manifest)`);
  setPlayersTarget(allPlayers.length);
  await refreshFaqCounts();

  return runExclusiveFaqJob('reparse', async () => {
    faqProgress = {
      status: 'running',
      inProgressMode: 'currently',
      phase: 'parsing',
      playersTotal: players.length,
      playersDone: 0,
      playersTarget: allPlayers.length,
      pagesCached: faqProgress.pagesCached,
      playersAggregated: faqProgress.playersAggregated,
      currentPlayer: null,
      error: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      hasPageCache: true,
      hasAggregation: faqProgress.hasAggregation,
    };

    const snapshot = await parseAndAggregateFromDisk(players);
    completeFaqJob(snapshot.aggregatedAt);
    log.faq.info('reparse job finished');
    return snapshot;
  });
}

async function hydrateFaqFromDisk(): Promise<boolean> {
  log.faq.debug('hydrating FAQ aggregation from disk');
  const snapshot = await loadFaqSnapshot();

  if (!snapshot) {
    log.faq.debug('no FAQ aggregation snapshot on disk');
    faqProgress.hasAggregation = false;
    await refreshFaqCounts();
    return false;
  }

  log.faq.info(`hydrated FAQ snapshot: ${snapshot.playerCount} players, ${snapshot.questions.length} templates`);
  cachedFaqAggregation = {
    ...snapshot,
    playersTarget: snapshot.playersTarget ?? faqProgress.playersTarget,
    pagesCached: snapshot.pagesCached ?? faqProgress.pagesCached,
  };
  faqProgress.hasAggregation = true;
  faqProgress.playersAggregated = snapshot.playerCount;
  if (faqProgress.status !== 'running') {
    faqProgress.finishedAt = snapshot.aggregatedAt;
    faqProgress.playersTotal = snapshot.playerCount;
    faqProgress.playersDone = snapshot.playerCount;
  }
  await refreshFaqCounts();
  syncFaqWorkflowStatus();
  return true;
}

export async function runFaqAggregation(force = false): Promise<FaqAggregationSnapshot> {
  log.faq.debug(`runFaqAggregation(force=${force})`);
  if (faqJobPromise) {
    log.faq.debug('runFaqAggregation: joining in-flight job');
    return faqJobPromise;
  }

  if (!force) {
    if (cachedFaqAggregation) {
      log.faq.debug('runFaqAggregation: returning in-memory cache');
      return cachedFaqAggregation;
    }
    const loaded = await hydrateFaqFromDisk();
    if (loaded && cachedFaqAggregation) {
      return cachedFaqAggregation;
    }

    const players = await runAggregation(false);
    const cached = await playersWithCachedHtml(players);
    if (cached.length > 0) {
      log.faq.info(`runFaqAggregation: ${cached.length} cached pages — running reparse`);
      return runFaqReparse();
    }
  }

  return startFaqJob(force);
}

function startFaqJob(force: boolean): Promise<FaqAggregationSnapshot> {
  if (faqJobPromise) {
    log.faq.debug('startFaqJob: joining existing promise');
    return faqJobPromise;
  }

  log.faq.info(`startFaqJob: launching FAQ job (force=${force})`);
  faqProgress.status = 'running';
  faqProgress.inProgressMode = 'currently';
  faqProgress.phase = 'fetching';
  faqProgress.startedAt = new Date().toISOString();
  faqProgress.finishedAt = null;
  faqProgress.error = null;
  faqProgress.playersDone = 0;
  faqProgress.currentPlayer = null;

  return runExclusiveFaqJob('startFaqJob', async () => {
    const players = await runAggregation(false);
    if (players.length === 0) {
      throw new Error('No triple-a players to aggregate. Run the player index scrape first.');
    }

    setPlayersTarget(players.length);
    faqProgress.playersTotal = players.length;
    faqProgress.playersTarget = players.length;

    if (!force && cachedFaqAggregation && cachedFaqAggregation.playerCount === players.length) {
      log.faq.info('startFaqJob: cache already covers player set — skipping');
      faqProgress.status = 'idle';
      syncFaqWorkflowStatus();
      return cachedFaqAggregation;
    }

    return runFullFaqPipeline(players, force);
  });
}
