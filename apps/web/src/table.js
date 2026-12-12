import {
  partition,
  lesson,
  deal,
  randomInt,
  tileKind,
  isWinning,
  bestMelds,
} from "../../../packages/rules/index.js";
import { chooseDraw, planDiscard } from "../../../packages/rules/strategy.js";
import { unlockAudio, sound, soundOn, toggleSound } from "./audio.js";
import {
  C,
  local,
  visible,
  proj,
  drawScene,
  discardPosition,
  clamp,
  tileCols,
  colorNames,
} from "./scene.js";
const $ = (id) => document.getElementById(id);
let game = null,
  mode = "lobby",
  roomIndex = 0,
  sel = null,
  epoch = 0,
  botTimer = null;
const rooms = [
  { name: "The Emerald Room", bots: 2, desc: "Classic · 4 seats" },
  { name: "The Bosphorus", bots: 3, desc: "Classic · 4 seats" },
  { name: "The Golden Salon", bots: 0, desc: "Classic · 4 seats" },
  { name: "The Pera Table", bots: 4, desc: "Classic · In progress" },
];
const playerName = (i) =>
  remote
    ? ((remote.seat + i) % 4 >= remote.humans ? "Bot " : "Seat ") +
      (((remote.seat + i) % 4) + 1)
    : names[i];
const names = ["You", "Deniz", "Mira", "Atlas"];
const START_COINS = 10000,
  coinKey = "106.practice.coins.v1";
let balance = START_COINS;
try {
  let stored = localStorage.getItem(coinKey);
  if (
    stored !== null &&
    Number.isSafeInteger(Number(stored)) &&
    Number(stored) >= 0
  )
    balance = Number(stored);
} catch {}
[250, 1000, 100, 2500].forEach((fee, i) => (rooms[i].fee = fee));
const fmt = (n) => n.toLocaleString("en-US");
function saveBalance() {
  try {
    localStorage.setItem(coinKey, String(balance));
  } catch {}
  $("lobbyBalance").textContent = fmt(balance) + " COINS";
  $("gameBalance").textContent = fmt(balance) + " COINS";
}
function credit(n) {
  balance += n;
  saveBalance();
}
function prize(fee) {
  return Math.floor(fee * 4 * 0.9);
}
function settle(s) {
  if (!game || game.settled) return 0;
  game.settled = true;
  let award = s === 0 ? game.prize : s === -1 ? game.fee : 0;
  credit(award);
  return award;
}
let angle = 0,
  elev = 0.72,
  dist = 12.8,
  target = [0, 0.15, 0.45],
  cameraPreset = "seat";
let picks = [],
  motion = null,
  flight = null,
  seatStart = 0,
  turnDeadline = 0,
  clockTimer = null;
const TURN_MS = 25000;
let lastTick = -1;
function stopClock() {
  clearInterval(clockTimer);
  clockTimer = null;
  turnDeadline = 0;
}
function startClock() {
  lastTick = -1;
  turnDeadline = performance.now() + TURN_MS;
  clearInterval(clockTimer);
  clockTimer = setInterval(tickClock, 100);
  tickClock();
}
function tickClock() {
  if (!game || game.ended || !turnDeadline) return;
  let ms = Math.max(0, turnDeadline - performance.now());
  $("clockName").textContent =
    game.turn === 0 ? "Your turn" : playerName(game.turn) + "’s turn";
  $("clockText").textContent = Math.ceil(ms / 1000) + "s";
  $("clockFill").style.width =
    (ms / (remote ? remote.duration : TURN_MS)) * 100 + "%";
  $("clockBox").classList.toggle("urgent", ms <= 5000);
  $("seatBeacon").classList.toggle("urgent", ms <= 5000);
  $("beaconFill").setAttribute(
    "width",
    String((30 * ms) / (remote ? remote.duration : TURN_MS)),
  );
  let sec = Math.ceil(ms / 1000);
  if (game.turn === 0 && sec <= 5 && sec > 0 && lastTick !== sec) {
    lastTick = sec;
    sound("tick");
  }
  if (ms <= 0 && !remote) {
    stopClock();
    autoMove();
  }
}
function autoMove() {
  if (!game || game.ended) return;
  clearTimeout(botTimer);
  let g = game,
    s = g.turn,
    hand = g.hands[s];
  sound("timeout");
  if (g.phase === "draw") {
    if (!g.stock.length) {
      end(-1);
      return;
    }
    hand.push(g.stock.pop());
    sound("draw");
    g.phase = "discard";
  }
  if (g.phase === "discard" && hand.length) {
    let index = randomInt(hand.length);
    g.discards[s].push(hand.splice(index, 1)[0]);
    animateDiscard(s, index);
    sound("discard");
    sel = null;
    motion = null;
    toast(
      (s === 0 ? "Your" : names[s] + "’s") +
        " time expired · automatic discard",
    );
    advanceTurn();
  }
}
function advanceTurn() {
  if (!game || game.ended) return;
  if (!game.stock.length) return end(-1);
  game.turn = (game.turn + 1) % 4;
  game.phase = "draw";
  sel = null;
  if (game.turn === 0) {
    game.round++;
    sound("turn");
    toast("Your turn · draw from stock or take the left discard");
  }
  update();
  if (game.ended) return;
  startClock();
  if (game.turn !== 0) scheduleBot();
}

