// Two wallets, one encrypted tile. Step 2 of docs/entegrasyon-plani.md.
//
// Run this before the full table. It answers, on the real network, the four
// questions the 106 deck depends on: does a bounded encrypted sample stay
// readable by exactly one wallet, is a stranger refused, is a tampered
// cleartext refused, and does the verified public value equal what the owner
// read privately. Only the deployer spends gas. The two player wallets sign
// EIP-712 requests and read, so they need no Sepolia ETH.
//
//   node --env-file=.env scripts/probe.mjs
//
// Every refusal is classified. A signature decline, an RPC outage or a
// missing endpoint is reported as inconclusive, never as confidentiality.
import {
  Contract,
  ContractFactory,
  JsonRpcProvider,
  Wallet,
  getAddress,
  keccak256,
} from "ethers";
import { parseEnv } from "node:util";
import { sdkDenial, relayerDenial, validOwnerReply } from "./probe-checks.mjs";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { compile } from "./compile.mjs";
import { relayer, SepoliaConfig } from "../packages/zama/node.js";

const { SEPOLIA_RPC_URL, RELAYER_URL } = process.env;
const DEPLOYER_PRIVATE_KEY = process.argv.includes("--probe-wallet")
  ? parseEnv(readFileSync(".env.sepolia-probe", "utf8")).DEPLOYER_PRIVATE_KEY
  : process.env.DEPLOYER_PRIVATE_KEY;
const { PLAYER_A_PRIVATE_KEY, PLAYER_B_PRIVATE_KEY } = process.env;
if (
  !SEPOLIA_RPC_URL ||
  !DEPLOYER_PRIVATE_KEY ||
  !PLAYER_A_PRIVATE_KEY ||
  !PLAYER_B_PRIVATE_KEY
)
  throw Error(
    "Set SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY, PLAYER_A_PRIVATE_KEY and PLAYER_B_PRIVATE_KEY",
  );

const abi = [
  "function revision() view returns(uint256)",
  "function reader() view returns(address)",
  "function handle() view returns(bytes32)",
  "function cleartext() view returns(uint8)",
  "function pending() view returns(bytes32[])",
  "function access(address) view returns(bool,bool)",
  "function sample(uint256,address)",
  "function publish(uint256)",
  "function finalize(uint256,bytes,bytes)",
];
const aclAbi = ["function persistAllowed(bytes32,address) view returns(bool)"];

const provider = new JsonRpcProvider(SEPOLIA_RPC_URL);

const deployer = new Wallet(DEPLOYER_PRIVATE_KEY, provider);
const a = new Wallet(PLAYER_A_PRIVATE_KEY, provider);
const b = new Wallet(PLAYER_B_PRIVATE_KEY, provider);
assert.notEqual(a.address, b.address, "Players A and B must differ");
assert.notEqual(
  a.address,
  deployer.address,
  "Player A must not be the deployer",
);
assert.notEqual(
  b.address,
  deployer.address,
  "Player B must not be the deployer",
);

console.log("Sepolia probe wallet", deployer.address);
try {
  const network = await provider.getNetwork();
  assert.equal(
    network.chainId,
    11155111n,
    "Wrong network. Expected Ethereum Sepolia.",
  );
  const balance = await provider.getBalance(deployer.address);
  console.log("Sepolia balance (wei)", balance.toString());
  assert.ok(balance > 0n, "The probe wallet needs Sepolia test ETH.");
} catch (error) {
  console.error(
    error.code === "ERR_ASSERTION"
      ? error.message
      : "Sepolia RPC unavailable (" +
          (error.code ?? "network error") +
          "). No transaction sent.",
  );
  provider.destroy();
  process.exit(1);
}

