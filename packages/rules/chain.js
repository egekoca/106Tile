export const abi = [
  "function rackAccess(address,uint8) view returns(uint16,uint16,uint16)",
  "function sortLength() pure returns(uint256)",
  "function prepare()",
  "function join()",
  "function snapshot() view returns(uint8,uint256,uint256,uint256,uint8,uint8,uint8,uint8,uint256,address[4],bytes[4],bytes32[],bytes,uint256)",
  "function rack(uint8) view returns(bytes32[15])",
  "function advance(uint256,uint256)",
  "function draw(uint256,bool)",
  "function discard(uint256,uint8)",
  "function declare(uint256,bytes,bytes)",
  "function timeout(uint256)",
  "function finalize(uint256,bytes,bytes)",
];
// Measured against the local FHEVM mock, which enforces the same 20,000,000
// HCU transaction limit and charges from the same operator price table:
//
//   seed, one packed 128-bit key      99,000 HCU    ~79,800 gas
//   sort, one compare-exchange       579,000 HCU    ~92,100 gas
//   deal, one tile cast                 ~0 HCU      ~37,000 gas
//
// 34 comparators (19,686,000 HCU) is the largest batch the limit accepts and
// 40 reverts with HCUTransactionLimitExceeded, so the sort batch is 32: a
// 7% margin, because the mock's limit is not a promise about Sepolia.
//
// Seeding and dealing are bounded by gas rather than HCU, and Sepolia blocks
// observed on 12 December 2026 carried a 199,804,689 gas limit, so all 105
// keys (8.2M gas, 10,395,000 HCU) and all 57 tiles fit in one transaction
// each. If a node ever refuses a batch this large, the keeper estimates and
// halves until one is accepted, so the floor is a correctness question only.
export function batchSize(phase) {
  return phase === 3 ? 32 : phase === 2 ? 105 : 57;
}

// Public takes remain readable even if a different address now holds the tile.
export function accessRow([occupied, permitted, published]) {
  return Array.from({ length: 15 }, (_, i) => {
    const bit = 1n << BigInt(i);
    if (!(occupied & bit)) return "empty";
    if (published & bit) return "public";
    return permitted & bit ? "allowed" : "restricted";
  });
}
