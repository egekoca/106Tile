// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// The order of the proven handles is the witness. Wilds occupy their claimed positions.
library Melds {
    function valid(uint8[15] memory ids, bytes memory sizes, uint8 indicator) internal pure returns(bool) {
        uint256 seen;
        uint8 joker = indicator/26*13 + (indicator/2+1)%13;
        for(uint i; i<15; i++){
            uint8 id=ids[i];
            uint bit=uint(1)<<id;
            if(id>=106 || id==indicator || seen & bit != 0) return false;
            seen |= bit;
            ids[i]=id>=104 ? joker : (id/2==joker ? 255 : id/2);
        }
        uint start;
        for(uint i; i<sizes.length; i++){
            uint n=uint8(sizes[i]);
            if(start+n>14) return false;
            if(sizes.length==7){
                if(n!=2 || (ids[start]!=255 && ids[start+1]!=255 && ids[start]!=ids[start+1]))return false;
            }else if(n<3 || n>13 || !(sameRank(ids,start,n)||run(ids,start,n)))return false;
            start+=n;
        }
        return start==14;
    }

    function sameRank(uint8[15] memory h,uint start,uint n) private pure returns(bool) {
        if(n>4)return false;
        uint colors;
        uint rank;
        for(uint i=start;i<start+n;i++){
            uint k=h[i];
            if(k==255)continue;
            uint color=1<<(k/13);
            if(colors & color != 0 || (colors!=0 && k%13!=rank))return false;
            colors|=color;
            rank=k%13;
        }
        return true;
    }

    function run(uint8[15] memory h,uint start,uint n) private pure returns(bool){
        uint color=4;
        uint first;
        for(uint i; i<n; i++){
            uint k=h[start+i];
            if(k==255) continue;
            if(color==4){
                color=k/13;
                first=(k%13+13-i)%13;
                if(first+n>14)return false;
            }
            if(k/13!=color || k%13!=(first+i)%13)return false;
        }
        return true;
    }
}
