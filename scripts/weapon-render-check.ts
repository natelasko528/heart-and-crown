// node_modules/.bin/tsx scripts/weapon-render-check.ts
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import sharp from 'sharp';
import { MathUtils, Mesh, PerspectiveCamera, Quaternion, Scene, SkinnedMesh, Vector3 } from 'three';
import { generalPose } from '../src/general-markers';
import { attackForms, equip, weaponIds, weapons } from '../src/sim/armory';
import { beginDuel } from '../src/sim/duel';
import { generals, setGeneralControl } from '../src/sim/generals';
import { newGame } from '../src/sim/sim';
import { GeneralModels } from '../src/world/generals-art';
import { HeroHands } from '../src/world/hero-hands';
import { archery, bowFocus, gesture, missilePosition, stringTime } from '../src/world/hero-motion';
import { marshalCell, uniforms } from '../src/world/marshal-motion';

const visible=()=>true;
let maxCalls=0,maxTriangles=0;
for(const software of [false,true]){
  const camera=new PerspectiveCamera(69,1,.014,30);
  const hands=new HeroHands(camera,software);
  const scene=new Scene(),models=new GeneralModels(scene,()=>0);
  const s=newGame({seed:4242,size:'small',difficulty:1,tutorial:false});
  const [h]=generals(s);
  h.x=h.y=13.5;h.yaw=0;
  s.camps=[];s.companies=[];s.bAt.fill(0);
  setGeneralControl(s,0,{dx:0,dy:0,yaw:0});
  const d=beginDuel(s,h);
  let previous:SkinnedMesh|undefined;
  function draw(t:number,x=0,y=0){
    s.time=t;
    camera.zoom=1+.4*bowFocus(d,t,false);
    camera.updateProjectionMatrix();
    hands.update(s,false,.91,.012,x,y);
    camera.updateMatrixWorld();
    let calls=0,triangles=0;
    camera.traverseVisible(object=>{
      if(!(object instanceof Mesh))return;
      assert(object.matrixWorld.elements.every(Number.isFinite));
      if(object.name.endsWith('vambrace')){
        // The sleeve must continue out of shot, even at full spear reach.
        if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();
        const tail=new Vector3(0,0,object.geometry.boundingBox.max.z).applyMatrix4(object.matrixWorld).project(camera);
        assert(Math.max(Math.abs(tail.x),Math.abs(tail.y),Math.abs(tail.z))>1,'Sleeve end in shot');
      }
      calls++;
      triangles+=object.geometry.index.count/3;
    });
    maxCalls=Math.max(maxCalls,calls);
    maxTriangles=Math.max(maxTriangles,triangles);
    assert(calls>=4&&calls<=8&&triangles>0&&triangles<30000,'Weapon draw budget exceeded');
  }
  for(const id of weaponIds){
    const {ranged}=weapons[id];
    s.time+=2;
    assert.equal(equip(s,h,id,false),'');
    const p=generalPose(s,h,0,visible)!;
    assert.equal(p.equipment,id);
    if(previous)assert(p.change>.99);
    models.draw(s,()=>false,-1);
    const officer=scene.children.find(c=>c instanceof SkinnedMesh);
    assert(officer instanceof SkinnedMesh&&officer!==previous);
    if(previous)assert(!previous.parent);
    previous=officer;
    const sequence=id==='sword'?['forehand','risingCut','overhead','point','backhand']:attackForms[id];
    const grips:{offset:Vector3;angle:Quaternion}[]=[];
    for(const form of sequence){
      const start=Math.max(s.time,d.ready);
      assert(d.start(start));
      assert.equal(d.form,form);
      const {impact}=d.stroke;
      for(const aspect of [390/844,768/1024,16/9,844/390]){
        camera.aspect=aspect;
        camera.fov=MathUtils.clamp(75/aspect**.42,57,96);
        let zoom=1;
        for(let frame=0;frame<=60;frame++){
          const time=start+frame/60*impact;
          draw(time);
          assert(camera.zoom>=zoom&&camera.zoom<=1.4);
          if(id!=='bow')assert.equal(camera.zoom,1);
          assert.equal(bowFocus(d,time,true),0,'Steady camera must suppress zoom');
          zoom=camera.zoom;
        }
        const pose=generalPose(s,h,0,visible)!;
        assert.equal(pose.form,form);
        if(aspect===16/9){
          const grip=camera.getObjectByName('Weapon grip')!;
          const offset=new Vector3().setFromMatrixPosition(grip.matrixWorld);
          for(const old of grips)assert(offset.distanceTo(old.offset)>.01||grip.quaternion.angleTo(old.angle)>.1,
            form+' repeats a contact pose');
          grips.push({offset,angle:grip.quaternion.clone()});
        }
        // Test the projected mesh at the actual simulation contact time.
        // Checking only the scalar aim weight would miss an offset axe head.
        const mesh=camera.getObjectByName(ranged?'Loaded shaft':'Weapon grip')!;
        assert(mesh.visible);
        const point=ranged?new Vector3(0,0,id==='bow'?-493:-361):
          id==='axe'?new Vector3(-158,357,0):new Vector3(0,id==='spear'?951:form==='point'?597:472,0);
        const tip=point.clone().applyMatrix4(mesh.matrixWorld).project(camera);
        if(ranged){
          assert(tip.y<0&&tip.y>-.06,form+' must rest below the sight');
          if(id==='crossbow')assert(Math.abs(tip.x)<.04,'Rail must face the target');
          else{
            const short=Math.min(1,aspect);
            const gap=Math.hypot(tip.x*aspect,tip.y)/short;
            assert.equal(camera.zoom,1.4);
            assert(tip.x>0&&gap>.04&&gap<.08,form+' arrow must finish just below and right of the reticle');
            const nock=new Vector3().applyMatrix4(mesh.matrixWorld).project(camera);
            assert(nock.x>tip.x+.1&&nock.y<tip.y-.1,form+' should draw back to the lower right');
            assert(Math.abs(tip.x*nock.y-tip.y*nock.x)<1e-6,'Shaft must point at screen centre');
            const bow=camera.getObjectByName('Weapon grip')!;
            // A changing target should never pull the bow across the sight.
            for(const [x,y] of [[0,0],[-.28,.19],[.21,-.1]]){
              draw(start+impact,x,y);
              assert(point.clone().applyMatrix4(mesh.matrixWorld).project(camera).distanceTo(tip)<1e-6);
              for(let height=0;height<=280;height+=5){
                const limb=new Vector3(0,height,0).applyMatrix4(bow.matrixWorld).project(camera);
                if(height===0)assert(limb.x>tip.x,'Stave must be right of the arrow');
                assert(Math.hypot(limb.x*aspect,limb.y)/short>.062,form+' limb obscures sight at '+aspect);
              }
            }
          }
          assert.equal(pose.draw,1);
          assert.equal(pose.action.windup,1);
          assert.equal(marshalCell(pose),27);
        }else{
          assert(Math.hypot(tip.x,tip.y)<.0001,form+' must meet the reticle');
          draw(start+impact,-.28,.19);
          const left=point.clone().applyMatrix4(mesh.matrixWorld).project(camera);
          assert(Math.hypot(left.x+.28,left.y-.19)<.0001,form+' must follow a visible off-centre target');
          assert.equal(pose.action.strike,1);
          assert(Math.abs(gesture(d,start+impact,false).aim-1)<1e-6);
        }
      }
      if(ranged){
        const release=s.time+.9;
        draw(release);
        assert.equal(generalPose(s,h,0,visible)!.draw,1,'A held shot must stay nocked');
        assert(d.release(release));
        const bolt=id==='crossbow',shaft=camera.getObjectByName('Loaded shaft')!;
        assert.equal(bowFocus(d,release,false),bolt?0:1);
        if(!bolt){
          assert.equal(bowFocus(d,release+.09,false),1);
          const returning=bowFocus(d,release+.31,false);
          assert(returning>0&&returning<1);
          assert.equal(bowFocus(d,release+.5,false),0);
        }
        assert.equal(archery(d,release,bolt,false).flexion,1);
        draw(release+stringTime(bolt)*.5);
        models.draw(s,visible,0);
        assert(shaft.visible&&!scene.getObjectByName('General projectile 0')?.visible,'A shot must never appear twice');
        draw(release+stringTime(bolt)+.001);
        models.draw(s,visible,0);
        assert(!shaft.visible&&scene.getObjectByName('General projectile 0')?.visible,'Projectile handoff left a gap');
        draw(release+.09);
        const releasing=generalPose(s,h,0,visible)!;
        assert(releasing.draw>.98&&Math.abs(releasing.tension)<.1,'Remote commander should hold aim through release');
        const point=missilePosition(s,0,visible)!;
        assert(point&&point.x===h.x&&point.z<h.y&&point.bolt===(id==='crossbow'));
        assert.equal(missilePosition(s,0,()=>false),undefined,'Fog must conceal the shot');
        models.draw(s,visible,0);
        assert(scene.getObjectByName('General projectile 0')?.visible);
        models.draw(s,()=>false,0);
        assert(!scene.getObjectByName('General projectile 0')?.visible);
        // The interpolated position may never pass through a friendly unit.
        const ally=generals(s)[1],at=[ally.x,ally.y];
        ally.x=h.x;ally.y=h.y-.45;
        assert.equal(missilePosition(s,0,visible),undefined);
        [ally.x,ally.y]=at;
      }
      const at=ranged?s.time+1:start+impact;
      assert(d.resolve(at,()=>({x:13.5,y:12.5,damage:4,blocked:false,down:false})));
      assert.equal(missilePosition(s,0,visible),undefined);
      if(!ranged){
        for(let frame=0;frame<=45;frame++)draw(at+frame/45*(d.ready-at));
      }
      s.time=Math.max(d.ready,at);
    }
    const {impact}=weapons[id];
    if(ranged){
      const at=s.time+1,part=at+impact*.55,bolt=id==='crossbow';
      assert(d.start(at));
      assert.equal(d.form,sequence[0]);
      const tension=archery(d,part,bolt,false).flexion;
      const focus=bowFocus(d,part,false);
      assert(tension>0&&tension<1&&d.cancel(part));
      assert.equal(bowFocus(d,part,false),focus);
      if(!bolt)assert(bowFocus(d,part+.09,false)<focus);
      assert.equal(bowFocus(d,part+.18,false),0);
      assert.equal(archery(d,part,bolt,false).flexion,tension);
      assert(archery(d,part+.09,bolt,false).flexion<tension);
      assert.equal(archery(d,part+.18,bolt,false).flexion,0);
      assert.equal(d.flight,undefined);
      s.time=part+.2;
    }
  }
  hands.dispose();models.dispose();
  assert.equal(camera.children.length,0);
  assert.equal(scene.children.length,0);
}
console.log('PASS weapon poses, projectile occlusion and disposal. Peak',maxCalls,'draws and',maxTriangles,'triangles');

let bytes=0,cells=0;
for(const id of Object.keys(uniforms)){
  for(const kind of weaponIds){
    if(kind==='sword')continue; // The original strips use a different crop.
    const path='public/miniatures/marshal-'+id+'-'+kind+'.webp';
    const size=statSync(path).size;
    assert(size<160*1024,path+' exceeds the download budget');
    bytes+=size;
    const {data,info}=await sharp(path).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height,info.channels],[1440,480,4]);
    const ink=new Uint32Array(48);
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
      const alpha=data[(y*info.width+x)*4+3];
      if(alpha<25)continue;
      assert(x%120!==0&&x%120!==119&&y%120!==0&&y%120!==119,'Clipped '+path);
      if(alpha>80)ink[Math.floor(y/120)*12+Math.floor(x/120)]++;
    }
    assert(ink.every(n=>n>500),'Missing pose in '+path);
    cells+=ink.length;
  }
}
console.log('PASS',cells,'officer poses with clear edges in',bytes,'bytes of on-demand artwork');
