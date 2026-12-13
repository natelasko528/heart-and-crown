import { app } from '../app';
import type { State } from '../sim/sim';
import { hostile } from '../sim/sim';
import { isWater } from '../sim/navy';
import { active, density, project, view } from './view';
import { battleTime } from './time';
import { shipPose, reducedWaterMotion } from './river-motion';

// Draw in screen space in either renderer so route details survive zooming.
export function riverOverlay(s:State,g:CanvasRenderingContext2D,visible:(s:State,x:number,y:number)=>boolean){
  if(!s.ships?.length)return;
  const depth=active(), tile=density(), now=battleTime(s);
  const scale=depth?Math.sin(view.pitch):.55;
  const lift=tile*(depth?Math.cos(view.pitch):.78);
  const sea=(x:number,y:number)=>project(x,y,-.067);
  const glyph=(i:number)=>sea(i%s.w+.5,Math.floor(i/s.w)+.5);
  const selected=s.ships.find(v=>v.id===app.ship && v.owner===0);
  g.save();
  if(!depth){g.translate(app.cam.x,app.cam.y);g.scale(1/app.cam.z,1/app.cam.z)}
  g.beginPath();g.rect(0,app.hudTop,view.width,view.height-app.hudTop);g.clip();
  g.lineCap='round';g.lineJoin='round';g.setLineDash([]);
  function line(color:string,width=1.6){
    g.strokeStyle='#0c252cd9';g.lineWidth=width+2;g.stroke();
    g.strokeStyle=color;g.lineWidth=width;g.stroke();
  }
  if(selected){
    const v=selected;
    const pose=shipPose(s,v,now);
    const [x,y]=sea(pose.x,pose.y);
    const home=s.buildings.find(b=>b.id===v.home);
    if(app.sail){
      // Mark only reachable destinations. Do not show channels in the fog.
      const origin=app.sail==='trade'&&home?home:v;
      const start=Math.floor(origin.y)*s.w+Math.floor(origin.x);
      const reached=new Map([[start,0]]);
      for(const [i,steps] of reached){
        const u=i%s.w,w=Math.floor(i/s.w);
        for(const [a,b] of [[u+1,w],[u-1,w],[u,w-1],[u,w+1]]){
          const j=b*s.w+a;
          if(s.explored[j]&&!reached.has(j)&&isWater(s,a,b))reached.set(j,steps+1);
        }
        if(!steps || app.sail==='trade' && steps<3)continue;
        const [tx,ty]=glyph(i);
        g.beginPath();g.ellipse(tx,ty,tile*.17,tile*.17*scale,0,0,2*Math.PI);
        g.fillStyle='#ffe4994a';g.fill();line('#ffe399',1.4);
      }
    }else if(v.path.length){
      const ink=v.order.kind==='trade'?'#ffe086':'#acf4fc';
      g.beginPath();g.moveTo(x,y);
      for(const i of v.path)g.lineTo(...glyph(i));
      g.setLineDash([5,7]);g.lineDashOffset=reducedWaterMotion()?0:-now*12;
      line(ink);g.setLineDash([]);
      const [tx,ty]=glyph(v.path[v.path.length-1]);
      g.beginPath();g.ellipse(tx,ty,tile*.16,tile*.16*scale,0,0,2*Math.PI);line(ink);
    }
    g.beginPath();g.ellipse(x,y,.47*tile,.47*tile*scale,0,0,2*Math.PI);line('#ffe199',2);
  }
  for(const v of s.ships){
    if(v.owner&&!visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
    const pose=shipPose(s,v,now),[x,y]=sea(pose.x,pose.y);
    if(x< -tile||x>view.width+tile||y< -tile||y>view.height+tile)continue;
    if(v.hp<v.maxHp||v===selected||v.owner){
      const w=Math.min(53,Math.max(23,tile*.55)), left=x-w/2, top=y-.87*lift-9;
      g.fillStyle='#1b1814e6';g.fillRect(left-1,top-1,w+2,5);
      g.fillStyle=v.hp/v.maxHp<.27||hostile(s,0,v.owner)?'#ff745e':v.owner?'#ffdb89':'#90d694';
      g.fillRect(left,top,w*Math.max(0,v.hp/v.maxHp),3);
    }
  }
  g.restore();
}
