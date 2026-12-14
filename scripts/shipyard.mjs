// Bake directional sprites and menu portraits from the exact in-game rigs.
// Run node scripts/shipyard.mjs. ART_OUT selects the preview directory.
// Pass --check to exercise the renderer and existing sprites without rebaking.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
import sharp from 'sharp';

const check=process.argv.includes('--check');
const out=process.env.ART_OUT||'/tmp/hearth-art';
for(const folder of [out,'public/ships'])fs.mkdirSync(folder,{recursive:true});
sharp.concurrency(1);
const server=await createServer({server:{host:'127.0.0.1',port:4673,hmr:false,watch:null},logLevel:'error'});
await server.listen();
let browser;
try{
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage','--num-raster-threads=1']});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(-900))}});
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().endsWith('/favicon.ico')?r.respond({status:204}):r.continue());
  await page.goto(server.resolvedUrls.local[0]+'assets/atlas.json?quality=ultra');
  await page.evaluate(async()=>{
    const {Shipyard}=await import('/src/world/shipyard.ts');
    const {SightLines}=await import('/src/world/cover.ts');
    const lib=await import('/src/world/library.ts');
    const ground=await import('/src/world/ground.ts');
    const {waterMaterial}=await import('/src/world/current.ts');
    const T=await import('/node_modules/three/build/three.module.js');
    const scene=new T.Scene();
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    const [atlas,earth]=await lib.textures(renderer);
    const sight=new SightLines(),yard=new Shipyard(scene,atlas,sight);
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
    const sun=lib.light(scene);
    Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.5,far:20});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024,1024);
    window.verify=()=>{
      renderer.shadowMap.enabled=false;renderer.setSize(192,192);
      const view=new T.OrthographicCamera(-.75,.75,.975,-.525,.01,30);
      view.position.set(0,7,7);view.lookAt(0,-.067,0);
      const c=document.createElement('canvas');c.width=c.height=192;
      const g=c.getContext('2d',{willReadFrequently:true});
      const inspect=(opacity,count,kind='harbor',time=0,reduced=true)=>{
        yard.begin(time,reduced);
        for(let i=0;i<count;i++)yard.place(kind,2*i,0,.2,1,i+1,1,opacity,!reduced);
        yard.end();renderer.render(scene,view);
        g.clearRect(0,0,192,192);g.drawImage(renderer.domElement,0,0);
        const data=g.getImageData(0,0,192,192).data;
        let alpha=0,pixels=0,hash=0,edges=0;
        for(let i=0;i<data.length;i+=4){
          const a=data[i+3];if(!a)continue;
          alpha+=a;pixels++;if(a>52)edges++;
          hash=((hash*31)|0)+data[i]+256*data[i+1]+65536*data[i+2];
        }
        return {alpha,pixels,hash,edges,calls:renderer.info.render.calls};
      };
      const report={
        solid:inspect(1,1),faded:inspect(.2,1),overflow:inspect(.2,40),empty:inspect(.2,0),
        stillA:inspect(1,1,'cutter',1),stillB:inspect(1,1,'cutter',7),
        movingA:inspect(1,1,'cutter',1,false),movingB:inspect(1,1,'cutter',7,false),
      };
      // Match a low camera facing a river with troops just uphill. Keep
      // the far side solid even though the nearer roof is translucent.
      scene.fog=new T.Fog(0xc8d4cc,49.5,73);
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.BasicShadowMap;
      sight.reset(0,Math.PI/4);sight.watch(0,-.85,0,.34,.52);sight.project(view);
      report.nearby=inspect(.235,1);
      yard.clear();yard.dispose();
      report.remaining=scene.children.filter(c=>c.isMesh).length;
      return report;
    };
    window.draw=(kind,n)=>{
      const portrait=n===1,size=portrait?640:384;
      renderer.setSize(size,size);
      const view=new T.OrthographicCamera(-.75,.75,.975,-.525,.01,30);
      const tilt=portrait?.436:.767;
      view.position.set(0,-.067+10*Math.sin(tilt),10*Math.cos(tilt));
      view.lookAt(0,-.067,0);
      const c=document.createElement('canvas');c.width=c.height=n*size;
      const ctx=c.getContext('2d');
      for(let i=0;i<n*n;i++){
        const heading=portrait?{cutter:1.01,barge:-.75,harbor:-2.48}[kind]:i*Math.PI*2/(n*n);
        yard.begin(0,true);yard.place(kind,0,0,heading,0,1);yard.end();
        renderer.render(scene,view);ctx.drawImage(renderer.domElement,i%n*size,Math.floor(i/n)*size);
      }
      return c.toDataURL().split(',')[1];
    };
    window.stage=async()=>{
      const size=10, map={seed:17,w:size,h:size,explored:new Uint8Array(100).fill(1),bAt:[]};
      map.terrain=Array.from({length:100},(_,i)=>i<60?4:0);
      const terrain=ground.landscape(map);
      const bank=new T.Mesh(terrain.ground,ground.groundMaterial(earth));
      const water=new T.Mesh(terrain.water,waterMaterial({value:1},earth));
      bank.position.set(-5.5,0,-5.5);water.position.set(-5.5,-.067,-5.5);
      bank.receiveShadow=true;water.receiveShadow=true;
      scene.add(water,bank);
      const view=new T.OrthographicCamera(-1.62,1.62,.875,-.875,.01,35);
      view.position.set(4,6.4,-10);view.lookAt(.05,.19,-.32);
      yard.begin(2.4,false);
      yard.place('harbor',0,0,0,0,10);
      yard.place('cutter',-.87,-.92,.58,0,7,1,1,true);
      yard.place('barge',1.02,-.48,-2.52,0,12);
      yard.end();
      renderer.setSize(2592,1400);
      renderer.render(scene,view);
      return renderer.domElement.toDataURL().split(',')[1];
    };
  });
  if(check){
    const r=await page.evaluate(()=>window.verify());
    // A few multi-sampled edges can exceed the intended per-pixel alpha.
    // The silhouette and overall coverage must still match the opaque pass.
    assert(r.faded.pixels>1000&&r.faded.pixels===r.solid.pixels);
    assert(Math.abs(r.faded.alpha/r.solid.alpha-.2)<.002);
    assert(r.faded.edges/r.faded.pixels<.01);
    assert(r.nearby.alpha>r.solid.alpha*.32&&r.nearby.alpha<r.solid.alpha*.98);
    assert.equal(r.overflow.calls,2);
    assert.equal(r.overflow.hash,r.faded.hash);
    assert.equal(r.empty.pixels,0);
    assert.equal(r.stillA.hash,r.stillB.hash);
    assert.notEqual(r.movingA.hash,r.movingB.hash);
    assert.equal(r.remaining,0);
    const strip=await page.evaluate(async()=>{
      const base=document.createElement('base');base.href=location.origin+'/';document.head.appendChild(base);
      const {drawVessel}=await import('/src/ship-sprites.ts');
      const canvas=document.createElement('canvas');canvas.width=768;canvas.height=576;
      const g=canvas.getContext('2d');
      g.fillStyle='#477376';g.fillRect(0,0,768,576);
      for(const [row,type] of ['barge','cutter','harbor'].entries()){
        const draw=i=>drawVessel(g,type,i*192+96,row*192+120,type==='harbor'?Math.PI:.53,144,i);
        for(let j=0;j<60&&!draw(0);j++)await new Promise(resolve=>setTimeout(resolve,50));
        if(!draw(0))throw new Error('Sprite load failed for '+type);
        for(let i=1;i<4;i++)draw(i);
      }
      return canvas.toDataURL().split(',')[1];
    });
    await sharp(Buffer.from(strip,'base64')).png().toFile(out+'/Hearth-Ship-Sprites.png');
    console.log('Passed ship motion, reduced motion, dock visibility, instance growth, disposal and sprite loading.');
  }else{
    for(const kind of ['cutter','barge','harbor']){
      const grid=kind==='harbor'?2:4;
      for(const n of [1,grid]){
        const raster=await page.evaluate((k,n)=>window.draw(k,n),kind,n);
        const img=sharp(Buffer.from(raster,'base64'));
        const {data,info}=await img.clone().ensureAlpha().raw().toBuffer({resolveWithObject:true});
        const dim=info.width/n;
        let margin=dim;
        for(let i=0;i<data.length;i+=4)if(data[i+3]>20){
          const x=(i/4)%dim,y=Math.floor(i/4/info.width)%dim;
          margin=Math.min(margin,x,y,dim-1-x,dim-1-y);
        }
        assert(margin>=2&&margin<dim,kind+' frame clipped or empty. Margin '+margin);
        if(n===1)img.trim({threshold:3}).resize(240,240,{fit:'contain',background:'#0000'}).extend({top:8,bottom:8,left:8,right:8,background:'#0000'});
        else img.resize(192*n,192*n);
        const dest='public/ships/'+kind+(n===1?'':'-atlas')+'.webp';
        const file=await img.webp({quality:96,alphaQuality:100,smartSubsample:true}).toFile(dest);
        console.log(dest,file.size,'bytes. Frame margin',margin);
      }
    }
    const render=await page.evaluate(()=>window.stage());
    await sharp(Buffer.from(render,'base64')).resize(1296).png().toFile(out+'/Hearth-Fleet.png');
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();await server.close();
}
