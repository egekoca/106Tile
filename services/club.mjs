import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { middleware } from "./rooms.js";

// The portable server has one embedded document and one same-origin endpoint.
// Do not expose the project directory or deployment environment.
export function createHandler() {
  const table = middleware();
  const html = Buffer.from(__CLUB_DOCUMENT__, "base64");
  return (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    const path = req.url.split("?")[0];
    if (path === "/api/table") return table(req, res);
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405, { Allow: "GET, HEAD" });
      return res.end();
    }
    if (path !== "/" && path !== "/index.html") {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": html.length,
    });
    res.end(req.method === "HEAD" ? undefined : html);
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? "127.0.0.1";
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 10000 },
    createHandler(),
  );
  server.on("error", (error) => {
    console.error("Could not start 106 Club", error.code);
    process.exitCode = 1;
  });
  server.listen(port, host, () =>
    console.log(
      "106 — The Tile Club · http://" + host + ":" + server.address().port,
    ),
  );
}
