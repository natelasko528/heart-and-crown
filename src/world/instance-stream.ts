import type { InstancedBufferAttribute } from 'three';

// Compare in the precision stored on the GPU. Tree shadows, painted walls
// and stable formations need no uploads until their pose or tint changes.
export function writeInstance(buffer:InstancedBufferAttribute,index:number,values:ArrayLike<number>){
  const {array,itemSize}=buffer,base=index*itemSize;
  let changed=false;
  for(let j=0;j<itemSize;j++){
    const value=Math.fround(values[j]);
    if(array[base+j]!==value){array[base+j]=value;changed=true}
  }
  return changed;
}

// Split once over the largest idle region when it saves at least 2 KiB.
// Smaller gaps stay coalesced to bound driver calls on mobile.
export function uploadInstances(buffer:InstancedBufferAttribute,first:number,last:number,left=-1,right=-1){
  if(last<first)return;
  const stride=buffer.itemSize;
  buffer.clearUpdateRanges();
  if(left>=first&&right<=last&&(right-left-1)*stride*buffer.array.BYTES_PER_ELEMENT>=2048){
    buffer.addUpdateRange(first*stride,(left-first+1)*stride);
    buffer.addUpdateRange(right*stride,(last-right+1)*stride);
  }else buffer.addUpdateRange(first*stride,(last-first+1)*stride);
  buffer.needsUpdate=true;
}
