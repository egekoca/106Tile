export function randomInt(n) {
  let a = new Uint32Array(1),
    limit = Math.floor(4294967296 / n) * n;
  do {
    crypto.getRandomValues(a);
  } while (a[0] >= limit);
  return a[0] % n;
}
export function shuffle(a, pick = randomInt) {
  for (let i = a.length - 1; i > 0; i--) {
    let j = pick(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function deal(pick = randomInt) {
  let indicator = pick(104),
    deck = shuffle(
      Array.from({ length: 106 }, (_, i) => i).filter((id) => id !== indicator),
      pick,
    ),
    base = Math.floor(indicator / 2),
    joker = Math.floor(base / 13) * 13 + (((base % 13) + 1) % 13),
    hands = [[], [], [], []];
  for (let s = 0; s < 4; s++) hands[s] = deck.splice(0, s === 0 ? 15 : 14);
  return {
    hands,
    indicator,
    joker,
    stock: deck,
    discards: [[], [], [], []],
    turn: 0,
    phase: "discard",
    round: 1,
    ended: false,
    revision: 0,
  };
}
export function tileKind(t, joker) {
  if (t >= 104) return joker;
  let x = Math.floor(t / 2);
  return x === joker ? -1 : x;
}
// Enumerate every legal physical-tile group, then find a maximum-coverage disjoint packing.
export function bestMelds(hand, keyOf) {
  const n = hand.length,
    keys = hand.map(keyOf),
    byKey = Array.from({ length: 52 }, () => []),
    wild = [];
  keys.forEach((k, i) => (k < 0 ? wild : byKey[k]).push(i));
  const candidates = new Map();
  function pattern(wanted) {
    function visit(pos, mask, order, wildUsed) {
      if (pos === wanted.length) {
        if (wildUsed === wanted.length) return;
        const old = candidates.get(mask);
        if (!old)
          candidates.set(mask, {
            mask,
            order: order.slice(),
            size: order.length,
            wildUsed,
          });
        return;
      }
      for (const i of byKey[wanted[pos]])
        if (!(mask & (1 << i))) {
          order.push(i);
          visit(pos + 1, mask | (1 << i), order, wildUsed);
          order.pop();
        }
      for (const i of wild)
        if (!(mask & (1 << i))) {
          order.push(i);
          visit(pos + 1, mask | (1 << i), order, wildUsed + 1);
          order.pop();
        }
    }
    if (
      wanted.length > n ||
      wanted.filter((k) => !byKey[k].length).length > wild.length
    )
      return;
    visit(0, 0, [], 0);
  }
  for (let c = 0; c < 4; c++)
    for (let start = 0; start < 13; start++)
      for (let len = 3; len <= 13 && start + len <= 14; len++)
        pattern(
          Array.from({ length: len }, (_, i) => c * 13 + ((start + i) % 13)),
        );
  for (let num = 0; num < 13; num++)
    for (let mask = 0; mask < 16; mask++) {
      let p = [];
      for (let c = 0; c < 4; c++) if (mask & (1 << c)) p.push(c * 13 + num);
      if (p.length >= 3) pattern(p);
    }
  const byIndex = Array.from({ length: n }, () => []);
  for (const g of candidates.values())
    for (const i of g.order) byIndex[i].push(g);
  const memo = new Map(),
    empty = { count: 0, wild: 0, groups: [] };
  function solve(mask) {
    if (!mask) return empty;
    if (memo.has(mask)) return memo.get(mask);
    const bit = mask & -mask,
      i = 31 - Math.clz32(bit);
    let best = solve(mask ^ bit);
    for (const g of byIndex[i])
      if ((mask & g.mask) === g.mask) {
        const rest = solve(mask ^ g.mask),
          count = rest.count + g.size,
          w = rest.wild + g.wildUsed,
          ng = rest.groups.length + 1;
        if (
          count > best.count ||
          (count === best.count &&
            (w < best.wild || (w === best.wild && ng < best.groups.length)))
        )
          best = { count, wild: w, groups: [g, ...rest.groups] };
      }
    memo.set(mask, best);
    return best;
  }
  const result = solve((1 << n) - 1),
    used = new Set(result.groups.flatMap((g) => g.order));
  return {
    groups: result.groups.map((g) => g.order.map((i) => hand[i])),
    leftovers: hand.filter((_, i) => !used.has(i)),
    count: result.count,
  };
}
export function isWinning(hand, joker) {
  const effective = (t) => tileKind(t, joker);
  if (!validTiles(hand) || hand.length !== 14) return false;
  let counts = Array(52).fill(0),
    wild = 0;
  for (let t of hand) {
    let k = effective(t);
    if (k < 0) wild++;
    else counts[k]++;
  }
  let odd = counts.reduce((n, x) => n + (x % 2), 0);
  if (odd <= wild && (wild - odd) % 2 === 0) return true;
  let memo = new Map();
  function solve(a, w) {
    let f = a.findIndex((x) => x > 0);
    if (f < 0) return w === 0 || w >= 3;
    let key = a.join("") + ":" + w;
    if (memo.has(key)) return memo.get(key);
    let c = Math.floor(f / 13),
      n = f % 13;
    let options = [];
    let others = [0, 1, 2, 3].filter((x) => x !== c);
    for (let mask = 0; mask < 8; mask++) {
      let group = [
        f,
        ...others.filter((_, i) => (mask >> i) & 1).map((x) => x * 13 + n),
      ];
      if (group.length >= 3) options.push(group);
    }
    for (let len = 3; len <= 13; len++)
      for (let start = 0; start < 13; start++) {
        let ns = Array.from({ length: len }, (_, i) => (start + i) % 13);
        if (start + len > 14 || !ns.includes(n)) continue;
        options.push(ns.map((x) => c * 13 + x));
      }
    for (let group of options) {
      let b = a.slice(),
        cost = 0;
      for (let k of group) {
        if (b[k]) b[k]--;
        else cost++;
      }
      if (cost <= w && solve(b, w - cost)) {
        memo.set(key, true);
        return true;
      }
    }
    memo.set(key, false);
    return false;
  }
  return solve(counts, wild);
}
export function scoreTile(t, hand, joker) {
  const effective = (t) => tileKind(t, joker);
  let k = effective(t);
  if (k < 0) return 100;
  let c = Math.floor(k / 13),
    n = k % 13;
  let score = 0;
  for (let a of hand) {
    if (a === t) continue;
    let v = effective(a);
    if (v < 0) continue;
    let cc = Math.floor(v / 13),
      nn = v % 13;
    if (v === k) score += 2;
    else if (nn === n) score += 3;
    else if (cc === c) {
      let d = Math.abs(nn - n);
      if (d === 1 || d === 12) score += 3;
      else if (d === 2 || d === 11) score += 1;
    }
  }
  return score;
}
export function validTiles(hand) {
  return (
    hand.every((t) => Number.isInteger(t) && t >= 0 && t < 106) &&
    new Set(hand).size === hand.length
  );
}

// Return an ordered witness for the contract, preserving physical copies.
export function partition(hand, joker) {
  if (!isWinning(hand, joker)) return null;
  const kind = (t) => tileKind(t, joker);
  const { count, groups } = bestMelds(hand, kind);
  if (count === 14) return groups;
  const pairs = [],
    loose = new Map(),
    wild = [];
  for (const tile of hand) {
    const key = kind(tile);
    if (key < 0) wild.push(tile);
    else if (loose.has(key)) {
      pairs.push([loose.get(key), tile]);
      loose.delete(key);
    } else loose.set(key, tile);
  }
  for (const tile of loose.values()) pairs.push([tile, wild.pop()]);
  if (wild.length === 2) pairs.push(wild);
  return pairs;
}

// Fixed tutorial, never used for a scored or networked hand.
export function lesson() {
  const hand = [0, 2, 4, 6, 12, 38, 64, 90, 42, 44, 46, 74, 76, 52, 84];
  const indicator = 48;
  const rest = Array.from({ length: 106 }, (_, i) => i).filter(
    (t) => t !== indicator && !hand.includes(t),
  );
  return {
    lesson: true,
    hands: [hand, rest.splice(0, 14), rest.splice(0, 14), rest.splice(0, 14)],
    indicator,
    joker: 25,
    stock: rest,
    discards: [[], [], [], []],
    turn: 0,
    phase: "discard",
    round: 1,
    ended: false,
    settled: true,
    fee: 0,
    prize: 0,
  };
}
