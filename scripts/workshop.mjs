// Draw orthographic thumbnails and contact sheets directly from the shipping Blender meshes.
// npm run sprites -- --families farm,knights,decor_14 rebuilds only sheets containing
// those families, including their tiers. A full run also generates the atlas manifest.
import puppeteer from 'puppeteer-core';
import {createServer} from 'vite';
import sharp from 'sharp';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const dir=process.env.ART_OUT || '/tmp/hearth-art';
const parts=process.argv.includes('--parts');
const ids=Object.keys(JSON.parse(fs.readFileSync('public/assets/atlas.json')).frames).filter(id=>!/^fx_|^fire$|^clash$/.test(id));
const selected=new Set();
const args=process.argv.slice(2);
for(const [i,arg] of args.entries()){
  if(arg==='--farm')selected.add('farm');
  if(arg==='--families'||arg.startsWith('--families=')){
    const names=(arg==='--families'?args[i+1]:arg.slice('--families='.length))?.split(',').filter(Boolean);
    assert(names?.length,'Use --families farm,knights,decor_14');
    for(const name of names)selected.add(name);
  }
}
const matches=(id,name)=>id===name||id.startsWith(name+'_');
for(const name of selected)assert(ids.some(id=>matches(id,name)),'Unknown sprite family '+name);
const partial=selected.size>0;
const manifest='src/world/sprites.json';
sharp.concurrency(1);
fs.mkdirSync(dir,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:4691,hmr:false,watch:null},logLevel:'error'});
await server.listen();
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--num-raster-threads=1','--disable-dev-shm-usage']});
try {
const page=await browser.newPage();
page.on('pageerror',e=>console.log('Page error',e.message));page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(-500))});
// Offline sprite bakes can use full texture filtering even on software WebGL.
await page.goto(server.resolvedUrls.local[0]+'assets/atlas.json?quality=ultra');
const names=await page.evaluate(async parts=>{
  const src=await import('/src/world/library.ts');
  const THREE=await import('/node_modules/three/build/three.module.js');
  const lib=await src.library();
  const kit=parts?null:await import('/src/world/kit.ts');
  const scene=new THREE.Scene(), cam=new THREE.OrthographicCamera(-1,1,1,-1,.01,30);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  const mat=src.paint(await src.textures(renderer));
  const sun=src.light(scene);
  sun.shadow.mapSize.set(1024,1024);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  cam.position.set(3.25,4.9,8.6);cam.lookAt(0,0,0);cam.updateMatrixWorld();
  const set = new THREE.Group();
  scene.add(set);
  window.draw=(keys,size,ncol)=>{
    const rows=Math.ceil(keys.length/ncol);
    const canvas=document.createElement('canvas');canvas.width=ncol*size;canvas.height=rows*size;
    const ctx=canvas.getContext('2d');
    renderer.setSize(size,size);
    keys.forEach(([id,v],j)=>{
      set.clear();
      const group=parts?[{key:id,x:0,y:0,z:0,yaw:0,scale:1,sy:1}]:kit.design(id,v);
      const box=new THREE.Box3(), vec=new THREE.Vector3();
      for(const part of group){
        const geo=lib.get(part.key);if(!geo)throw Error('Unknown part '+part.key);
        const mesh=new THREE.Mesh(geo,mat);mesh.castShadow=mesh.receiveShadow=true;
        mesh.position.set(part.x,part.y,part.z);mesh.rotation.y=part.yaw;
        mesh.scale.set(part.scale,part.scale*part.sy,part.scale);mesh.updateMatrixWorld();
        set.add(mesh);
        const vs=geo.getAttribute('position');
        for(let i=0;i<vs.count;i++) box.expandByPoint(vec.fromBufferAttribute(vs,i).applyMatrix4(mesh.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
      }
      const {x,y}=box.getCenter(vec),d=Math.max(box.max.x-box.min.x,box.max.y-box.min.y)*.54;
      Object.assign(cam,{left:x-d,right:x+d,top:y+d,bottom:y-d});cam.updateProjectionMatrix();
      Object.assign(sun.shadow.camera,{left:-2*d,right:2*d,top:2*d,bottom:-2*d,near:5,far:16});sun.shadow.camera.updateProjectionMatrix();
      renderer.render(scene,cam);ctx.drawImage(renderer.domElement,j%ncol*size,Math.floor(j/ncol)*size);
    });
    return canvas.toDataURL('image/png').split(',')[1];
  };
  return Array.from(lib.keys());
},parts);
const render=async (keys,size,ncol)=>Buffer.from(await page.evaluate((...a)=>window.draw(...a),keys,size,ncol),'base64');
if(parts){
const group=['hall0','hall1','hall2','hall3','house0','house1','minster','mill','guardtower','redstall','bridge','well','oak0','oak1','fir0','sheep','militia','knights'];
const buf=await render(group.map(k=>[k,0]),512,6);
await sharp(buf).flatten({background:'#f6e9ce'}).resize(1440).png().toFile(dir+'/Parts.png');
console.log(names.length+' Blender meshes loaded');
}
else {
const cover=['keep_0','keep_2','cottage_0','cathedral','farm_e1','market','lumber','monastery','forest_2','knights','militia','ford'];
const keys=cover.flatMap((id,j)=>[[id,1+j%4],[id,5+j%4]]);
const buf=await render(keys,384,6);
await sharp(buf).flatten({background:'#f3e5cb'}).resize(1668).png().toFile(dir+'/Hearth-and-Crown-Models.png');
if(!process.argv.includes('--preview')){
const sheets='public/miniatures';
fs.mkdirSync(sheets,{recursive:true});
const unique=new Map(), atlas={}, size=144;
const families=7;
ids.forEach((id,i)=>{atlas[id]=[Math.floor(i/families),i%families]});
if(partial)assert.deepEqual(JSON.parse(fs.readFileSync(manifest)),{size,atlas},'Sprite layout changed. Rebuild all sheets.');
let rendered=0;
for(let i=0;i<ids.length;i+=families){
  const group=ids.slice(i,i+families);
  if(partial&&!group.some(id=>[...selected].some(name=>matches(id,name))))continue;
  const keys=group.flatMap(id=>Array.from({length:12},(_,j)=>[id,j]));
  const raw=await render(keys,216,12);
  rendered+=keys.length;
  const w=size*12,h=size*group.length;
  const data=await sharp(raw).resize(w,h).ensureAlpha().raw().toBuffer();
  for(let idx=0;idx<keys.length;idx++){
    const [,v]=keys[idx];
    const hash=crypto.createHash('sha256');
    for(let j=0;j<size;j++){
      const p=((Math.floor(idx/12)*size+j)*w+v*size)*4;
      hash.update(data.subarray(p,p+size*4));
    }
    const sig=hash.digest('hex');
    if(unique.has(sig))console.log('duplicate',keys[idx],unique.get(sig));
    unique.set(sig,keys[idx]);
  }
  const dst=sheets+'/v'+i/families+'.webp';
  const info=await sharp(data,{raw:{width:w,height:h,channels:4}}).webp({quality:96,alphaQuality:100,smartSubsample:true}).toFile(dst+'.tmp');
  fs.renameSync(dst+'.tmp',dst);
  console.log(dst,info.size,unique.size);
}
assert.equal(unique.size,rendered);
if(!partial)fs.writeFileSync(manifest,JSON.stringify({size,atlas}));
}
}

} finally {await browser.close();await server.close()}
