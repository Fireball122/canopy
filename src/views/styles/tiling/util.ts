export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const pad = (n: number): string => String(Math.trunc(n)).padStart(2, '0');

/** m:ss */
export function fmtTime(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export interface FuzzyHit {
  score: number;
  idx: number[];
}

/** Subsequence fuzzy match with word-start / adjacency bonuses (same scoring as the concept). */
export function fuzzy(query: string, subject: string): FuzzyHit | null {
  const q = query.toLowerCase();
  const t = subject.toLowerCase();
  let qi = 0;
  let score = 0;
  let last = -2;
  const idx: number[] = [];
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      score += 1;
      if (i === last + 1) score += 3;
      if (i === 0 || ' -_:/.>'.includes(t[i - 1])) score += 4;
      idx.push(i);
      last = i;
      qi++;
    }
  }
  if (qi < q.length) return null;
  return { score: score - t.length * 0.04, idx };
}

/** Two-letter-ish glyph for apps without an icon. */
export function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2);
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function fileStem(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? path;
  return base.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
}
