// Tint the blue cloth of a baked pose once. Retain the folds and leave
// highlights, metal, skin, masonry and the transparent silhouette untouched.
const poses=new Map<string,HTMLCanvasElement>();
const sources=new WeakMap<CanvasImageSource & object,number>();
let sequence=0;
export function realmCloth(source:CanvasImageSource,rect:number[],colour:string){
  if(!/^#[0-9a-f]{6}$/i.test(colour)||colour==='#3b6fd6')return;
  let id=sources.get(source);
  if(!id)sources.set(source,id=++sequence);
  const key=id+'/'+rect.join('/')+colour;
  const saved=poses.get(key);
  if(saved)return saved;
  const [x,y,w,h]=rect, out=document.createElement('canvas');
  out.width=w;out.height=h;
  const g=out.getContext('2d',{willReadFrequently:true})!;
  g.drawImage(source,x,y,w,h,0,0,w,h);
  const pixels=g.getImageData(0,0,w,h),data=pixels.data;
  const pigment=[1,3,5].map(i=>parseInt(colour.slice(i,i+2),16));
  for(let i=0;i<data.length;i+=4){
    const b=data[i+2],blue=b-Math.max(data[i],data[i+1]);
    if(blue<6||data[i+3]===0)continue;
    const weight=Math.min(1,(blue-6)/20);
    for(let k=0;k<3;k++)data[i+k]+=(pigment[k]*(b/182)-data[i+k])*weight;
  }
  g.putImageData(pixels,0,0);
  if(poses.size>=24)poses.delete(poses.keys().next().value!);
  poses.set(key,out);
  return out;
}
