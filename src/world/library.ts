import { software } from './quality';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import houses from '../../art/buildings.png';
import meadow from '../../art/valley.png';
import url from './valley.glb?url';

export type Library = Map<string, THREE.BufferGeometry>;
// Close to the bank a flat triangle reads as a dark spike. Bend slender
// blades out from shaded roots and give the tips a little transmitted light.
// All clumps share one instanced mesh, including the wind animation.
function riverGrass() {
  const points:number[]=[], colours:number[]=[], uv:number[]=[], faces:number[]=[];
  for (let i=0;i<14;i++) {
    const angle=i*2.39996, x=Math.cos(angle), z=Math.sin(angle);
    const spread=Math.sqrt((i+.5)/14);
    const height=.148-.063*spread+.022*Math.cos(i*7);
    const tip=new THREE.Color(i%4 ? 0x9f9d49 : 0xd1af62);
    const base=points.length/3;
    for (const t of [0,.55,1]) {
      const r=spread*(.046+.067*t*t), width=.007*(1-t*t);
      const shade=.23+.77*t;
      for(const side of t===1?[0]:[-1,1]){
        points.push(r*x+side*z*width, t*height-.01, r*z-side*x*width);
        colours.push(tip.r*shade,tip.g*shade,tip.b*shade);
        uv.push(2.5,0);
      }
    }
    faces.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}
export async function library(): Promise<Library> {
  const parsed = await new GLTFLoader().loadAsync(url);
  const models: Library = new Map();
  parsed.scene.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      const g: THREE.BufferGeometry = obj.geometry;
      g.computeVertexNormals();
      g.computeBoundingBox();
      // Deck boards and rails all use the timber sheet. Project on the
      // broad face of each board, with darker weathering at the waterline.
      if (obj.name === 'bridge') {
        const uv=g.getAttribute('uv'), pos=g.getAttribute('position'), normal=g.getAttribute('normal');
        for(let i=0;i<uv.count;i++) {
          const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
          // Carry the deck and its abutments over both channels of traffic.
          pos.setX(i,1.32*x);
          const upright=Math.abs(normal.getY(i))<.5;
          uv.setXY(i,4.5+(upright?y:x),upright?(Math.abs(normal.getZ(i))>.5?x:z):z);
        }
        g.computeVertexNormals();
        g.computeBoundingBox();
        g.computeBoundingSphere();
      }
      // The Blender kit uses the same gold pigment on glazing, flags and
      // finials. Mark only glazed facades in a spare UV tile before instancing.
      if (/^(hall|house|spire|minster)/.test(obj.name)) {
        const uv=g.getAttribute('uv'), paint=g.getAttribute('color'), pos=g.getAttribute('position');
        const ceiling = obj.name === 'hall1' || obj.name.startsWith('spire') ? .54 : .78;
        for(let i=0;i<uv.count;i++){
          const red=paint.getX(i);
          if(uv.getX(i)<2 || pos.getY(i)>ceiling || red<.6)continue;
          if(Math.abs(paint.getY(i)/red-.52)<.05 && Math.abs(paint.getZ(i)/red-.03)<.012)uv.setX(i,3.5);
        }
      }
      models.set(obj.name, g);
      obj.material.dispose();
    }
  });
  if (!models.has('hall0')) throw new Error('Missing village assets');
  models.get('tuft')?.dispose();
  models.set('tuft',riverGrass());
  return models;
}
export function light(scene: THREE.Scene) {
  const sky = new THREE.HemisphereLight(0xd7e6ff, 0xc2a599, 1.39);
  const sun = new THREE.DirectionalLight(0xffe4b8, 3.02);
  sun.position.set(-7,6,4);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  sun.shadow.bias=-0.00035;
  sun.shadow.normalBias=.009;
  sun.shadow.radius=2;
  const rim = new THREE.DirectionalLight(0xffe3b7, .69);
  rim.position.set(3,4,-6);
  scene.add(sky, sun, sun.target, rim);
  return Object.assign(sun,{sky,rim});
}
export async function textures(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader();
  const maps = await Promise.all([loader.loadAsync(houses), loader.loadAsync(meadow)]);
  for (const tex of maps) {
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = software(renderer.getContext()) ? 1 : renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  return maps;
}
export function paint(maps:THREE.Texture[], darkness={value:0}) {
  const mat = new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true,side:THREE.DoubleSide});
  mat.onBeforeCompile = shader=>{
    shader.uniforms.walls = {value: maps[0]};
    shader.uniforms.darkness=darkness;
    shader.uniforms.wilds = {value: maps[1]};
    const local='varying vec2 atlasUV;varying vec3 localPoint;\n';
    shader.vertexShader=local+shader.vertexShader.replace('#include <uv_vertex>', 'atlasUV=uv;localPoint=position;');
    shader.fragmentShader=local+'uniform float darkness;uniform sampler2D walls;uniform sampler2D wilds;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=vec2(fract(atlasUV.x),atlasUV.y);
      vec3 pigment=diffuseColor.rgb;
      if (atlasUV.x < 2.) {
        bool land=atlasUV.x>=1.;
        vec3 texel = land ? texture2D(wilds,st).rgb : texture2D(walls,st).rgb;
        if(land && st.y>.5 && st.x>.5){
          // Project leaves on the dominant face. The original UVs stretch
          // into stripes on the sides of steeply sloping branches.
          vec3 n=abs(cross(dFdx(localPoint),dFdy(localPoint)));
          vec2 face=n.y>max(n.x,n.z)?localPoint.xz:vec2(n.x>n.z?localPoint.z:localPoint.x,localPoint.y);
          texel=texture2D(wilds,.514+.472*abs(fract(face*.72+.21)*2.-1.)).rgb;
          float intensity = dot(texel,vec3(.27,.61,.12));
          vec3 leaf=texel;
          texel=vec3(intensity*1.2)*mix(vec3(1.),max(vec3(.06),pigment-.54)*2.9,.69);
          texel+=.32*leaf;
        } else if(!land && st.x>.5 && st.y>.5 && pigment.b>pigment.r){
          texel=dot(texel,vec3(.27,.61,.12))*vec3(.63,.89,1.25);
        }
        diffuseColor.rgb = texel*pigment*1.27;
      } else if(atlasUV.x>3.9){
        vec2 board=vec2(.014,.514)+.472*abs(fract((atlasUV-vec2(4.5,0.))*.58+.27)*2.-1.);
        vec3 wood=texture2D(walls,board).rgb;
        diffuseColor.rgb=wood*(.22+.79*pigment)*(.58+.85*smoothstep(-.04,.105,localPoint.y));
      } else {
        diffuseColor.rgb=mix(vec3(dot(pigment,vec3(.31,.6,.09))),pigment,.79);
        // Known but unwatched buildings carry a dim paint multiplier.
        if(atlasUV.x>3.) totalEmissiveRadiance+=vec3(1.1,.46,.082)*darkness*smoothstep(.5,.75,pigment.r);
      }
    `);
  };
  return mat;
}
