function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function nameVariantsForQuestion(displayName: string): string[] {
  const cleaned = displayName.replace(/[*+]/g, '').trim();
  const variants = new Set<string>([cleaned]);

  const withoutSuffix = cleaned.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
  if (withoutSuffix) variants.add(withoutSuffix);

  return [...variants].sort((a, b) => b.length - a.length);
}

export function normalizeQuestion(question: string, playerName: string): string {
  let normalized = question.trim();

  for (const variant of nameVariantsForQuestion(playerName)) {
    normalized = normalized.replace(new RegExp(escapeRegex(variant), 'gi'), '{player}');
  }

  return normalized.replace(/\s+/g, ' ').trim();
}
