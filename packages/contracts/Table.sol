// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Network} from "./Network.sol";
import {Melds} from "./Melds.sol";

/// A single four-seat hand. All transitions are versioned, including proof requests.
abstract contract Table {
    enum Phase { Waiting, Indicator, Seed, Sort, Deal, Discard, Draw, Reveal, Win, Timeout, Finished, Ready }
    Phase public phase;
    uint public revision;
    uint public deadline;
    uint public cursor;
    uint8 public seats;
    uint8 public turn;
    uint8 public indicator;
    uint8 public stock=48;
    uint8 public winner=4;
    uint public turns;
    address[4] public players;
    bytes32[15][4] internal hands;
    bytes32[105] internal deck;
    bytes32[][4] internal piles;
    bytes[4] internal discards;
    bytes32[] internal pending;
    bytes internal sizes;
    bytes public winningTiles;
    event Progress(uint indexed revision,Phase phase,uint cursor);
    event Discarded(uint8 indexed seat,uint8 tile);
    event Result(uint8 winner,bytes tiles);

    function _sample(uint8 bound) internal virtual returns(bytes32);
    function _key(uint8 id) internal virtual returns(bytes32);
    function _sort(bytes32 a,bytes32 b) internal virtual returns(bytes32 low,bytes32 high);
    function _tile(bytes32 key) internal virtual returns(bytes32);
    function _access(bytes32 h,address viewer) internal view virtual returns(bool permitted,bool isPublic);

    /// Bits 0..14 describe occupied rack slots. Former discards can have
    /// multiple authorized readers and remain public after a pickup.
    function rackAccess(address viewer, uint8 seat) external view
        returns(uint16 occupied,uint16 permitted,uint16 published)
    {
        require(phase>=Phase.Discard && phase!=Phase.Ready);
        for(uint8 i;i<15;i++){
            bytes32 handle=hands[seat][i];
            if(handle==0)continue;
            uint16 bit=uint16(1)<<i;
            occupied|=bit;
            (bool canRead,bool isPublic)=_access(handle,viewer);
            if(canRead)permitted|=bit;
            if(isPublic)published|=bit;
        }
    }
    function sortLength() external pure returns(uint){ return Network.COUNT; }
    function _grant(bytes32 handle,address player) internal virtual;
    function _publish(bytes32 handle) internal virtual;
    function _verify(bytes32[] memory handles,bytes calldata clear,bytes calldata proof) internal virtual;

    modifier at(uint expected){
        require(expected==revision,"stale");
        revision++;
        _;
        emit Progress(revision,phase,cursor);
    }
    modifier active(Phase required){
        require(phase==required && players[turn]==msg.sender && block.timestamp<deadline,"inactive");
        _;
    }

    function snapshot() external view returns(Phase,uint,uint,uint,uint8,uint8,uint8,uint8,uint,address[4] memory,bytes[4] memory,bytes32[] memory,bytes memory,uint){
        return (phase,revision,deadline,cursor,turn,indicator,stock,winner,turns,players,discards,pending,winningTiles,block.timestamp);
    }
    function rack(uint8 seat) external view returns(bytes32[15] memory){ return hands[seat]; }
    /// Precompute the one-shot shuffle before seating. The indicator is public.
    /// No slot receives a player ACL until the fourth wallet joins.
    function prepare() external at(revision){
        require(phase==Phase.Waiting && seats==0);
        _request(Phase.Indicator,_sample(128));
    }
    function join() external at(revision){
        require(phase==Phase.Waiting || phase==Phase.Ready);
        for(uint i;i<seats;i++)require(players[i]!=msg.sender,"already seated");
        players[seats++]=msg.sender;
        if(seats==4){
            if(phase==Phase.Ready)phase=Phase.Deal;
            else _request(Phase.Indicator,_sample(128));
        }
    }
    function _request(Phase stage,bytes32 h) private{
        phase=stage;
        pending.push(h);
        _publish(h);
    }

    // Each comparator is fixed at compile time. A batch may stop between
    // any two pairs without affecting the remaining schedule.
    function advance(uint expected,uint count) external at(expected){
        require(count>0 && count<=128);
        if(phase==Phase.Seed){
            for(;count!=0 && cursor<105;count--){
                deck[cursor]=_key(uint8(cursor>=indicator?cursor+1:cursor));
                cursor++;
            }
            if(cursor==105){phase=Phase.Sort;cursor=0;}
        }else if(phase==Phase.Sort){
            bytes memory pairs=Network.PAIRS;
            uint pos=cursor;
            uint end=pos+count;
            if(end>Network.COUNT)end=Network.COUNT;
            for(;pos<end;pos++){
                uint i=uint8(pairs[2*pos]);
                uint j=uint8(pairs[2*pos+1]);
                (deck[i],deck[j])=_sort(deck[i],deck[j]);
            }
            cursor=pos;
            if(pos==Network.COUNT){phase=seats==4 ? Phase.Deal : Phase.Ready;cursor=0;}
        }else{
            require(phase==Phase.Deal);
            for(;count!=0 && cursor<57;count--){
                uint seat=cursor%4;
                bytes32 h=_tile(deck[cursor]);
                hands[seat][cursor/4]=h;
                _grant(h,players[seat]);
                cursor++;
            }
            if(cursor==57){phase=Phase.Discard;deadline=block.timestamp+90;}
        }
    }
    function draw(uint expected,bool left) external at(expected) active(Phase.Draw){
        _draw(left);
    }
    function _draw(bool left) private{
        bytes32 h;
        if(left){
            uint prev=(turn+3)%4;
            h=piles[prev][piles[prev].length-1];
            piles[prev].pop();
            discards[prev].pop();
        }else{
            h=_tile(deck[cursor++]);
            stock--;
        }
        hands[turn][14]=h;
        _grant(h,players[turn]);
        phase=Phase.Discard;
    }
    function discard(uint expected,uint8 slot) external at(expected) active(Phase.Discard){
        _discard(slot);
    }
    function _discard(uint8 slot) private{
        bytes32 h=hands[turn][slot];
        hands[turn][slot]=hands[turn][14];
        delete hands[turn][14];
        _request(Phase.Reveal,h);
    }
    /// First 14 slots form the claimed groups, last slot is the discard.
    function declare(uint expected,bytes calldata order,bytes calldata lengths) external at(expected) active(Phase.Discard){
        require(order.length==15 && lengths.length<=7);
        uint used;
        for(uint i;i<15;i++){
            uint8 slot=uint8(order[i]);
            require(slot<15 && used&(uint(1)<<slot)==0,"duplicate");
            used|=uint(1)<<slot;
            _request(Phase.Win,hands[turn][slot]);
        }
        sizes=lengths;
        bytes32 last=hands[turn][uint8(order[14])];
        hands[turn][uint8(order[14])]=hands[turn][14];
        delete hands[turn][14];
        require(last==pending[14]);
    }
    function timeout(uint expected) external at(expected){
        require(block.timestamp>=deadline);
        if(phase==Phase.Draw)_draw(false);
        require(phase==Phase.Discard);
        _request(Phase.Timeout,_sample(16));
    }

    function finalize(uint expected,bytes calldata clear,bytes calldata proof) external at(expected){
        require(pending.length!=0 && clear.length==pending.length*32);
        _verify(pending,clear,proof);
        bytes32 h=pending[pending.length-1];
        delete pending;
        if(phase==Phase.Indicator){
            uint8 t=abi.decode(clear,(uint8));
            if(t>=104)_request(Phase.Indicator,_sample(128));
            else {indicator=t;phase=Phase.Seed;}
        }else if(phase==Phase.Timeout){
            uint8 slot=abi.decode(clear,(uint8));
            if(slot==15)_request(Phase.Timeout,_sample(16));
            else _discard(slot);
        }else{
            uint8 tile;
            if(phase==Phase.Win){
                uint8[15] memory ids=abi.decode(clear,(uint8[15]));
                tile=ids[14];
                bytes memory revealed=new bytes(14);
                for(uint i;i<14;i++)revealed[i]=bytes1(ids[i]);
                // Invalid claims reveal the claimant's hand and consume the discard.
                if(Melds.valid(ids,sizes,indicator)){
                    winner=turn;
                    winningTiles=revealed;
                }
            }else tile=abi.decode(clear,(uint8));
            piles[turn].push(h);
            discards[turn].push(bytes1(tile));
            emit Discarded(turn,tile);
            if(winner<4 || stock==0){
                phase=Phase.Finished;
                emit Result(winner,winningTiles);
            }else{
                turns++;
                turn=(turn+1)%4;
                deadline=block.timestamp+90;
                phase=Phase.Draw;
            }
        }
    }
}
