// Run npx tsx scripts/art-check.ts after npm run sprites. Set ART_OUT to export both review sheets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import {design, variants} from '../src/world/kit';
import sprites from '../src/world/sprites.json';

const {size}=sprites;
const coords: Record<string,number[]> = sprites.atlas;
const familyNames = Object.keys(coords);
const pages: string[][] = [];
const glb = fs.readFileSync('src/world/valley.glb');
assert.equal(glb.toString('ascii',0,4), 'glTF');
assert.equal(glb.readUInt32LE(4),2);
assert.equal(glb.readUInt32LE(8),glb.length);
const gltf = JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
const meshes = new Set<string>();
for(const node of gltf.nodes){
  const m=gltf.meshes[node.mesh];
  if(!m)continue;
  assert(!meshes.has(node.name), 'Duplicate Blender object '+node.name);
  for(const p of m.primitives){
    for(const attr of ['POSITION','TEXCOORD_0','COLOR_0']){
      assert(gltf.accessors[p.attributes[attr]]?.count>0, node.name+' has no '+attr);
    }
  }
  meshes.add(node.name);
}
const frames = JSON.parse(fs.readFileSync('public/assets/atlas.json','utf8')).frames;
const worldFrames=Object.keys(frames).filter(id=>!/^fx_|^fire$|^clash$/.test(id));
assert.deepEqual(new Set(familyNames),new Set(worldFrames));
assert(variants>=10);
const recipes = new Map<string,string>();
const hashes = new Map<string,string>();
const alphaShapes = new Map<string,string>();
const used=new Set<string>();
for (const id of familyNames) {
  const [p,r]=coords[id];
  const rows=pages[p]??=[];
  assert(!rows[r],'Two families share a row in sheet '+p);
  rows[r]=id;
  for(let i=0;i<variants;i++){
    const parts=design(id,i), name=id+' #'+(i+1);
    assert(parts.length>0,name+' is empty');
    for(const piece of parts){
      assert(meshes.has(piece.key),name+' missing Blender mesh '+piece.key);
      used.add(piece.key);
      const {x,y,z,yaw,scale,sy}=piece;
      assert([x,y,z,yaw,scale,sy].every(Number.isFinite) && scale>0 && sy>0,name+' has bad transforms');
    }
    // Order of objects in the graph is irrelevant to whether the assembly differs.
    const sig=JSON.stringify(parts.map(m=>JSON.stringify(m)).sort());
    assert(!recipes.has(sig), name+' duplicates recipe '+recipes.get(sig));
    recipes.set(sig,name);
  }
}
const bundles=pages.map((_,p)=>fs.readFileSync('public/miniatures/v'+p+'.webp'));
let min=Infinity,max=0;
for(let p=0;p<pages.length;p++){
  const {data,info}=await sharp(bundles[p]).raw().toBuffer({resolveWithObject:true});
  const {width,height,channels}=info;
  assert.equal(channels,4);
  assert.equal(width,variants*size);
  assert.equal(height,pages[p].length*size);
  for (const [r,id] of pages[p].entries()){
    assert(id, 'Missing row '+r+' on page '+p);
    for(let v=0;v<variants;v++){
      const name=id+' #'+(v+1), frame=Buffer.alloc(size*size*channels),mask=Buffer.alloc(size*size);
      let visible=0;
      for(let y=0;y<size;y++){
        const offset=((r*size+y)*width+v*size)*channels;
        data.copy(frame, y*size*channels, offset, offset+size*channels);
        for(let x=0;x<size;x++){
          const px=y*size+x, base=px*channels;
          const a=frame[base+3];
          if(!a)frame.fill(0,base,base+3);
          if(a>=128){
            mask[px]=1;visible++;
            assert(x>0 && y>0 && x<size-1 && y<size-1, name+' touches its frame edge');
          }
        }
      }
      min=Math.min(min,visible);max=Math.max(max,visible);
      assert(visible>size*size*.01 && visible<size*size*.95, name+' has invalid coverage');
      const hash=createHash('sha256').update(frame).digest('hex');
      assert(!hashes.has(hash), name+' repeats visible pixels of '+hashes.get(hash));
      hashes.set(hash,name);
      const silhouette=createHash('sha256').update(mask).digest('hex');
      assert(!alphaShapes.has(silhouette), name+' repeats silhouette of '+alphaShapes.get(silhouette));
      alphaShapes.set(silhouette,name);
    }
  }
}
console.log({families:familyNames.length,variants,meshes:meshes.size,used:used.size,recipes:recipes.size,frames:hashes.size,alphaShapes:alphaShapes.size,min,max});