function render() {
  if (mode === "lobby") {
    angle = 0.26 + Math.sin(performance.now() / 12000) * 0.1;
    dist = 29;
    elev = 0.73;
    target = [0, 0, -1];
  }
  if (seatStart && mode === "game") {
    let a = Math.min(1, (performance.now() - seatStart) / 850),
      q = 1 - (1 - a) ** 3;
    dist = 15.5 - 2.6 * q;
    elev = 1.02 - 0.27 * q;
    if (a === 1) seatStart = 0;
  }
  if (mode === "game") {
    angle = clamp(angle, -0.27, 0.27);
    elev = clamp(elev, 0.58, 1.17);
    dist = clamp(dist, 10.7, 15.5);
  }
  ({ picks, motion, flight } = drawScene({
    game,
    rooms,
    mode,
    angle,
    dist,
    elev,
    focus: target,
    drawing: motion,
    throwing: flight,
  }));
  if (mode === "game") {
    let drawReady =
      game && !game.ended && game.turn === 0 && game.phase === "draw";
    placeCue("stockCue", stockTop(), drawReady && game.stock.length);
    placeCue("sideCue", discardTop(3), drawReady && game.discards[3].length);
    placeCue(
      "dropCue",
      discardTop(0),
      rackDrag?.moved && game.turn === 0 && game.phase === "discard",
    );
    for (let s = 0; s < 4; s++) {
      let tag = $("tag" + s);
      if (tag) {
        let q = proj(local(s, 0, 1.75, 5.28));
        tag.style.left = clamp(q.x, 48, C.clientWidth - 48) + "px";
        tag.style.top = clamp(q.y, 145, rackBounds().top - 22) + "px";
        tag.classList.toggle("active", !game.ended && game.turn === s);
      }
    }
    let b = $("seatBeacon"),
      active = game && !game.ended,
      seat = game?.turn ?? 0;
    b.classList.toggle("on", !!active);
    document
      .querySelector(".bottom")
      .classList.toggle("ownTurn", !!active && seat === 0);
    if (active) {
      let q =
        seat === 0
          ? {
              x: rackBounds().left + rackBounds().width / 2,
              y: rackBounds().top - 54,
            }
          : proj(local(seat, 0, 2.1, 5.28));
      let y = clamp(q.y, 132, rackBounds().top - 28);
      b.style.left = clamp(q.x, 30, C.clientWidth - 30) + "px";
      b.style.top = y + "px";
    }
  }
  requestAnimationFrame(render);
}
// Game rules. All physical tiles are unique ids 0..105.
function startRoom(i, tutorial = false) {
  if (!rooms[i] || rooms[i].bots === 4 || (game && !game.ended)) return;
  if (!tutorial && balance < rooms[i].fee) {
    toast("Not enough practice coins for this table.");
    if (mode === "game") back();
    return;
  }
  if (!tutorial) credit(-rooms[i].fee);
  unlockAudio();
  clearTimeout(botTimer);
  stopClock();
  epoch++;
  roomIndex = i;
  game = tutorial
    ? lesson()
    : {
        ...deal(),
        fee: rooms[i].fee,
        prize: prize(rooms[i].fee),
        settled: false,
      };
  $("poolText").textContent = fmt(game.fee * 4);
  sel = null;
  motion = null;
  flight = null;
  resetRack();
  game.hands[0].forEach((t, i) => (rackSlots[i < 8 ? i : 15 + i - 8] = t));
  mode = "game";
  $("lobby").style.display = "none";
  $("lobbyTop").style.display = "none";
  $("game").style.display = "block";
  $("tableName").textContent = rooms[i].name.toUpperCase();
  $("tags").innerHTML = names
    .map(
      (n, s) =>
        `<div id="tag${s}" class="tag ${s === 0 ? "you" : ""}">${n}<span>${s === 0 ? "YOU" : "BOT"}</span></div>`,
    )
    .join("");
  seatView();
  seatStart = performance.now();
  if (tutorial) {
    document.body.classList.add("lesson");
    $("tableName").textContent = "ONE MOVE TO WIN";
    rackSlots = packMelds(
      [
        game.hands[0].slice(0, 4),
        game.hands[0].slice(4, 8),
        game.hands[0].slice(8, 11),
        game.hands[0].slice(11, 14),
      ],
      [84],
    );
    update();
    sound("deal");
    return;
  }
  update();
  startClock();
  sound("deal");
  toast("Your opening hand · choose a tile to discard");
}
function seatView() {
  seatStart = 0;
  angle = 0;
  elev = 0.75;
  dist = 12.9;
  target = [0, 0.1, -0.12];
  cameraPreset = "seat";
}
function overhead() {
  seatStart = 0;
  angle = 0;
  elev = 1.15;
  dist = 15.1;
  target = [0, 0.1, -0.12];
  cameraPreset = "table";
}
export function back() {
  document.body.classList.remove("lesson");
  if (remote) {
    $("status").replaceChildren();
    $("toast").replaceChildren();
    $("dialog").replaceChildren();
    remote.close();
    remote = null;
    document.body.classList.remove("online");
    $("game").querySelector(".sub").textContent = "Practice · local bots";
    for (const slot of document.querySelectorAll(".rackSlot"))
      slot.replaceChildren();
    $("tags").replaceChildren();
    $("incomingTile").replaceChildren();
    $("incomingName").textContent = "";
  }
  if (game && !game.ended) settle(-2);
  clearTimeout(botTimer);
  stopClock();
  epoch++;
  resetRack();
  game = null;
  motion = null;
  flight = null;
  mode = "lobby";
  $("game").style.display = "none";
  $("lobby").style.display = "block";
  $("lobbyTop").style.display = "flex";
  closeModal();
  renderRooms();
}
const effective = (t) => tileKind(t, game.joker),
  winning = (hand) => isWinning(hand, game.joker);
let remote = null;
function describe(t) {
  let k = visible(t);
  return k === 52
    ? "False joker"
    : colorNames[Math.floor(k / 13)] + " " + ((k % 13) + 1);
}
let flippedOkeys = new Set(),
  lastRackTap = null;
let rackSlots = Array(30).fill(null),
  rackDrag = null,
  arrivingId = null,
  arrivalTimer = null;
for (let r = 0; r < 2; r++)
  $("rackRow" + r).innerHTML = Array.from(
    { length: 15 },
    (_, i) => `<div class="rackSlot" data-slot="${r * 15 + i}"></div>`,
  ).join("");
