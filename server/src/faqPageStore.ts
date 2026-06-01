import { mkdir, readFile, readdir, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { log } from './logger.js';
import type { FaqPagesManifest, PlayerRecord } from './types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
export const FAQ_HTML_DIR = path.join(DATA_DIR, 'faq-html');
export const FAQ_PAGES_MANIFEST_PATH = path.join(DATA_DIR, 'faq-pages-manifest.json');

function htmlPath(playerId: string): string {
  return path.join(FAQ_HTML_DIR, `${playerId}.html`);
}

export async function savePlayerHtml(playerId: string, html: string): Promise<void> {
  await mkdir(FAQ_HTML_DIR, { recursive: true });
  await writeFile(htmlPath(playerId), html, 'utf-8');
}

export async function loadPlayerHtml(playerId: string): Promise<string | null> {
  try {
    return await readFile(htmlPath(playerId), 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

export async function hasPlayerHtml(playerId: string): Promise<boolean> {
  const html = await loadPlayerHtml(playerId);
  return html !== null && html.length > 0;
}

export async function saveFaqPagesManifest(players: PlayerRecord[]): Promise<FaqPagesManifest> {
  await mkdir(DATA_DIR, { recursive: true });

  const manifest: FaqPagesManifest = {
    scrapedAt: new Date().toISOString(),
    source: 'baseball-reference player profiles',
    playerCount: players.length,
    players: players.map((p) => ({
      playerId: p.playerId,
      name: p.name,
      letter: p.letter,
    })),
  };

  await writeFile(FAQ_PAGES_MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');
  log.store.info(`saved FAQ pages manifest: ${players.length} players`);
  return manifest;
}

export async function loadFaqPagesManifest(): Promise<FaqPagesManifest | null> {
  try {
    const raw = await readFile(FAQ_PAGES_MANIFEST_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as FaqPagesManifest;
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

export async function countSavedPlayerPages(): Promise<number> {
  try {
    const files = await readdir(FAQ_HTML_DIR);
    return files.filter((f) => f.endsWith('.html')).length;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return 0;
    }
    throw err;
  }
}

export async function hasHtmlForAllPlayers(players: PlayerRecord[]): Promise<boolean> {
  for (const player of players) {
    const html = await loadPlayerHtml(player.playerId);
    if (!html) return false;
  }
  return players.length > 0;
}
