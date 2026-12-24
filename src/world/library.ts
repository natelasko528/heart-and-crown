import { modelSnow, type SnowSurface } from './snow-surface';
import { relief } from './material-relief';
import { canopy, flowers } from './canopy';
import { software } from './quality';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import houses from '../../art/buildings.webp';
import meadow from '../../art/valley.webp';
import url from './valley.glb?url';
import { honorStandard } from './honor-standard';
import { addOverviewMeshes } from './company-detail';

export type Library = Map<string, THREE.BufferGeometry>;
// Close to the bank a flat triangle reads as a dark spike. Bend slender
// blades out from shaded roots and give the tips a little transmitted light.
// All clumps share one instanced mesh, including the wind animation.
function riverGrass() {
  const points:number[]=[], colours:number[]=[], uv:number[]=[], faces:number[]=[];
  for (let i=0;i<18;i++) {
    const angle=i*2.39996, x=Math.cos(angle), z=Math.sin(angle);
    const spread=Math.sqrt((i+.5)/18);
    const height=.148-.063*spread+.022*Math.cos(i*7);
    const tip=new THREE.Color(i%4 ? 0x9f9d49 : 0xd1af62);
    const base=points.length/3;
    for (const t of [0,.55,1]) {
      const r=spread*(.046+.067*t*t), width=.0045*(1-t*t);
      const shade=.23+.77*t;
      for(const side of t===1?[0]:[-1,1]){
        points.push(r*x+side*z*width, t*height-.01, r*z-side*x*width);
        colours.push(tip.r*shade,tip.g*shade,tip.b*shade);
        uv.push(2.75,0);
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
      // Sun-faded cloth: striped awnings should not outshine the troops.
      if (/stall$|^tent\d/.test(obj.name)) {
        const paint=g.getAttribute('color');
        for(let i=0;i<paint.count;i++){
          const r=paint.getX(i),gr=paint.getY(i),b=paint.getZ(i),mid=.25*r+.63*gr+.12*b;
          paint.setXYZ(i,(r+(mid-r)*.36)*.9,(gr+(mid-gr)*.36)*.9,(b+(mid-b)*.36)*.9);
        }
      }
      if (/^(oak|fir|hedge)\d/.test(obj.name)) models.set(obj.name+'-horizon',canopy(obj.name,g));
      if (/^flowers\d/.test(obj.name)) {
        models.set(obj.name,flowers(Number(obj.name.slice(-1))));
        g.dispose();
      } else models.set(obj.name, g);
      obj.material.dispose();
    }
  });
  if (!models.has('hall0')) throw new Error('Missing village assets');
  models.set('flag-veteran',honorStandard(false));
  models.set('flag-guard',honorStandard(true));
  addOverviewMeshes(models);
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
export function paint(maps:THREE.Texture[], darkness={value:0}, snow?:SnowSurface) {
  const mat = new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true,side:THREE.DoubleSide});
  mat.onBeforeCompile = shader=>{
    shader.uniforms.walls = {value: maps[0]};
    shader.uniforms.darkness=darkness;
    shader.uniforms.wilds = {value: maps[1]};
    const local='varying vec2 atlasUV;varying vec3 localPoint;\n'+(snow?'varying vec4 snowAnchor;\n':'');
    shader.vertexShader=local+shader.vertexShader.replace('#include <uv_vertex>', 'atlasUV=uv;localPoint=position;');
    if(snow)shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      snowAnchor=vec4(instanceMatrix[3].xyz,instanceColor.r);
    `);
    shader.fragmentShader=local+'uniform float darkness;uniform sampler2D walls;uniform sampler2D wilds;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 st=vec2(fract(atlasUV.x),atlasUV.y);
      vec3 pigment=diffuseColor.rgb;
      float heightDetail=0.;
      vec3 luma=vec3(.25,.63,.12);
      if (atlasUV.x < 2.) {
        bool land=atlasUV.x>=1.;
        vec3 texel = land ? texture2D(wilds,st).rgb : texture2D(walls,st).rgb;
        if(land && st.y<.5 && st.x<.5){
          // Flattened turf at a wall's foot used to stretch across the
          // entire courtyard. Wear it down to soil near the entrance.
          vec2 lawn=.016+.468*abs(fract(localPoint.xz*.63+.38)*2.-1.);
          vec3 blades=texture2D(wilds,lawn).rgb*vec3(1.15,.87,.61);
          vec3 dust=texture2D(wilds,lawn+vec2(.5,0.)).rgb;
          float worn=.32+.57*(1.-smoothstep(.02,.21,abs(localPoint.x)));
          texel=mix(blades,dust,worn);
          heightDetail=.006*dot(texel,luma);
        } else if(land && st.y>.5 && st.x>.5){
          // Project leaves on the dominant face. The original UVs stretch
          // into stripes on the sides of steeply sloping branches.
          vec3 n=abs(cross(dFdx(localPoint),dFdy(localPoint)));
          vec2 face=n.y>max(n.x,n.z)?localPoint.xz:vec2(n.x>n.z?localPoint.z:localPoint.x,localPoint.y);
          texel=texture2D(wilds,.514+.472*abs(fract(face*.72+.21)*2.-1.)).rgb;
          float intensity = dot(texel,vec3(.27,.61,.12));
          vec3 leaf=texel;
          texel=vec3(intensity*1.2)*mix(vec3(1.),max(vec3(.06),pigment-.54)*2.9,.69);
          texel+=.32*leaf;
          // Let light through the upper leaves. The shaded understory
          // stays cool and the low branches pick up less warm skylight.
          float sky=smoothstep(.12,.77,localPoint.y);
          texel*=mix(vec3(.77,.84,.81),vec3(1.04,1.15,.89),sky);
          heightDetail=.013*intensity;
        } else if(land){
          // Moss collects close to the shady foot of each outcrop.
          vec3 face=normalize(cross(dFdx(localPoint),dFdy(localPoint)));
          float moss=(1.-smoothstep(.04,.21,localPoint.y))*smoothstep(.15,.84,face.y);
          texel*=mix(vec3(.99,.99,1.),vec3(.66,.79,.48),moss);
          heightDetail=.018*dot(texel,luma);
        } else {
          bool masonry=st.x<.5 && st.y<.5;
          bool timber=st.x<.5 && st.y>.5;
          if(st.x>.5 && st.y>.5 && pigment.b>pigment.r)
            texel=dot(texel,luma)*vec3(.58,.86,1.19);
          float foot=1.-smoothstep(.008,.18,localPoint.y);
          // Darken splash marks where stone and timber meet damp ground.
          float pore=dot(texel,luma);
          float wear=foot*(.14+.23*(1.-smoothstep(.025,.25,pore)));
          texel*=mix(vec3(1.),vec3(.39,.54,.41),wear);
          heightDetail=pore*(masonry?.016:timber?.008:.012);
        }
        diffuseColor.rgb = texel*pigment*1.29;
      } else if(atlasUV.x>3.9){
        vec2 board=vec2(.014,.514)+.472*abs(fract((atlasUV-vec2(4.5,0.))*.58+.27)*2.-1.);
        vec3 wood=texture2D(walls,board).rgb;
        diffuseColor.rgb=wood*(.22+.79*pigment)*(.58+.85*smoothstep(-.04,.105,localPoint.y));
        heightDetail=.009*dot(wood,luma);
      } else {
        diffuseColor.rgb=mix(vec3(dot(pigment,vec3(.31,.6,.09))),pigment,.79);
        // Known but unwatched buildings carry a dim paint multiplier.
        if(atlasUV.x>3.) totalEmissiveRadiance+=vec3(1.1,.46,.082)*darkness*smoothstep(.5,.75,pigment.r);
      }
      ${snow?modelSnow:''}
    `).replace('#include <normal_fragment_maps>',relief);
    snow?.bind(shader);
  };
  return mat;
}
