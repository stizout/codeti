import { log } from './logger.js';
import { BASE_URL, USER_AGENT } from './utils.js';

export type FaqEntry = {
  question: string;
  answer: string;
};

async function fetchHtml(url: string): Promise<string> {
  log.faq.debug(`HTTP GET ${url}`);
  const response = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
  });

  if (!response.ok) {
    const msg = `Failed to fetch ${url}: ${response.status} ${response.statusText}`;
    log.faq.warn(msg);
    throw new Error(msg);
  }

  return response.text();
}

export function playerPageUrl(playerId: string, letter: string): string {
  return `${BASE_URL}/players/${letter}/${playerId}.shtml`;
}

export async function fetchPlayerPageHtml(playerId: string, letter: string): Promise<string> {
  return fetchHtml(playerPageUrl(playerId, letter));
}

/** Extract FAQ Q&A pairs from FAQPage JSON-LD on a player profile. */
export function parseFaqFromHtml(html: string): FaqEntry[] {
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi;
  const entries: FaqEntry[] = [];

  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    try {
      const data = JSON.parse(match[1]!) as { '@type'?: string; mainEntity?: unknown };
      if (data['@type'] !== 'FAQPage' || !Array.isArray(data.mainEntity)) continue;

      for (const item of data.mainEntity) {
        const entity = item as {
          '@type'?: string;
          name?: string;
          acceptedAnswer?: { text?: string };
        };
        if (entity['@type'] !== 'Question' || !entity.name) continue;
        entries.push({
          question: entity.name.trim(),
          answer: entity.acceptedAnswer?.text?.trim() ?? '',
        });
      }
    } catch {
      //Can skip malformed JSON-LD blocks for now. Maybe we can handle later.
    }
  }

  return entries;
}
