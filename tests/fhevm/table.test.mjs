// The real OkeyTable against the local FHEVM mock.
//
//   npm run test:fhevm
//
// The transparent TestTable proves the state machine. This proves the FHE
// contract that actually gets deployed: bounded randomness, the sorting
// network over encrypted keys, per-wallet ACL grants, KMS-signed public
// reveals, and the measured HCU each transaction spends.
//
// The mock is not Sepolia. It enforces the same HCU limit and charges from
// the same operator price table, but it says nothing about relayer latency,
// real gas prices or KMS availability.
import { expect } from "chai";
import hre from "hardhat";
import { ContractFactory, ZeroHash } from "ethers";
import { FhevmType } from "@fhevm/mock-utils";
import { compile } from "../../scripts/compile.mjs";
import { batchSize } from "../../packages/rules/chain.js";
import { planDiscard, chooseDraw } from "../../packages/rules/strategy.js";
import {
  partition,
  isWinning,
  validTiles,
} from "../../packages/rules/index.js";

// The plugin generates a ZamaConfig.sol carrying the addresses it actually
// deployed and remaps it inside its own compilation. We call solc directly,
// so a mock run has to be pointed at the same file.
const mockConfig = {
  "@fhevm/solidity/config/ZamaConfig.sol":
    "fhevmTemp/@fhevm/solidity/config/ZamaConfig.sol",
};
const Phase = {
  Waiting: 0,
  Indicator: 1,
  Seed: 2,
  Sort: 3,
  Deal: 4,
  Discard: 5,
  Draw: 6,
  Reveal: 7,
  Win: 8,
  Timeout: 9,
  Finished: 10,
  Ready: 11,
};