function slotEl(i) {
  return document.querySelector(`[data-slot="${i}"]`);
}
function tileMarkup(t) {
  let k = visible(t);
  return `<span class="tileNum">${k === 52 ? "✦" : (k % 13) + 1}</span><span class="suit">${k === 52 ? "" : ["◆", "●", "♣", "▲"][Math.floor(k / 13)]}</span>`;
}
function styleTile(el, t) {
  let k = visible(t);
  el.style.color = k === 52 ? "#24523d" : tileCols[Math.floor(k / 13)];
  el.innerHTML = tileMarkup(t);
}
function styleRackTile(el, t) {
  styleTile(el, t);
  if (effective(t) === -1 && flippedOkeys.has(t)) {
    el.classList.add("turned");
    el.innerHTML = '<span class="tileNum" aria-hidden="true">◇</span>';
  }
}
function syncRack(preferred = null) {
  if (!game) return;
  let h = game.hands[0];
  for (let t of flippedOkeys) if (!h.includes(t)) flippedOkeys.delete(t);
  rackSlots = rackSlots.map((t) => (h.includes(t) ? t : null));
  for (let t of h)
    if (!rackSlots.includes(t)) {
      let i =
        preferred !== null && rackSlots[preferred] === null
          ? preferred
          : rackSlots.indexOf(null);
      if (i >= 0) rackSlots[i] = t;
      preferred = null;
    }
}
function renderRack() {
  if (!game) return;
  syncRack();
  $("rackCount").textContent = game.hands[0].length + " tiles · 30 slots";
  for (let i = 0; i < 30; i++) {
    let el = slotEl(i),
      t = rackSlots[i];
    el.classList.remove("over");
    el.replaceChildren();
    if (t === null) continue;
    let b = document.createElement("div");
    b.className =
      "rackTile" +
      (game.hands[0][sel] === t ? " selected" : "") +
      (effective(t) === -1 ? " joker" : "") +
      (arrivingId === t ? " arriving" : "") +
      (rackDrag?.tile === t ? " dragging" : "");
    b.dataset.tile = t;
    b.setAttribute(
      "aria-label",
      effective(t) === -1
        ? flippedOkeys.has(t)
          ? "Okey wildcard, face down"
          : "Okey wildcard, " + describe(t)
        : describe(t),
    );
    if (effective(t) === -1)
      b.title = "Double-click to turn the Okey wildcard over";
    styleRackTile(b, t);
    el.append(b);
  }
}
function moveRack(from, to) {
  if (from === to || from < 0 || to < 0 || rackSlots[from] === null) return;
  let t = rackSlots[from];
  [rackSlots[from], rackSlots[to]] = [rackSlots[to], rackSlots[from]];
  sel = game.hands[0].indexOf(t);
  sound("reorder");
  update();
}
function screenSlot(x, y) {
  let el = document.elementFromPoint(x, y)?.closest("[data-slot]");
  return el ? Number(el.dataset.slot) : -1;
}
function rackBounds() {
  return $("rackShell").getBoundingClientRect();
}
function onTable(x, y) {
  if (mode !== "game" || y >= rackBounds().top) return false;
  let poly = Array.from({ length: 48 }, (_, i) =>
    proj([
      4.95 * Math.cos((i * Math.PI) / 24),
      0.12,
      4.95 * Math.sin((i * Math.PI) / 24),
    ]),
  );
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    let a = poly[i],
      b = poly[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}
function stockTop(count = game?.stock.length || 0) {
  let i = Math.max(0, count - 1),
    p = Math.floor(i / 5),
    level = i % 5;
  return [
    ((p % 5) - 2) * 0.51,
    0.18 + level * 0.14,
    (Math.floor(p / 5) - 0.5) * 0.74,
  ];
}

function discardTop(s, count = game?.discards[s].length || 0) {
  return local(
    s,
    ...discardPosition(Math.max(0, count - 1), Math.max(1, count)),
  );
}
function placeCue(id, p, active) {
  let e = $(id);
  e.classList.toggle("on", !!active);
  if (active) {
    let q = proj(p);
    e.style.left = q.x + "px";
    e.style.top = q.y + "px";
  }
}
function animateRackTile(t, from, to, arrival = false, closed = false) {
  if (
    !from ||
    !to ||
    !Element.prototype.animate ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  )
    return;
  let g = document.createElement("div");
  g.className = "dragTile";
  styleTile(g, t);
  g.style.left = from.x + "px";
  g.style.top = from.y + "px";
  g.style.width = "46px";
  g.style.height = "57px";
  document.body.append(g);
  if (closed) {
    g.classList.add("closed");
    g.textContent = "◇";
    setTimeout(() => {
      g.classList.remove("closed");
      styleTile(g, t);
    }, 190);
  }
  if (arrival) {
    arrivingId = t;
    clearTimeout(arrivalTimer);
    renderRack();
  }
  let animEpoch = epoch;
  let anim = g.animate(
    [
      {
        transform: "translate(-50%,-50%) scale(.60) rotateY(70deg)",
        opacity: 0.85,
      },
      {
        transform: `translate(calc(-50% + ${(to.x - from.x) * 0.48}px),calc(-50% + ${(to.y - from.y) * 0.42 - 55}px)) scale(1.12) rotateY(0deg)`,
        opacity: 1,
        offset: 0.5,
      },
      {
        transform: `translate(calc(-50% + ${to.x - from.x}px),calc(-50% + ${to.y - from.y}px)) scale(.95)`,
        opacity: 1,
      },
    ],
    { duration: 480, easing: "cubic-bezier(.22,.7,.25,1)" },
  );
  anim.onfinish = () => {
    g.remove();
    if (animEpoch === epoch && arrival && arrivingId === t) {
      arrivingId = null;
      renderRack();
    }
  };
  if (arrival)
    arrivalTimer = setTimeout(() => {
      if (arrivingId === t) {
        arrivingId = null;
        renderRack();
      }
    }, 550);
}
function resetRack() {
  flippedOkeys.clear();
  lastRackTap = null;
  rackSlots = Array(30).fill(null);
  rackDrag?.ghost?.remove();
  rackDrag = null;
  arrivingId = null;
  clearTimeout(arrivalTimer);
  $("rackShell").classList.remove("dragActive");
}
function layoutSorted(pairs = false) {
  let a = game.hands[0].slice().sort((a, b) => {
    let x = effective(a),
      y = effective(b);
    if (pairs) return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a - b;
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a - b;
  });
  let groups = [];
  for (let t of a) {
    let k = effective(t),
      last = groups.at(-1),
      prev = last ? effective(last.at(-1)) : null;
    let join =
      last &&
      (pairs
        ? k === prev && last.length < 2
        : k >= 0 &&
          prev >= 0 &&
          Math.floor(k / 13) === Math.floor(prev / 13) &&
          k === prev + 1);
    if (join) last.push(t);
    else groups.push([t]);
  }
  rackSlots = Array(30).fill(null);
  let i = 0;
  for (let g of groups) {
    if ((i % 15) + g.length > 15) i = Math.ceil(i / 15) * 15;
    for (let t of g) {
      if (i < 30) rackSlots[i++] = t;
    }
    if (i % 15) i++;
  }
  syncRack();
}
function packMelds(groups, leftovers) {
  const slots = Array(30).fill(null),
    ends = [0, 0];
  for (const g of groups) {
    let r = ends[0] + (ends[0] ? 1 : 0) + g.length <= 15 ? 0 : 1;
    let start = ends[r] + (ends[r] ? 1 : 0);
    if (start + g.length > 15) throw Error("Rack overflow");
    g.forEach((t, i) => (slots[r * 15 + start + i] = t));
    ends[r] = start + g.length;
  }
  for (const t of leftovers) {
    let r = ends[1] < 15 ? 1 : 0;
    if (
      ends[r] &&
      slots[r * 15 + ends[r] - 1] !== null &&
      ends[r] + 1 < 15 &&
      groups.some((g) => g.includes(slots[r * 15 + ends[r] - 1]))
    )
      ends[r]++;
    if (ends[r] >= 15) r = 1 - r;
    slots[r * 15 + ends[r]++] = t;
  }
  return slots;
}
function autoMeld() {
  if (!game || game.ended || rackDrag) return;
  const hand = game.hands[0];
  if (hand.length === 15) {
    const plan = planDiscard(hand, game.joker);
    if (plan.action === "win") {
      const groups = partition(
        hand.filter((t) => t !== plan.tile),
        game.joker,
      );
      rackSlots = packMelds(groups, [plan.tile]);
      sel = hand.indexOf(plan.tile);
      sound("reorder");
      update();
      toast("Ready to declare · " + describe(plan.tile) + " selected");
      return;
    }
  }
  let result = bestMelds(hand, effective);
  if (!result.groups.length) {
    toast("No complete melds yet · keep drawing");
    return;
  }
  rackSlots = packMelds(
    result.groups,
    result.leftovers.sort(
      (a, b) =>
        (effective(a) < 0 ? 99 : effective(a)) -
          (effective(b) < 0 ? 99 : effective(b)) || a - b,
    ),
  );
  sel = null;
  sound("reorder");
  update();
  toast(
    `${result.groups.length} meld${result.groups.length === 1 ? "" : "s"} · ${result.count} tiles grouped · ${result.leftovers.length} loose`,
  );
}

const rack = $("rackShell");
rack.addEventListener("pointerdown", (e) => {
  if (!game || game.ended || e.button !== 0) return;
  let slot = e.target.closest("[data-slot]");
  if (!slot) return;
  let i = Number(slot.dataset.slot),
    t = rackSlots[i];
  if (t === null) return;
  e.preventDefault();
  rack.setPointerCapture(e.pointerId);
  rackDrag = {
    tile: t,
    from: i,
    x: e.clientX,
    y: e.clientY,
    moved: false,
    ghost: null,
  };
});
rack.addEventListener("pointermove", (e) => {
  let d = rackDrag;
  if (!d) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
    d.moved = true;
    d.ghost = document.createElement("div");
    d.ghost.className = "dragTile";
    styleRackTile(d.ghost, d.tile);
    lastRackTap = null;
    let b = slotEl(d.from).getBoundingClientRect();
    d.ghost.style.width = b.width + "px";
    d.ghost.style.height = b.height + "px";
    document.body.append(d.ghost);
    rack.classList.add("dragActive");
    renderRack();
  }
  if (!d.moved) return;
  d.ghost.style.left = e.clientX + "px";
  d.ghost.style.top = e.clientY + "px";
  document
    .querySelectorAll(".rackSlot.over")
    .forEach((x) => x.classList.remove("over"));
  let to = screenSlot(e.clientX, e.clientY);
  if (to >= 0) slotEl(to).classList.add("over");
});
function finishRackDrag(e, cancel = false) {
  let d = rackDrag;
  if (!d) return;
  d.ghost?.remove();
  rackDrag = null;
  rack.classList.remove("dragActive");
  if (!game || game.ended) return;
  if (cancel) {
    lastRackTap = null;
    renderRack();
    return;
  }
  let to = screenSlot(e.clientX, e.clientY);
  if (d.moved && to >= 0) {
    if (d.from === to) renderRack();
    else moveRack(d.from, to);
    return;
  }
  if (d.moved && onTable(e.clientX, e.clientY)) {
    if (game.turn === 0 && game.phase === "discard") {
      sel = game.hands[0].indexOf(d.tile);
      discardPlayer(false, { x: e.clientX, y: e.clientY });
    } else toast("Draw a tile on your turn before discarding.");
    renderRack();
    return;
  }
  if (!d.moved) {
    let now = performance.now(),
      isDouble =
        lastRackTap &&
        lastRackTap.tile === d.tile &&
        now - lastRackTap.at <= 430 &&
        Math.hypot(e.clientX - lastRackTap.x, e.clientY - lastRackTap.y) < 18;
    if (
      isDouble &&
      effective(d.tile) === -1 &&
      game.hands[0].includes(d.tile)
    ) {
      lastRackTap = null;
      if (flippedOkeys.has(d.tile)) flippedOkeys.delete(d.tile);
      else flippedOkeys.add(d.tile);
      sel = null;
      sound("reorder");
      update();
      slotEl(rackSlots.indexOf(d.tile))?.firstElementChild?.classList.add(
        "turning",
      );
      toast(
        flippedOkeys.has(d.tile)
          ? "Okey · wild tile turned over"
          : "Okey · face up",
      );
      return;
    }
    lastRackTap = { tile: d.tile, at: now, x: e.clientX, y: e.clientY };
    sel =
      sel === game.hands[0].indexOf(d.tile)
        ? null
        : game.hands[0].indexOf(d.tile);
  } else lastRackTap = null;
  update();
}
rack.addEventListener("pointerup", (e) => finishRackDrag(e));
rack.addEventListener("pointercancel", (e) => finishRackDrag(e, true));
function sortHand(pairs = false) {
  if (!game || game.ended) return;
  motion = null;
  layoutSorted(pairs === true);
  sound("reorder");
  update();
}
function previous(s) {
  return (s + 3) % 4;
}
function animateDraw(s, side, from) {
  motion = {
    seat: s,
    id: game.hands[s].length - 1,
    start: performance.now(),
    from:
      from ||
      (side
        ? discardTop(previous(s), game.discards[previous(s)].length + 1)
        : stockTop(game.stock.length + 1)),
  };
}
function animateDiscard(s, i) {
  flight = {
    seat: s,
    index: game.discards[s].length - 1,
    start: performance.now(),
    from: local(
      s,
      ((i % 8) - 3.5) * 0.475,
      i < 8 ? 0.92 : 0.49,
      i < 8 ? 3.35 : 3.8,
    ),
  };
}
function drawTile(side = false, preferred = null) {
  if (!game || game.ended || game.turn !== 0 || game.phase !== "draw") return;
  let pile = side ? game.discards[3] : game.stock;
  if (!pile.length) {
    toast(side ? "No tile on the left." : "Stock is empty.");
    if (!side) end(-1);
    return;
  }
  if (remote) return remote.play(side ? "left" : "stock");
  let source = proj(side ? discardTop(3) : stockTop()),
    t = pile.pop();
  game.hands[0].push(t);
  game.phase = "discard";
  sel = game.hands[0].length - 1;
  syncRack(preferred);
  sound("draw");
  update();
  let b = slotEl(rackSlots.indexOf(t)).getBoundingClientRect();
  animateRackTile(
    t,
    source,
    { x: b.x + b.width / 2, y: b.y + b.height / 2 },
    true,
    !side,
  );
  toast("Drew " + describe(t));
}
function discardPlayer(declare = false, from = null) {
  motion = null;
  if (!game || game.ended || game.turn !== 0 || game.phase !== "discard")
    return;
  if (sel === null || sel >= game.hands[0].length || sel < 0) {
    toast("Select one tile from your rack.");
    return;
  }
  let hand = game.hands[0],
    remain = hand.filter((_, i) => i !== sel);
  if (declare && !winning(remain)) {
    toast("Not a valid winning hand. Keep arranging your tiles.");
    return;
  }
  if (remote) return remote.play(declare ? "win" : "discard", hand[sel]);
  if (game.lesson) {
    if (!declare) return toast("To finish, use Declare Okey instead.");
    hand.splice(sel, 1);
    sel = null;
    game.ended = true;
    update();
    celebrate();
    sound("win");
    showModal(
      "Okey! Four complete melds.",
      "You kept three runs and a set of four sevens. Black 12–13–1 is legal because 1 can finish a run. In a regular hand, draw from the stock or take the last discard on your left.",
      [
        {
          label: "Play a full hand",
          fn: () => {
            back();
            startRoom(2);
          },
        },
        { label: "Back to salon", fn: back },
      ],
    );
    showMelds(hand);
    return;
  }
  let index = sel,
    t = hand[index],
    b = slotEl(rackSlots.indexOf(t)).getBoundingClientRect();
  from = from || { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  hand.splice(index, 1);
  sel = null;
  game.discards[0].push(t);
  let dest = proj(discardTop(0));
  animateRackTile(t, from, dest);
  sound("discard");
  if (declare) {
    end(0);
    return;
  }
  advanceTurn();
}
function scheduleBot() {
  let e = epoch;
  clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    if (
      e !== epoch ||
      !game ||
      game.ended ||
      game.turn === 0 ||
      game.phase !== "draw"
    )
      return;
    let s = game.turn,
      hand = game.hands[s],
      p = game.discards[previous(s)],
      side = p[p.length - 1];
    let fromSide = false;
    const takeSide = chooseDraw(hand, game.joker, side, randomInt) === "left";
    let source;
    if (takeSide) {
      source = discardTop(previous(s));
      hand.push(p.pop());
      fromSide = true;
    } else if (game.stock.length) {
      source = stockTop();
      hand.push(game.stock.pop());
    } else {
      end(-1);
      return;
    }
    animateDraw(s, fromSide, source);
    game.phase = "discard";
    sound("draw");
    update();
    botTimer = setTimeout(() => {
      if (
        e !== epoch ||
        !game ||
        game.ended ||
        game.turn !== s ||
        game.phase !== "discard"
      )
        return;
      const { tile, action } = planDiscard(hand, game.joker);
      const index = hand.indexOf(tile);
      game.discards[s].push(hand.splice(index, 1)[0]);
      animateDiscard(s, index);
      sound("discard");
      if (action === "win") end(s);
      else advanceTurn();
    }, 1000);
  }, 900);
}
function celebrate() {
  let el = document.createElement("div");
  el.className = "resultBurst";
  for (let i = 0; i < 32; i++) {
    let n = document.createElement("i"),
      a = i * 2.39996,
      r = 85 + (i % 7) * 31;
    n.style.setProperty("--dx", Math.cos(a) * r + "px");
    n.style.setProperty("--dy", Math.sin(a) * r + 130 + "px");
    n.style.setProperty("--rot", i * 73 + "deg");
    n.style.animationDelay = (i % 6) * 0.025 + "s";
    el.append(n);
  }
  document.body.append(el);
  setTimeout(() => el.remove(), 1900);
}
function end(s) {
  if (!game || game.ended) return;
  let award = settle(s);
  game.ended = true;
  game.phase = "ended";
  clearTimeout(botTimer);
  stopClock();
  $("clockText").textContent = "—";
  $("clockFill").style.width = "0%";
  sound(s === 0 ? "win" : "lose");
  update();
  $("seatBeacon").classList.remove("on");
  if (s === 0) celebrate();
  showModal(
    s === 0
      ? "Okey! You won."
      : s < 0
        ? "The table is drawn."
        : names[s] + " wins.",
    (s === 0
      ? '<div class="resultCoins">+ ' + fmt(award) + " coins</div>"
      : s === -1
        ? '<div class="resultCoins">' + fmt(award) + " coins refunded</div>"
        : '<div class="resultCoins">' +
          names[s] +
          " receives " +
          fmt(game.prize) +
          " coins</div>") +
      "Balance: " +
      fmt(balance) +
      " practice coins.<br><br>" +
      (s < 0
        ? "The stock is exhausted. Start a fresh hand."
        : "Winning hand verified locally. No cryptographic verification in this build."),
    [
      {
        label: "Play again",
        fn: () => {
          closeModal();
          startRoom(roomIndex);
        },
      },
      { label: "Return to salon", fn: back },
    ],
  );
  if (s >= 0) showMelds(game.hands[s]);
  $("dialog").classList.toggle("winDialog", s === 0);
}
function update() {
  if (!game) return;
  renderRack();
  updateIncoming();
  let g = game,
    own = g.turn === 0 && !g.ended,
    draw = own && g.phase === "draw",
    disc = own && g.phase === "discard";
  $("stockCount").textContent = g.stock.length;
  $("jokerText").textContent = (g.joker % 13) + 1;
  $("jokerText").style.color =
    Math.floor(g.joker / 13) === 2
      ? "#efe7d5"
      : tileCols[Math.floor(g.joker / 13)];
  $("jokerText").title = colorNames[Math.floor(g.joker / 13)];
  $("jokerText").dataset.color = colorNames[Math.floor(g.joker / 13)];
  $("roundCount").textContent = String(g.round).padStart(2, "0");
  $("draw").disabled = !draw || !g.stock.length;
  $("take").disabled = !draw || !g.discards[3].length;
  $("discard").disabled = !disc || sel === null;
  $("declare").disabled = !disc || sel === null;
  $("meld").disabled = g.ended;
  $("sort").disabled = g.ended;
  $("pairs").disabled = g.ended;
  $("status").innerHTML = g.ended
    ? "Hand finished"
    : own
      ? draw
        ? '<span class="turnMine">● Your turn — draw a tile</span>'
        : '<span class="turnMine">● Your turn — discard a tile</span>'
      : '<span style="color:#ddc49a">' +
        playerName(g.turn) +
        " is playing</span>";
  let detail = g.ended
    ? ""
    : own
      ? sel === null
        ? draw
          ? "Click or drag a glowing pile to your rack"
          : "Drag any tile onto the table to discard"
        : describe(g.hands[0][sel]) + " selected"
      : "Arrange your hand while you wait";
  $("status").innerHTML += "<small>" + detail + "</small>";
  if (g.lesson) {
    $("status").textContent =
      sel === null
        ? "Three runs and four sevens. Select the loose yellow 4 ▲."
        : g.hands[0][sel] === 84
          ? "Now choose Declare Okey to discard the 4 and win."
          : "Keep the runs and the four sevens. Try the yellow 4 ▲.";
    $("discard").disabled = true;
  }
  if (
    !remote &&
    !g.ended &&
    g.phase === "draw" &&
    !g.stock.length &&
    !g.discards[previous(g.turn)].length
  )
    end(-1);
}
function updateIncoming() {
  let b = $("incoming"),
    t = game.discards[3].at(-1),
    ready = game.turn === 0 && game.phase === "draw" && !game.ended;
  b.hidden = t === undefined || game.ended;
  b.disabled = !ready || t === undefined;
  b.classList.toggle("ready", ready && t !== undefined);
  if (t !== undefined) {
    styleTile($("incomingTile"), t);
    $("incomingName").textContent = describe(t);
    $("incomingHint").textContent = ready
      ? "Click to take"
      : "Last available tile";
  }
}
$("incoming").onclick = () => drawTile(true);
export function toast(msg) {
  $("toast").textContent = msg;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 1750);
}
function showModal(title, text, actions) {
  $("dialog").classList.remove("winDialog");
  $("dialog").innerHTML =
    '<div class="small">106 · The Tile Club</div><h2>' +
    title +
    "</h2><p>" +
    text +
    '</p><div id="modalActions" style="display:flex;gap:8px;flex-wrap:wrap"></div>';
  $("modal").classList.add("open");
  for (let a of actions) {
    let b = document.createElement("button");
    b.textContent = a.label;
    b.onclick = a.fn;
    $("modalActions").append(b);
  }
}
function showMelds(hand) {
  const sets = partition(hand, game.joker);
  if (!sets) return;
  const rack = document.createElement("div");
  rack.className = "winningRack";
  for (const group of sets) {
    const row = document.createElement("div");
    row.className = "winningGroup";
    for (const tile of group) {
      const el = document.createElement("span");
      el.className = "resultTile";
      styleTile(el, tile);
      const wild = effective(tile) === -1;
      if (wild) el.classList.add("wild");
      el.title = describe(tile) + (wild ? " · wildcard" : "");
      el.setAttribute("aria-label", el.title);
      row.append(el);
    }
    rack.append(row);
  }
  $("modalActions").before(rack);
}

