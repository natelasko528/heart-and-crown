// Repack the fallback from the final transparent thumbnails, including the
// original effect sprites. Keep the same cell indices across all renderers.
import assert from 'node:assert/strict';
import {readFile,rename} from 'node:fs/promises';
import sharp from 'sharp';
const root='public/assets';
const {frames}=JSON.parse(await readFile(root+'/atlas.json','utf8'));
const grid=await sharp(root+'/atlas.webp').metadata();
const layers=[];
for(const [name,[left,top,width,height]] of Object.entries(frames)){
  assert(left>=0 && top>=0 && left+width<=grid.width && top+height<=grid.height);
  const input=await sharp(root+'/img/'+name+'.webp')
    .resize(width,height,{fit:'contain',position:'south',background:'#00000000'}).png().toBuffer();
  layers.push({left,top,input});
}
assert(layers.length>0);
await sharp({create:{width:grid.width,height:grid.height,channels:4,background:'#00000000'}})
  .composite(layers).webp({quality:89,alphaQuality:92}).toFile(root+'/atlas.tmp.webp');
await rename(root+'/atlas.tmp.webp',root+'/atlas.webp');
console.log('Repacked',layers.length,'fallback cells');
