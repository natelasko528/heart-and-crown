import assert from 'node:assert/strict';
import fs from 'node:fs';
export const waitUntil='load';
export default async function check({page,evalJs}){
  await page.waitForFunction(()=>window.__hcAudio);
  const result=await evalJs(async exportAudio=>{
    const {Engine,SFX}=window.__hcAudio;
    const ctx=new OfflineAudioContext(2,44100*7,44100);
    const engine=new Engine(ctx);
    SFX.sagaSignal(engine,.2);
    engine.setVol(true,0,0,5.25);
    SFX.sagaTwice(engine,5.8);
    const sample=await ctx.startRendering(), a=sample.getChannelData(0),b=sample.getChannelData(1);
    function energy(t){
      let n=0;
      for(let i=Math.round(t*44100),e=i+3528;i<e;i++)n+=a[i]*a[i]+b[i]*b[i];
      return Math.sqrt(n/7056);
    }
    let pcm;
    if(exportAudio){
      const data=new Int16Array(a.length*2);
      for(let i=0;i<a.length;i++){
        data[2*i]=Math.max(-32766,Math.min(32766,a[i]*32767));
        data[2*i+1]=Math.max(-32766,Math.min(32766,b[i]*32767));
      }
      pcm=Array.from(new Uint8Array(data.buffer));
    }
    return {levels:[.23,.72,1.29,1.72,2.24,5.83].map(energy),pcm};
  },!!process.env.CUE_AUDIO);
  const [one,two,gap,answer,tail,mute]=result.levels;
  assert(Math.min(one,two,answer)>.0005&&gap<two*.5&&tail>gap&&mute<.0001,
    'Two short strokes, a pause, a long answer and silence on mute '+result.levels);
  if(result.pcm)fs.writeFileSync(process.env.CUE_AUDIO,Buffer.from(result.pcm));
  console.log('The ferryman’s call, ringout and mute passed',result.levels);
}
