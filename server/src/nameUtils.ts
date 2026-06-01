import { PlayerRecord } from './types.js';

const NAME_SUFFIXES = /^(Jr\.?|Sr\.?|II|III|IV|V)$/i;

export function countAsInFirstAndLast(displayName: string): number {
  const cleaned = displayName.replace(/[*+]/g, '').trim();
  let parts = cleaned.split(/\s+/).filter(Boolean);

  while (parts.length > 1 && NAME_SUFFIXES.test(parts[parts.length - 1]!)) {
    parts.pop();
  }

  const first = parts[0] ?? '';
  const last = parts.slice(1).join(' ');
  const combined = `${first}${last}`;

  return (combined.match(/a/gi) ?? []).length;
}

export function hasExactlyThreeAs(displayName: string): boolean {
  return countAsInFirstAndLast(displayName) === 3;
}

export function filterMatches(players: PlayerRecord[]): PlayerRecord[] {
  const matches = players.filter((p) => hasExactlyThreeAs(p.name));
  matches.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return matches;
}
