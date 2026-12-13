import type { State, Building } from './sim/sim';
import type { Ship } from './sim/navy';
import { shoreAngle } from './sim/waterways';
import { drawVessel } from './ship-sprites';
import { shipPose, reducedWaterMotion } from './world/river-motion';
import { battleTime } from './world/time';

const tile=64;
type Dock=Pick<Building,'owner'|'x'|'y'|'id'|'prog'>;
export function drawHarbor(g:CanvasRenderingContext2D,s:State,b:Dock,preview=false){
  g.save();
  g.globalAlpha*=preview?.68:.38+.62*b.prog;
  drawVessel(g,'harbor',(b.x+.5)*tile,(b.y+.5)*tile,shoreAngle(s,b.x,b.y),tile,b.owner);
  g.restore();
}
export function drawShip(g:CanvasRenderingContext2D,s:State,ship:Ship){
  const now=battleTime(s), {x,y,heading,moving}=shipPose(s,ship,now);
  const still=reducedWaterMotion(), phase=now*2+ship.id*3.27;
  g.save();
  g.translate(x*tile,y*tile);
  if(!still&&moving){
    g.save();g.rotate(-heading);
    g.lineWidth=1.7;g.lineCap='round';
    for(let side=-1;side<=1;side+=2)for(let i=0;i<4;i++){
      const f=(i/4+now*.9)%1;
      g.globalAlpha=.58*(1-f);g.strokeStyle='#caf0eb';
      g.beginPath();g.moveTo(side*(11+f*7),-5-35*f);g.lineTo(side*(14+f*7),-12-35*f);g.stroke();
    }
    g.restore();
  }
  if(!still)g.rotate(.021*Math.sin(phase));
  drawVessel(g,ship.type,0,still?0:.6*Math.cos(phase),heading,tile,ship.owner);
  g.restore();
}
