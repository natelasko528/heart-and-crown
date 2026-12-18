import assert from 'node:assert/strict';
import { InstancedBufferAttribute } from 'three';
import { writeInstance, uploadInstances } from '../src/world/instance-stream';

for(const size of [3,4,16]){
  const attribute=new InstancedBufferAttribute(new Float32Array(size*64),size);
  const data=Array.from({length:size},(_,i)=>Math.sin(Math.PI/13*i));
  assert(writeInstance(attribute,9,data));
  uploadInstances(attribute,9,9);
  assert.deepEqual(attribute.updateRanges,[{start:size*9,count:size}]);
  assert(!writeInstance(attribute,9,data));
  uploadInstances(attribute,64,-1);
  assert.equal(attribute.version,1);
  data[0]=.175;
  assert(writeInstance(attribute,9,data));
  assert(writeInstance(attribute,18,data));
  uploadInstances(attribute,9,18);
  assert.deepEqual(attribute.updateRanges,[{start:size*9,count:size*10}]);
  assert.equal(attribute.version,2);
  for(const i of [9,18])assert.deepEqual([...attribute.array.slice(i*size,(i+1)*size)],data.map(Math.fround));
}
console.log('Matrix, pose and tint precision, dirty span and idle upload checks passed.');
const long=new InstancedBufferAttribute(new Float32Array(100*16),16);
uploadInstances(long,0,99,2,98);
assert.deepEqual(long.updateRanges,[{start:0,count:48},{start:1568,count:32}]);
uploadInstances(long,0,99,2,10);
assert.deepEqual(long.updateRanges,[{start:0,count:1600}]);
console.log('Separated changes skip long idle gaps and merge short ones.');
