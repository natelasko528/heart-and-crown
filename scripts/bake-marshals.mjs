// Run node scripts/bake-marshals.mjs after changing the articulated models.
// Each strip is independent. Canvas-only devices fetch just the officers seen.
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
// Use --equipment to regenerate only the alternate weapon strips.
const equipment=process.argv.includes('--equipment');
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
let browser;
try {
  await server.listen();
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
    args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(server.resolvedUrls.local[0]+'assets/atlas.json');
  const keys=await page.evaluate(async alternatives=>{
    const THREE=await import('/node_modules/three/build/three.module.js');
    const {marshal,finishes}=await import('/src/world/generals-art.ts');
    const {uniforms,marshalAction,marshalCrop,equipmentCrop,marshalLeft}=await import('/src/world/marshal-motion.ts');
    const {STYLES}=await import('/src/sim/data.ts');
    const {light}=await import('/src/world/library.ts');
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    const scene=new THREE.Scene();
    light(scene);
    const {material}=finishes(true);
    const size=192;
    renderer.setSize(size,size);
    const strip=document.createElement('canvas');
    const {span,top,columns}=alternatives?equipmentCrop:marshalCrop;
    strip.width=size*columns;strip.height=size*4;
    const g=strip.getContext('2d');
    const camera=new THREE.OrthographicCamera(0,span,top,top-span,.01,30);
    camera.position.set(0,3,7);camera.lookAt(0,0,0);
    window.bake=key=>{
      const [id,weapon='sword']=key.split('-');
      const ranged=weapon==='bow'||weapon==='crossbow';
      const k=STYLES[{warlord:1,expansionist:2,merchant:3}[id]??0];
      const actor=marshal(k,material,id,weapon);
      scene.add(actor.model);
      g.clearRect(0,0,strip.width,strip.height);
      for(let i=0;i<48;i++){
        const walk=i<16?1:0, stride=walk*i*Math.PI/8;
        const phase=i<16?stride/2:i<24?(i-16)*Math.PI/5:0;
        const action=marshalAction(id,i>=28&&i<36?.058+(i-28)*.074:-1,-1,-1,0);
        if(i>=24&&i<28)action.windup=(i-23)/4;
        if(i>=36&&i<40)action.guard=action.flinch=(i-35)/4;
        if(i>=40)action.raise=(i-39)/8;
        const {strike,windup,follow,flinch,raise}=action;
        const stance=(1-walk)*(6+29*strike+14*follow+10*windup);
        const reach=Math.abs(Math.asin(.97*Math.sin(stride))/Math.asin(.97)*walk*93+stance);
        const hip=34+Math.sqrt(173*173-reach*reach)-6*walk-12*flinch-10*windup-10*strike+raise;
        actor.pose({x:0,y:0,height:0,yaw:2.66,phase,stride,walk,step:Math.sin(stride),stance,hip,
          breath:Math.sin(phase*2.5),gust:Math.sin(phase*5),action},true,undefined,ranged?windup:0);
        camera.left=marshalLeft(i,alternatives);camera.right=camera.left+span;camera.updateProjectionMatrix();
        renderer.render(scene,camera);
        g.drawImage(renderer.domElement,(i%columns)*size,Math.floor(i/columns)*size);
      }
      scene.remove(actor.model);
      actor.model.skeleton.dispose();actor.model.geometry.dispose();
      return strip.toDataURL('image/png').split(',')[1];
    };
    const styles=Object.keys(uniforms);
    return alternatives?styles.flatMap(id=>['spear','axe','bow','crossbow'].map(w=>id+'-'+w)):styles;
  },equipment);
  const size=equipment?120:144;
  for(const key of keys){
    const src=Buffer.from(await page.evaluate(k=>window.bake(k),key),'base64');
    const strip=await sharp(src).resize(size*12,size*4).webp({quality:equipment?86:91,alphaQuality:96,effort:4}).toBuffer();
    const {data,info}=await sharp(strip).raw().toBuffer({resolveWithObject:true});
    let painted=0;
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
      const alpha=data[4*(y*info.width+x)+3];
      if(alpha>80)painted++;
      if(x%size===0||x%size===size-1||y%size===0||y%size===size-1)assert.ok(alpha<25,'Clipped '+key+' at '+x+','+y);
    }
    assert.ok(painted>30000,'Missing poses for '+key);
    await writeFile('public/miniatures/marshal-'+key+'.webp',strip);
    console.log(key,strip.length,'bytes');
  }
} finally {
  await browser?.close();
  await server.close();
}
