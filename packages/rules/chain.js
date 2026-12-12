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
export function batchSize(phase) {
  return phase === 3 ? 16 : 24;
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
