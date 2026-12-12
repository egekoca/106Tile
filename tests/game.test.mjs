import test from "node:test";
import assert from "node:assert/strict";
import {
  deal,
  isWinning,
  partition,
  validTiles,
} from "../packages/rules/index.js";
import { createSalon } from "../services/rooms.js";
import { start, expire, move } from "../packages/rules/match.js";
function check(g) {
  const all = [
    ...g.hands.flat(),
    ...g.stock,
    ...g.discards.flat(),
    g.indicator,
  ];
  assert.equal(all.length, 106);
  assert.ok(validTiles(all));
}
test("1000 seeded deals, 106 unique physical tiles", () => {
  for (let seed = 1; seed <= 1000; seed++) {
    let s = seed;
    const g = deal((n) => ((s = Math.imul(1664525, s) + 1013904223) >>> 0) % n);
    check(g);
    assert.deepEqual(
      g.hands.map((h) => h.length),
      [15, 14, 14, 14],
    );
    assert.equal(g.stock.length, 48);
    assert.ok(g.indicator < 104);
    assert.equal(
      g.joker,
      Math.floor(g.indicator / 26) * 13 +
        ((Math.floor(g.indicator / 2) + 1) % 13),
    );
  }
});
test("runs, wrap, pairs, wild and false joker, duplicate and foreign IDs", () => {
  const base = [26, 28, 30, 32, 52, 54, 56, 58, 78, 80, 82];
  for (const [tail, ok] of [
    [[22, 24, 0], true],
    [[24, 0, 2], false],
    [[22, 24, 102], true],
    [[22, 24, 104], false],
    [[22, 24, 109], false],
    [[22, 24, 24], false],
    [[98, 100, 104], true],
  ]) {
    const hand = [...base, ...tail];
    assert.equal(isWinning(hand, 51), ok);
    if (ok)
      assert.deepEqual(new Set(partition(hand, 51).flat()), new Set(hand));
  }
  const pairs = [0, 1, 6, 7, 10, 11, 18, 19, 26, 27, 50, 51, 90, 91];
  assert.equal(partition(pairs, 51).length, 7);
  pairs[1] = 0;
  assert.equal(isWinning(pairs, 51), false);
});
test("four sessions, no foreign hands, stale actions and fifth seat refused", () => {
  const api = createSalon(),
    first = api({ op: "create" }),
    code = first.code;
  const seats = [
    first,
    ...Array.from({ length: 3 }, () => api({ op: "join", code })),
  ];
  assert.throws(() => api({ op: "join", code }));
  const call = (i, op = "read", x = {}) =>
    api({ op, code, token: seats[i].token, ...x }).game;
  const g = call(0);
  assert.equal(g.hands, undefined);
  assert.equal(g.stock, 48);
  assert.equal(new Set(seats.flatMap((_, i) => call(i).hand)).size, 57);
  const intent = { action: "discard", tile: g.hand[0], revision: 0 };
  assert.throws(() => call(1, "move", intent));
  call(0, "move", intent);
  assert.throws(() => call(0, "move", intent));
  assert.ok(
    call(1, "move", { action: "left", revision: 1 }).hand.includes(g.hand[0]),
  );
});
test("deadline automatically discards exactly once and a full hand ends in draw", () => {
  const g = start(0);
  for (let i = 0; i < 49; i++) {
    expire(g, g.deadline);
    check(g);
    assert.deepEqual(
      g.hands.map((h) => h.length),
      [14, 14, 14, 14],
    );
  }
  assert.equal(g.stock.length, 0);
  assert.equal(g.ended, true);
  assert.throws(() => move(g, 0, { revision: g.revision, action: "stock" }, 0));
});

import { chooseDraw, planDiscard } from "../packages/rules/strategy.js";
import { accessRow } from "../packages/rules/chain.js";

test("access masks mark public takes even on another wallet's rack", () => {
  const row = accessRow([7n, 3n, 2n]);
  assert.deepEqual(row.slice(0, 4), [
    "allowed",
    "public",
    "restricted",
    "empty",
  ]);
  assert.equal(row.length, 15);
});

test("only host fills empty seats, resuming uses the same token and never claims a new seat", () => {
  const api = createSalon();
  const { code, token } = api({ op: "create" }, 0);
  const second = api({ op: "join", code }, 10);
  assert.throws(
    () => api({ op: "join", code, token: "bad" }, 11),
    /Seat unavailable/,
  );
  assert.throws(
    () => api({ op: "fill", code, token: second.token }, 12),
    /Only the host/,
  );
  const game = api({ op: "fill", code, token }, 13).game;
  assert.equal(game.humans, 2);
  assert.throws(() => api({ op: "join", code }, 14), /Table full/);
  const resumed = api({ op: "join", code, token }, 16);
  assert.deepEqual(resumed.game, game);
  assert.equal(resumed.seat, 0);
  assert.equal(resumed.players, 2);
  const after = api(
    { op: "read", code, token: second.token },
    game.deadline,
  ).game;
  assert.equal(after.turn, 1);
  assert.deepEqual(
    api({ op: "read", code, token }, game.deadline).game.discards,
    after.discards,
  );
  assert.throws(
    () => api({ op: "read", code, token }, game.deadline + 3600001),
    /Table unavailable/,
  );
});

test("friend tables with three server bots can finish and reconnect to the same result", () => {
  let seed = 18;
  const pick = (n) =>
    ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const api = createSalon(pick);
  const { code, token } = api({ op: "create" }, 0);
  let now = 10;
  const request = (op, extra = {}) =>
    api({ op, token, code, ...extra }, (now += 1000)).game;
  let g = request("fill");
  while (!g.ended && now < 400000) {
    assert.ok(!("hands" in g));
    assert.equal(typeof g.stock, "number");
    assert.equal(g.revealed.length, 0);
    if (g.turn === 0) {
      const action =
        g.phase === "draw"
          ? { action: chooseDraw(g.hand, g.joker, g.discards[3].at(-1), pick) }
          : planDiscard(g.hand, g.joker);
      g = request("move", { revision: g.revision, ...action });
    } else g = request("read");
  }
  assert.ok(g.ended);
  assert.deepEqual(request("join"), g);
  assert.equal(g.revealed.length, g.winner === null ? 0 : 14);
  if (g.winner !== null) assert.ok(isWinning(g.revealed, g.joker));
});

test("100 complete seeded matches preserve all 106 tiles on every action", (ctx) => {
  const won = [0, 0, 0, 0];
  let draws = 0,
    moves = 0;
  for (let i = 0; i < 100; i++) {
    let seed = i;
    const pick = (n) =>
      ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
    const g = start(0, pick);
    while (!g.ended && g.revision < 400) {
      const { turn, joker, phase, revision } = g;
      const hand = g.hands[turn];
      const intent =
        phase === "draw"
          ? {
              action: chooseDraw(
                hand,
                joker,
                g.discards[(turn + 3) % 4].at(-1),
                pick,
              ),
            }
          : planDiscard(hand, joker);
      move(g, turn, { revision, ...intent }, 0);
      check(g);
      moves++;
    }
    assert.ok(g.ended);
    if (g.winner === null) {
      assert.equal(g.stock.length, 0);
      draws++;
    } else {
      const h = g.hands[g.winner];
      assert.deepEqual(new Set(partition(h, g.joker).flat()), new Set(h));
      won[g.winner]++;
    }
  }
  ctx.diagnostic(
    moves + " moves, " + won.join("/") + " wins by seat, " + draws + " draws",
  );
});
