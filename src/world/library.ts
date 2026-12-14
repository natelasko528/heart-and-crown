import { software } from './quality';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import houses from '../../art/buildings.png';
import meadow from '../../art/valley.png';
import url from './valley.glb?url';

export type Library = Map<string, THREE.BufferGeometry>;
export async function library(): Promise<Library> {
  const parsed = await new GLTFLoader().loadAsync(url);
  const models: Library = new Map();
  parsed.scene.traverse(obj => {
    if (obj instanceof THREE.Mesh) {
      const g: THREE.BufferGeometry = obj.geometry;
      g.computeVertexNormals();
      g.computeBoundingBox();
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
    shader.vertexShader='varying vec2 atlasUV;\n'+shader.vertexShader.replace('#include <uv_vertex>', 'atlasUV=uv;');
    shader.fragmentShader='varying vec2 atlasUV;uniform float darkness;uniform sampler2D walls;uniform sampler2D wilds;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=vec2(fract(atlasUV.x),atlasUV.y);
      vec3 pigment=diffuseColor.rgb;
      if (atlasUV.x < 2.) {
        bool land=atlasUV.x>=1.;
        vec3 texel = land ? texture2D(wilds,st).rgb : texture2D(walls,st).rgb;
        float intensity = dot(texel,vec3(.27,.61,.12));
        if(land && st.y>.5 && st.x>.5){
          texel=vec3(intensity*1.2)*mix(vec3(1.),max(vec3(.06),pigment-.54)*2.9,.69);
          texel+=.22*texture2D(wilds,st).rgb;
        } else if(!land && st.x>.5 && st.y>.5 && pigment.b>pigment.r){
          texel=intensity*vec3(.63,.89,1.25);
        }
        diffuseColor.rgb = texel*pigment*1.27;
      } else {
        diffuseColor.rgb=mix(vec3(dot(pigment,vec3(.31,.6,.09))),pigment,.79);
        // Known but unwatched buildings carry a dim paint multiplier.
        if(atlasUV.x>3.) totalEmissiveRadiance+=vec3(1.1,.46,.082)*darkness*smoothstep(.5,.75,pigment.r);
      }
    `);
  };
  return mat;
}
