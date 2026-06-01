import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { log } from './logger.js';
import type { FaqAggregationSnapshot } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
export const FAQ_SNAPSHOT_PATH = path.join(DATA_DIR, 'faq-aggregation.json');

export async function saveFaqSnapshot(snapshot: FaqAggregationSnapshot): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(FAQ_SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2), 'utf-8');
  log.store.info(
    `saved FAQ aggregation: ${snapshot.playerCount} players, ${snapshot.questions.length} templates`,
  );
}

export async function loadFaqSnapshot(): Promise<FaqAggregationSnapshot | null> {
  try {
    const raw = await readFile(FAQ_SNAPSHOT_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as FaqAggregationSnapshot;
    if (typeof parsed.playerCount !== 'number' || !Array.isArray(parsed.questions)) {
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
