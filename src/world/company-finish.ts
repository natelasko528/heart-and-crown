import * as THREE from 'three';

// A single small repeating swatch supplies brushed metal, dyed wool, timber
// and leather. Project from the rest position so grain moves with the fabric.
export function companyFinish(){
  const n=128, bytes=new Uint8Array(n*n*4);
  let sample=371;
  const random=()=>((sample=Math.imul(sample,1664525)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<n;y++){
    const line=35*random();
    for(let x=0;x<n;x++){
      const i=(y*n+x)*4;
      bytes[i]=151+line+66*random();
      bytes[i+1]=132+58*random()+47*((x+y)%2);
      bytes[i+2]=145+24*Math.cos(.0490874*x*17+Math.sin(y*.05))+50*random();
      bytes[i+3]=117+126*random();
    }
  }
  for(let i=0;i<65;i++){
    const x=random()*n,y=random()*n, slope=random()-.5;
    for(let t=0;t<6+random()*24;t++){
      const index=(((Math.floor(y+slope*t)+n)%n)*n+Math.floor(x+t)%n)*4;
      bytes[index]*=.62;bytes[index+3]*=.56;
    }
  }
  const tile=new THREE.DataTexture(bytes,n,n);
  tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  tile.minFilter=THREE.LinearMipMapLinearFilter;
  tile.magFilter=THREE.LinearFilter;
  tile.generateMipmaps=true;tile.needsUpdate=true;
  const material=new THREE.MeshPhongMaterial({vertexColors:true,side:THREE.DoubleSide,specular:0x888f91,shininess:36});
  material.onBeforeCompile=shader=>{
    const varying='varying vec4 fabric;\n';
    shader.uniforms.swatch={value:tile};
    shader.vertexShader=varying+shader.vertexShader.replace('#include <uv_vertex>',
      'fabric=vec4(position,(uv.x-2.5)*32.);');
    shader.fragmentShader=varying+'uniform sampler2D swatch;\n'+shader.fragmentShader.replace('#include <lights_phong_fragment>',`
      vec3 axis=abs(cross(dFdx(fabric.xyz),dFdy(fabric.xyz)));
      vec2 st=axis.y>max(axis.x,axis.z)?fabric.xz:(axis.z>axis.x?fabric.xy:fabric.zy);
      float kind=floor(fabric.w+.5);
      vec4 worn=texture2D(swatch,st/(kind==4.? .27:.105));
      float polish=.03;
      float tone=.22+.91*worn.g;
      if(kind<=2.){
        polish=kind==2.?1.:.77;
        tone=.085+1.08*worn.r;
      }else if(kind==4.){
        polish=.045;tone=.18+1.12*worn.b;
      }else if(kind==5.||kind==8.){
        polish=.105;tone=.55+.58*worn.a;
      }else if(kind==6.){
        polish=.41;
        vec2 q=st*228.;
        q.x+=.5*mod(floor(q.y),2.);
        float d=length(fract(q)-.5);
        float mail=1.-smoothstep(.045,.14,abs(d-.35));
        tone=mix(.61+.75*mail,.92,clamp(length(fwidth(st))*230.,0.,1.));
      }else if(kind==7.){
        tone=.79+.32*worn.a;polish=.065;
      }
      diffuseColor.rgb*=tone;
      specularStrength*=polish*worn.a;
      if(polish>.3){
        vec3 view=normalize(vViewPosition);
        vec3 ref=inverseTransformDirection(reflect(-view,normal),viewMatrix);
        vec3 sky=mix(vec3(.16,.115,.07),vec3(.38,.50,.68),smoothstep(-.125,.19,ref.y));
        sky+=vec3(.23,.23,.21)*exp(-abs(ref.y-.17)*13.);
        float edge=pow(1.-clamp(dot(view,normal),0.,1.),3.);
        totalEmissiveRadiance+=diffuseColor.rgb*sky*(.34+.78*edge)*specularStrength;
      }
      #include <lights_phong_fragment>
    `);
  };
  return {material,tile};
}
