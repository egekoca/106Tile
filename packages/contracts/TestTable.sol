// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
import {Table} from "./Table.sol";

// Deterministic transparent adapter exclusively for state-machine tests.
contract TestTable is Table {
    constructor(){require(block.chainid==31337);}
    mapping(bytes32=>mapping(address=>bool)) public allowed;
    mapping(bytes32=>bool) public revealed;
    uint8[106] private ranks;
    uint8 private fixedIndicator;
    bool private fixture;

    // Test-only: replay the same deterministic physical permutation as the JS engine.
    function setDeck(bytes calldata order) external {
        require(phase==Phase.Waiting && seats==0 && !fixture && order.length==106);
        for(uint8 i;i<106;i++){
            uint8 id=uint8(order[i]);
            require(id<106 && ranks[id]==0);
            ranks[id]=i+1;
        }
        fixedIndicator=uint8(order[105]);
        require(fixedIndicator<104);
        fixture=true;
    }
    function _sample(uint8 bound) internal view override returns(bytes32){
        if(fixture && bound==128)return bytes32(uint(fixedIndicator)+512);
        return bytes32(uint(bound==128?103:3));
    }
    function _key(uint8 id) internal view override returns(bytes32){
        if(fixture)return bytes32((uint(ranks[id])<<8)|uint(id));
        // Seat zero receives IDs 0..13 plus 14, despite unsorted input.
        uint r=id<15?uint(id)*4:uint(id-15)*4/3+(id<57?1:0);
        if(id>=15 && id<57)r=(id-15)/3*4+(id-15)%3+1;
        if(id>=57)r=161-id;
        return bytes32(((r+1)<<8)|uint(id));
    }
    function _sort(bytes32 a,bytes32 b) internal pure override returns(bytes32,bytes32){return a<b?(a,b):(b,a);}
    function _tile(bytes32 key) internal pure override returns(bytes32){require(key!=0);return bytes32(uint(key)%256+256);}
    function _access(bytes32 h,address viewer) internal view override returns(bool,bool){
        return (allowed[h][viewer], revealed[h]);
    }
    function _grant(bytes32 h,address player) internal override{allowed[h][player]=true;}
    function _publish(bytes32 h) internal override{revealed[h]=true;}
    function _verify(bytes32[] memory h,bytes calldata clear,bytes calldata proof) internal view override{
        require(keccak256(proof)==keccak256(abi.encode(revision,h,clear)));
        for(uint i;i<h.length;i++)require(revealed[h[i]] && uint8(uint(h[i]))==abi.decode(clear[i*32:i*32+32],(uint8)));
    }
}
