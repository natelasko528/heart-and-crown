// DPR=1 VW=390 VH=844 VIEW=2d node scripts/qa.mjs scripts/clarity-play.mjs
// Repeat with VIEW=3d. Compare the same paused battlefield in both settings.
import assert from 'node:assert/strict';
import sharp from 'sharp';
export const waitUntil='domcontentloaded';
export default async function check({page,evalJs,tapSel,shot,wait,viewMode}){
  const tap=async sel=>{
    await page.waitForSelector(sel,{visible:true,timeout:60000});
    await page.$eval(sel,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await tapSel(sel));
  };
  await tap('#title-settings');
  const pref='#set-clarity';
  const setting=()=>page.$eval(pref,el=>el.getAttribute('aria-checked'));
  assert.equal(await setting(),'false');
  await tap(pref);
  assert.equal(await setting(),'true');
  assert.equal(await evalJs(()=>JSON.parse(localStorage.getItem('hc_settings')).clarity),true);
  await shot('settings');
  await tap(pref);
  assert.equal(await setting(),'false');
  await tap('[data-s="set-close"]');
  await tap('[data-s=new]');
  await tap('[data-s="tut:0"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await tap('[data-s=start]');await tap('[data-s=brief-go]');
  await page.waitForFunction(()=>!!window.__hc.app.s&&!__hc.view.pending,{timeout:75000});
  await evalJs(()=>{const {app}=__hc;app.settings.sound=false;app.speed=0;app.s.time=7;app.ui++});
  await wait(680);
  async function frame(light,weather,clarity=false){
    await evalJs((light,weather,clarity)=>{
      const {app}=__hc;
      Object.assign(app.settings,{light,weather,clarity});
      app.ui++;
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    },light,weather,clarity);
    assert.equal(await evalJs(()=>!!__hc.view.world),viewMode==='3d');
    const name=light+'-'+weather+(clarity?'-enhanced':'');
    const image=sharp(await shot(name));
    const {width,height}=await image.metadata();
    const {channels:[channel]}=await image.extract({top:Math.floor(height*.33),left:Math.floor(width*.15),
      width:Math.floor(width*.7),height:Math.floor(height*.38)}).greyscale().png().toBuffer().then(data=>sharp(data).stats());
    console.log(name,channel.mean.toFixed(1),channel.stdev.toFixed(1));
    return channel;
  }
  const clear=await frame('day','clear'),mist=await frame('day','mist');
  const night=await frame('night','mist');
  const knowledge=()=>evalJs(()=>JSON.stringify(__hc.app.s.explored));
  const before=await knowledge();
  const bright=await frame('night','mist',true);
  const daylight=await frame('day','mist',true);
  assert(bright.mean>night.mean+3,'Brighter night setting');
  assert(daylight.stdev>mist.stdev,'Clearer terrain setting');
  assert(clear.mean>bright.mean,'Night stays darker than daylight');
  const storm=await frame('day','storm',true);
  const winter=await frame('day','snow',true);
  assert(Math.abs(storm.mean-winter.mean)>3,'Weather remains distinguishable');
  assert.equal(await knowledge(),before,'A local option must not change scouting');
}
