// Render the standalone transparent menu images from the same Blender kit
// and materials as the map. Run with node scripts/bake-thumbnails.mjs.
// ART_OUT can point at a staging directory for visual comparison.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const root='public/assets/img';
const output=process.env.ART_OUT||root;
const {atlas}=JSON.parse(await readFile('src/world/sprites.json','utf8'));
const names=Object.keys(atlas);
const server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
const staged=new Map(),silhouettes=new Map();
let browser;
try {
  await server.listen();
  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
    args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]+'assets/atlas.json?quality=ultra');
  await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js');
    const {library,paint,textures,light}=await import('/src/world/library.ts');
    const {Motion,pose}=await import('/src/world/motion.ts');
    const {design}=await import('/src/world/kit.ts');
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
    renderer.debug.onShaderError=()=>{throw Error('Thumbnail shader failed')};
    const models=await library(),maps=await textures(renderer);
    const stone=paint(maps,{value:.16}),rig=new Motion(maps);
    // The stalls and canvas tents have plain vertex colours. Give them
    // sun-faded stripes with darker seams where the cloth folds over.
    const awning=paint(maps),paintBase=awning.onBeforeCompile;
    awning.onBeforeCompile=shader=>{
      paintBase(shader);
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
        if(atlasUV.x>2. && localPoint.y>.257){
          float sunbleach=.16+.11*sin(localPoint.x*88.);
          float grain=texture2D(walls,.014+.467*abs(fract(localPoint.xz*1.9+.32)*2.-1.)).r;
          float seam=abs(sin(3.14159*(localPoint.x/.071-.5)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.204,.131),sunbleach);
          diffuseColor.rgb*=vec3(.67,.56,.47)*(.67+grain*1.07)*(.61+.39*smoothstep(0.,.19,seam));
          heightDetail=.005*grain;
        }
        #include <normal_fragment_begin>
      `);
    };
    const scene=new T.Scene(),group=new T.Group(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,30);
    scene.add(group);
    const sun=light(scene);
    sun.position.set(-4.4,6.2,5.4);
    sun.rim.position.set(4.1,5,-4.4);
    sun.sky.intensity=1.58;
    sun.intensity=3.45;
    sun.rim.intensity=1.25;
    sun.shadow.mapSize.set(1024,1024);
    sun.shadow.normalBias=.002;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    // A contact shadow prevents separate parts from floating at menu sizes.
    const plane=new T.PlaneGeometry(1,1);
    const contact=new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        varying vec2 disk;
        void main(){
          disk=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying vec2 disk;
        void main(){
          float edge=max(0.,1.-dot(disk,disk));
          gl_FragColor=vec4(.09,.052,.024,.49*edge*edge);
        }
      `,
    });
    const troop=new Set(['militia','archers','knights','siege']);
    // A single fixed miniature per tier keeps purchase and detail views
    // consistent. The map continues to vary its buildings with the seed.
    const choice={
      keep:[1,8,6,9],keepr1:[3,6],keepr2:[8,4],keepr3:[1,5],cottage:[0,3,4,8],
      farm:[3,4,5,10],lumber:[5,2,6,7],quarry:[0,2,6,3],mine:[1,0,2,6],
      market:[1,0,3,6],monastery:[3,2,1,8],barracks:[0,2,6,4],
      wall:[2,4,3,9],tower:[0,3,4,5],granary:[2,0,6,1],infirmary:[1,0,3,9],
      university:[0,1,1,2],cathedral:[3,6,1,5],
      forest:[0,0,4,7,3,1],hill:[0,3,8,4],ford:[4],site:[0],rubble:[3],
      decor:[0,3,1,8,4,5,1,2,6,3,8,1,3,3,5,2,1],
    };
    const part=(key,x=0,z=0,yaw=0,scale=1,sy=1,y=0)=>({key,x,z,yaw,scale,y,sy});
    function arrange(id){
      if(id==='knights')return [part(id,0,0,-.46)];
      if(id==='archers')return [part(id,-.083,-.02,-.72,.92),part(id,.136,.01,-.79)];
      if(id==='militia')return [part(id,-.108,-.028,-.42,.91),part(id,.066,.032,-.21)];
      if(id==='siege')return [part(id,0,0,-.29),part('militia',.21,.09,-.26,.88)];
      const [base,suffix]=id.split('_');
      const tier=({a:0,b:1,e1:1,late:2,e3:3})[suffix]??Number(suffix||0);
      const parts=design(id,choice[base][tier]);
      if(base==='forest'||base==='hill')return parts;
      if(base==='ford')return [part('bridge'),part('rock2',-.522,.185,.33,.43),part('tuft',.47,.22,0,.78)];
      if(base==='decor'){
        switch(tier){
          case 1:return [part('rock4',-.105,0,0,.55),part('flowers1',0,.09),part('flowers4',.138,0,.4,.79)];
          case 2:return [part('hedge2',0,-.044),part('flowers3',.03,.108,.76,.75)];
          case 3:return [part('tuft',-.062,.019,-.38,1.46),part('tuft',.056,.013,.86),part('tuft',0,-.055,2,1.68)];
          case 4:return [part('sheep',-.15,-.043,-.79),part('sheep',.144,-.081,.52,.9),part('sheep',.068,.189,-.76,.66)];
          case 5:return [part('cow',-.138,-.025,-.5),part('cow',.206,.115,-.84,.61)];
          case 6:return [part('deer',-.073,-.04,-.19),part('deer',.118,.064,-.31,.69)];
          case 7:return Array.from({length:7},(_,i)=>part('rock'+i%6,.31*Math.cos(i*.8976),.31*Math.sin(i*.8976),i,.32,1.54));
          case 8:return [part('guardtower',0,-.083,.18,1,.69),part('rock2',-.203,.11,0,.47),part('hedge1',.2,.123,-.44,.7)];
          case 9:return [part('shrine'),part('flowers4',.082,.036,.2,.42)];
          case 10:return [part('sheaves',0,0,-.4),part('sheaves',-.11,.1,.2,.64)];
          case 11:return [part('logs',0,0,-.39),part('flowers1',.18,.11,0,.41)];
          case 12:return [part('tent1',-.075,-.113,.12,.89),part('firepit',.114,.226,-.33,1.25),part('logs',-.166,.231,2,.59),part('casks',.244,-.082,.11,.54)];
          case 13:return [part('boat',0,0,-.53),part('casks',0,.11,0,.36,1,.08)];
          case 14:return [part('duck',-.066,-.06,-.7),part('duck',.142,.04,-.83,.66),part('duck',.044,.153,-.53,.53)];
          case 15:return [part('flowers3',0,0,.1),part('flowers2',.123,.028,.35,.7),part('flowers4',-.095,.042,.3,.74)];
          case 16:return [part('oak3'),part('hedge1',-.122,.088,.12,.64)];
        }
      }
      if(base==='market')return [...parts.slice(0,4),part('casks',-.275,.32,.1,.61),
        part('cart',.254,.292,-.7,.51),part('crates',.41,.108,.2,.62)];
      if(base==='cathedral'&&tier<=2&&suffix){
        const masonry=tier===1?.61:1.23;
        return [part('wall0',0,-.212,0,.64,masonry),part('wall0',0,.231,0,.64,masonry),
          ...[-1,1].map(side=>part('wall0',side*.246,0,Math.PI/2,.62,masonry)),
          part('frame',0,0,0,1.53,.56+tier*.28),part('hoist',-.142,-.249,.2,.76,.99+tier*.32),
          part('rock2',-.211,.328,.09,.27),part('crates',.236,.308,.06,.43)];
      }
      if(base==='cathedral'&&tier===3)return [part('minster',0,0,0,1,.91),
        part('frame',0,0,0,1.73,1.17),part('hoist',.168,-.218,0,.78,1.8)];
      if(base==='cathedral'&&!suffix)return [parts[0],
        ...[-1,1].map(side=>part('spire0',side*.269,-.265,0,.73,1.6)),
        part('spire1',0,-.075,0,.62,1.98),part('hedge0',.356,.055,.21,.68)];
      if(base==='rubble')return [part('wall0',-.061,-.196,0,.8,.31),...parts.slice(0,3),part('logs',.091,.121,.62,.6)];
      if(base==='site')return parts;
      if(base==='wall')return parts.slice(0,3).filter(p=>p.key.startsWith('wall')||p.key==='guardtower'||p.key.startsWith('flag'));
      if(base==='tower')return parts.slice(0,3);
      if(base==='mine'||base==='quarry'){
        if(base==='mine')return [part('rock'+[2,3,1,4][tier],-.113,-.082,.12,1.24,.99+tier*.04),
          part('rock4',.089,-.18,.77,.85,.99),part('adit',-.052,.171,.06,1.22,1+.038*tier),
          part('chimneys',-.204,-.164,.07,1,.92+tier*.24,.11),
          part('crates',.248,.176,-.4,.71),part('rock5',.177,.258,-.81,.205),
          ...(tier>1?[part('hoist',.14,-.184,-.394,.83,1+.082*tier)]:[])];
        return [part('rock'+[2,3,1,4][tier],-.15,-.154,.15,1.15,.56),
          part('hoist',.107,-.06,[-.22,-.42,-.23,.08][tier],.91,1+.11*tier),
          part('crates',-.088,.092,.09,.85),
          part('rock5',.179,.161,-.74,.373),part('rock0',.116,.189,-.33,.26),
          ...(tier?[part('chimneys',-.24,-.20,.26,1,.69+tier*.26,.096)]:[]),
          ...(tier>1?[part('crates',.253,.071,.19,.59)]:[])];
      }
      if(base==='lumber')return parts.slice(0,tier?4:3);
      if(base==='granary')return [parts[0],part('mill',-.192,-.086,0,.73),part('sheaves',.023,.159,.49,.83),part('sheaves',.163,.18,0,.62)];
      if(base==='infirmary')return [parts[0],part('belfry',parts[0].x,-.04,.25,.73,1,parts[0].sy*.381),
        part('hedge3',.12,.144,.04,.76),part('flowers4',-.068,.21,.03,.62)];
      if(base==='barracks')return [parts[0],parts[1],part('rail',-.164,.315,.06,.84),
        part('militia',.109,.275,.12,.92),parts[4]];
      if(base==='cottage')return parts.filter(p=>p.key.startsWith('house')||p.key==='mill'||p.key==='belfry'||p.key==='logs');
      if(base==='university')return parts.slice(0,3);
      if(base==='monastery')return [part('minster',-.13,.02,0,.65,1+.06*tier),
        part('house'+[0,1,2,4][tier],.175,-.14,.18,.72),part('hedge1',.183,.142,.23,.62)];
      if(base==='farm')return parts.filter(p=>/^(crop|house|mill|sails|cart|rail|sheaves|cow)/.test(p.key)).slice(0,5);
      return parts.filter(p=>!(/^(flowers|hedge|oak|fir)/.test(p.key)));
    }
    const point=new T.Vector3();
    window.renderThumbnail=(id,size)=>{
      const company=troop.has(id);
      const landscape=/^(forest|hill|ford|decor)/.test(id);
      const animal=/^decor_(4|5|6|14)$/.test(id);
      camera.position.set(animal?4.6:company?3:3.8,company?2.25:animal?3.3:landscape?5.5:4.6,8.6);
      camera.lookAt(0,0,0);camera.updateMatrixWorld();
      renderer.setSize(128,128);
      for(const mesh of group.children)if(mesh.isInstancedMesh){mesh.geometry.dispose();mesh.dispose()}
      group.clear();
      const box=new T.Box3();
      for(const part of arrange(id)){
        const geometry=models.get(part.key);
        if(!geometry)throw Error('Missing part '+part.key+' in '+id);
        const model=troop.has(part.key);
        const mesh=model?new T.InstancedMesh(geometry.clone(),undefined,1):new T.Mesh(geometry,part.key.endsWith('stall')?awning:stone);
        if(model){
          mesh.name=part.key;
          const ready=part.key==='archers',horse=part.key==='knights';
          const action={step:horse?.4:1,speed:horse?.035:0,pull:ready?(part.x>0?.85:.18):0,strike:0,flinch:0,brace:0,charge:0,route:0,lanes:[],gain:1};
          rig.bind(mesh);rig.update(mesh,[{pose:pose(part.key,1,action,false,true)}]);
        }
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.position.set(part.x,part.y,part.z);mesh.rotation.y=part.yaw;
        mesh.scale.set(part.scale,part.scale*part.sy,part.scale);
        group.add(mesh);mesh.updateMatrixWorld();
        const foot=geometry.boundingBox;
        if(foot&&part.y<.045){
          const shadow=new T.Mesh(plane,contact);
          shadow.rotation.x=-Math.PI/2;
          shadow.position.set(part.x,-.009,part.z);
          const w=(foot.max.x-foot.min.x)*part.scale,d=(foot.max.z-foot.min.z)*part.scale;
          shadow.scale.set(w*1.21,d*1.18,1);
          group.add(shadow);
        }
        const p=geometry.getAttribute('position');
        for(let i=0;i<p.count;i++)box.expandByPoint(point.fromBufferAttribute(p,i)
          .applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
      }
      const {x,y}=box.getCenter(point);
      const d=Math.max(box.max.x-box.min.x,box.max.y-box.min.y)*(company?.586:.548);
      if(!Number.isFinite(d)||!d)throw Error('Invalid bounds for '+id);
      Object.assign(camera,{left:x-d,right:x+d,bottom:y-d,top:y+d});camera.updateProjectionMatrix();
      Object.assign(sun.shadow.camera,{left:-2*d,right:2*d,top:2*d,bottom:-2*d,near:5,far:16});
      sun.shadow.camera.updateProjectionMatrix();
      // Frame animated limbs and contact shadows using the projected pose.
      const projection=(cx,cy,r)=>{
        Object.assign(camera,{left:cx-r,right:cx+r,bottom:cy-r,top:cy+r});
        camera.updateProjectionMatrix();
        renderer.render(scene,camera);
      };
      const scan=new Uint8Array(128*128*4),gl=renderer.getContext();
      projection(x,y,d*1.65);
      gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,scan);
      let l=128,r=0,b=128,t=0;
      for(let v=0;v<128;v++)for(let u=0;u<128;u++)if(scan[(v*128+u)*4+3]>3){
        l=Math.min(l,u);r=Math.max(r,u+1);b=Math.min(b,v);t=Math.max(t,v+1);
      }
      if(l>=r||b>=t)throw Error('Empty camera for '+id);
      const px=3.3*d/128;
      renderer.setSize(size,size);
      projection(x+(l+r-128)*px/2,y+(b+t-128)*px/2,Math.max(r-l,t-b)*px*.541);
      return renderer.domElement.toDataURL('image/png').split(',')[1];
    };
  });
  for(const id of names){
    const {width,height,hasAlpha}=await sharp(root+'/'+id+'.webp').metadata();
    assert.ok(width===height&&hasAlpha,'Unexpected art format for '+id);
    const pixels=await page.evaluate((id,n)=>window.renderThumbnail(id,n),id,width*2);
    const thumb=await sharp(Buffer.from(pixels,'base64')).resize(width,height)
      .webp({quality:91,alphaQuality:95,effort:5}).toBuffer();
    const {data,info}=await sharp(thumb).raw().toBuffer({resolveWithObject:true});
    assert.ok(info.channels===4&&width===info.width&&height===info.height,id+' alpha or size changed');
    const mask=Buffer.alloc(width*height);
    let visible=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const a=data[4*(y*width+x)+3];
      if(a>127){visible++;mask[y*width+x]=1}
      if(x===0||x===width-1||y===0||y===height-1)assert.ok(a<16,id+' clipped');
    }
    assert.ok(visible>width*height*.022,id+' missing');
    const hash=createHash('sha256').update(mask).digest('hex');
    assert.ok(!silhouettes.has(hash),id+' has the same silhouette as '+silhouettes.get(hash));
    silhouettes.set(hash,id);
    staged.set(id,thumb);
    if(staged.size%10===0)console.log(staged.size,'rendered');
  }
  assert.deepEqual(errors,[]);
  await mkdir(output,{recursive:true});
  for(const [key,thumb] of staged)await writeFile(output+'/'+key+'.webp',thumb);
  console.log(staged.size,'transparent menu thumbnails rendered from the Blender kit');
} finally {
  await browser?.close();
  await server.close();
}
