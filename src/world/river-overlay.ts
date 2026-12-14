import { app } from '../app';
import type { State } from '../sim/sim';
import { hostile } from '../sim/sim';
import { isWater, possibleLandings } from '../sim/navy';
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
    if(app.sail==='land'&&v.passenger){
      const radius=Math.max(6,Math.min(24,tile*.32));
      const ry=depth?radius*scale:radius*.78;
      for(const i of possibleLandings(s,v)){
        const [tx,ty]=project(i%s.w+.5,Math.floor(i/s.w)+.5);
        if(tx< -radius||tx>view.width+radius||ty<app.hudTop-radius||ty>view.height+radius)continue;
        g.beginPath();g.ellipse(tx,ty,radius,ry,0,0,Math.PI*2);
        g.fillStyle='#074e45da';g.fill();line('#89ffe0',radius>11?2.25:1.6);
        if(radius>11){
          const size=radius*.38;
          g.beginPath();g.moveTo(tx-size,ty-size*.3);g.lineTo(tx,ty+size*.45);g.lineTo(tx+size,ty-size*.3);
          line('#f9fff0',2.2);
        }
      }
    }else if(app.sail){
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
    const dock=v.landing??v.meeting;
    if(dock&&!app.sail){
      const [tx,ty]=project(dock.x+.5,dock.y+.5);
      const last=v.path[v.path.length-1];
      g.beginPath();g.moveTo(...(last===undefined?[x,y] as [number,number]:glyph(last)));g.lineTo(tx,ty);
      g.setLineDash([4,5]);line('#89ffe0');g.setLineDash([]);
      g.beginPath();g.ellipse(tx,ty,tile*.2,tile*.2*scale,0,0,2*Math.PI);line('#89ffe0',2);
      g.beginPath();g.moveTo(tx,ty);g.lineTo(tx,ty-25);g.lineTo(tx+15,ty-21);g.lineTo(tx,ty-16);
      line('#fff3cd');g.fillStyle='#57d3ae';g.fill();
    }
    g.beginPath();g.ellipse(x,y,.47*tile,.47*tile*scale,0,0,2*Math.PI);line('#ffe199',2);
  }
  for(const v of s.ships){
    // Crew and condition are already in the command panel. Leave the
    // shoreline targets clear of the floating badge while choosing a bank.
    if(v===selected&&app.sail==='land')continue;
    if(v.owner&&!visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
    const pose=shipPose(s,v,now),[x,y]=sea(pose.x,pose.y);
    if(x< -tile||x>view.width+tile||y< -tile||y>view.height+tile)continue;
    if(v.passenger&&!v.owner){
      // A small shield over the mast follows the passenger until landfall.
      const cy=y-.87*lift-25;
      g.beginPath();g.moveTo(x-9,cy-7);g.lineTo(x+9,cy-7);g.lineTo(x+9,cy+1);
      g.quadraticCurveTo(x+8,cy+7,x,cy+11);g.quadraticCurveTo(x-8,cy+7,x-9,cy+1);g.closePath();
      g.fillStyle='#174c44';g.fill();line('#ffe5a8',1.6);
      g.fillStyle='#fff7cc';g.beginPath();g.arc(x,cy-2,2.75,0,Math.PI*2);g.fill();
      g.beginPath();g.arc(x,cy+5,4.8,Math.PI,Math.PI*2);g.fill();
    }
    if(v.hp<v.maxHp||v===selected||v.owner){
      const w=Math.min(53,Math.max(23,tile*.55)), left=x-w/2, top=y-.87*lift-9;
      g.fillStyle='#1b1814e6';g.fillRect(left-1,top-1,w+2,5);
      g.fillStyle=v.hp/v.maxHp<.27||hostile(s,0,v.owner)?'#ff745e':v.owner?'#ffdb89':'#90d694';
      g.fillRect(left,top,w*Math.max(0,v.hp/v.maxHp),3);
    }
  }
  g.restore();
}
