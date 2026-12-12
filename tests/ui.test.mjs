import { JSDOM, VirtualConsole } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSalon } from "../services/rooms.js";
const html = readFileSync("106-Play.html", "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function open(t, api) {
  const errors = [];
  const c = new VirtualConsole();
  c.on("jsdomError", (e) => {
    errors.push(e.detail || e);
  });
  const dom = new JSDOM(html, {
    url: api ? "https://club.test/" : "file:///106-Play.html",
    runScripts: "dangerously",
    virtualConsole: c,
    beforeParse(window) {
      window.HTMLCanvasElement.prototype.getContext = function (type) {
        if (type === "webgl") return null;
        return new Proxy(
          { createLinearGradient: () => ({ addColorStop() {} }) },
          { get: (o, k) => o[k] || (() => {}) },
        );
      };
      window.requestAnimationFrame = (f) => {
        window.frame = f;
      };
      window.fetch = async (url, init) =>
        Response.json(api(JSON.parse(init.body)));
      window.document.elementFromPoint = () => null;
      window.AbortSignal = AbortSignal;
    },
  });
  t.after(() => {
    dom.window.document.querySelector("#leave")?.click();
    dom.window.close();
    assert.deepEqual(errors, []);
  });
  return dom.window;
}
test("offline app starts, deals, runs the software renderer, arranges and discards", async (t) => {
  const w = open(t);
  const el = (s) => w.document.querySelector(s);
  assert.ok(el("[data-room]"));
  w.frame(0);
  el("[data-room]").click();
  assert.equal(w.document.querySelectorAll(".rackTile").length, 15);
  w.frame(1);
  el("#meld").click();
  const tile = el(".rackTile");
  el("#rackShell").setPointerCapture = () => {};
  for (const event of ["pointerdown", "pointerup"])
    (event === "pointerdown" ? tile : el("#rackShell")).dispatchEvent(
      new w.MouseEvent(event, { bubbles: true }),
    );
  el("#discard").click();
  assert.equal(w.document.querySelectorAll(".rackTile").length, 14);
  await wait(60);
  assert.equal(w.document.querySelectorAll("nav button").length, 4);
});
test("four separate DOM clients see only their own rack and the public discard", async (t) => {
  const api = createSalon(),
    clients = Array.from({ length: 4 }, () => open(t, api));
  const query = (i, s) => clients[i].document.querySelector(s);
  await wait(80);
  for (const w of clients)
    w.document.querySelector("nav button:nth-child(2)").click();
  await wait(40);
  query(0, ".controls button").click();
  await wait(40);
  const code = query(0, ".progress").textContent.match(/[A-F0-9]{10}/)[0];
  for (let i = 1; i < 4; i++) {
    const input = query(i, "input"),
      w = clients[i];
    Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set.call(input, code);
    input.dispatchEvent(new w.Event("input", { bubbles: true }));
    await wait(20);
    query(i, ".controls button:last-child").click();
  }
  await wait(1250);
  const ids = clients.map((w) =>
    [...w.document.querySelectorAll(".rackTile")].map((t) => t.dataset.tile),
  );
  assert.deepEqual(
    ids.map((h) => h.length),
    [15, 14, 14, 14],
  );
  assert.equal(new Set(ids.flat()).size, 57);
  const tile = query(0, ".rackTile");
  query(0, "#rackShell").setPointerCapture = () => {};
  for (const event of ["pointerdown", "pointerup"])
    (event === "pointerdown" ? tile : query(0, "#rackShell")).dispatchEvent(
      new clients[0].MouseEvent(event, { bubbles: true }),
    );
  query(0, "#discard").click();
  await wait(1200);
  assert.equal(query(1, "#take").disabled, false);
  query(1, "#take").click();
  await wait(50);
  assert.ok(query(1, '[data-tile="' + ids[0][0] + '"]'));
});
test("guided win uses the real validator and leaves practice balance untouched", async (t) => {
  const w = open(t),
    el = (s) => w.document.querySelector(s);
  await wait(75);
  const balance = el("#lobbyBalance").textContent;
  el("#learn").click();
  el("#rackShell").setPointerCapture = () => {};
  el('[data-tile="84"]').dispatchEvent(
    new w.MouseEvent("pointerdown", { bubbles: true }),
  );
  el("#rackShell").dispatchEvent(
    new w.MouseEvent("pointerup", { bubbles: true }),
  );
  el("#declare").click();
  assert.match(el("#dialog").textContent, /Four complete melds/);
  assert.equal(w.document.querySelectorAll(".winningGroup").length, 4);
  assert.equal(w.document.querySelectorAll(".resultTile").length, 14);
  el("#modalActions button:last-child").click();
  assert.equal(el("#lobbyBalance").textContent, balance);
});

test("host fills bot seats and returns to the same rack after leaving", async (t) => {
  const w = open(t, createSalon());
  const el = (s) => w.document.querySelector(s);
  const rack = () =>
    [...w.document.querySelectorAll(".rackTile")].map((t) => t.dataset.tile);
  await wait(80);
  el("nav button:nth-child(2)").click();
  await wait(30);
  el(".controls button").click();
  await wait(40);
  el(".fillBots").click();
  await wait(40);
  const before = rack();
  assert.equal(before.length, 15);
  assert.match(el("#tag1").textContent, /Bot 2/);
  el("#leave").click();
  await wait(50);
  assert.equal(rack().length, 0);
  assert.equal(el(".controls button:last-child").textContent, "Resume seat");
  el(".controls button:last-child").click();
  await wait(50);
  assert.deepEqual(rack(), before);
});
