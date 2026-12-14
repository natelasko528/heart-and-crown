import * as T3 from 'three';
import {random} from './ground';

// Bake a periodic wave spectrum once. Each component has a different phase,
// wavelength and direction. Mipmaps filter out distant wavelets as we zoom out.
function waveField(){
  const n=256,tau=Math.PI*2/n;
  const data=new Uint8ClampedArray(n*n*4),field=new Float32Array(data.length);
  const row=new Float32Array(n),cosine=new Float32Array(n);
  for(let k=0;k<92;k++){
    const theta=(random(k,0)-.5)*2.5;
    const long=k<28;
    const frequency=long?1+random(k,1)*7:7+random(k,2)**2*38;
    const u=Math.round(Math.sin(theta)*frequency*.75),v=Math.round(Math.cos(theta)*frequency);
    for(let x=0;x<n;x++){
      row[x]=Math.sin(tau*u*x);
      cosine[x]=Math.cos(tau*u*x);
    }
    for(let y=0;y<n;y++){
      const angle=tau*(v*y+n*random(k,3)),s=Math.sin(angle),c=Math.cos(angle);
      for(let x=0,i=4*y*n;x<n;x++,i+=4){
        const wave=(row[x]*c+cosine[x]*s)*(long?12:8.8);
        field[i]+=wave*u/frequency;
        field[i+1]+=wave*v/frequency;
        if(long)field[i+2]+=wave;
        else field[i+3]+=wave;
      }
    }
  }
  for(let i=0;i<data.length;i++)data[i]=128+field[i];
  const map=new T3.DataTexture(new Uint8Array(data.buffer),n,n);
  map.wrapS=map.wrapT=T3.RepeatWrapping;
  map.minFilter=T3.LinearMipmapLinearFilter;
  map.magFilter=T3.LinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}
