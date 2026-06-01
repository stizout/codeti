import { PlayerRecord, ScrapeProgress } from './types.js';

export const BASE_URL = 'https://www.baseball-reference.com';
export const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
export const USER_AGENT = 'BaseballTripleA/1.0 (learning project)';
export const SOURCE_URL = 'https://www.baseball-reference.com/players/';

let progress: ScrapeProgress = {
  status: 'idle',
  currentLetter: null,
  lettersDone: 0,
  totalLetters: LETTERS.length,
  playersScanned: 0,
  matchesFound: 0,
  error: null,
  startedAt: null,
  finishedAt: null,
  snapshotPath: null,
  hasSnapshot: false,
};

let cachedAllPlayers: PlayerRecord[] | null = null;
let cachedMatches: PlayerRecord[] | null = null;
let scrapePromise: Promise<PlayerRecord[]> | null = null;
let hydratePromise: Promise<void> | null = null;

export function getProgress(): ScrapeProgress {
  return { ...progress };
}

export function patchProgress(updates: Partial<ScrapeProgress>): void {
  progress = { ...progress, ...updates };
}

export function getCachedMatches(): PlayerRecord[] | null {
  return cachedMatches;
}

export function setCachedMatches(matches: PlayerRecord[] | null): void {
  cachedMatches = matches;
}

export function getCachedAllPlayers(): PlayerRecord[] | null {
  return cachedAllPlayers;
}

export function setCachedAllPlayers(players: PlayerRecord[] | null): void {
  cachedAllPlayers = players;
}

export function getScrapePromise(): Promise<PlayerRecord[]> | null {
  return scrapePromise;
}

export function setScrapePromise(promise: Promise<PlayerRecord[]> | null): void {
  scrapePromise = promise;
}

export function getHydratePromise(): Promise<void> | null {
  return hydratePromise;
}

export function setHydratePromise(promise: Promise<void> | null): void {
  hydratePromise = promise;
}
