import { altitude } from './altitude';
export { altitude };
import { surfaceWindow, type GroundWindow } from './terrain-window';
import { snowTerrain } from '../sim/snow';
import { landSnow, type SnowSurface } from './snow-surface';
import { relief } from './material-relief';
import { heightSampler } from './company-ground';
import * as T3 from 'three';
import { T } from '../sim/data';
import type { State } from '../sim/sim';
export type MapData=Pick<State,'w'|'h'|'seed'|'terrain'|'explored'|'bAt'>;
export function random(x:number,y:number,s=0) {
  let k=Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(s,253631);
  k=Math.imul(k^(k>>>15),0x2c1b3c6d);
  return ((k^(k>>>12))>>>0)/4294967296;
}
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
export const RIVER_LEVEL=-.067;
const smooth=(x:number)=>x*x*(3-2*x);
function noise(x:number,z:number,seed:number){
  const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
  return (1-v)*((1-u)*random(i,j,seed)+u*random(i+1,j,seed))
    +v*((1-u)*random(i,j+1,seed)+u*random(i+1,j+1,seed))-.5;
}

export type Scenery={x:number;z:number;id:string;v:number;size:number;angle:number;y?:number;stretch?:number};
export function landscape(s:MapData) {
  const bases=new Int32Array(s.w*s.h).fill(-1);
  const settling:number[]=[];
  const openDepth=snowTerrain(T.GRASS),hillDepth=snowTerrain(T.HILL),woodDepth=snowTerrain(T.FOREST);
  const pos:number[]=[],colours:number[]=[],weights:number[]=[],faces:number[]=[];
  const waterPos:number[]=[],current:number[]=[],surface:number[]=[],banks:Scenery[]=[];
  const known=(x:number,y:number)=>x>=0&&y>=0&&x<s.w&&y<s.h&&s.explored[x+y*s.w];
  const channel=(x:number,z:number)=>known(x,z)&&(s.terrain[x+z*s.w]===T.WATER||s.terrain[x+z*s.w]===T.FORD);
  const fine=new Uint8Array(s.w*s.h),dx=new Float32Array(fine.length),dz=new Float32Array(fine.length);
  for(let z=0;z<s.h;z++)for(let x=0;x<s.w;x++){
    if(!channel(x,z))continue;
    // A wider neighbourhood gives the current a tangent through staggered bends.
    let xx=0,zz=0,xz=0,open=true;
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      if(Math.abs(i)<=1&&Math.abs(j)<=1){
        if(!channel(x+i,z+j))open=false;
        if(known(x+i,z+j))fine[x+i+(z+j)*s.w] ||= 1;
      }
      if(!channel(x+i,z+j))continue;
      const k=1/(1+i*i+j*j);
      xx+=i*i*k;zz+=j*j*k;xz+=i*j*k;
    }
    // Open water has no bank contour to trace. Keep the same shader
    // detail with a quarter of the geometry away from the shore.
    if(open)fine[x+z*s.w]=2;
    const slope=xz/Math.max(1,xx,zz);
    dx[x+z*s.w]=xx>=zz?1:slope;
    dz[x+z*s.w]=xx>=zz?slope:1;
  }
  const floorStarts=new Uint32Array(s.w*s.h+1),riverStarts=new Uint32Array(s.w*s.h+1);
  const detailed=(x:number,z:number)=>known(x,z)&&fine[x+z*s.w]===1;
  for(let z=0;z<s.h;z++)for(let x=0;x<s.w;x++){
    floorStarts[x+z*s.w]=faces.length;riverStarts[x+z*s.w]=surface.length;
    if(!known(x,z))continue;
    const base=pos.length/3,riverBase=waterPos.length/3;
    bases[x+z*s.w]=base;
    const shore=fine[x+z*s.w],n=detailed(x,z)?10:5;
    for(let b=0;b<=n;b++)for(let a=0;a<=n;a++){
      // Collapse odd boundary samples where two mesh resolutions meet.
      let u=x*10+a*(10/n),v=z*10+b*(10/n);
      if(u%2&&(!b&&!detailed(x,z-1)||b===n&&!detailed(x,z+1)))u--;
      if(v%2&&(!a&&!detailed(x-1,z)||a===n&&!detailed(x+1,z)))v--;
      const ox=random(u,v,5)-.5,oy=random(u,v,7)-.5;
      const px=u/10+ox*.062,pz=v/10+oy*.062;
      let w=0,hill=0,soil=0,shade=0,cliff=0,woods=0,field=0;
      const ix=Math.floor(px-.5),iz=Math.floor(pz-.5);
      for(let j=iz;j<iz+2;j++)for(let i=ix;i<ix+2;i++) {
        const d=Math.hypot(px-i-.5,pz-j-.5);
        const f=Math.max(0,1.025-d)**2;
        if(!known(i,j)){cliff+=f;continue}
        const k=i+j*s.w,t=s.terrain[k];w+=f;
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
      w=Math.max(.00001,w);hill/=w;woods/=w;field/=w;
      const grain=random(u,v,76);
      let wet=0,flowX=0,flowZ=0,shadow=0,contact=0;
      if(shore){
        // Compact radial kernel rounds a tiled channel without reading through fog.
        let total=0,ford=0,lane=2;
        const cx=Math.floor(px),cz=Math.floor(pz);
        for(let j=cz-1;j<=cz+1;j++)for(let i=cx-1;i<=cx+1;i++){
          if(!known(i,j))continue;
          const f=Math.max(0,1-((px-i-.5)**2+(pz-j-.5)**2)*.54)**3;
          const k=i+j*s.w;
          total+=f;
          if(channel(i,j)){
            wet+=f;flowX+=dx[k]*f;flowZ+=dz[k]*f;
            // Distance to the navigable centre line, including the gaps
            // between successive tile centres. Keep two passing hulls
            // clear of the bank even at the narrowest point of a bend.
            const u=px-i-.5,v=pz-j-.5;
            const du=channel(i+Math.sign(u),j)?Math.max(0,Math.abs(u)-.5):u;
            const dv=channel(i,j+Math.sign(v))?Math.max(0,Math.abs(v)-.5):v;
            lane=Math.min(lane,du*du+v*v,u*u+dv*dv);
            if(s.terrain[k]===T.FORD) {
              ford+=f;
              // The bridge spans the channel. Darken below the deck and
              // feather the occlusion out past each post, even at night.
              const across=channel(i-1,j)||channel(i+1,j);
              const u=Math.abs(px-i-.5),v=Math.abs(pz-j-.5);
              const d=Math.hypot(Math.max(0,(across?u:v)-.19),Math.max(0,(across?v:u)-.46));
              contact=Math.max(contact,1-smooth(clamp(d/.22)));
            } else if(s.bAt[k]) {
              contact=Math.max(contact,1-smooth(clamp((Math.hypot(px-i-.5,pz-j-.5)-.3)/.39)));
            }
          } else if(s.terrain[k]===T.FOREST||s.terrain[k]===T.HILL||s.bAt[k])shadow+=f;
        }
        if(wet>0){
          flowX/=wet;flowZ/=wet;shadow/=total;
          const ripple=.59*noise(px*.81,pz*.81,s.seed)+.25*noise(px*2.1,pz*2.1,s.seed+9)
            +.117*noise(px*3.69,pz*3.69,s.seed+16);
          const irregular=Math.max(-.32,Math.min(.32,ripple))*(1-.76*ford/wet)+.056*(grain-.5);
          const clearance=.54+.105*noise(px*1.69,pz*1.69,s.seed+57);
          const navigable=1-smooth(clamp((Math.sqrt(lane)-clearance+.23)/.51));
          wet=Math.max(navigable,clamp(wet/total+irregular*.78));
        }
      }
      const cut=smooth(clamp((wet-.13)*1.25));
      const path=clamp(soil+.07*ox+wet*.52+woods*.24);
      const bed=hill*.119*(1-cut)**3-.212*cut+(grain-.5)*(.038+.112*hill)*(1-soil)*(1-cut);
      const h=bed-edge**3*(.34+grain*.17);
      const l=(.92+.21*noise(px*.71,pz*.71,s.seed+151)+.07*oy+.14*grain)*(1-.43*woods-shade)*(1-.62*contact);
      pos.push(px,h,pz);
      colours.push(l*(1+field*.61),l*(1-field*.12),l*(1-field*.23));
      // Snow capacity uses the same terrain weighting as the simulation,
      // smoothed at tile boundaries, with one byte per terrain vertex.
      settling.push(Math.round(255*(openDepth+(hillDepth-openDepth)*hill+(woodDepth-openDepth)*woods)));
      weights.push(path,clamp(hill*.84+edge*edge),edge,cut);
      if(shore){
        const depth=RIVER_LEVEL-bed;
        waterPos.push(px,0,pz);current.push(flowX,flowZ,depth,shadow+contact);
        // Nest small clusters into the actual bank contour, never in the sailing lane.
        if(a<n&&b<n&&Math.abs(depth)<.036&&edge<.12&&!s.bAt[x+z*s.w]){
          const r=random(u,v,s.seed+42);
          if(r<.42)banks.push({id:'rock'+Math.floor(random(u,v)*6),v:0,x:px,z:pz,y:bed-.012,
            angle:grain*6.28,size:.071+.32*(r/.42)**2,stretch:.36+.43*grain});
          if(r>.68&&depth<.005)banks.push({id:'tuft',v:0,x:px,z:pz,y:bed-.013,
            angle:grain*6.28,size:.46+grain*.33,stretch:1.16+.66*grain});
        }
      }
      if(a<n&&b<n){
        const start=base+a+b*(n+1),next=start+n+1;
        faces.push(start,next,start+1,next,next+1,start+1);
      }
    }
    if(shore)for(let i=riverBase;i<waterPos.length/3-n-1;i++){
      if((i-riverBase)%(n+1)===n)continue;
      const j=i+n+1;
      if(Math.max(current[4*i+2],current[4*i+6],current[4*j+2],current[4*j+6])>=0)
        surface.push(i,j,i+1,j,j+1,i+1);
    }
  }
  const ground=new T3.BufferGeometry();
  ground.setAttribute('position',new T3.Float32BufferAttribute(pos,3));
  ground.setAttribute('color',new T3.Float32BufferAttribute(colours,3));
  ground.setAttribute('settling',new T3.Uint8BufferAttribute(settling,1,true));
  ground.setAttribute('weights',new T3.Float32BufferAttribute(weights,4));
  ground.setIndex(faces);ground.computeVertexNormals();
  const water=new T3.BufferGeometry();
  water.setAttribute('position',new T3.Float32BufferAttribute(waterPos,3));
  water.setAttribute('current',new T3.Float32BufferAttribute(current,4));
  water.setIndex(surface);water.computeVertexNormals();
  floorStarts[s.w*s.h]=faces.length;riverStarts[s.w*s.h]=surface.length;
  const floor=surfaceWindow(ground,floorStarts,s.w),river=surfaceWindow(water,riverStarts,s.w);
  const crop=(area?:GroundWindow)=>{floor(area);river(area)};
  return {ground,water,banks,crop,heightAt:heightSampler(s.w,bases,fine,ground.getAttribute('position'))};
}
export type StreetLayer={map:{value:T3.Texture};size:{value:T3.Vector2}};
export function groundMaterial(map:T3.Texture,snow?:SnowSurface,streets?:StreetLayer) {
  const mat=new T3.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.earth={value:map};
    if(streets){shader.uniforms.streets=streets.map;shader.uniforms.span=streets.size}
    shader.vertexShader='attribute float settling;varying float capacity;attribute vec4 weights; varying vec4 ground; varying vec2 coords;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      coords=position.xz;
      ground=weights;capacity=settling;
    `);
    shader.fragmentShader=`
      varying float capacity;varying vec4 ground;varying vec2 coords;
      uniform sampler2D earth;
      ${streets?'uniform sampler2D streets;uniform vec2 span;':''}
      vec2 wrap(vec2 p){return .018+.464*abs(fract(p*.5)*2.-1.);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        // Two rotated samples break up recognizable patches and hide
        // mirror axes. Coordinates stay fixed to the world under the camera.
        vec2 uv=coords+vec2(.047,.058)*sin(coords.yx*3.7+.73*sin(coords*2.));
        vec2 bias=mat2(.8,.6,-.6,.8)*coords+vec2(.271,.759);
        vec3 turf=texture2D(earth,wrap(uv*.68)).rgb;
        vec3 thatch=texture2D(earth,wrap(bias*1.17)).rgb;
        vec3 road=texture2D(earth,wrap(bias*.87)+vec2(.5,0.)).rgb;
        vec3 hill=texture2D(earth,wrap(uv*.71)+vec2(0.,.5)).rgb;
        float variation=.5+.26*sin(uv.x*2.18+uv.y*1.19)+.24*sin(bias.y*4.9);
        vec3 grass=mix(turf,thatch,.16+.31*variation);
        float value=dot(grass,vec3(.22,.63,.15));
        vec3 meadow=mix(grass,vec3(value),.26)*mix(vec3(1.05,1.08,.74),vec3(1.48,1.06,.83),variation);
        float path=smoothstep(.08,.96,ground.x+.26*(grass.g-.11)+.18*(road.r-.12));
        vec3 floorTone=mix(mix(meadow,road*1.18,path),hill,ground.y);
        float bank=smoothstep(.025,.32,ground.w+.06*(hill.r-grass.g));
        vec3 shingle=mix(road,hill,.54)*vec3(.76,.73,.62);
        float heightDetail=dot(floorTone,vec3(.25,.62,.13))*mix(.008,.016,ground.y)*(1.-bank);
        diffuseColor.rgb=mix(diffuseColor.rgb*floorTone,shingle,bank);
        ${streets?`
        // Lanes, cobbles and furrows, painted once per change of the town.
        vec4 town=texture2D(streets,coords/span);
        diffuseColor.rgb=mix(diffuseColor.rgb,town.rgb*(.84+.62*grass.g),town.a*(1.-bank));
        path=max(path,min(1.5,town.a*1.6)); // trodden lanes hold less snow
        `:''}
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.106,.138,.15),ground.z*ground.z);
        ${snow?landSnow:''}
      `).replace('#include <normal_fragment_maps>',relief);
    snow?.bind(shader);
  };
  return mat;
}
export function mistMaterial(phase:{value:number}){
  const mat=new T3.MeshLambertMaterial();
  mat.customProgramCacheKey=()=>'mist';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.phase=phase;
    shader.vertexShader='varying vec3 pos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      pos=position;
    `);
    // The unexplored shelf uses only world coordinates and the animation
    // clock. No hidden terrain, buildings or troops influence the clouds.
    const clouds=`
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
    `;
    shader.fragmentShader=clouds+'varying vec3 pos;uniform float phase;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 drift=vec2(-.035,.013)*phase;
      vec2 p=pos.xy*vec2(.81,1.04)+drift;
      mat2 curl=mat2(1.42,-1.56,1.56,1.42);
      float broad=mistNoise(p);
      vec2 swirls=curl*p+vec2(broad,-broad);
      float body=.50*broad+.29*mistNoise(swirls)+.15*mistNoise(curl*swirls-drift*.9);
      body+=.06*mistNoise(curl*curl*swirls+drift*2.);
      float ray=smoothstep(.22,.86,body);
      diffuseColor.rgb=mix(vec3(.016,.037,.054),vec3(.20,.292,.315),ray*ray);
    `);
  };
  return mat;
}
