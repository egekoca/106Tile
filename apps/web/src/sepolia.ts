import {
  BrowserProvider,
  Contract,
  getAddress,
  getBytes,
  ZeroAddress,
  ZeroHash,
  formatEther,
} from "ethers";
import type { Adapter } from "./main";
import { showTable, back, toast, showAccess } from "./table.js";
import { partition, validTiles } from "../../../packages/rules/index.js";
import { createRelayer } from "#relayer";
import { abi, batchSize, accessRow } from "../../../packages/rules/chain.js";

type Progress = {
  message: string;
  act?: () => void;
  label?: string;
  url?: string;
};
const names = [
  "Waiting",
  "Indicator",
  "Generating keys",
  "Shuffling",
  "Dealing",
  "Discard",
  "Draw",
  "Reveal",
  "Declaration",
  "Timeout",
  "Finished",
];
const explorer = "https://sepolia.etherscan.io/";
export async function connectTable(
  address: string,
  notify: (p: Progress) => void,
  reset: () => void,
) {
  const wallet = (window as any).ethereum;
  if (!wallet) throw Error("Open a browser with an Ethereum wallet.");
  const target = getAddress(address);
  await wallet.request({ method: "eth_requestAccounts" });
  if (BigInt(await wallet.request({ method: "eth_chainId" })) !== 11155111n)
    await wallet.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0xaa36a7" }],
    });
  const provider = new BrowserProvider(wallet);
  if ((await provider.getNetwork()).chainId !== 11155111n)
    throw Error("Switch to Sepolia.");
  if ((await provider.getCode(target)) === "0x")
    throw Error("Contract unavailable.");
  const signer = await provider.getSigner();
  const account = signer.address;
  const balance = await provider.getBalance(account);
  const t = new Contract(target, abi, signer);
  const sortLength = Number(await t.sortLength());
  const sdk = await createRelayer(wallet, import.meta.env.VITE_RELAYER_URL);
  let stopped = false,
    busy = false,
    polling = false,
    playing = false,
    timer = 0,
    receipt = "";
  let revision = -1,
    hand: number[] = [],
    joker = 0,
    session: any;
  const cache = new Map<string, number>();
  // Wallet signing, user decryption, public decryption and receipts have
  // separate latencies, and the plan budgets a 90-second turn against them.
  // A rejected call produces no sample, so failures never flatter the median.
  const samples: { metric: string; ms: number }[] = [];
  async function measure<T>(
    metric: string,
    work: () => T | PromiseLike<T>,
  ): Promise<Awaited<T>> {
    const started = performance.now();
    const result = await work();
    const ms = Math.round(performance.now() - started);
    samples.push({ metric, ms });
    if (samples.length > 60) samples.shift();
    console.log(JSON.stringify({ metric, ms }));
    return result;
  }
  function latencies() {
    const groups = new Map<string, number[]>();
    for (const { metric, ms } of samples) {
      const list = groups.get(metric) ?? [];
      list.push(ms);
      groups.set(metric, list);
    }
    // Small samples, so the count travels with the number.
    return [...groups].map(([metric, all]) => {
      const sorted = [...all].sort((x, y) => x - y);
      return {
        metric,
        samples: all.length,
        medianMs: sorted[sorted.length >> 1],
        slowestMs: sorted[sorted.length - 1],
      };
    });
  }
  const url = () =>
    receipt ? explorer + "tx/" + receipt : explorer + "address/" + target;
  const report = (message: string, label?: string, act?: () => void) => {
    if (!stopped) notify({ message, label, act, url: url() });
  };
  const changed = () => {
    if (playing) back();
    else table.close();
  };
  function retry(error: any) {
    const message =
      error?.code === "ACTION_REJECTED" || error?.code === 4001
        ? "Signature declined"
        : error?.code === "INSUFFICIENT_FUNDS"
          ? "Insufficient Sepolia ETH"
          : error?.shortMessage || "Check the RPC, contract and relayer";
    report(message, "Retry", () => void poll());
    toast(message);
  }
  async function send(tx: () => Promise<any>) {
    if (busy || stopped || polling) return;
    busy = true;
    clearTimeout(timer);
    try {
      report("Confirm in wallet");
      const pending = await tx();
      receipt = pending.hash;
      report("Waiting for receipt…");
      const result = await measure("receipt", () => pending.wait());
      if (result.status !== 1) throw Error("Reverted");
    } catch (e) {
      if (!stopped) retry(e);
      return;
    } finally {
      busy = false;
    }
    await poll();
  }
  async function readHand(handles: string[]) {
    const missing = handles.filter((h) => !cache.has(h));
    if (missing.length) {
      if (!session || session.start + 86000 < Date.now() / 1000) {
        const start = Math.floor(Date.now() / 1000) - 5;
        const keys = sdk.generateKeypair();
        const typed = sdk.createEIP712(keys.publicKey, [target], start, 1);
        report("Sign to unlock your rack for one day");
        const signature = await measure("walletSignature", () =>
          signer.signTypedData(
            typed.domain,
            {
              UserDecryptRequestVerification:
                typed.types.UserDecryptRequestVerification,
            },
            typed.message,
          ),
        );
        if (stopped) return [];
        session = { start, keys, signature };
      }
      report("Decrypting your rack…");
      const { keys, start, signature } = session;
      // The ninth parameter is a request options object in this SDK, not the
      // extraData byte it used to be. The SDK sets extraData itself.
      const result = await measure("userDecrypt", () =>
        sdk.userDecrypt(
          missing.map((handle) => ({ handle, contractAddress: target })),
          keys.privateKey,
          keys.publicKey,
          signature,
          [target],
          account,
          start,
          1,
        ),
      );
      if (stopped) return [];
      for (const h of missing) cache.set(h, Number(result[h]));
    }
    const ids = handles.map((h) => cache.get(h)!);
    if (!validTiles(ids)) throw Error("Invalid rack");
    return ids;
  }
  async function poll() {
    if (stopped || busy || polling) return;
    polling = true;
    clearTimeout(timer);
    let again = true;
    try {
      const block = await provider.getBlockNumber();
      const [p, v, d, c, u, i, s, w, r, players, piles, proof, won, stamp] =
        await t.snapshot({ blockTag: block });
      if (stopped) return;
      const seat = players.indexOf(account),
        phase = Number(p),
        cursor = Number(c),
        turn = Number(u);
      const seated = players.filter((a: string) => a !== ZeroAddress).length;
      if (phase === 0 || phase === 11) {
        report(
          (phase === 11 ? "Deck prepared · " : "") +
            seated +
            "/4 seated · " +
            formatEther(balance).slice(0, 8) +
            " test ETH",
          seat < 0 ? "Join table" : undefined,
          seat < 0 ? () => send(() => t.join()) : undefined,
        );
      } else if (phase >= 2 && phase <= 4) {
        report(
          names[phase] +
            " · " +
            cursor +
            "/" +
            [0, 0, 105, sortLength, 57][phase],
          "Advance",
          () => send(() => t.advance(v, batchSize(phase))),
        );
      } else {
        if (phase >= 5 && seat >= 0 && Number(v) !== revision) {
          const handles: string[] = Array.from<string>(
            await t.rack(seat, { blockTag: block }),
          ).filter((h) => h !== ZeroHash);
          const ids = await readHand(handles);
          if (stopped) return;
          hand = ids;
          revision = Number(v);
          joker =
            Math.floor(Number(i) / 26) * 13 +
            ((Math.floor(Number(i) / 2) + 1) % 13);
          const counts = [14, 14, 14, 14];
          if (phase === 5 || phase === 9) counts[turn]++;
          playing = true;
          showTable(
            table,
            seat,
            {
              revision,
              hand,
              turn,
              counts,
              phase: phase === 5 ? "discard" : phase === 6 ? "draw" : "pending",
              deadline: Number(d) * 1000,
              round: Math.floor(Number(r) / 4) + 1,
              stock: Number(s),
              indicator: Number(i),
              joker,
              discards: piles.map((x: string) => Array.from(getBytes(x))),
              ended: phase === 10,
              winner: w === 4n ? null : Number(w),
              revealed: Array.from(getBytes(won)),
            },
            Number(stamp) * 1000,
          );
        }
        if (proof.length) {
          report(names[phase] + " · proof pending", "Verify", () =>
            send(async () => {
              const result = await measure("publicDecrypt", () =>
                sdk.publicDecrypt([...proof]),
              );
              if (stopped) throw Error();
              return t.finalize(
                v,
                result.abiEncodedClearValues,
                result.decryptionProof,
              );
            }),
          );
        } else if (phase === 10) {
          again = false;
          report(
            w === 4n ? "Draw recorded" : "Seat " + (Number(w) + 1) + " won",
          );
        } else if (stamp >= d)
          report("Deadline passed", "Timeout", () => send(() => t.timeout(v)));
        else
          report(
            seat < 0 ? "All seats occupied" : "Sepolia · block " + block,
            "Check visibility",
            inspect,
          );
      }
    } catch (e) {
      again = false;
      if (!stopped) retry(e);
    } finally {
      polling = false;
      if (!stopped && again) timer = window.setTimeout(poll, 4500);
    }
  }
  async function inspect() {
    try {
      const block = await provider.getBlockNumber();
      const rows = await Promise.all(
        [0, 1, 2, 3].map(async (seat) =>
          accessRow(await t.rackAccess(account, seat, { blockTag: block })),
        ),
      );
      if (!stopped) showAccess(rows, account, block, latencies());
    } catch {
      if (!stopped) toast("ACL read failed");
    }
  }
  const table: Adapter = {
    title: "106 · Sepolia",
    subtitle: account.slice(0, 6) + "…" + account.slice(-4),
    duration: 90000,
    close() {
      stopped = true;
      session = null;
      cache.clear();
      hand = [];
      clearTimeout(timer);
      for (const e of ["accountsChanged", "chainChanged"])
        wallet.removeListener(e, changed);
      provider.destroy();
      reset();
    },
    play(action, tile) {
      if (busy || polling) return toast("Waiting for network");
      if (action === "left" || action === "stock")
        return void send(() => t.draw(revision, action === "left"));
      const slot = hand.indexOf(tile!);
      if (slot < 0) return;
      if (action === "win") {
        const groups = partition(
          hand.filter((id) => id !== tile),
          joker,
        );
        if (!groups) return toast("Invalid hand");
        if (
          !confirm(
            "Reveal your entire hand and discard publicly to claim this win?",
          )
        )
          return;
        const order = Uint8Array.from([
          ...groups.flat().map((id: number) => hand.indexOf(id)),
          slot,
        ]);
        void send(() =>
          t.declare(
            revision,
            order,
            Uint8Array.from(groups.map((g: number[]) => g.length)),
          ),
        );
      } else void send(() => t.discard(revision, slot));
    },
  };
  for (const e of ["accountsChanged", "chainChanged"]) wallet.on(e, changed);
  void poll();
  return table;
}