export function showAccess(rows, account, block, latencies = []) {
  if (game?.ended || $("modal").classList.contains("open")) return;
  showModal("Rack visibility", "", [
    { label: "Back to table", fn: closeModal },
  ]);
  $("dialog").querySelector("p").textContent =
    account.slice(0, 6) + "…" + account.slice(-4) + " · Sepolia block " + block;
  const panel = document.createElement("div");
  panel.className = "accessPanel";
  rows.forEach((row, seat) => {
    const line = document.createElement("div");
    line.className = "accessRow";
    const name = document.createElement("span");
    name.textContent = seat === remote?.seat ? "You" : "Seat " + (seat + 1);
    line.append(name);
    row.forEach((access, i) => {
      const cell = document.createElement("span");
      cell.className = "accessCell " + access;
      cell.textContent = {
        allowed: "✓",
        public: "◉",
        restricted: "×",
        empty: "·",
      }[access];
      cell.title = "Slot " + (i + 1) + " · " + access;
      cell.setAttribute("aria-label", cell.title);
      line.append(cell);
    });
    panel.append(line);
  });
  const note = document.createElement("p");
  note.textContent =
    "✓ Allowed   ◉ Public   × Restricted   · Empty. These are on-chain permissions. Previously discarded tiles stay public.";
  panel.append(note);
  // Measured on this device during this session. The sample count travels
  // with each number because a few turns is a small sample.
  const names = {
    walletSignature: "Wallet signature",
    userDecrypt: "Your rack decrypted",
    publicDecrypt: "Public decryption",
    receipt: "Transaction receipt",
  };
  for (const { metric, samples, medianMs, slowestMs } of latencies) {
    const line = document.createElement("div");
    line.className = "accessTiming";
    const label = document.createElement("span");
    label.textContent = names[metric] ?? metric;
    const value = document.createElement("span");
    value.textContent =
      (medianMs / 1000).toFixed(1) +
      "s median · " +
      (slowestMs / 1000).toFixed(1) +
      "s slowest · " +
      samples +
      (samples === 1 ? " sample" : " samples");
    line.append(label, value);
    panel.append(line);
  }
  $("modalActions").before(panel);
}
function closeModal() {
  $("modal").classList.remove("open");
}
function rules() {
  showModal(
    "How to play",
    "<b>Goal:</b> arrange 14 tiles into valid groups or runs, then discard your 15th tile with Declare Okey.<br><br>• Draw a closed tile or the last discard of the player to your left.<br>• Runs: at least three consecutive numbers of one color. 12–13–1 is allowed; 13–1–2 is not.<br>• Groups: three or four equal numbers, all different colors.<br>• Seven identical pairs also win.<br>• The next number after the open indicator, in its color, is the real wild Okey. A false joker represents that number normally.<br><br>Double-click a real Okey tile on your rack to turn it face-down as a wildcard marker; double-click again to restore its number. False jokers cannot be turned this way. Use Auto meld to find the largest possible set of non-overlapping legal runs and groups (including wild Okey tiles). Loose tiles stay on the rack. Drag tiles between the 30 rack slots, leaving gaps between sets. Click or drag a stock tile or left discard to your rack. Drag your unwanted tile onto the table to discard. Drag empty space to look around from your seat and scroll to zoom. Practice only — Each player has 25 seconds for the entire turn. On timeout a closed tile is drawn if needed, then a random tile is discarded. Each seat contributes the table entry in practice coins. The winner receives 90% of the total, and the club retains 10%. Draws refund entry; leaving forfeits entry. Coins have no real value. Practice uses local bots. Friend tables use a server that can read hands. Sepolia requires a wallet and verified transactions.",
    [{ label: "Continue", fn: closeModal }],
  );
}
function lobbySVG(bots) {
  let positions = [
      [110, 22],
      [193, 75],
      [110, 128],
      [27, 75],
    ],
    shirts = ["#516d63", "#627d9b", "#936050", "#8b9161"],
    skins = ["#d1a17a", "#edc4a1", "#b78361", "#dfb18c"];
  return `<svg viewBox="0 0 220 150" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="felt${bots}"><stop stop-color="#38624c"/><stop offset="1" stop-color="#183b2c"/></radialGradient></defs><ellipse cx="110" cy="81" rx="82" ry="60" fill="#08150f" opacity=".7"/>${positions.map((p, i) => `<g transform="translate(${p[0]} ${p[1]}) rotate(${i * 90})"><rect x="-24" y="-18" width="48" height="34" rx="7" fill="#273c30" stroke="#ad9767"/><rect x="-20" y="-15" width="40" height="8" rx="3" fill="#69573c"/>${i < bots ? `<ellipse cy="1" rx="20" ry="13" fill="${shirts[i]}" stroke="#13231e"/><path d="M-13 4L-16 14M13 4L16 14" stroke="${shirts[i]}" stroke-width="8" stroke-linecap="round"/><circle cy="-4" r="10" fill="${skins[i]}" stroke="#291f18" stroke-width=".7"/><path d="M-10 -5Q-8 -18 3 -14Q13 -13 10 -4Q3 -10 -10 -5" fill="#30271e"/><circle cx="-16" cy="15" r="4" fill="${skins[i]}"/><circle cx="16" cy="15" r="4" fill="${skins[i]}"/>` : `<path d="M-5 3h10M0 -2v10" stroke="#9baf99" stroke-width="1.5"/>`}</g>`).join("")}<rect x="48" y="37" width="124" height="76" rx="28" fill="#67472c" stroke="#ac8953" stroke-width="2"/><rect x="53" y="42" width="114" height="66" rx="23" fill="url(#felt${bots})" stroke="#9b8251"/>${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${87 + i * 8}" y="70" width="6" height="11" rx="1" fill="#dacbad"/>`).join("")}<path d="M69 51h24m34 0h24M69 99h24m34 0h24M61 66v18M159 66v18" stroke="#b79b68" stroke-width="3" stroke-linecap="round"/></svg>`;
}
function renderRooms() {
  saveBalance();
  $("rooms").innerHTML = rooms
    .map(
      (r, i) =>
        `<article class="room ${r.bots === 4 ? "full" : ""}"><div class="meta"><span class="small">TABLE 0${i + 1}</span><span class="pill ${r.bots === 4 ? "fullLabel" : ""}">${r.bots}/4 seated</span></div>${lobbySVG(r.bots)}<h2>${r.name}</h2><div class="small">${r.desc} · ${4 - r.bots} open</div><div class="roomEconomy"><div class="small">Entry <b>◈ ${fmt(r.fee)}</b></div><div class="small">Winner receives <b>◈ ${fmt(prize(r.fee))}</b></div></div><button class="primary" data-room="${i}" ${r.bots === 4 || balance < r.fee ? "disabled" : ""}>${r.bots === 4 ? "Table full" : balance < r.fee ? "Not enough coins" : "Take a seat · " + fmt(r.fee)}</button></article>`,
    )
    .join("");
  document
    .querySelectorAll("[data-room]")
    .forEach((b) => (b.onclick = () => startRoom(Number(b.dataset.room))));
}
renderRooms();
$("soundToggle").textContent = soundOn ? "Sound on" : "Sound off";
$("soundToggle").onclick = () => {
  toggleSound();
  try {
    localStorage.setItem("106.sound", soundOn ? "on" : "off");
  } catch {}
  $("soundToggle").textContent = soundOn ? "Sound on" : "Sound off";
  if (soundOn) {
    unlockAudio();
    sound("turn");
  }
};
$("rulesLobby").onclick = rules;
$("rulesGame").onclick = rules;
$("leave").onclick = () => {
  if (remote || game?.lesson) return back();
  if (game && !game.ended)
    showModal(
      "Leave this table?",
      "Your " +
        fmt(game.fee) +
        " practice coin entry will not be refunded. This practice hand will end.",
      [
        { label: "Stay", fn: closeModal },
        { label: "Leave table", fn: back },
      ],
    );
  else back();
};
$("resetCam").onclick = seatView;
$("overCam").onclick = overhead;
$("meld").onclick = autoMeld;
$("sort").onclick = () => sortHand(false);
$("pairs").onclick = () => sortHand(true);
$("draw").onclick = () => drawTile(false);
$("take").onclick = () => drawTile(true);
$("discard").onclick = () => discardPlayer(false);
$("declare").onclick = () => discardPlayer(true);
function pick(x, y) {
  return picks
    .filter((p) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1)
    .sort((a, b) => a.z - b.z)[0];
}
let pointer = null;
C.addEventListener("pointerdown", (e) => {
  if (mode !== "game") return;
  seatStart = 0;
  pointer = {
    x: e.clientX,
    y: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    p: pick(e.clientX, e.clientY),
    moved: false,
  };
  C.setPointerCapture(e.pointerId);
});
C.addEventListener("pointermove", (e) => {
  if (!pointer) return;
  let dx = e.clientX - pointer.lastX,
    dy = e.clientY - pointer.lastY;
  if (Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 6)
    pointer.moved = true;
  if (
    pointer.moved &&
    game?.turn === 0 &&
    game.phase === "draw" &&
    (pointer.p?.kind === "stock" ||
      (pointer.p?.kind === "discardPile" && pointer.p.id === 3))
  ) {
    if (!pointer.ghost) {
      let g = document.createElement("div");
      g.className = "dragTile";
      if (pointer.p.kind === "stock") {
        g.classList.add("closed");
        g.textContent = "◇";
      } else styleTile(g, game.discards[3].at(-1));
      document.body.append(g);
      pointer.ghost = g;
    }
    pointer.ghost.style.left = e.clientX + "px";
    pointer.ghost.style.top = e.clientY + "px";
  }
  if (
    pointer.moved &&
    !["hand", "stock", "discardPile"].includes(pointer.p?.kind)
  ) {
    angle = clamp(angle - dx * 0.004, -0.27, 0.27);
    elev = clamp(elev + dy * 0.004, 0.58, 1.17);
  }
  pointer.lastX = e.clientX;
  pointer.lastY = e.clientY;
});
C.addEventListener("pointerup", (e) => {
  if (!pointer || !game) {
    pointer = null;
    return;
  }
  pointer.ghost?.remove();
  let p = pointer.p,
    q = pick(e.clientX, e.clientY);
  if (p?.kind === "hand") {
    if (pointer.moved && q?.kind === "hand" && p.id !== q.id) {
      let a = game.hands[0];
      let t = a.splice(p.id, 1)[0];
      a.splice(q.id, 0, t);
      sel = q.id;
      sound("reorder");
    } else if (!pointer.moved) sel = sel === p.id ? null : p.id;
    update();
  } else if (
    p?.kind === "stock" &&
    (!pointer.moved ||
      screenSlot(e.clientX, e.clientY) >= 0 ||
      e.clientY >= rackBounds().top)
  )
    drawTile(
      false,
      screenSlot(e.clientX, e.clientY) >= 0
        ? screenSlot(e.clientX, e.clientY)
        : null,
    );
  else if (
    p?.kind === "discardPile" &&
    p.id === 3 &&
    (!pointer.moved ||
      screenSlot(e.clientX, e.clientY) >= 0 ||
      e.clientY >= rackBounds().top)
  )
    drawTile(
      true,
      screenSlot(e.clientX, e.clientY) >= 0
        ? screenSlot(e.clientX, e.clientY)
        : null,
    );
  pointer = null;
});
C.addEventListener("pointercancel", () => {
  pointer?.ghost?.remove();
  pointer = null;
});
C.addEventListener(
  "wheel",
  (e) => {
    if (mode === "game") {
      e.preventDefault();
      dist = clamp(dist + e.deltaY * 0.008, 10.7, 15.5);
    }
  },
  { passive: false },
);
window.addEventListener("keydown", (e) => {
  if (mode !== "game" || $("modal").classList.contains("open")) return;
  if (e.key === "Escape") seatView();
  if (e.key === "Enter") discardPlayer(false);
  if (e.key === "s") sortHand();
  if (e.key === "m") autoMeld();
  if (e.key === "d") drawTile(false);
});
requestAnimationFrame(render);

// Project a confirmed snapshot into the local seat's frame of reference.
// Null placeholders only affect the number of backs drawn by WebGL.
export function showTable(adapter, seat, state, now) {
  if (!remote) {
    if (game) return;
    remote = adapter;
    remote.seat = seat;
    remote.humans = state.humans ?? 4;
    mode = "game";
    stopClock();
    resetRack();
    seatView();
    document.body.classList.add("online");
    $("lobby").style.display = $("lobbyTop").style.display = "none";
    $("game").style.display = "block";
    $("tableName").textContent = adapter.title;
    $("game").querySelector(".sub").textContent = adapter.subtitle;
    $("tags").innerHTML = Array.from(
      { length: 4 },
      (_, i) =>
        '<div class="tag" id="tag' +
        i +
        '">' +
        (i ? playerName(i) : "You") +
        "</div>",
    ).join("");
    sound("deal");
  }
  if (remote !== adapter || game?.revision === state.revision) return;
  const rotate = (a) => a.slice(seat).concat(a.slice(0, seat));
  const hands = rotate(state.counts).map((n) => Array(n).fill(null));
  hands[0] = state.hand;
  const turn = (state.turn - seat + 4) % 4;
  game = {
    ...state,
    settled: true,
    turn,
    hands,
    stock: Array(state.stock).fill(null),
    discards: rotate(state.discards),
  };
  sel = null;
  motion = null;
  flight = null;
  stopClock();
  update();
  if (state.ended) {
    const winner = state.winner;
    const title =
      winner == null
        ? "Draw"
        : winner === seat
          ? "You won!"
          : playerName((winner - seat + 4) % 4) + " wins";
    showModal(
      title,
      state.revealed.length ? "Winning rack · 14 tiles" : "Stock exhausted.",
      [{ label: "Return to salon", fn: back }],
    );
    if (state.revealed.length) showMelds(state.revealed);
  } else if (state.phase === "pending") {
    $("clockText").textContent = "—";
    $("status").textContent = "Waiting for verified reveal";
  } else {
    turnDeadline = performance.now() + Math.max(0, state.deadline - now);
    clockTimer = setInterval(tickClock, 200);
    tickClock();
    if (turn === 0) sound("turn");
  }
}

export function learn() {
  startRoom(2, true);
}
