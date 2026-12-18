import * as THREE from 'three';

// A small, seamless height field. Its channels contain drift depth,
// wind-combed ridges and powder grain. Bake once per world and let the
// mip chain filter it for the tactical view and grazing first-person rays.
function powder(){
  const n=128, mask=n-1, pixels=new Uint8Array(4*n*n);
  let seed=0x3c2230d;
  const source=Float32Array.from({length:n*n},()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const smooth=(t:number)=>t*t*(3-2*t);
  const field=(u:number,v:number)=>{
    const i=Math.floor(u),j=Math.floor(v),x=smooth(u-i),y=smooth(v-j);
    const a=(j&mask)*n,b=((j+1)&mask)*n,l=i&mask,r=(i+1)&mask;
    return (source[a+l]*(1-x)+source[a+r]*x)*(1-y)+(source[b+l]*(1-x)+source[b+r]*x)*y;
  };
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n,v=j/n,base=field(4*u,4*v);
    const lump=field(16*u+base,16*v-base);
    const k=(j*n+i)*4;
    pixels[k]=255*(.59*base+.28*lump+.13*field(32*u,32*v));
    pixels[k+1]=255*(.56*field(8*u,32*v+3.4*base)+.44*field(17*u+lump,64*v+3*lump));
    pixels[k+2]=255*source[j*n+i];
    pixels[k+3]=255;
  }
  const texture=new THREE.DataTexture(pixels,n,n);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.needsUpdate=true;
  return texture;
}

type Program=Parameters<THREE.Material['onBeforeCompile']>[0];
export class SnowSurface {
  readonly amount={value:0};
  private layer={value:powder()};
  bind(shader:Program){
    shader.uniforms.snowPack=this.amount;
    shader.uniforms.powderMap=this.layer;
    shader.fragmentShader=`
      uniform float snowPack;
      uniform sampler2D powderMap;
      // In linear light. Soft blue in the troughs, neutral white on the
      // crests so the existing sun, shadow and moon colours still read.
      vec3 snowLight(vec3 layer,float grain){
        vec3 base=mix(vec3(.48,.57,.68),vec3(.86,.87,.85),layer.r);
        return base*(.86+.23*layer.g+.11*(layer.b-.5)+grain);
      }
    `+shader.fragmentShader;
  }
  dispose(){this.layer.value.dispose()}
}

// The mesh already interpolates rock, fertile field and soil. Snow builds
// on slopes first, then fills the lowlands. Keep paths churned and wet
// banks exposed. Modulate existing terrain relief rather than displacing
// the mesh away from the troops' feet.
export const landSnow=/* glsl */`
  if(snowPack>0.) {
    vec3 drift=texture2D(powderMap,bias*.315).rgb;
    vec3 layer=texture2D(powderMap,uv*.932+drift.r*.085).rgb;
    float amount=snowPack*capacity*(1.-.51*path);
    float crust=.19+.45*drift.r+.28*layer.r+.08*layer.b;
    float fine=clamp(dot(floorTone,vec3(.8,1.85,.35)),0.,1.);
    float coverage=smoothstep(.015,.32,amount+.57*(crust-.56)+.13*(fine-.45)-.12);
    coverage*=smoothstep(0.,.12,snowPack)*(1.-bank)*(1.-ground.z);
    vec3 ice=snowLight(mix(layer,drift,.38),.12*(fine-.5));
    // vColor carries the contact shadows beneath groves and buildings.
    float shade=clamp(vColor.g+.14*(vColor.r-vColor.b),.28,1.06);
    float cover=coverage*(.87+.13*smoothstep(.48,.81,amount));
    diffuseColor.rgb=mix(diffuseColor.rgb,ice*shade,cover);
    heightDetail=mix(heightDetail,.006*layer.g+.013*drift.r+.003*layer.b+.004*coverage,cover);
  }
`;

// Work in local coordinates so the cap follows a swaying bough rather
// than sliding through its leaves. Each instance supplies a different
// offset into the noise texture. Preserve paint and visibility multipliers.
export const modelSnow=/* glsl */`
  // Wildflowers and grass use an otherwise empty atlas strip. Their
  // petals bleach first, the lower blades stay dark above the snowline.
  if(snowPack>0. && abs(atlasUV.x-2.75)<.001){
    vec3 frost=mix(vec3(.065,.081,.069),vec3(.49,.53,.54),smoothstep(.02,.09,localPoint.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,frost*min(1.,snowAnchor.w),smoothstep(.02,.75,snowPack));
  }
  if(snowPack>0. && (atlasUV.x<2. || atlasUV.x>3.9)) {
    vec3 plane=cross(dFdx(localPoint),dFdy(localPoint));
    float up=plane.y*inversesqrt(max(dot(plane,plane),1e-23))*(gl_FrontFacing?1.:-1.);
    bool landscape=atlasUV.x>=1. && atlasUV.x<2.;
    bool branches=landscape && st.x>.5 && st.y>.5;
    bool rock=landscape && st.x<.5 && st.y>.5;
    bool bridge=atlasUV.x>3.9;
    bool yard=landscape && st.x<.5 && st.y<.5;
    vec2 place=localPoint.xz+localPoint.y*vec2(.25,.37)+snowAnchor.xz;
    vec3 layer=texture2D(powderMap,place*1.54).rgb;
    float pore=clamp(2.8*dot(diffuseColor.rgb,luma)/max(.12,snowAnchor.w),0.,1.);
    // Mirrored roof panels and folded leaf triangles have mixed winding.
    float upward=(branches || (atlasUV.x<1. && localPoint.y>.19))?abs(up):up;
    float charge=snowPack*(rock?1.:branches?.57:yard?.47:bridge?.39:.74);
    float falloff=branches?.20:.40;
    float coat=smoothstep(.07,.46,charge+.45*(layer.r-.5)+.24*(pore-.52)-falloff*(1.-upward));
    coat*=smoothstep(.08,.56,upward);
    if(branches)coat*=.29+.60*smoothstep(.1,.78,localPoint.y);
    if(bridge)coat*=smoothstep(-.02,.095,localPoint.y);
    if(rock)coat*=.73+.27*smoothstep(.03,.23,localPoint.y);
    vec3 frost=snowLight(layer,.15*(pore-.58))*min(1.,snowAnchor.w);
    float mantle=coat*smoothstep(0.,.13,snowPack);
    diffuseColor.rgb=mix(diffuseColor.rgb,frost,mantle);
    heightDetail=mix(heightDetail,.004*layer.g+.002*layer.b+.002*pore+.003*coat,mantle);
  }
`;