const checks = [];
const transactions = [];
let failures = 0;
async function check(name, expectation, body) {
  const started = Date.now();
  try {
    const detail = (await body()) ?? {};
    checks.push({
      name,
      expectation,
      result: "pass",
      ms: Date.now() - started,
      ...detail,
    });
    console.log("pass  ", name);
  } catch (error) {
    failures++;
    const message = String(error?.shortMessage || error?.message || error)
      .replace(/https?:\/\/[^\s"]+/gi, "[endpoint]")
      .replace(/(?:0x)?[a-f0-9]{64,}/gi, "[redacted]");
    checks.push({
      name,
      expectation,
      result: message.startsWith("Inconclusive:") ? "inconclusive" : "fail",
      ms: Date.now() - started,
      error: message.slice(0, 300),
    });
    console.log("FAIL  ", name, "·", message.slice(0, 200));
  }
}
/// Pass means the call reverted. Anything that is not a revert is reported as
/// such, so a dropped connection never counts as a refusal.
async function reverts(call) {
  try {
    await call();
  } catch (error) {
    const code = error?.code;
    if (code === "CALL_EXCEPTION" && error.data != null)
      return {
        refusedBy: "contract",
        reason: error?.reason ?? error?.shortMessage ?? "revert",
      };
    throw Error("Not a revert: " + (error?.shortMessage || error?.message));
  }
  throw Error("The call was accepted");
}
async function send(label, call) {
  const started = Date.now();
  const tx = await call();
  const receipt = await tx.wait();
  assert.equal(receipt.status, 1, label + " reverted");
  const entry = {
    label,
    hash: tx.hash,
    block: receipt.blockNumber,
    gas: String(receipt.gasUsed),
    ms: Date.now() - started,
  };
  transactions.push(entry);
  console.log("tx    ", label, tx.hash, entry.gas + " gas", entry.ms + "ms");
  return receipt;
}

const sdk = await relayer(SEPOLIA_RPC_URL, RELAYER_URL);
const acl = new Contract(SepoliaConfig.aclContractAddress, aclAbi, provider);

// One probe deployment answers one question set. Reusing a sampled probe
// would mix two runs in one record, so a used probe is refused.
const given = process.argv.find((arg) => /^0x[0-9a-fA-F]{40}$/.test(arg));
const { abi: built, bytecode } = compile("Probe");
let probe;
await check("deploy", "a fresh probe contract exists on Sepolia", async () => {
  if (given) {
    probe = new Contract(getAddress(given), abi, deployer);
    assert.notEqual(await provider.getCode(probe.target), "0x", "No code");
    assert.equal(
      await probe.handle(),
      "0x" + "0".repeat(64),
      "Already sampled",
    );
    return { address: probe.target, reused: true };
  }
  const started = Date.now();
  const contract = await new ContractFactory(
    built,
    bytecode,
    deployer,
  ).deploy();
  const receipt = await contract.deploymentTransaction().wait();
  assert.equal(receipt.status, 1);
  probe = new Contract(await contract.getAddress(), abi, deployer);
  transactions.push({
    label: "deploy",
    hash: receipt.hash,
    block: receipt.blockNumber,
    gas: String(receipt.gasUsed),
    ms: Date.now() - started,
  });
  return { address: probe.target, bytecodeHash: keccak256(bytecode) };
});
if (!probe || failures) {
  console.error("No probe contract. Nothing further can be measured.");
  process.exit(1);
}
const address = getAddress(probe.target);
let handle = "";

await check(
  "bounded-sample",
  "randEuint8(128) is granted to the contract and to player A only",
  async () => {
    await send("sample", () => probe.sample(0, a.address));
    handle = await probe.handle();
    assert.notEqual(handle, "0x" + "0".repeat(64), "No handle");
    assert.equal(await probe.reader(), a.address);
    assert.equal(Number(await probe.cleartext()), 255, "Opened too early");
    return { handle };
  },
);
if (!handle || failures) {
  console.error("No ciphertext handle. Nothing further can be measured.");
  process.exit(1);
}

await check(
  "contract-acl-view",
  "the contract reports A permitted, B restricted and nothing public",
  async () => {
    const [ownerAllowed, ownerPublic] = await probe.access(a.address);
    const [strangerAllowed, strangerPublic] = await probe.access(b.address);
    const [deployerAllowed] = await probe.access(deployer.address);
    assert.equal(ownerAllowed, true, "A is not permitted");
    assert.equal(strangerAllowed, false, "B is permitted");
    assert.equal(deployerAllowed, false, "The deployer is permitted");
    assert.equal(ownerPublic, false, "Public before any reveal");
    assert.equal(strangerPublic, false, "Public before any reveal");
    return {};
  },
);

await check(
  "canonical-acl",
  "the Zama ACL registry agrees with the contract view",
  async () => {
    const forContract = await acl.persistAllowed(handle, address);
    const forOwner = await acl.persistAllowed(handle, a.address);
    const forStranger = await acl.persistAllowed(handle, b.address);
    assert.equal(forContract, true, "The contract is not in the ACL");
    assert.equal(forOwner, true, "A is not in the ACL");
    assert.equal(forStranger, false, "B is in the ACL");
    return { aclContract: SepoliaConfig.aclContractAddress };
  },
);

/// An EIP-712 request scoped to this contract, this wallet and one day.
async function unlock(wallet) {
  const start = Math.floor(Date.now() / 1000) - 5;
  const keys = sdk.generateKeypair();
  const typed = sdk.createEIP712(keys.publicKey, [address], start, 1);
  const began = Date.now();
  const signature = await wallet.signTypedData(
    typed.domain,
    {
      UserDecryptRequestVerification:
        typed.types.UserDecryptRequestVerification,
    },
    typed.message,
  );
  return { start, keys, signature, signatureMs: Date.now() - began };
}
function userDecrypt(session, wallet) {
  return sdk.userDecrypt(
    [{ handle, contractAddress: address }],
    session.keys.privateKey,
    session.keys.publicKey,
    session.signature,
    [address],
    wallet.address,
    session.start,
    1,
  );
}

const owner = await unlock(a);
let secret = -1;
await check(
  "owner-user-decrypt",
  "player A reads the tile, and the coprocessor latency is recorded",
  async () => {
    // A freshly sampled ciphertext is not immediately decryptable. Waiting is
    // a measurement, not a failure, so the wait is reported either way.
    const began = Date.now();
    let waited = 0;
    for (let attempt = 0; ; attempt++) {
      try {
        const started = Date.now();
        const result = await userDecrypt(owner, a);
        secret = Number(result[handle]);
        assert.ok(secret >= 0 && secret < 128, "Outside the sampled bound");
        return {
          signatureMs: owner.signatureMs,
          decryptMs: Date.now() - started,
          waitedForCiphertextMs: waited,
          attempts: attempt + 1,
        };
      } catch (error) {
        waited = Date.now() - began;
        if (attempt >= 20 || waited > 300000) throw error;
        await pause(10000);
      }
    }
  },
);

await check(
  "sdk-refuses-stranger",
  "the SDK stops player B before any request leaves the machine",
  async () => {
    const stranger = await unlock(b);
    try {
      await userDecrypt(stranger, b);
    } catch (error) {
      const message = error?.message ?? String(error);
      // The SDK reads the same ACL the KMS reads and refuses locally. That is
      // a client-side guard, so it is recorded as one.
      const reason = sdkDenial(message, b.address, handle);
      return {
        refusedBy: "sdk",
        clientSide: true,
        reason,
      };
    }
    throw Error("Player B decrypted another wallet's tile");
  },
);

// The SDK's own refusal proves only that our client behaves. To see the
// protocol refuse, the same request is sent by hand. Player A's identical
// request is the control: if A is refused too, the endpoint and not the ACL
// explains the outcome, and the check reports inconclusive.
const relayerBase = (RELAYER_URL || SepoliaConfig.relayerUrl).replace(
  /\/+$/,
  "",
);
const rawUrl =
  (/\/v[12]$/.test(relayerBase) ? relayerBase : relayerBase + "/v1") +
  "/user-decrypt";
async function rawUserDecrypt(session, wallet) {
  const response = await fetch(rawUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({
      handleContractPairs: [{ handle, contractAddress: address }],
      requestValidity: {
        startTimestamp: String(session.start),
        durationDays: "1",
      },
      contractsChainId: "11155111",
      contractAddresses: [address],
      userAddress: getAddress(wallet.address),
      signature: session.signature.replace(/^0x/, ""),
      publicKey: session.keys.publicKey.replace(/^0x/, ""),
      extraData: "0x00",
    }),
  });
  // The success body carries re-encrypted material. Only the status and, on
  // a refusal, the relayer's own label are kept.
  if (response.ok) {
    const body = await response.json().catch(() => null);
    if (!validOwnerReply(response.status, body))
      throw Error("Inconclusive: unexpected relayer response");
    return { status: response.status, ok: true };
  }
  let label = "";
  try {
    const body = await response.json();
    label = String(body?.label ?? body?.message ?? "").slice(0, 200);
  } catch {
    label = "";
  }
  return { status: response.status, ok: false, label };
}
await check(
  "relayer-refuses-stranger",
  "the relayer refuses B for a request it accepts from A",
  async () => {
    let control;
    try {
      control = await rawUserDecrypt(owner, a);
    } catch (error) {
      throw Error(
        "Inconclusive: the control request from A could not be sent (" +
          (error?.message ?? error) +
          ")",
      );
    }
    if (!control.ok)
      throw Error(
        "Inconclusive: owner control did not complete (HTTP " +
          control.status +
          ")",
      );
    const stranger = await unlock(b);
    const attempt = await rawUserDecrypt(stranger, b).catch(() => {
      throw Error("Inconclusive: stranger request unavailable");
    });
    const label = relayerDenial(attempt);
    return {
      refusedBy: "relayer",
      endpoint: new URL(rawUrl).origin,
      controlStatus: control.status,
      status: attempt.status,
      label,
    };
  },
);

// From here the tile is opened on purpose, so every private check above had
// to finish first.
let encoded = "";
let proof = "";
await check(
  "public-decryption-proof",
  "the queued handle yields KMS-signed cleartext",
  async () => {
    const before = Number(await probe.revision());
    await send("publish", () => probe.publish(before));
    const queued = await probe.pending();
    assert.equal(queued.length, 1, "Nothing queued");
    assert.equal(queued[0], handle, "A different handle was queued");
    const [, isPublic] = await probe.access(b.address);
    assert.equal(isPublic, true, "The handle is not publicly decryptable");
    const began = Date.now();
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await sdk.publicDecrypt([handle]);
        encoded = result.abiEncodedClearValues;
        proof = result.decryptionProof;
        assert.equal(encoded.length, 66, "Unexpected cleartext width");
        return { publicDecryptMs: Date.now() - began, attempts: attempt + 1 };
      } catch (error) {
        if (attempt >= 20 || Date.now() - began > 300000) throw error;
        await pause(10000);
      }
    }
  },
);

