export interface SearchableItem {
  id: string;
  text: string;
}

export interface SearchMatch {
  id: string;
  score: number;
}

export function tokenize(text: string, keepSymbols = false): string[] {
  const pattern = keepSymbols ? /[^\p{L}\p{N}._-]+/gu : /[^\p{L}\p{N}\s]/gu;
  return text
    .toLowerCase()
    .replace(pattern, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

function buildFrequencyVector(tokens: string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    map.set(t, (map.get(t) ?? 0) + 1);
    if (i < tokens.length - 1) {
      const bigram = `${t}_${tokens[i + 1]}`;
      map.set(bigram, (map.get(bigram) ?? 0) + 0.6);
    }
    if (t.length >= 4) {
      const prefix = t.slice(0, 4);
      map.set(`p:${prefix}`, (map.get(`p:${prefix}`) ?? 0) + 0.35);
    }
  }
  return map;
}

export function cosineScoreMaps(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of a.entries()) {
    magA += v * v;
    const bv = b.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  for (const v of b.values()) {
    magB += v * v;
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function rankSemanticMatches(query: string, items: SearchableItem[]): SearchMatch[] {
  const qTokens = tokenize(query);
  if (qTokens.length === 0) {
    return items.map((item) => ({ id: item.id, score: 1 }));
  }
  const qVec = buildFrequencyVector(qTokens);
  return items
    .map((item) => {
      const itemVec = buildFrequencyVector(tokenize(item.text));
      const score = cosineScoreMaps(qVec, itemVec);
      return { id: item.id, score: Number(score.toFixed(4)) };
    })
    .sort((a, b) => b.score - a.score);
}