describe("OkeyTable on the FHEVM mock", function () {
  this.timeout(1800000);
  const { fhevm, ethers } = hre;
  let t, address, seats, racks;
  const spend = { transactions: 0, gas: 0n, hcu: 0, deepest: 0 };

  let stage = { gas: 0n, hcu: 0, count: 0 };
  function stageReset(label) {
    if (stage.count)
      console.log(
        `      ${stage.label}: ${stage.count} tx · ${stage.gas} gas · ${stage.hcu} HCU`,
      );
    stage = { label, gas: 0n, hcu: 0, count: 0 };
  }
  async function send(call) {
    const receipt = await (await call()).wait();
    expect(receipt.status).to.equal(1);
    const hcu = fhevm.computeTransactionHCU(receipt);
    spend.transactions++;
    spend.gas += receipt.gasUsed;
    spend.hcu += hcu.globalHCU;
    spend.deepest = Math.max(spend.deepest, hcu.maxHCUDepth);
    stage.count++;
    stage.gas += receipt.gasUsed;
    stage.hcu += hcu.globalHCU;
    return { receipt, hcu };
  }
  const snapshot = () => t.snapshot();
  const phase = async () => Number((await snapshot())[0]);
  /// Anyone may fetch the proof for the exact pending handles and submit it.
  async function finalize() {
    const s = await snapshot();
    expect(s[11].length).to.be.greaterThan(0);
    const proof = await fhevm.publicDecrypt([...s[11]]);
    return send(() =>
      t.finalize(s[1], proof.abiEncodedClearValues, proof.decryptionProof),
    );
  }
  async function rack(seat, known = new Map()) {
    const handles = Array.from(await t.rack(seat)).filter(
      (h) => h !== ZeroHash,
    );
    const ids = [];
    for (const handle of handles) {
      if (!known.has(handle))
        known.set(
          handle,
          Number(
            await fhevm.userDecryptEuint(
              FhevmType.euint8,
              handle,
              address,
              seats[seat],
            ),
          ),
        );
      ids.push(known.get(handle));
    }
    return { handles, ids };
  }
  /// Pass means the call was refused. A helper rather than a chai plugin, so
  /// the reason can be checked rather than merely the rejection.
  async function refuses(call, note) {
    try {
      await call();
    } catch (error) {
      return error;
    }
    throw Error("accepted but should have been refused: " + note);
  }
  const discards = async (seat) =>
    Array.from(ethers.getBytes((await snapshot())[10][seat]));

  before(async function () {
    expect(fhevm.isMock).to.equal(true);
    seats = (await ethers.getSigners()).slice(0, 4);
    const { abi, bytecode } = compile("OkeyTable", mockConfig);
    t = await new ContractFactory(abi, bytecode, seats[0]).deploy();
    await t.waitForDeployment();
    address = await t.getAddress();
    await fhevm.assertCoprocessorInitialized(address, "OkeyTable");
  });

  it("prepares the deck before anyone sits, inside the HCU limit", async () => {
    stageReset("prepare");
    await send(() => t.prepare());
    // A sample of 104..127 is refused and resampled, which is why the
    // indicator loop is a loop and not a single call.
    stageReset("indicator");
    let samples = 0;
    while ((await phase()) === Phase.Indicator) {
      await finalize();
      samples++;
    }
    const indicator = Number((await snapshot())[5]);
    expect(indicator).to.be.lessThan(104);
    expect(await phase()).to.equal(Phase.Seed);

    stageReset("seed");
    let keys = 0;
    while ((await phase()) === Phase.Seed) {
      const s = await snapshot();
      const n = Math.min(105 - Number(s[3]), batchSize(Phase.Seed));
      const { hcu } = await send(() => t.advance(s[1], n));
      expect(hcu.globalHCU).to.be.lessThan(20000000);
      keys++;
    }
    stageReset("sort");
    let comparators = 0;
    const pairs = Number(await t.sortLength());
    while ((await phase()) === Phase.Sort) {
      const s = await snapshot();
      const n = Math.min(pairs - Number(s[3]), batchSize(Phase.Sort));
      const { hcu } = await send(() => t.advance(s[1], n));
      // The limit the mock enforces. A batch that exceeds it reverts with
      // HCUTransactionLimitExceeded and the cursor does not move.
      expect(hcu.globalHCU).to.be.lessThan(20000000);
      comparators++;
    }
    stageReset("");
    // No wallet has a rack yet, so nothing can be decrypted by anyone.
    expect(await phase()).to.equal(Phase.Ready);
    expect(Number((await snapshot())[4])).to.equal(0);
    console.log(
      `      ready in ${spend.transactions} transactions ` +
        `(1 prepare, ${samples} indicator, ${keys} seed, ${comparators} sort) · ` +
        `${spend.gas} gas · ${spend.hcu} HCU · deepest ${spend.deepest}`,
    );
  });

  it("deals 15/14/14/14 and 48 stock, and each wallet reads only its own rack", async () => {
    stageReset("join");
    for (const seat of seats) await send(() => t.connect(seat).join());
    expect(await phase()).to.equal(Phase.Deal);
    stageReset("deal");
    while ((await phase()) === Phase.Deal) {
      const s = await snapshot();
      const n = Math.min(57 - Number(s[3]), batchSize(Phase.Deal));
      await send(() => t.advance(s[1], n));
    }
    stageReset("");
    const s = await snapshot();
    expect(await phase()).to.equal(Phase.Discard);
    expect(Number(s[6])).to.equal(48);
    expect(Number(s[4])).to.equal(0);
    expect(Number(s[2])).to.be.greaterThan(0);

    racks = [];
    for (let seat = 0; seat < 4; seat++) racks.push(await rack(seat));
    expect(racks.map((r) => r.ids.length)).to.deep.equal([15, 14, 14, 14]);
    const all = racks.flatMap((r) => r.ids);
    // A finite pool: every physical ID is distinct, inside 0..105, and the
    // public indicator was removed from the deck before the shuffle.
    expect(new Set(all).size).to.equal(57);
    expect(Math.min(...all)).to.be.greaterThanOrEqual(0);
    expect(Math.max(...all)).to.be.lessThan(106);
    expect(all).to.not.include(Number(s[5]));

    // The ACL view the client's Check visibility reads.
    const [own, permitted] = await t.rackAccess(seats[0].address, 0);
    expect(own).to.equal(0x7fffn);
    expect(permitted).to.equal(0x7fffn);
    const [, foreign, published] = await t.rackAccess(seats[0].address, 1);
    expect(foreign).to.equal(0n);
    expect(published).to.equal(0n);
  });

  it("refuses a wallet that decrypts another wallet's tile", async () => {
    const handle = racks[0].handles[0];
    // Seat 1 asks for seat 0's handle. The ACL has no entry for it.
    const error = await refuses(
      () => fhevm.userDecryptEuint(FhevmType.euint8, handle, address, seats[1]),
      "seat 1 decrypted seat 0's tile",
    );
    expect(String(error?.message ?? error)).to.match(
      /not authorized|ACL|allow/i,
    );
    // The control: the same call by the owner still works, so the refusal
    // above is the ACL and not a broken mock.
    expect(
      Number(
        await fhevm.userDecryptEuint(
          FhevmType.euint8,
          handle,
          address,
          seats[0],
        ),
      ),
    ).to.equal(racks[0].ids[0]);
  });

  it("opens exactly the discarded tile and moves the turn on", async () => {
    const slot = 3;
    const expected = racks[0].ids[slot];
    const at = (await snapshot())[1];
    await send(() => t.discard(at, slot));
    expect(await phase()).to.equal(Phase.Reveal);
    const { receipt } = await finalize();
    const event = receipt.logs
      .map((log) => {
        try {
          return t.interface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((parsed) => parsed?.name === "Discarded");
    // The value the whole network now sees is the value only seat 0 could
    // read a moment ago.
    expect(Number(event.args[1])).to.equal(expected);
    expect(await discards(0)).to.deep.equal([expected]);
    const s = await snapshot();
    expect(Number(s[0])).to.equal(Phase.Draw);
    expect(Number(s[4])).to.equal(1);
    // Seat 0 is down to 14 and its rack no longer holds the opened tile.
    const after = await rack(0);
    expect(after.ids.length).to.equal(14);
    expect(after.ids).to.not.include(expected);
  });

  it("keeps a tile public when the next seat takes it from the left", async () => {
    const taken = (await discards(0))[0];
    const at = (await snapshot())[1];
    await send(() => t.connect(seats[1]).draw(at, true));
    expect(await phase()).to.equal(Phase.Discard);
    const held = await rack(1);
    expect(held.ids.length).to.equal(15);
    expect(held.ids).to.include(taken);
    // Public decryption is permanent. The tile is in a private rack now and
    // is still readable by everyone, which the client has to keep saying.
    // _draw puts the tile in slot 15, so exactly that bit must be published.
    const [, , published] = await t.rackAccess(seats[2].address, 1);
    expect(published).to.equal(1n << 14n);
    expect(await discards(0)).to.deep.equal([]);
    racks[1] = held;
  });

  it("draws from the stock and opens that discard too", async () => {
    const slot = racks[1].ids.indexOf(Math.max(...racks[1].ids));
    const expected = racks[1].ids[slot];
    const at = (await snapshot())[1];
    await send(() => t.connect(seats[1]).discard(at, slot));
    await finalize();
    expect(await discards(1)).to.deep.equal([expected]);
    let s = await snapshot();
    expect(Number(s[0])).to.equal(Phase.Draw);
    expect(Number(s[4])).to.equal(2);
    await send(() => t.connect(seats[2]).draw(s[1], false));
    s = await snapshot();
    expect(Number(s[6])).to.equal(47);
    expect(Number(s[0])).to.equal(Phase.Discard);
    const drawn = await rack(2);
    expect(drawn.ids.length).to.equal(15);
    racks[2] = drawn;
  });

  it("discards exactly one tile when the deadline passes", async () => {
    const before = (await discards(2)).length;
    const deadline = Number((await snapshot())[2]);
    await ethers.provider.send("evm_setNextBlockTimestamp", [deadline + 1]);
    const at = (await snapshot())[1];
    await send(() => t.timeout(at));
    // The slot is sampled from 16 values and 15 means resample, so this is a
    // loop by design. The chosen slot is then opened like any other discard,
    // which is one more proof.
    let attempts = 0;
    while ([Phase.Timeout, Phase.Reveal].includes(await phase())) {
      await finalize();
      attempts++;
      expect(attempts).to.be.lessThan(25);
    }
    expect((await discards(2)).length).to.equal(before + 1);
    const s = await snapshot();
    expect(Number(s[0])).to.equal(Phase.Draw);
    expect(Number(s[4])).to.equal(3);
    expect((await rack(2)).ids.length).to.equal(14);
  });

  it("opens the claimant's whole hand when a declaration is invalid", async () => {
    const drawAt = (await snapshot())[1];
    await send(() => t.connect(seats[3]).draw(drawAt, false));
    const hand = await rack(3);
    expect(hand.ids.length).to.equal(15);
    // Seven pairs of whatever happens to be on the rack. The chance that a
    // random hand satisfies it is negligible, and the contract has to refuse
    // it on the proven tiles rather than on our word.
    const order = Uint8Array.from([...Array(15).keys()]);
    const claimAt = (await snapshot())[1];
    await send(() =>
      t
        .connect(seats[3])
        .declare(claimAt, order, Uint8Array.from(Array(7).fill(2))),
    );
    expect(await phase()).to.equal(Phase.Win);
    await finalize();
    const s = await snapshot();
    expect(Number(s[7])).to.equal(4, "an invalid claim must not win");
    expect(ethers.getBytes(s[12]).length).to.equal(0);
    // The claim cost seat 3 its privacy and its discard.
    expect((await discards(3)).length).to.equal(1);
    const [occupied, , published] = await t.rackAccess(seats[0].address, 3);
    expect(published).to.equal(occupied);
    expect(Number(s[0])).to.equal(Phase.Draw);
  });

  it("finishes the hand with four wallets and accounts for all 106 tiles after every move", async () => {
    const known = seats.map(() => new Map());
    for (let i = 0; i < 4; i++) racks[i] = await rack(i, known[i]);
    let seed = 17,
      draws = 0;
    const pick = (n) =>
      ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
    // Force a stock draw every third turn to bound even a recycling hand.
    for (let moves = 0; ; moves++) {
      expect(moves).to.be.at.most(48 * 3 * 2);
      const [
        state,
        revision,
        ,
        ,
        turn,
        indicator,
        remaining,
        winner,
        ,
        ,
        piles,
        ,
        won,
      ] = await snapshot();
      const seat = Number(turn),
        ind = Number(indicator);
      const joker =
        Math.floor(ind / 26) * 13 + ((Math.floor(ind / 2) + 1) % 13);
      const ids = [
        ...racks.flatMap((r) => r.ids),
        ...Array.from(piles).flatMap((p) => Array.from(ethers.getBytes(p))),
        ind,
      ];
      expect(validTiles(ids)).to.equal(true);
      expect(ids.length + Number(remaining)).to.equal(106);
      if (Number(state) === Phase.Finished) {
        const winning = Array.from(ethers.getBytes(won));
        if (winner === 4n) {
          expect(remaining).to.equal(0n);
          expect(winning).to.be.empty;
        } else {
          expect(isWinning(winning, joker)).to.equal(true);
          expect(winning).to.have.members(racks[Number(winner)].ids);
        }
        console.log(
          "      moves",
          moves,
          "winner",
          winner === 4n ? "draw" : Number(winner),
        );
        break;
      }
      const client = t.connect(seats[seat]);
      const hand = racks[seat].ids;
      if (Number(state) === Phase.Draw) {
        const top = ethers.getBytes(piles[(seat + 3) % 4]).at(-1);
        const left =
          ++draws % 3 !== 0 && chooseDraw(hand, joker, top, pick) === "left";
        await send(() => client.draw(revision, left));
      } else {
        expect(Number(state)).to.equal(Phase.Discard);
        const { action, tile } = planDiscard(hand, joker);
        const slot = hand.indexOf(tile);
        if (action === "win") {
          const groups = partition(
            hand.filter((x) => x !== tile),
            joker,
          );
          const order = Uint8Array.from([
            ...groups.flat().map((x) => hand.indexOf(x)),
            slot,
          ]);
          await send(() =>
            client.declare(
              revision,
              order,
              Uint8Array.from(groups.map((g) => g.length)),
            ),
          );
        } else await send(() => client.discard(revision, slot));
        await finalize();
        expect((await discards(seat)).at(-1)).to.equal(tile);
        if (action === "win")
          expect(Number((await snapshot())[7])).to.equal(seat);
      }
      racks[seat] = await rack(seat, known[seat]);
    }
    console.log(
      `      whole run: ${spend.transactions} transactions · ` +
        `${spend.gas} gas · ${spend.hcu} HCU · deepest ${spend.deepest}`,
    );
  });
});
