import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { log } from './logger.js';
import { PlayerIndexSnapshot, PlayerRecord } from './types.js';
import { SOURCE_URL } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
export const SNAPSHOT_PATH = path.join(DATA_DIR, 'all-players.json');

export async function saveSnapshot(players: PlayerRecord[]): Promise<PlayerIndexSnapshot> {
  await mkdir(DATA_DIR, { recursive: true });

  const snapshot: PlayerIndexSnapshot = {
    scrapedAt: new Date().toISOString(),
    source: SOURCE_URL,
    playerCount: players.length,
    players,
  };

  await writeFile(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2), 'utf-8');
  log.store.info(`saved player index: ${players.length} players → ${SNAPSHOT_PATH}`);
  return snapshot;
}

export async function loadSnapshot(): Promise<PlayerIndexSnapshot | null> {
  try {
    const raw = await readFile(SNAPSHOT_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as PlayerIndexSnapshot;
    if (!Array.isArray(parsed.players)) {
      return null;
    }
    return parsed;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function hasSnapshot(): Promise<boolean> {
  const snapshot = await loadSnapshot();
  return snapshot !== null && snapshot.players.length > 0;
}
