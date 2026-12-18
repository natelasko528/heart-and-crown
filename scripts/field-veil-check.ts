import assert from 'node:assert/strict';
import {FieldVeil} from '../src/field-veil';
class Pixels{
  data:Uint8ClampedArray;
  constructor(public width:number,public height:number){
    this.data=new Uint8ClampedArray(width*height*4);
  }
}
Object.assign(globalThis,{ImageData:Pixels});
for(const [w,h] of [[2,1],[17,13],[56,56],[96,96]]){
  const veil=new FieldVeil(w,h),chart=new Uint8Array(w*h),sight=chart.slice();
  const pixels=veil.pixels.data;
  const verify=(alpha:number)=>{
    for(let y=0;y<2*h;y++)for(let x=0;x<2*w;x++){
      const i=(y>>1)*w+(x>>1),p=(y*w*2+x)*4+3;
      assert.equal(pixels[p],chart[i]&&!sight[i]?alpha:0);
    }
  };
  assert(!veil.update(chart,sight,76));
  assert(!veil.any);
  for(let i=0;i<chart.length;i++){chart[i]=Number(i%3!==1);sight[i]=Number(i%4===3)}
  for(const alpha of [76,58,42]){
    assert(veil.update(chart,sight,alpha));assert(veil.any);verify(alpha);
    assert(!veil.update(chart,sight,alpha));
  }
  sight.fill(1);assert(veil.update(chart,sight,76));assert(!veil.any);verify(76);
  sight.fill(0);assert(veil.update(chart,sight,76));verify(76);
  chart.fill(0);assert(veil.update(chart,sight,76));verify(76);
}
console.log('Memory tint, edge cells, unchanged-frame reuse and line-of-sight restoration passed at four sizes.');
