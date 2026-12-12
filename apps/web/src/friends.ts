import type { Adapter, Progress } from "./main";
import { back, showTable, toast } from "./table.js";

const key = (id: string) => "106.seat." + id;
export const validCode = (id: string) => /^[0-9A-F]{10}$/.test(id);
export function invite() {
  const id =
    new URLSearchParams(location.search).get("table")?.toUpperCase() ?? "";
  return validCode(id) ? id : "";
}
export function remembered() {
  try {
    const code = sessionStorage.getItem("106.last");
    return code && validCode(code) && sessionStorage.getItem(key(code))
      ? code
      : "";
  } catch {
    return "";
  }
}
export function openFriends(
  code: string,
  create: boolean,
  ui: {
    bind: (table: Adapter) => void;
    change: (id: string) => void;
    progress: (value: Progress) => void;
    reset: () => void;
    busy: (value: boolean) => void;
  },
) {
  let id = code,
    token: string | null = null,
    revision = -1,
    closed = false,
    timer = 0;
  let request: AbortController | undefined;
  let polling = false;
  try {
    if (!create) token = sessionStorage.getItem(key(id));
  } catch {}
  const adapter: Adapter = {
    title: "",
    subtitle: "Friends · server dealt",
    duration: 90000,
    close() {
      closed = true;
      clearTimeout(timer);
      request?.abort();
      ui.reset();
    },
    play(action, tile) {
      void send("move", action, tile);
    },
  };
  function save() {
    try {
      if (token) sessionStorage.setItem(key(id), token);
      sessionStorage.setItem("106.last", id);
    } catch {}
  }
  function forget() {
    try {
      sessionStorage.removeItem(key(id));
      if (sessionStorage.getItem("106.last") === id)
        sessionStorage.removeItem("106.last");
    } catch {}
  }
  async function send(op: string, action?: string, tile?: number) {
    if (closed) return;
    if (request) {
      // A read may be cancelled to prioritize a click. Never resubmit a move.
      if (!polling || op === "read") return;
      request.abort();
    }
    const controller = new AbortController();
    request = controller;
    polling = op === "read";
    clearTimeout(timer);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch("/api/table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, code: id, token, action, tile, revision }),
        signal: controller.signal,
      });
      if (!res.headers.get("content-type")?.includes("application/json"))
        throw Error("Friend tables need the club server.");
      const data = await res.json();
      if (closed || controller !== request) return;
      if (!res.ok) throw Error(data.error);
      id = data.code;
      token = data.token;
      ui.change(id);
      save();
      adapter.title = "Table " + id;
      adapter.fill =
        !data.game && data.seat === 0 ? () => void send("fill") : undefined;
      ui.bind(adapter);
      if (data.game) {
        revision = data.game.revision;
        showTable(adapter, data.seat, data.game, data.now);
        ui.progress({ message: "" });
        if (data.game.ended) {
          closed = true;
          forget();
        }
      } else {
        ui.progress({
          message:
            "Invite code · " + id + "  /  " + data.players + " of 4 seated",
          label: "Copy invite link",
          act: async () => {
            const url = new URL(location.pathname, location.origin);
            url.searchParams.set("table", id);
            try {
              await navigator.clipboard.writeText(url.href);
              toast("Invite link copied");
            } catch {
              toast("Invite code · " + id);
            }
          },
        });
      }
    } catch (e) {
      if (closed || controller !== request) return;
      const message = e instanceof Error ? e.message : "Connection interrupted";
      const expired =
        message === "Table unavailable" || message === "Seat unavailable";
      if (expired) forget();
      if (op === "create" || op === "join" || expired) {
        if (revision >= 0) back();
        else adapter.close();
        ui.progress({ message });
        toast(message);
      } else {
        ui.progress({ message: "Refreshing table…" });
        if (op !== "read") toast(message);
      }
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        if (!closed) timer = window.setTimeout(() => send("read"), 1100);
        ui.busy(false);
      }
    }
  }
  ui.busy(true);
  void send(create ? "create" : "join");
}
