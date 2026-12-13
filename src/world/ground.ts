import * as T3 from 'three';
import { T } from '../sim/data';
import type { State } from '../sim/sim';
export type MapData=Pick<State,'w'|'h'|'seed'|'terrain'|'explored'|'bAt'>;
export function random(x:number,y:number,s=0) {
  let k=Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(s,253631);
  k=Math.imul(k^(k>>>15),0x2c1b3c6d);
  return ((k^(k>>>12))>>>0)/4294967296;
}
export function altitude(land:MapData,x:number,z:number) {
  const i=Math.floor(x)+land.w*Math.floor(z);
  if(!land.explored[i])return 0;
  switch(land.terrain[i]) {
    case T.FORD: case T.WATER:return -.072;
    case T.HILL:return .119;
    default:return 0;
  }
}
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
export function groundGeometry(s:MapData) {
  const pos:number[]=[], colours:number[]=[], weights:number[]=[], faces:number[]=[];
  const n=5;
  // Only explored squares contribute to the mesh, including at the edge of the river.
  const known=(x:number,y:number)=>x>=0&&y>=0&&x<s.w&&y<s.h&&s.explored[x+y*s.w];
  for(let z=0;z<s.h;z++)for(let x=0;x<s.w;x++){
    if(!known(x,z)) continue;
    const base=pos.length/3;
    for(let b=0;b<=n;b++)for(let a=0;a<=n;a++){
      const u=x*n+a,v=z*n+b, ox=random(u,v,5)-.5,oy=random(u,v,7)-.5;
      const px=u/n+ox*.072,pz=v/n+oy*.072;
      let w=0,wet=0,hill=0,soil=0,shade=0,cliff=0,woods=0,field=0;
      const ix=Math.floor(px-.5),iz=Math.floor(pz-.5);
      for(let j=iz;j<iz+2;j++)for(let i=ix;i<ix+2;i++) {
        const d=Math.hypot(px-i-.5,pz-j-.5);
        const f=Math.max(0,1.025-d)**2;
        if(!known(i,j)){cliff+=f;continue}
        const k=i+j*s.w,t=s.terrain[k];w+=f;
        if(t===T.WATER||t===T.FORD)wet+=f;
        if(t===T.HILL)hill+=f;
        if(t===T.FERTILE)field+=f;
        if(t===T.FOREST)woods+=f;
        if(s.bAt[k] && t!==T.WATER){
          soil=Math.max(soil,clamp((.66-d)*5));
          shade=Math.max(shade,.51*clamp((.56-d)*5));
          if(known(i+1,j)&&s.bAt[k+1]&&s.terrain[k+1]!==T.WATER&&px>i+.5)soil=Math.max(soil,clamp((.15-Math.abs(pz-j-.5))*23));
          if(known(i,j+1)&&s.bAt[k+s.w]&&s.terrain[k+s.w]!==T.WATER&&pz>j+.5)soil=Math.max(soil,clamp((.15-Math.abs(px-i-.5))*23));
        }
      }
      const edge=clamp(cliff/(w+cliff+.0001)*2.14-.09);
      w=Math.max(.00001,w);wet/=w;hill/=w;woods/=w;field/=w;
      const grain=random(u,v,76);
      const path=clamp(soil+.07*ox+wet*.64+woods*.24);
      const h=hill*.119-.23*wet*wet+(grain-.5)*(.038+.112*hill)*(1-soil)-edge**3*(.34+grain*.17);
      const l=(.85+.14*Math.sin(px*2.43+pz*.98)+.09*oy+.17*grain)*(1-.43*woods-shade);
      pos.push(px,h,pz);
      colours.push(l*(1+field*.61),l*(1-field*.12),l*(1-field*.23));
      weights.push(path,clamp(hill*.84+edge*edge),edge);
      if(a<n&&b<n){
        const start=base+a+b*(n+1),next=start+n+1;
        faces.push(start,next,start+1,next,next+1,start+1);
      }
    }
  }
  const geo=new T3.BufferGeometry();
  geo.setAttribute('position',new T3.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T3.Float32BufferAttribute(colours,3));
  geo.setAttribute('weights',new T3.Float32BufferAttribute(weights,3));
  geo.setIndex(faces);geo.computeVertexNormals();
  return geo;
}
export function groundMaterial(map:T3.Texture) {
  const mat=new T3.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.earth={value:map};
    shader.vertexShader='attribute vec3 weights; varying vec3 ground; varying vec2 coords;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coords=position.xz;
      ground=weights;
    `);
    shader.fragmentShader=`
      varying vec3 ground;varying vec2 coords;
      uniform sampler2D earth;
      vec2 wrap(vec2 p){return .018+.464*abs(fract(p*.5)*2.-1.);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 uv=coords*vec2(1.,1.11)+.016*sin(coords.yx*7.);
        vec3 grass=texture2D(earth,wrap(uv*.544)).rgb;
        vec3 road=texture2D(earth,wrap(uv*.98)+vec2(.5,0.)).rgb;
        vec3 hill=texture2D(earth,wrap(uv*.74)+vec2(0.,.5)).rgb;
        float value=dot(grass,vec3(.22,.63,.15));
        vec3 meadow=mix(grass,vec3(value),.31)*vec3(1.76,1.03,.83);
        float path=smoothstep(.06,.99,ground.x+grass.g*.26);
        diffuseColor.rgb*=mix(mix(meadow,road*1.26,path),hill,ground.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.106,.138,.15),ground.z*ground.z);
      `);
  };
  return mat;
}
// The lower plane is mist outside the explored shelf. A second, clipped surface
// at the river level only occurs under explored water and its banks.
export function waterGeometry(s:MapData){
  const vs:number[]=[];
  for(let i=0;i<s.w*s.h;i++){
    if(!s.explored[i]||![4,5].includes(s.terrain[i]))continue;
    const x=i%s.w,z=Math.floor(i/s.w);
    vs.push(x,0,z,x,0,z+1,x+1,0,z,x+1,0,z,x,0,z+1,x+1,0,z+1);
  }
  const geo=new T3.BufferGeometry();
  geo.setAttribute('position',new T3.Float32BufferAttribute(vs,3));
  geo.computeVertexNormals();return geo;
}
export function waterMaterial(phase:{value:number},mist=false){
  const mat=new T3.MeshLambertMaterial({color:mist?0x6d8893:0x548889});
  mat.customProgramCacheKey=()=>mist?'mist':'river';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.phase=phase;
    shader.vertexShader='varying vec3 pos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      pos=position;
    `);
    // The unexplored shelf uses only world coordinates and the animation
    // clock. No hidden terrain, buildings or troops influence the clouds.
    const clouds=mist?`
      float mistHash(vec2 p) {
        vec3 h=fract(p.xyx*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float mistNoise(vec2 p) {
        vec2 a=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(mistHash(a),mistHash(a+vec2(1.,0.)),u.x),
                   mix(mistHash(a+vec2(0.,1.)),mistHash(a+1.),u.x),u.y);
      }
    `:'';
    shader.fragmentShader=clouds+'varying vec3 pos;uniform float phase;\n'+shader.fragmentShader.replace('#include <color_fragment>',mist?`
      vec2 drift=vec2(-.035,.013)*phase;
      vec2 p=pos.xy*vec2(.81,1.04)+drift;
      mat2 curl=mat2(1.42,-1.56,1.56,1.42);
      float broad=mistNoise(p);
      vec2 swirls=curl*p+vec2(broad,-broad);
      float body=.50*broad+.29*mistNoise(swirls)+.15*mistNoise(curl*swirls-drift*.9);
      body+=.06*mistNoise(curl*curl*swirls+drift*2.);
      float ray=smoothstep(.22,.86,body);
      diffuseColor.rgb=mix(vec3(.016,.037,.054),vec3(.20,.292,.315),ray*ray);
    `:`
      float a=cos(pos.x*57.+phase*1.1+pos.z*3.);
      float b=sin(pos.z*112.+a+.4*cos(pos.x*76.)-phase*2.);
      float glow=pow(max(0.,a*.26+b*.74),9.);
      diffuseColor.rgb=vec3(.057,.201,.237)*(.96+.22*b+.22*cos(pos.z*5.+pos.x*3.)) + glow*vec3(.71,.61,.41);`);
  };
  return mat;
}
