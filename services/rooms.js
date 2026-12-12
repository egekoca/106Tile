import { randomBytes } from "node:crypto";
import { start, expire, move, view } from "../packages/rules/match.js";

import { randomInt } from "../packages/rules/index.js";
import { chooseDraw, planDiscard } from "../packages/rules/strategy.js";

function step(table, now, pick) {
  const g = table.game;
  if (!g || g.ended) return;
  expire(g, now, pick);
  if (g.ended || g.turn < table.players.length) return;
  if (now < table.nextBot) return;
  const { hand, joker, turn, discards, phase, revision } = view(g, g.turn);
  const intent =
    phase === "draw"
      ? {
          action: chooseDraw(
            hand,
            joker,
            discards[(turn + 3) % 4].at(-1),
            pick,
          ),
        }
      : planDiscard(hand, joker);
  move(g, turn, { revision, ...intent }, now);
  table.nextBot = now + 850;
}

export function createSalon(pick = randomInt) {
  const tables = new Map();
  return function request({ code, token, op, ...intent }, now = Date.now()) {
    if (!["create", "join", "read", "move", "fill"].includes(op))
      throw Error("Unknown operation");
    for (const [id, t] of tables) if (now - t.last > 3600000) tables.delete(id);
    if (op === "create") {
      if (tables.size >= 256) throw Error("Salon full");
      do {
        code = randomBytes(5).toString("hex").toUpperCase();
      } while (tables.has(code));
      tables.set(code, { players: [], last: now });
      token = null;
    }
    const table = tables.get(code);
    if (!table) throw Error("Table unavailable");
    let seat = table.players.indexOf(token);
    if (seat === -1 && ["create", "join"].includes(op)) {
      if (token != null) throw Error("Seat unavailable");
      if (table.game) throw Error("Table full");
      token = randomBytes(32).toString("hex");
      seat = table.players.push(token) - 1;
      if (seat === 3) table.game = start(now, pick);
    }
    if (seat < 0) throw Error("Seat unavailable");
    if (op === "fill") {
      if (seat !== 0 || table.game)
        throw Error("Only the host can fill an open table");
      table.game = start(now, pick);
    }
    table.last = now;
    const game = table.game;
    step(table, now, pick);
    if (op === "move") {
      if (!game) throw Error("Waiting for players");
      move(game, seat, intent, now);
      table.nextBot = now + 850;
    }
    return {
      code,
      seat,
      token,
      players: table.players.length,
      now,
      game: game ? { ...view(game, seat), humans: table.players.length } : null,
    };
  };
}
export function middleware() {
  const salon = createSalon();
  return async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        throw Error("JSON POST required");
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2048) throw Error("Too large");
      }
      const payload = JSON.parse(raw);
      if (!payload || typeof payload !== "object" || Array.isArray(payload))
        throw Error("Invalid request");
      res.end(JSON.stringify(salon(payload)));
    } catch (error) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error:
            error instanceof SyntaxError ? "Invalid request" : error.message,
        }),
      );
    }
  };
}
