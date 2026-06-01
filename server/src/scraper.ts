import * as cheerio from 'cheerio';
import { log } from './logger.js';
import { filterMatches } from './nameUtils.js';
import { loadSnapshot, saveSnapshot } from './playerStore.js';
import { PlayerRecord } from './types.js';
import {
  BASE_URL,
  getCachedAllPlayers,
  getCachedMatches,
  getHydratePromise,
  getProgress,
  getScrapePromise,
  LETTERS,
  patchProgress,
  setCachedAllPlayers,
  setCachedMatches,
  setHydratePromise,
  setScrapePromise,
  USER_AGENT,
} from './utils.js';

function applyCache(allPlayers: PlayerRecord[], matches: PlayerRecord[], scrapedAt: string): void {
  setCachedAllPlayers(allPlayers);
  setCachedMatches(matches);
  patchProgress({
    playersScanned: allPlayers.length,
    matchesFound: matches.length,
    status: 'complete',
    finishedAt: scrapedAt,
    hasSnapshot: true,
    snapshotPath: 'server/data/all-players.json',
    currentLetter: null,
  });
}

async function hydrateFromDisk(): Promise<boolean> {
  log.index.info('hydrating player index from disk');
  const snapshot = await loadSnapshot();
  if (!snapshot || snapshot.players.length === 0) {
    log.index.info('no saved player index on disk');
    patchProgress({ hasSnapshot: false });
    return false;
  }

  const matches = filterMatches(snapshot.players);
  applyCache(snapshot.players, matches, snapshot.scrapedAt);
  log.index.info(`hydrated ${snapshot.players.length} players → ${matches.length} triple-a matches`);
  return true;
}

async function ensureHydrated(): Promise<void> {
  if (getCachedAllPlayers() && getCachedMatches()) return;

  let promise = getHydratePromise();
  if (!promise) {
    promise = hydrateFromDisk()
      .then(() => undefined)
      .finally(() => {
        setHydratePromise(null);
      });
    setHydratePromise(promise);
  }
  await promise;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchHtml(path: string): Promise<string> {
  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  log.scrape.debug(`fetch ${url}`);
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
  });

  if (!response.ok) {
    const msg = `Failed to fetch ${url}: ${response.status} ${response.statusText}`;
    log.scrape.error(msg);
    throw new Error(msg);
  }

  return response.text();
}

function parsePlayersFromIndex(html: string, letter: string): PlayerRecord[] {
  const $ = cheerio.load(html);
  const players = new Map<string, PlayerRecord>();

  $('a[href*="/players/"]').each((_, el) => {
    const href = $(el).attr('href');
    const name = $(el).text().trim();
    if (!href || !name) return;

    const match = href.match(/^\/players\/([a-z])\/([a-z0-9]+)\.shtml$/);
    if (!match || match[1] !== letter) return;

    const playerId = match[2]!;
    if (players.has(playerId)) return;

    players.set(playerId, {
      name,
      playerId,
      url: `${BASE_URL}${href}`,
      letter,
    });
  });

  return [...players.values()];
}

async function scrapeAllLetters(): Promise<PlayerRecord[]> {
  log.index.info(`starting full index scrape (${LETTERS.length} letters)`);
  const allPlayers: PlayerRecord[] = [];

  patchProgress({
    status: 'running',
    currentLetter: null,
    lettersDone: 0,
    totalLetters: LETTERS.length,
    playersScanned: 0,
    matchesFound: 0,
    error: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    snapshotPath: null,
    hasSnapshot: false,
  });

  try {
    let lettersDone = 0;
    for (const letter of LETTERS) {
      patchProgress({ currentLetter: letter });
      const html = await fetchHtml(`/players/${letter}/`);
      const players = parsePlayersFromIndex(html, letter);

      allPlayers.push(...players);
      lettersDone += 1;
      const matchesSoFar = filterMatches(allPlayers).length;
      log.index.info(`letter ${letter}: +${players.length} players (${lettersDone}/${LETTERS.length}), ${matchesSoFar} triple-a matches so far`);
      patchProgress({
        playersScanned: allPlayers.length,
        matchesFound: matchesSoFar,
        lettersDone,
      });

      await delay(350);
    }

    const snapshot = await saveSnapshot(allPlayers);
    const matches = filterMatches(allPlayers);
    log.index.info(`index scrape complete: ${allPlayers.length} players, ${matches.length} triple-a matches`);
    applyCache(allPlayers, matches, snapshot.scrapedAt);
    patchProgress({
      startedAt: getProgress().startedAt ?? snapshot.scrapedAt,
    });
    return matches;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.index.error(`index scrape failed: ${message}`);
    patchProgress({
      status: 'error',
      error: message,
      finishedAt: new Date().toISOString(),
      currentLetter: null,
    });
    throw err;
  }
}

export async function runRecheck(): Promise<PlayerRecord[]> {
  log.index.info('recheck: re-filtering triple-a matches from saved index');
  if (getProgress().status === 'running') {
    throw new Error('Cannot re-check while a scrape is in progress');
  }

  await ensureHydrated();

  const allPlayers = getCachedAllPlayers();
  if (!allPlayers || allPlayers.length === 0) {
    throw new Error('No saved player index. Run a full scrape first.');
  }

  const matches = filterMatches(allPlayers);
  setCachedMatches(matches);
  patchProgress({
    matchesFound: matches.length,
    status: 'complete',
  });
  log.index.info(`recheck done: ${matches.length} matches from ${allPlayers.length} indexed players`);
  return matches;
}

export function runAggregation(force = false): Promise<PlayerRecord[]> {
  const activeScrape = getScrapePromise();
  if (getProgress().status === 'running' && activeScrape) {
    log.index.debug('runAggregation: joining in-flight scrape');
    return activeScrape;
  }

  const cachedMatches = getCachedMatches();
  if (!force && cachedMatches && getProgress().status === 'complete') {
    log.index.debug(`runAggregation: returning ${cachedMatches.length} cached matches`);
    return Promise.resolve(cachedMatches);
  }

  if (!force) {
    log.index.debug('runAggregation: hydrate from disk or scrape if needed');
    return ensureHydrated().then(() => {
      const matches = getCachedMatches();
      if (matches && getProgress().status === 'complete') {
        log.index.debug(`runAggregation: using hydrated cache (${matches.length} matches)`);
        return matches;
      }
      return startScrape();
    });
  }

  log.index.info('runAggregation: force refresh requested');
  return startScrape();
}

function startScrape(): Promise<PlayerRecord[]> {
  const existing = getScrapePromise();
  if (existing) {
    log.index.debug('startScrape: joining existing promise');
    return existing;
  }

  log.index.info('startScrape: launching scrape job');
  const promise = scrapeAllLetters().finally(() => {
    setScrapePromise(null);
    log.index.debug('startScrape: job finished');
  });
  setScrapePromise(promise);
  return promise;
}
