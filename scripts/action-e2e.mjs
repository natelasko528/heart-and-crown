import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function exercise({page,evalJs,tapSel,shot}){
 const tap=async selector=>{
  await page.waitForSelector(selector,{visible:true,timeout:45000});
  await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
  assert.ok(await tapSel(selector),selector);
 };
 for(const key of ['new','more','pace:short'])await tap('[data-s="'+key+'"]');
 await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
 for(const key of ['tut:0','start','brief-go'])await tap('[data-s="'+key+'"]');
 await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'),{timeout:60000});
 for(const id of ['clock','nav-army','general-open'])await tap('#'+id);
 console.log(await evalJs(()=>{
    const {app}=__hc,{s}=app,h=s.generals[0],k=s.kingdoms[0];
    app.settings.weather='clear';app.settings.light='day';
    s.companies=[];s.camps=[];
    for(const kingdom of s.kingdoms){kingdom.ai.next=1e7;kingdom.autoAb=false}
    for(let n=4;n<=9;n++){
      const x=k.hx+.5,y=k.hy+(k.hy>s.h-10?-n:n)+.5;
      if([0,1,2].every(offset=>s.terrain[Math.floor(x)+Math.floor(y-offset)*s.w]<2)){
        h.x=x;h.y=y;break;
      }
    }
    h.yaw=0;
    window.encounter=(stance=0)=>{
      s.war[0][1]=s.war[1][0]=1;
      const x=h.x,y=h.y-.89;
      const c={id:s.nextId++,owner:1,type:'militia',x,y,hp:110,maxHp:110,
        order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},
        stance,ab:1000,path:[],repath:0,fight:0};
      s.companies=[c];window.foe=c;
    };
    return [k.hx,k.hy,h.x,h.y];
 }));
 await tap('#hero-enter');
 await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
 const geometry=await evalJs(()=>{
   const rect=sel=>document.querySelector(sel).getBoundingClientRect();
   const portrait=rect('.hero-life .hero-medal'),label=rect('.hero-life strong'),bar=rect('#hero-health');
   const controls=Array.from(document.querySelectorAll('#hero-head button,#hero-tools button'),btn=>{
     const r=btn.getBoundingClientRect();
     const x=r.x+r.width/2,y=r.y+r.height/2;
     return r.width>=43.99 && r.height>=43.99 && r.left>=0 && r.right<=innerWidth+1 &&
       r.top>=0 && r.bottom<=innerHeight+1 && btn.contains(document.elementFromPoint(x,y));
   });
   return [portrait.right<=label.left+1, portrait.height<=84, label.width>=40,
     bar.right<rect('#hero-pause').left,controls.length===6 && controls.every(Boolean)];
 });
 assert.deepEqual(geometry,[true,true,true,true,true],'Portrait, name, health and all six controls fit independently');
 const fps=20;
 await evalJs(async fps=>{
   const raf=window.requestAnimationFrame.bind(window),queue=[];
   window.requestAnimationFrame=fn=>queue.push(fn);
   const start=await new Promise(resolve=>raf(resolve));
   let frame=0;
   window.next=async (frames=1)=>{
     while(frames>0){
       const count=Math.min(3,frames);
       frames-=count;frame+=count;
       const stamp=start+frame*1000/fps;
       for(const fn of queue.splice(0))fn(stamp);
       await new Promise(resolve=>raf(resolve));
     }
     const {s,speed}=window.__hc.app,h=s.generals[0];
     const label=id=>document.getElementById('hero-'+id)?.textContent;
     return {time:+s.time.toFixed(2),hp:h.hp,foe:window.foe?.hp,speed,strike:label('strike'),shield:label('shield'),hint:label('hint'),hit:label('impact')};
   };
 },fps);
 const step=(n=1)=>evalJs(n=>window.next(n),n);
 // Drive real browser input against a staged company. Use a fixed render
 // interval so a slower GPU cannot skip the counter window in this test.
 const touch=process.env.INPUT!=='mouse';
 const point=selector=>page.$eval(selector,e=>{
   const r=e.getBoundingClientRect();
   if(r.left<0||r.top<0||r.right>innerWidth+1||r.bottom>innerHeight+1||r.height<43)throw Error('Control outside the viewport '+e.outerHTML);
   return [r.x+r.width/2,r.y+r.height/2];
 });
 const strike=await point('[data-hero="strike"]'),shield=await point('[data-hero="shield"]');
 await evalJs(()=>window.encounter(0));
 let status=await step();
 for(let i=0;i<13&&status.shield!=='Block now';i++)status=await step();
 assert.equal(status.shield,'Block now');
 const blockLabel=await page.$eval('#hero-shield',e=>{
   const b=e.getBoundingClientRect();
   return {priority:!document.querySelector('[data-hero="strike"].ready'),
     points:[.1,.5,.9].map(f=>{
       const x=b.left+f*b.width,y=b.bottom-3;
       return [x,y,document.elementFromPoint(x,y)?.closest('button')?.dataset.hero];
     })};
 });
 assert.ok(blockLabel.priority,'Only one urgent command during a block opportunity');
 for(const point of blockLabel.points)assert.equal(point[2],'shield','A tap on the label must raise the shield');

 await step(2);
 if(touch)await page.touchscreen.tap(...blockLabel.points[1].slice(0,2));else await page.keyboard.press('f');
 status=await step();
 for(let i=0;i<10&&status.strike!=='Counter';i++)status=await step();
 assert.equal(status.strike,'Counter');
 assert.equal(status.hp,100);
 await shot('parry');
 if(touch)await page.touchscreen.touchStart(...strike);else await page.keyboard.down('Space');
 status=await step(2);
 assert.equal(status.hit,'');
 status=await step(2);
 assert.match(status.hit,/^Counter/);
 await shot('contact');
 const hp=status.foe;
 status=await step(14);
 assert.match(status.hit,/^Hit/);
 assert(status.foe<hp);
 status=await step(18);
 if(touch)await page.touchscreen.touchEnd();else await page.keyboard.up('Space');
 assert.match(status.hit,/^Finisher/);
 await shot('finish');
 await step(12);
 // Use one tap on the viewport, pause mid-stroke and attempt another
 // while paused. No extra contact should survive resumption or exit.
 const [x,y]=await page.evaluate(()=>[innerWidth/2,innerHeight/2]);
 if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
 status=await step();
 assert.equal(status.strike,'Strike','A viewport tap starts a new stroke');
 await page.keyboard.press('p');
 const paused=await step();
 assert.equal(paused.speed,0);
 if(touch)await page.touchscreen.tap(...strike);else await page.keyboard.press('Space');
 status=await step(5);
 assert.equal(status.time,paused.time);assert.equal(status.foe,paused.foe);
 await page.keyboard.press('p');
 status=await step(4);
 assert.match(status.hit,/^Hit/);
 await step(10);
 const cool=await evalJs(()=>__hc.app.s.generals[0].strikeAt);
 await step(5);
 assert.equal(await evalJs(()=>__hc.app.s.generals[0].strikeAt),cool);
 await page.keyboard.press('Escape');
 await step(2);
 assert.ok(await evalJs(()=>!document.querySelector('#hero-layer.field')));
 console.log('PASS block, hold, counter, chain, finish, tap, pause, resume, release, exit');
}
