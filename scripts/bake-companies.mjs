// Run node scripts/bake-companies.mjs after npm run models. Bake the same
// articulated meshes for Canvas devices without requesting WebGL at runtime.
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';

const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
const manifest={};

// Pack the visible region only. Sort by height into shelves and reuse the
// smallest free slot. Three transparent pixels protect edges at distant zoom.
async function pack(page,name,families,width){
  const tiles=[];
  for(const key of families){
    const frames=await page.evaluate(k=>window.bake(k),key);
    console.log(key,frames.length,'poses');
    manifest[key]=[];
    for(const [index,{data,x,y,w,h}] of frames.entries()){
      const input=await sharp(Buffer.from(data,'base64')).resize(w,h).png().toBuffer();
      tiles.push({input,w,h,x,y,key,index});
    }
  }
  tiles.sort((a,b)=>b.h-a.h || b.w-a.w);
  const shelves=[],layers=[];
  let height=0;
  for(const {input,w,h,x,y,key,index} of tiles){
    let shelf;
    for(const s of shelves){
      if(s.used+w<=width && (!shelf || s.used>shelf.used))shelf=s;
    }
    if(!shelf){
      shelf={used:0,top:height};shelves.push(shelf);height+=h;
    }
    layers.push({input,left:shelf.used,top:shelf.top});
    manifest[key][index]=[shelf.used,shelf.top,w,h,x,y];
    shelf.used+=w;
  }
  assert(width<=4096 && height<=4096,'Sheet exceeds mobile texture limit');
  const atlas=await sharp({create:{width,height,channels:4,background:'#0000'}})
    .composite(layers).webp({quality:93,alphaQuality:98,effort:5,smartSubsample:true}).toBuffer();
  console.log(name,width,height,(width*height/262144).toFixed(2),'MiB decoded',atlas.length,'bytes');
  await writeFile('public/miniatures/'+name+'.webp',atlas);
}

let browser;
try {
  await server.listen();
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
    args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(server.resolvedUrls.local[0]+'assets/atlas.json?quality=ultra');
  const {keys,wildlife}=await page.evaluate(async()=>{
    const THREE=await import('/node_modules/three/build/three.module.js');
    const src=await import('/src/world/library.ts');
    const {Motion,pose}=await import('/src/world/motion.ts');
    const {keys,wildlife,scale}=await import('/src/world/company-frames.ts');
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    const scene=new THREE.Scene(), sun=src.light(scene);
    sun.shadow.mapSize.set(512,512);
    Object.assign(sun.shadow.camera,{left:-.7,right:.7,top:.7,bottom:-.7,near:5,far:16});
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    const lib=await src.library(),rig=new Motion(await src.textures(renderer));
    const canvas=document.createElement('canvas'),clip=document.createElement('canvas');
    const g=canvas.getContext('2d',{willReadFrequently:true});
    window.bake=key=>{
      const beast=wildlife.includes(key),porter=key==='porter',horse=key==='knights';
      const name=key==='crew'?'militia':key;
      if(!lib.has(name))throw Error('Missing mesh '+name);
      const model=new THREE.InstancedMesh(lib.get(name),undefined,1);
      model.name=name;model.castShadow=model.receiveShadow=true;rig.bind(model);scene.add(model);
      if(!model.customDepthMaterial)throw Error('Missing joints for '+name);
      // Source 4x covers the maximum 2x map zoom on a 2x backing store.
      // Keep the pivot in integer source pixels across every pose.
      const ppu=4*scale[key], span=key==='siege'?1.3:horse?1.02:beast?.83:.9;
      const n=2*Math.ceil(ppu*span/2),x=Math.round(n*(beast||key==='siege'?.5:.41));
      const y=Math.round(n*(key==='siege'?.67:beast?.69:.75));
      const cam=new THREE.OrthographicCamera(-x/ppu,(n-x)/ppu,y/ppu,(y-n)/ppu,.01,30);
      cam.position.set(-7,5.1,6.5);cam.lookAt(0,0,0);
      renderer.setSize(n,n);
      canvas.width=canvas.height=n;
      const result=[];
      for(let i=0;i<(beast?16:horse?64:porter?56:48);i++){
        const a={type:key==='crew'?'siege':key,step:0,speed:0,pull:0,strike:0,flinch:0,brace:0,lanes:[],gain:1};
        let t=0;
        if(beast)t=i*2*Math.PI/16/(key==='duck'?.98:.81);
        else if(porter){
          a.load=i>=16&&i<32||i>=40&&i<48?1:0;
          if(i<32){a.step=(i%16)*Math.PI/8;a.speed=1}
          else if(i<48)a.bend=(i%8)/7;
          else model.rotation.y=-Math.atan2(7,6.5)*(i-48)/7;
        }else if(i<16||i>=48){a.step=(i%16)*Math.PI/8;a.speed=1;a.charge=i>=48?1:0}
        else if(i<24)t=Math.sin((i-16)*Math.PI/4)*.67;
        else if(i<29)a.pull=(i-23)/5;
        else if(i<35){a.strike=(i-28)/6;a.pull=1-a.strike}
        else if(i<40)a.strike=(40-i)/6;
        else if(i<44)a.flinch=(i-39)/4;
        else a.brace=(i-43)/4;
        const p=pose(name,t,a,false,true);
        rig.update(model,[{pose:p}]);
        renderer.render(scene,cam);
        g.clearRect(0,0,n,n);
        g.drawImage(renderer.domElement,0,0);
        const bytes=g.getImageData(0,0,n,n).data;
        let l=n,r=0,u=n,d=0;
        for(let j=3;j<bytes.length;j+=4){
          if(!bytes[j])continue;
          const col=(j>>2)%n,row=Math.floor((j>>2)/n);
          l=Math.min(l,col); r=Math.max(r,col);
          u=Math.min(u,row); d=Math.max(d,row);
        }
        if(l<=0||u<=0||r>=n-1||d>=n-1||r<=l||d<=u)throw Error(key+' clipped pose '+i+' '+[l,u,r,d,n]);
        l-=3;u-=3;
        const w=r-l+4,h=d-u+4;
        clip.width=w;clip.height=h;
        clip.getContext('2d').drawImage(canvas,-l,-u);
        result.push({x:l-x,y:u-y,w,h,data:clip.toDataURL('image/png').split(',')[1]});
      }
      scene.remove(model);
      return result;
    };
    return {keys,wildlife};
  });
  await pack(page,'companies',[...keys,'crew'],3072);
  await pack(page,'village-motion',['porter',...wildlife],1024);
  await writeFile('src/world/pose-rects.json',JSON.stringify(manifest)+'\n');
} finally {
  await browser?.close();
  await server.close();
}
