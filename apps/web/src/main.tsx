import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { learn } from "./table.js";
import { invite, remembered, openFriends, validCode } from "./friends";
import "./salon.css";

type Mode = "practice" | "friends" | "chain";
export type Adapter = {
  title: string;
  subtitle: string;
  duration: number;
  play: (action: string, tile?: number) => void;
  close: () => void;
  fill?: () => void;
};
export type Progress = {
  message: string;
  label?: string;
  act?: () => void;
  url?: string;
};
const address = (value: string) => /^0x[0-9a-fA-F]{40}$/.test(value);
// The build ships one table, but a hand is one contract: a finished or a
// stuck table has to be replaced without rebuilding and redeploying the site.
// A link may prefill the field, never connect on its own.
const shipped: string = (__ZAMA__ && import.meta.env.VITE_TABLE_ADDRESS) || "";
const asked = new URLSearchParams(location.search).get("table") ?? "";
// The static host has no persistent /api/table room server.
const hostedRooms = import.meta.env.MODE !== "vercel";
const invitation = hostedRooms ? invite() : "";
const initialMode: Mode = invitation
  ? "friends"
  : __ZAMA__ && address(asked)
    ? "chain"
    : "practice";
if (initialMode !== "practice") document.body.classList.add("other");
function Salon() {
  const [mode, modeTo] = useState<Mode>(initialMode);
  const [code, change] = useState(invitation || remembered());
  const [busy, setBusy] = useState(false);
  const [status, set] = useState<Progress>({ message: "" });
  const [adapter, bind] = useState<Adapter | null>(null);
  const [table, retarget] = useState(address(asked) ? asked : shipped);
  const elsewhere =
    address(table) && table.toLowerCase() !== shipped.toLowerCase();
  function choose(m: Mode) {
    if (adapter || busy) return;
    modeTo(m);
    set({ message: "" });
    document.body.classList.toggle("other", m !== "practice");
  }
  function reset() {
    bind(null);
    setBusy(false);
    set({ message: "" });
  }
  function friends(create: boolean) {
    openFriends(code, create, {
      bind,
      change,
      progress: set,
      reset,
      busy: setBusy,
    });
  }
  async function connect() {
    setBusy(true);
    set({ message: "Connect a Sepolia wallet…" });
    try {
      const { connectTable } = await import("./sepolia");
      bind(await connectTable(table, set, reset));
    } catch (e) {
      set({ message: e instanceof Error ? e.message : "Wallet unavailable" });
    } finally {
      setBusy(false);
    }
  }
  const progress = (
    <div className="progress" role="status">
      {status.message}
      {status.url && (
        <a href={status.url} target="_blank" rel="noreferrer">
          Explorer ↗
        </a>
      )}
      {status.act && <button onClick={status.act}>{status.label}</button>}
    </div>
  );
  return (
    <>
      <nav aria-label="Play mode">
        {(["practice", "friends", "chain"] as Mode[]).map((m, i) =>
          m === "friends" && !hostedRooms ? null : (
            <button
              key={m}
              disabled={!!adapter || busy}
              aria-pressed={mode === m}
              onClick={() => choose(m)}
            >
              {["Practice", "Play with friends", "Sepolia"][i]}
            </button>
          ),
        )}
        {mode === "practice" && (
          <button id="learn" onClick={learn}>
            Learn in one turn ↗
          </button>
        )}
      </nav>
      {mode !== "practice" && (
        <section className="matchPanel">
          <div className="small">
            {mode === "friends"
              ? "Four players · 90-second turns"
              : "Zama Protocol · Ethereum testnet"}
          </div>
          <h2>
            {mode === "friends" ? "A table for four" : "Confidential Okey"}
          </h2>
          {mode === "friends" ? (
            <>
              <p>
                Share the table code with three friends. The club server deals
                and can read the hands. The host can fill empty seats with bots.
              </p>
              {location.protocol === "file:" ? (
                <p>
                  Open the hosted club to play together. Practice works offline.
                </p>
              ) : (
                !adapter && (
                  <div className="controls">
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => friends(true)}
                    >
                      Create table
                    </button>
                    <input
                      aria-label="Table code"
                      placeholder="TABLE CODE"
                      value={code}
                      maxLength={10}
                      onChange={(e) =>
                        change(e.target.value.trim().toUpperCase())
                      }
                    />
                    <button
                      disabled={busy || !validCode(code)}
                      onClick={() => friends(false)}
                    >
                      {remembered() === code && code ? "Resume seat" : "Join"}
                    </button>
                  </div>
                )
              )}
            </>
          ) : (
            <>
              <p>
                Four wallets share one deck. Your wallet unlocks your rack.
                Discards and declared hands become public. Test ETH is needed
                for gas.
              </p>
              {!__ZAMA__ ? (
                <p className="notice">
                  This build does not contain the Zama SDK, so it cannot read an
                  encrypted rack. Try Practice to learn the game.
                </p>
              ) : (
                !adapter && (
                  <>
                    <div className="controls">
                      <input
                        aria-label="Table contract address"
                        placeholder="TABLE CONTRACT 0x…"
                        value={table}
                        spellCheck={false}
                        onChange={(e) => retarget(e.target.value.trim())}
                      />
                      <button
                        className="primary"
                        disabled={busy || !address(table)}
                        onClick={connect}
                      >
                        Connect wallet
                      </button>
                    </div>
                    {elsewhere ? (
                      <p className="notice">
                        This contract did not ship with this build. Check it on
                        the explorer before you sign anything.
                      </p>
                    ) : (
                      !shipped && (
                        <p className="notice">
                          No Sepolia table is configured in this build. Paste a
                          deployed table address to join one.
                        </p>
                      )
                    )}
                  </>
                )
              )}
            </>
          )}
          {progress}
          {adapter?.fill && (
            <button className="primary fillBots" onClick={adapter.fill}>
              Fill empty seats with bots
            </button>
          )}
          {adapter && (
            <button className="ghost" onClick={() => adapter.close()}>
              Disconnect
            </button>
          )}
        </section>
      )}
      {adapter &&
        status.message &&
        createPortal(
          <div className="live interactive">{progress}</div>,
          document.getElementById("game")!,
        )}
    </>
  );
}
createRoot(document.getElementById("network")!).render(<Salon />);
