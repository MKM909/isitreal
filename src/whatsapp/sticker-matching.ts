const MOOD_FAMILIES: string[][] = [
  ["laugh", "lol", "funny", "haha", "giggl", "lmao", "joke", "hilarious", "dead"],
  ["thank", "grateful", "pray", "bless", "appreciat", "bow"],
  ["thumbs", "approve", "good", "ok", "yes", "agree", "nice", "correct"],
  ["cool", "chill", "swag", "relax", "vibe", "confident"],
  ["sass", "eye-roll", "eyeroll", "side-eye", "unimpressed", "shade", "taunt", "tease"],
  ["sad", "cry", "sympath", "sorry", "hug", "comfort"],
  ["celebrat", "party", "yay", "congrat", "dance", "happy"],
  ["love", "heart", "cute", "aww"],
  ["shock", "surpris", "wow", "omg", "gasp"],
  ["angry", "annoy", "vex", "mad"],
  ["think", "hmm", "confus", "wonder"],
];

/** Exact mood, related mood, or description/use-case match; zero means don't use it. */
export function scoreStickerMatch(wantedMood: string, mood: string, description = "", useWhen = ""): number {
  const wanted = wantedMood.toLowerCase().trim();
  const candidate = mood.toLowerCase();
  if (!wanted) return 0;
  const family = MOOD_FAMILIES.find((terms) => terms.some((term) => wanted.includes(term))) ?? [];
  const terms = [...new Set([...wanted.split(/[\s-]+/).filter((term) => term.length > 2), ...family])];
  if (candidate === wanted) return 3;
  if (terms.some((term) => candidate.includes(term))) return 2;
  return terms.some((term) => `${description} ${useWhen}`.toLowerCase().includes(term)) ? 1 : 0;
}

export interface StickerCandidate {
  id: string;
  mood: string;
  description: string;
  useWhen: string;
  uses?: number;
}

/** Chooses the best relevant sticker, rotating away from recently used IDs when possible. */
export function selectStickerCandidate<T extends StickerCandidate>(
  wantedMood: string,
  candidates: T[],
  recentlyUsedIds: readonly string[] = [],
): T | undefined {
  const matches = candidates
    .map((candidate) => ({ candidate, score: scoreStickerMatch(wantedMood, candidate.mood, candidate.description, candidate.useWhen) }))
    .filter((entry) => entry.score > 0);
  const notRecent = matches.filter(({ candidate }) => !recentlyUsedIds.includes(candidate.id));
  const pool = notRecent.length ? notRecent : matches;
  return pool.sort((left, right) => right.score - left.score
    || (left.candidate.uses ?? 0) - (right.candidate.uses ?? 0))[0]?.candidate;
}