const label=(id:string)=>{
  const decor=['','Wildflowers','Berry bush','Reeds','Sheep','Cattle','Deer','Standing stones','Ruins','Shrine','Hay bales','Logs','Campsite','Fishing boat','Ducks','Poppies','Orchard'];
  const [kind,era]=id.split('_');
  if(kind==='decor')return decor[Number(era)];
  const keeps=['Timber hall','Gatehouse','Stone keep','Citadel'];
  if(kind==='keep')return keeps[Number(era)];
  const name=kind.match(/^keepr/) ? ['','Wolfmark','Staghold','Port Aurel'][Number(kind.slice(-1))] : kind[0].toUpperCase()+kind.slice(1);
  return name;
};
const note=(id:string)=>{
  const [kind,era]=id.split('_');
  if(kind==='decor')return 'DETAIL '+String(era).padStart(2,'0');
  if(/^keepr/.test(kind)) return era==='a'?'EARLY KEEP':'LATE KEEP';
  if(['hill','forest'].includes(kind))return 'STUDY '+(era??'1');
  if(kind==='cathedral')return era?'STAGE '+era:'COMPLETED';
  if(['site','rubble','ford','archers','militia','knights','siege'].includes(kind))return '';
  const tier=({e1:1,late:2,e3:3} as Record<string,number>)[era]??Number(era??0);
  return 'DESIGN '+String(tier+1).padStart(2,'0');
};
const no=(i:number)=>String(i+1).padStart(2,'0');
if(process.env.ART_OUT){
  const dir=process.env.ART_OUT;
  fs.mkdirSync(dir,{recursive:true});
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']});
  try{
    const page=await browser.newPage();
    const columns=variants*size, width=columns+320;
    const css=`<style>
    @font-face{font-family:Cinzel;src:url("data:font/woff2;base64,${fs.readFileSync('public/fonts/cinzel.woff2').toString('base64')}")}
    @page{size:${width}px ${pages[0].length*size+264}px;margin:0}
    *{box-sizing:border-box}html,body{margin:0;padding:0}
    body{font:24px 'Liberation Serif',serif;color:#33271d}
    section{background:linear-gradient(110deg,#f7efdb,#fff9eb 42%,#f6efdf);width:${width}px;padding:0 52px;break-after:page}
    section:last-child{break-after:auto}
    header,footer,.numbers,.row,aside{display:flex;align-items:center}
    header{height:145px;border-bottom:3px solid #a27132;gap:24px}
    .title{font:60px Cinzel;letter-spacing:-2px}
    .title span{color:#a36c32;font-size:83%}
    .deck{font-size:34px;font-style:italic;border-left:1px solid #a87d43;padding-left:28px;margin-left:7px}
    aside{margin-left:auto;gap:20px;font:600 19px 'Liberation Sans',sans-serif;letter-spacing:3px;color:#653e28}
    .numbers{height:48px;color:#884c2a;font-size:22px;border-bottom:1px solid #c8ae84}
    .numbers span{width:${size}px;text-align:center}
    .numbers strong{width:216px}
    .row{height:${size}px;box-shadow:inset 0 -1px #d8c3a0}
    .row:nth-child(even){background:#b9842c09}
    .label{width:216px;font-size:27px;font-weight:bold}
    .label small{display:block;font:600 15px 'Liberation Sans',sans-serif;letter-spacing:2.6px;color:#976436;margin-top:8px}
    .art{width:${columns}px;height:${size}px;overflow:hidden}
    img{display:block}
    footer{height:71px;justify-content:space-between;font-size:22px;color:#695039;border-top:2px solid #a27132}
    .caps{font:600 16px 'Liberation Sans',sans-serif;letter-spacing:2.2px}
    </style>`;
    const shield=`<svg width="64" height="81" viewBox="0 0 64 81"><path fill="#8e3626" stroke="#ba8c46" stroke-width="3" d="M3 6H61V44Q60 61 32 77Q4 61 3 44Z"/><path fill="#f5da99" d="M17 21H24V27H29V21H35V27H40V21H47V32H44V49H47V53H17V49H20V32H17ZM28 53H36V44A4 4 0 0 0 28 44Z" fill-rule="evenodd"/></svg>`;
    const urls=bundles.map(data=>'data:image/webp;base64,'+data.toString('base64'));
    const sheet=(ids:string[],p?:number)=>{
      const cover=p===undefined;
      const title=cover?'Valley variations':'World atlas';
      return `<section><header>${shield}<div class="title">Hearth <span>&amp;</span> Crown</div><div class="deck">${title}</div><aside>${cover?'SELECTED STUDIES':'PLATE '+no(p)+'  /  '+pages.length}</aside></header>
        <div class="numbers"><strong class="caps">SUBJECT</strong>${Array.from({length:variants},(_,i)=>'<span>'+no(i)+'</span>').join('')}</div>
        ${ids.map(id=>`<div class="row"><div class="label">${label(id)}${cover||!note(id)?'':'<small>'+note(id)+'</small>'}</div><div class="art"><img src="${urls[coords[id][0]]}" style="margin-top:-${coords[id][1]*size}px"></div></div>`).join('')}
        <footer><span>${cover?'Each column shows another version of the same six subjects.':'Sprite sheet '+no(p)+' of '+pages.length+'  ·  '+size+' × '+size+' pixels per frame'}</span><span class="caps">${familyNames.length} FAMILIES &nbsp; / &nbsp; ${variants} VARIATIONS EACH &nbsp; / &nbsp; ${hashes.size.toLocaleString('en-US')} SPRITES</span></footer></section>`;
    };
    const load=async(html:string)=>{
      await page.setContent('<!DOCTYPE html><title>Hearth &amp; Crown · World atlas</title>'+css+html);
      await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,i=>i.decode()))});
    };
    const cover=['keep_2','cottage_0','farm','market','forest','knights'];
    await page.setViewport({width,height:cover.length*size+264});
    await load(sheet(cover));
    await page.screenshot({path:path.join(dir,'Variations.png')});
    await load(pages.map((rows,i)=>sheet(rows,i)).join(''));
    await page.pdf({path:path.join(dir,'Hearth-and-Crown-World-Atlas.pdf'),printBackground:true,preferCSSPageSize:true});
    console.log('Exported preview and atlas to '+dir);
  } finally {await browser.close()}
}
