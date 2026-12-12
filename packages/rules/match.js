import { deal, randomInt, isWinning } from "./index.js";
export const TURN_MS = 90000;
export function start(now, pick) {
  return { ...deal(pick), deadline: now + TURN_MS, winner: null };
}
export function move(g, seat, { revision, action, tile }, now) {
  if (
    g.ended ||
    seat !== g.turn ||
    revision !== g.revision ||
    now >= g.deadline
  )
    throw Error("Turn changed");
  const hand = g.hands[seat];
  if (g.phase === "draw") {
    const pile =
      action === "left"
        ? g.discards[(seat + 3) % 4]
        : action === "stock"
          ? g.stock
          : null;
    if (!pile?.length) throw Error("Cannot draw");
    hand.push(pile.pop());
    g.phase = "discard";
  } else {
    const i = hand.indexOf(tile);
    if (i < 0 || !["discard", "win"].includes(action))
      throw Error("Invalid discard");
    if (action === "win") {
      if (
        !isWinning(
          hand.filter((t) => t !== tile),
          g.joker,
        )
      )
        throw Error("Invalid declaration");
      g.winner = seat;
      g.ended = true;
    }
    g.discards[seat].push(hand.splice(i, 1)[0]);
    if (!g.stock.length) g.ended = true;
    if (!g.ended) {
      g.turn = (seat + 1) % 4;
      if (!g.turn) g.round++;
      g.phase = "draw";
      g.deadline = now + TURN_MS;
    } else g.phase = "ended";
  }
  g.revision++;
}
export function expire(g, now, pick = randomInt) {
  if (g.ended || now < g.deadline) return;
  const auto = (action, tile) =>
    move(g, g.turn, { revision: g.revision, action, tile }, g.deadline - 1);
  if (g.phase === "draw") auto("stock");
  auto("discard", g.hands[g.turn][pick(15)]);
  if (!g.ended) g.deadline = now + TURN_MS;
}
// Never serialize the authority state to the network.
export function view(g, seat) {
  return {
    revision: g.revision,
    deadline: g.deadline,
    phase: g.phase,
    round: g.round,
    turn: g.turn,
    indicator: g.indicator,
    joker: g.joker,
    stock: g.stock.length,
    discards: g.discards.map((p) => [...p]),
    counts: g.hands.map((h) => h.length),
    hand: [...g.hands[seat]],
    ended: g.ended,
    winner: g.winner,
    revealed: g.winner == null ? [] : [...g.hands[g.winner]],
  };
}
