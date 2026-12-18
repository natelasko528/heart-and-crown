import type { SnowSurface } from './snow-surface';
import type { Ship } from '../sim/navy';
import type { SightLines } from './cover';
import type { Scene, Texture } from 'three';
import { app } from '../app';
import { shoreAngle } from '../sim/waterways';
import { density, project, view, type DrawContext } from './view';
import { Shipyard } from './shipyard';
import { shipPose, reducedWaterMotion, riverWind, vesselMotion } from './river-motion';

// Keep wake, mast and shadow casters in frame at every tactical zoom.
// The first-person camera supplies its own perspective visibility test.
function onMap(x:number,z:number){
  const [a,b]=project(x,z),margin=2*density();
  return a>=-margin && b>=-margin && a<view.width+margin && b<view.height+margin;
}

export class RiverView {
  private yard: Shipyard;
  private close=false;
  private nearby=new WeakSet<Ship>();
  constructor(scene: Scene, atlas: Texture, sight:SightLines, snow?:SnowSurface) { this.yard=new Shipyard(scene,atlas,sight,snow) }

  draw({s,chart,visible}:DrawContext, now:number, night=0, show=onMap, eye?:{x:number;z:number;range:number}){
    const yard=this.yard;
    const sky=riverWind(s,now),still=reducedWaterMotion();
    // Tactical scale applies to the whole fleet. In perspective each
    // hull crosses the detail threshold at its own distance from the eye.
    const leader=view.field&&s.generals?.[app.onlineSeat];
    const field=eye??(leader?{x:leader.x,z:leader.y,range:3.75}:undefined);
    this.close=!field&&!view.field&&density()>(this.close?107:126);
    yard.begin(now,still,sky.wind,sky.direction,this.close);
    for(const b of chart.buildings){
      if(b.type!=='harbor'||(b.owner!==app.onlineSeat&&!s.explored[b.y*s.w+b.x]))continue;
      const x=b.x+.5,z=b.y+.5;
      if(!show(x,z))continue;
      const alpha=view.world?.coverOpacity(x,z,-.067,.5,.78)??1;
      yard.place('harbor',x,z,shoreAngle(s,b.x,b.y),b.owner,b.id,b.prog,alpha,false,visible(s,b.x,b.y)?1+.66*night:.42);
    }
    const p=app.place;
    if(p?.type==='harbor' && p.x>=0 && !s.bAt[p.y*s.w+p.x] && show(p.x+.5,p.y+.5)){
      yard.place('harbor',p.x+.5,p.y+.5,shoreAngle(s,p.x,p.y),app.onlineSeat,0,1,.7);
    }
    for(const v of s.ships??[]){
      if(v.owner!==app.onlineSeat&&!visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
      const pose=shipPose(s,v,now);
      if(!show(pose.x,pose.y))continue;
      let close=this.close;
      if(field){
        const range=field.range+(this.nearby.has(v)?.35:0);
        close=Math.hypot(pose.x-field.x,pose.y-field.z)<range;
        if(close)this.nearby.add(v);
        else this.nearby.delete(v);
      }
      yard.place(v.type,pose.x,pose.y,pose.heading,v.owner,v.id,1,1,pose.moving&&!still,
        1+.84*night,vesselMotion(v,pose,now,sky,still),close);
    }
    yard.end();
  }
  dispose(){this.yard.dispose()}
  hide(){this.yard.clear()}
}