if (encoded && proof) {
  const value = Number(BigInt(encoded));
  // Keep the forged value inside the sampled bound so the revert can only
  // come from the signature check, never from the range guard.
  const forged = "0x" + ((value + 1) % 128).toString(16).padStart(64, "0");
  await check(
    "tampered-cleartext-refused",
    "a forged value with a real proof is refused and nothing moves",
    async () => {
      const before = Number(await probe.revision());
      const refusal = await reverts(() =>
        probe.finalize.staticCall(before, forged, proof),
      );
      assert.equal(Number(await probe.revision()), before, "Revision moved");
      assert.equal(Number(await probe.cleartext()), 255, "Opened by a forgery");
      assert.equal((await probe.pending()).length, 1, "The queue was emptied");
      return { ...refusal, method: "eth_call" };
    },
  );
  await check(
    "stale-revision-refused",
    "the correct cleartext at the wrong revision is refused",
    async () => {
      const before = Number(await probe.revision());
      const refusal = await reverts(() =>
        probe.finalize.staticCall(before - 1, encoded, proof),
      );
      assert.equal(Number(await probe.cleartext()), 255, "Opened out of order");
      return { ...refusal, method: "eth_call" };
    },
  );
  await check(
    "verified-reveal-matches-private-read",
    "the network verifies exactly the value only A could read",
    async () => {
      const before = Number(await probe.revision());
      await send("finalize", () => probe.finalize(before, encoded, proof));
      const opened = Number(await probe.cleartext());
      assert.equal((await probe.pending()).length, 0, "Still pending");
      assert.equal(opened, value, "The contract stored a different value");
      assert.equal(
        opened,
        secret,
        "The verified value differs from A's private read",
      );
      return { tile: opened };
    },
  );
  await check(
    "replay-refused",
    "the same proof cannot be applied twice",
    async () => {
      const current = Number(await probe.revision());
      const refusal = await reverts(() =>
        probe.finalize.staticCall(current - 1, encoded, proof),
      );
      return { ...refusal, method: "eth_call" };
    },
  );
  await check(
    "public-after-reveal",
    "player B can read the tile once it is public, and only then",
    async () => {
      const [permitted, isPublic] = await probe.access(b.address);
      assert.equal(isPublic, true, "Not public after the reveal");
      assert.equal(permitted, false, "B gained a private ACL entry");
      const result = await sdk.publicDecrypt([handle]);
      assert.equal(Number(BigInt(result.abiEncodedClearValues)), secret);
      return { readBy: "any wallet" };
    },
  );
}

let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
} catch {
  commit = "unknown";
}
const record = {
  probe: "two wallets, one encrypted tile",
  recordedAt: new Date().toISOString(),
  chainId: 11155111,
  commit,
  address,
  bytecodeHash: keccak256(bytecode),
  deployer: deployer.address,
  playerA: a.address,
  playerB: b.address,
  aclContract: SepoliaConfig.aclContractAddress,
  relayer: new URL(relayerBase).origin,
  // Only record a tile that was verified and opened on chain.
  tile: checks.find((c) => c.name === "verified-reveal-matches-private-read")
    ?.tile,
  checks,
  transactions,
  totalGas: String(transactions.reduce((sum, t) => sum + BigInt(t.gas), 0n)),
};
mkdirSync("artifacts", { recursive: true });
const file = "artifacts/probe-" + address + ".json";
writeFileSync(file, JSON.stringify(record, null, 2));
console.log(
  "\n" +
    (failures
      ? failures + " of " + checks.length + " checks failed"
      : "all " + checks.length + " checks passed") +
    " · " +
    record.totalGas +
    " gas · " +
    file,
);
process.exit(failures ? 1 : 0);