const waterShader=`
  varying vec4 channel;
  varying vec2 stream;
  uniform float phase;
  uniform vec4 sky;
  uniform sampler2D waves, bed;
  vec4 ripple(vec2 q){
    return texture2D(waves,q)-.5;
  }
  // Cross-fade two samples in motion so the moving texture follows the
  // current at bends without stretching as simulation time accumulates.
  vec4 advect(vec2 p,vec2 velocity){
    float f=fract(phase*.32);
    vec2 q=p-velocity*(f-.5);
    vec2 q2=p-velocity*(fract(f+.5)-.5);
    return mix(ripple(q),ripple(q2+.371),abs(f*2.-1.));
  }
  float rainfall(vec2 point,float speed){
    vec2 cell=floor(point);
    vec3 k=fract(cell.xyx*vec3(.1031,.1030,.0973));
    k+=dot(k,k.yzx+33.33);
    vec3 rnd=fract((k.xxy+k.yzz)*k.zyx);
    vec2 d=fract(point)-.25-.50*rnd.xy;
    float t=fract(phase*speed+rnd.z);
    float crest=1.-smoothstep(.0,.049,abs(length(d)-.265*t));
    return crest*(1.-t)*(1.-t);
  }
`;
const shade=`
  float depth=channel.z;
  if(depth<0.)discard;
  float wind=sky.x,rain=sky.y,cloud=sky.z,dusk=sky.w;
  vec2 p=stream;
  vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
  float deep=smoothstep(.0,.133,depth);
  vec2 flow=channel.xy*(.75+.25*deep);
  vec4 swell=ripple(p*.34-phase*vec2(.012,.016));
  vec2 warp=.075*swell.xy;
  mat2 turn=mat2(.847,.532,-.532,.847);
  vec4 rolling=advect(p*vec2(.62,1.12)+warp,flow*vec2(.29,.48));
  vec4 wave=ripple((turn*p)*vec2(.95,2.42)+.09*rolling.xy-phase*vec2(.039,.092));
  vec4 fine=ripple((turn*p.yx)*vec2(2.95,5.4)-.15*warp+phase*vec2(.038,.13));
  float swellScale=.61+.81*wind;
  vec2 slope=(.16*swell.xy+.52*rolling.xy+.48*wave.xy+.29*fine.xy)*swellScale;
  vec3 norm=normalize(vec3(slope.x,1.,slope.y));
  vec3 reflection=reflect(-eye,norm);
  float grazing=1.-max(0.,dot(eye,norm));
  float canopy=clamp(channel.w*1.82,0.,.86);
  float pearl=clamp(.52+rolling.b+.71*swell.b+.32*wave.b,0.,1.);
  vec3 pool=mix(vec3(.008,.04,.046),vec3(.023,.141,.151),pearl);
  // Refract a submerged mineral bed in shallow water. Keep the centre deep.
  vec2 bedUV=p*1.38+slope*.14*deep;
  vec3 stones=texture2D(bed,.018+.464*abs(fract(bedUV*.5)*2.-1.)+vec2(0.,.5)).rgb;
  vec3 shoal=stones*vec3(.55,.78,.56)+vec3(.017,.042,.032);
  vec3 albedo=mix(shoal,pool,smoothstep(.005,.118,depth+.011*rolling.b));
  float shore=1.-smoothstep(.0,.09,depth);
  float light=1.-.48*canopy;
  float shimmer=smoothstep(.31,.94,reflection.y+.28*wave.b);
  vec3 skylight=mix(vec3(.025,.064,.062),vec3(.265,.525,.76),shimmer);
  skylight=mix(skylight,vec3(.32,.43,.50),cloud*.75);
  skylight=mix(skylight,vec3(.84,.38,.16),dusk*.85);
  float flicker=smoothstep(.24,.58,rolling.a*.68+wave.a*.55+fine.a*.32);
  float fresnel=.016+.057*shimmer+.48*grazing*grazing;
  vec3 halfLight=normalize(vec3(-.11,.98,.18)+eye*.12);
  float sparkle=pow(max(0.,dot(norm,halfLight)),62.);
  // Dark treelines, sky breaks and a broken band of sunlight across the facets.
  float mirror=smoothstep(.3,.79,reflection.y+.28*rolling.b+.31*swell.b-.55*canopy);
  skylight*=mix(.12,1.16,mirror);
  albedo*=.73+.27*mirror;
  vec3 glint=mix(vec3(1.0,.89,.67),vec3(.68,.85,.99),cloud);
  float shine=(.075*sparkle*sparkle+.64*pow(sparkle,9.))*(1.-cloud*.82);
  float ripples=0.;
  if(rain>.01)ripples=rain*(rainfall(p*8.5,1.36)+.71*rainfall(p*12.6,1.8));
  float sheet=smoothstep(.25,.58,abs(slope.y)+.12*wave.a);
  float crest=(.035+.16*wind)*sheet+(.17+.41*wind)*flicker+.4*ripples;
  vec3 lake=mix(albedo,skylight,fresnel*(1.-.66*shore));
  lake+=vec3(.075,.13,.16)*(.12+.54*deep)*smoothstep(.67,.98,reflection.y+.15*swell.b)*(.56+.5*wave.b);
  lake+=glint*(shine+crest)*(.35+.65*deep);
  diffuseColor.rgb=lake*light*(1.-shore*.25);
`;
export function waterMaterial(phase:{value:number},bed:T3.Texture,sky={value:new T3.Vector4(.23,0,.05,0)}){
  const mat=new T3.MeshLambertMaterial();
  const waves=waveField();
  mat.addEventListener('dispose',()=>waves.dispose());
  mat.customProgramCacheKey=()=>'current';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{phase,sky,waves:{value:waves},bed:{value:bed}});
    shader.vertexShader='attribute vec4 current; varying vec4 channel; varying vec2 stream;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      channel=current;
      stream=position.xz;
    `);
    shader.fragmentShader=waterShader+shader.fragmentShader.replace('#include <color_fragment>',shade);
  };
  return mat;
}
