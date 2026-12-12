import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { createHandler } from "../106-Club.mjs";

function service() {
  const handler = createHandler();
  return async (
    url,
    body,
    method = body === undefined ? "GET" : "POST",
    type = "application/json",
  ) => {
    const data = typeof body === "string" ? body : JSON.stringify(body);
    const req = Object.assign(Readable.from(data ? [Buffer.from(data)] : []), {
      url,
      method,
      headers: { "content-type": type },
    });
    const headers = {};
    let status = 200,
      payload;
    await handler(req, {
      setHeader(k, v) {
        headers[k] = v;
      },
      set statusCode(code) {
        status = code;
      },
      writeHead(code, h) {
        status = code;
        Object.assign(headers, h);
      },
      end(value) {
        payload = value;
      },
    });
    return { status, headers, payload };
  };
}

test("portable entry serves exactly the generated UI and no project files", async () => {
  const request = service();
  const response = await request("/?table=ABCD123456");
  assert.equal(response.status, 200);
  assert.deepEqual(response.payload, readFileSync("106-Play.html"));
  assert.equal(
    (await request("/index.html", undefined, "HEAD")).payload,
    undefined,
  );
  assert.equal((await request("/.env")).status, 404);
  assert.equal((await request("/packages/contracts/Table.sol")).status, 404);
});

test("portable API handles four seats, refuses stale moves and never sends a foreign rack", async () => {
  const request = service();
  const api = async (body) => {
    const res = await request("/api/table", body);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.status, 200);
    return JSON.parse(res.payload);
  };
  const host = await api({ op: "create" });
  const { code } = host;
  const clients = [
    host,
    ...(await Promise.all([0, 1, 2].map(() => api({ op: "join", code })))),
  ];
  const states = await Promise.all(
    clients.map(({ token }) => api({ op: "read", code, token })),
  );
  const ids = states.map((s) => s.game.hand);
  assert.equal(new Set(ids.flat()).size, 57);
  for (const s of states) {
    assert.equal(s.game.hands, undefined);
    assert.equal(s.game.stock, 48);
    assert.ok(
      clients.every(
        (c) => c.seat === s.seat || !JSON.stringify(s).includes(c.token),
      ),
    );
  }
  const discard = {
    op: "move",
    action: "discard",
    code,
    token: host.token,
    revision: 0,
    tile: ids[0][0],
  };
  const responses = await Promise.all(
    [discard, discard].map((body) => request("/api/table", body)),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
  const left = await api({
    op: "move",
    action: "left",
    code,
    token: clients[1].token,
    revision: 1,
  });
  assert.ok(left.game.hand.includes(discard.tile));
  assert.equal(left.game.stock, 48);
});
test("portable API rejects invalid payloads and oversized bodies", async () => {
  const request = service();
  for (const raw of [
    "{",
    "[]",
    "null",
    " ".repeat(2050),
    JSON.stringify({ op: "unknown" }),
  ]) {
    assert.equal((await request("/api/table", raw)).status, 400);
  }
  assert.equal((await request("/api/table")).status, 400);
  assert.equal(
    (await request("/api/table", {}, "POST", "text/plain")).status,
    400,
  );
});
