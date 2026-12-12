import { bestMelds, isWinning, scoreTile, tileKind } from "./index.js";

// Inputs are deliberately limited to the owner's rack and public information.
export function planDiscard(hand, joker) {
  const kind = (t) => tileKind(t, joker);
  const plan = bestMelds(hand, kind);
  const wild = hand.filter((t) => kind(t) < 0).length;
  const counts = new Map();
  for (const t of hand) {
    const k = kind(t);
    if (k >= 0) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const pairCount = Array.from(counts.values()).filter((n) => n === 2).length;
  // A complete declaration needs either a 14-tile packing or seven pairs.
  // A maximal 15-tile packing can conceal a valid 14-tile subset.
  if (plan.count >= 14 || pairCount + wild >= 7) {
    for (const tile of hand) {
      if (
        isWinning(
          hand.filter((t) => t !== tile),
          joker,
        )
      )
        return { action: "win", tile };
    }
  }
  const keepPairs = pairCount >= 5;
  const pool = keepPairs ? hand : plan.leftovers.length ? plan.leftovers : hand;
  const score = (t) =>
    scoreTile(t, hand, joker) +
    (keepPairs && counts.get(kind(t)) === 2 ? 40 : 0);
  return {
    action: "discard",
    tile: pool.reduce((choice, t) => (score(t) < score(choice) ? t : choice)),
  };
}
export function chooseDraw(hand, joker, left, pick) {
  if (left == null) return "stock";
  const utility = scoreTile(left, hand, joker);
  if (utility < 2) return "stock";
  const next = planDiscard([...hand, left], joker);
  if (next.action === "win") return "left";
  if (next.tile === left) return "stock";
  // Keep stock moving even when opponents repeatedly recycle a discard.
  return utility >= 3 && pick(100) < Math.min(80, 25 + utility * 6)
    ? "left"
    : "stock";
}
