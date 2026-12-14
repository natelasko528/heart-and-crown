import type { SightLines } from './cover';
import type { Scene, Texture } from 'three';
import { app } from '../app';
import { shoreAngle } from '../sim/waterways';
import { view, type DrawContext } from './view';
import { Shipyard } from './shipyard';
import { shipPose, reducedWaterMotion } from './river-motion';

export class RiverView {
  private yard: Shipyard;
  constructor(scene: Scene, atlas: Texture, sight:SightLines) { this.yard=new Shipyard(scene,atlas,sight) }

  draw({s,visible}:DrawContext, now:number, night=0){
    const yard=this.yard;
    yard.begin(now,reducedWaterMotion());
    for(const b of s.buildings){
      if(b.type!=='harbor'||(b.owner&&!s.explored[b.y*s.w+b.x]))continue;
      const x=b.x+.5,z=b.y+.5;
      const alpha=view.world?.coverOpacity(x,z,-.067,.5,.78)??1;
      yard.place('harbor',x,z,shoreAngle(s,b.x,b.y),b.owner,b.id,b.prog,alpha,false,visible(s,b.x,b.y)?1+.66*night:.42);
    }
    const p=app.place;
    if(p?.type==='harbor' && p.x>=0 && !s.bAt[p.y*s.w+p.x]){
      yard.place('harbor',p.x+.5,p.y+.5,shoreAngle(s,p.x,p.y),0,0,1,.7);
    }
    for(const v of s.ships??[]){
      if(v.owner&&!visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
      const pose=shipPose(s,v,now);
      yard.place(v.type,pose.x,pose.y,pose.heading,v.owner,v.id,1,1,pose.moving&&!reducedWaterMotion(),1+.84*night);
    }
    yard.end();
  }
  dispose(){this.yard.dispose()}
  hide(){this.yard.clear()}
}
