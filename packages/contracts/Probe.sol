// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// One encrypted tile, one authorized reader, one revision-bound reveal.
///
/// Every FHE call here is one that OkeyTable also makes: a bounded random
/// sample, a contract ACL entry, a single wallet ACL entry, a permanent
/// public reveal and a KMS signature check. A probe deployment therefore
/// answers "does this protocol do what the table assumes" without the cost
/// of a 1,174-comparator shuffle. It plays no part in a match.
contract Probe is ZamaEthereumConfig {
    uint public revision;
    address public reader;
    bytes32 public handle;
    bytes32[] internal queue;
    /// 255 until a KMS-signed reveal lands. A bounded sample never returns it.
    uint8 public cleartext = 255;

    event Sampled(uint indexed revision, bytes32 handle, address reader);
    event Opened(uint indexed revision, uint8 tile);

    constructor() {
        require(block.chainid == 11155111, "Sepolia only");
    }

    /// Transitions are numbered, so a replayed or reordered call is refused
    /// before it touches state. OkeyTable binds its moves the same way.
    modifier at(uint expected) {
        require(expected == revision, "stale");
        revision++;
        _;
    }

    /// A bounded sample below 128, readable by the contract and one wallet.
    /// No other address is named, so the ACL has nothing to grant them.
    function sample(uint expected, address allowed) external at(expected) {
        require(handle == 0, "sampled");
        require(allowed != address(0) && allowed != address(this), "reader");
        euint8 tile = FHE.randEuint8(128);
        FHE.allowThis(tile);
        FHE.allow(tile, allowed);
        reader = allowed;
        handle = euint8.unwrap(tile);
        emit Sampled(revision, handle, allowed);
    }

    /// Queue the same handle for public decryption. No new ciphertext is
    /// produced, so whatever the reader decrypted privately is what opens.
    function publish(uint expected) external at(expected) {
        require(handle != 0 && queue.length == 0 && cleartext == 255, "nothing to publish");
        FHE.makePubliclyDecryptable(euint8.wrap(handle));
        queue.push(handle);
    }

    /// Accepts the cleartext only with KMS signatures over the queued handle.
    /// A tampered value, a foreign handle or a stale revision all revert, and
    /// a reverted call leaves the revision and the pending queue untouched.
    function finalize(uint expected, bytes calldata clear, bytes calldata proof) external at(expected) {
        require(queue.length == 1 && clear.length == 32, "nothing pending");
        FHE.checkSignatures(queue, clear, proof);
        uint8 tile = abi.decode(clear, (uint8));
        // The sample was drawn below 128. A verified value outside that range
        // would contradict the bounded RNG rather than the signature check.
        require(tile < 128, "bound");
        delete queue;
        cleartext = tile;
        emit Opened(revision, tile);
    }

    function pending() external view returns (bytes32[] memory) {
        return queue;
    }

    /// The same pair of bits rackAccess reports for all 60 table slots.
    function access(address viewer) external view returns (bool permitted, bool isPublic) {
        euint8 tile = euint8.wrap(handle);
        return (FHE.isAllowed(tile, viewer), FHE.isPubliclyDecryptable(tile));
    }
}
