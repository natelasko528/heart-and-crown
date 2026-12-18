import assert from 'node:assert/strict';
import { app } from '../src/app';
import { active, anchor, density, project, setAngles, unproject, view, zoom } from '../src/world/view';
import { frameCompanies, inspectCompany, nextCompany } from '../src/online-framing';

// Use the actual 2D and 3D projections, zoom floors and screen-relative pan.
// Pin the tactical centre in the map interior to isolate HUD constraints.
Object.assign(view,{world:{}});
const clamp=()=>zoom(view.width/2,view.height/2,1);
let count=0;
for (const [width,height,top,bottom] of [
  [320,568,138,454],[390,844,138,733],[844,390,94,289],[1024,768,107,641],[1320,820,107,698]
]) {
  Object.assign(view,{width,height});
  Object.assign(globalThis,{innerWidth:width});
  for (const three of [true,false]) {
    app.settings.three=three;
    assert.equal(active(),three);
    const min=three?.55:.34;
    for(const [yaw,pitch] of [[.5,.835],[-1.4,.59],[3.14,1.2]]) {
      setAngles(yaw,pitch);
      const check=(x:number,y:number)=>{
        const [u,v]=project(x,y);
        assert(u>=12 && u<=width-12 && v>=top+12 && v<=bottom-12,
          JSON.stringify({u,v,width,height,top,bottom,three,yaw,pitch}));
      };
      // A dispersed squad aligned with the rotated screen at minimum zoom.
      app.cam.z=min;anchor(30,30,width/2,height/2);
      const members=[[24,top+31],[width-24,bottom-31],[width/2,top+50]].map(([u,v])=>{
        const [x,y]=unproject(u,v);return {x,y};
      });
      app.cam.z=three?4.7:1.4;
      anchor(7,7,width/2,height/2);
      frameCompanies(members,top,bottom,clamp);
      for (const p of members) check(p.x,p.y);
      assert(app.cam.z>=min);
      const zoomed=app.cam.z;
      frameCompanies(members,top,bottom,clamp);
      assert(Math.abs(zoomed-app.cam.z)<1e-7);
      for (const p of members) check(p.x,p.y);

      // With room to spare, both ranks and plates fit without forcing
      // overview scale. The extra clearance above is for the numbers.
      app.cam.z=three?4.7:1.4;
      anchor(23,40,width/2,height/2);
      const pair=[{x:22,y:21},{x:24,y:22}];
      frameCompanies(pair,top,bottom,clamp);
      for(const p of pair)check(p.x,p.y);
      const [a,b]=pair.map(p=>project(p.x,p.y));
      assert(Math.abs(a[0]+b[0]-width)<1e-7);
      assert(Math.abs(a[1]+b[1]-top-bottom-26)<1e-7);
      assert(app.cam.z>min);

      // Opposite map edges cannot always fit. The lead and nearby ranks
      // should remain reachable instead of showing empty ground between.
      app.cam.z=1;
      frameCompanies([{x:10,y:10},{x:90,y:90},{x:11,y:10}],top,bottom,clamp);
      check(10,10);check(11,10);
      assert.equal(app.cam.z,min);
      inspectCompany({x:90,y:90},top,bottom,clamp);
      check(90,90);
      assert(density()>=59.99);
      app.cam.z=three?3.5:1.4;
      const detail=app.cam.z;
      inspectCompany({x:11,y:10},top,bottom,clamp);
      check(11,10);
      assert.equal(app.cam.z,detail);

      app.cam.z=.8;
      frameCompanies([{x:12,y:10},{x:12,y:10}],top,bottom,clamp);
      assert.equal(app.cam.z,.8);
      check(12,10);
      const before={...app.cam};
      frameCompanies([],top,bottom,clamp);
      assert.deepEqual(app.cam,before);
      count++;
    }
  }
}
console.log('Squad framing passed',count,'camera configurations');

for(const three of [false,true]){
  app.settings.three=three;
  app.cam.z=1;
  const squad=[[137,260],[view.width+90,340],[-340,345]].map(([u,v],i)=>{
    const [x,y]=unproject(u,v);
    return {id:10+i,x,y};
  });
  const first=nextCompany(squad,undefined,103,640);
  assert.equal(first.next.id,11);
  assert.equal(first.direction,0);
  assert.equal(first.count,2);
  const second=nextCompany(squad,first.next.id,103,640);
  assert.equal(second.next.id,12);
  assert.equal(second.direction,180);
  assert.equal(nextCompany(squad,second.next.id,103,640).next.id,11,
    'skip adjacent ranks to visit the other flank first');
  const gathered=squad.map((c,i)=>({...c,x:squad[0].x+i*.3,y:squad[0].y}));
  assert.equal(nextCompany(gathered,12,103,640).next.id,10);
  assert.equal(nextCompany(gathered,10,103,640).next.id,11);
  assert.equal(nextCompany(squad.slice(0,1),11,103,640).count,0);
}
