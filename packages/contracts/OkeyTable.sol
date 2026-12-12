// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint128} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Table} from "./Table.sol";

contract OkeyTable is Table, ZamaEthereumConfig {
    // Sepolia, or the local chain the FHEVM mock runs on. ZamaConfig itself
    // resolves coprocessor addresses for both, and on 31337 without the mock
    // the first FHE call reverts anyway. Deployment to any other chain is
    // refused here rather than failing later with an empty rack.
    constructor(){ require(block.chainid==11155111 || block.chainid==31337,"Unsupported chain"); }

    function _sample(uint8 bound) internal override returns(bytes32){
        euint8 h=FHE.randEuint8(bound);
        FHE.allowThis(h);
        return euint8.unwrap(h);
    }
    // 120 random high bits, 8 physical ID bits. Compare the whole pair in one operation.
    function _key(uint8 id) internal override returns(bytes32){
        euint128 key=FHE.or(FHE.shl(FHE.randEuint128(),uint8(8)),uint128(id));
        FHE.allowThis(key);
        return euint128.unwrap(key);
    }
    function _sort(bytes32 a,bytes32 b) internal override returns(bytes32,bytes32){
        euint128 x=euint128.wrap(a);
        euint128 y=euint128.wrap(b);
        euint128 low=FHE.min(x,y);
        euint128 high=FHE.max(x,y);
        FHE.allowThis(low);
        FHE.allowThis(high);
        return (euint128.unwrap(low),euint128.unwrap(high));
    }
    function _tile(bytes32 key) internal override returns(bytes32){
        euint8 h=FHE.asEuint8(euint128.wrap(key));
        FHE.allowThis(h);
        return euint8.unwrap(h);
    }
    function _access(bytes32 h,address viewer) internal view override returns(bool,bool){
        return (FHE.isAllowed(euint8.wrap(h),viewer), FHE.isPubliclyDecryptable(euint8.wrap(h)));
    }
    function _grant(bytes32 h,address player) internal override{ FHE.allow(euint8.wrap(h),player); }
    function _publish(bytes32 h) internal override{ FHE.makePubliclyDecryptable(euint8.wrap(h)); }
    function _verify(bytes32[] memory handles,bytes calldata clear,bytes calldata proof) internal override{
        FHE.checkSignatures(handles,clear,proof);
    }
}
