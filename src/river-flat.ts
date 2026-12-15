import type { State, Building } from './sim/sim';
import type { Ship } from './sim/navy';
import { shoreAngle } from './sim/waterways';
import { drawVessel } from './ship-sprites';
import { shipPose, reducedWaterMotion, riverWind, vesselMotion } from './world/river-motion';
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
  const now=battleTime(s), pose=shipPose(s,ship,now), {x,y,heading}=pose;
  const still=reducedWaterMotion(),sky=riverWind(s,now);
  const {way,helm,lift,pitch,roll,load,spray}=vesselMotion(ship,pose,now,sky,still);
  const phase=now*(ship.type==='barge'?1.21:1.79)+ship.id*.79;
  g.save();
  g.translate(x*tile,y*tile);
  // Keep the wash flat at the waterline while the hull rides the waves.
  g.save();g.rotate(-heading);
  const beam=ship.type==='barge'?10:8.2,alpha=g.globalAlpha;
  g.fillStyle='rgba(8,34,40,.27)';
  g.beginPath();g.ellipse(0,0,beam+1,21,0,0,2*Math.PI);g.fill();
  if(way>.035){
    g.lineCap='round';
    for(let side=-1;side<=1;side+=2){
      g.globalAlpha=alpha*(.31+.22*sky.wind)*way;
      g.strokeStyle='#e6ffef';g.lineWidth=1.25;
      g.beginPath();g.moveTo(1.85*side,17);
      g.quadraticCurveTo(beam*side,14,(beam+2)*side,1);g.stroke();
      for(let i=0;i<7;i++){
        const t=(phase+i/7+side*.05)%1, chop=Math.sin(i*9.4+side+t*8);
        const dx=side*(beam+1.9+11*t+chop*1.8)+18*helm*t*t,dy=3-43*t;
        g.globalAlpha=alpha*(.64+.23*chop)*way*(1-t);
        g.lineWidth=(1.7-.86*t+.55*chop)*(.85+.42*sky.wind);
        g.strokeStyle=i%3?'#defff6':'#80c3c5';
        g.beginPath();g.moveTo(dx,dy);
        g.quadraticCurveTo(dx+side*.35,dy-2,dx+side*(1.8+t)+4*helm*t,dy-3.7-t+1.8*chop);
        if(i%2===0){
          g.moveTo(dx+2.5*side,dy-.6);g.lineTo(dx+3*side,dy-1.7);
        }
        g.stroke();
      }
    }
  }
  if(spray>0){
    const t=(now-ship.hurtAt!)/.55;
    g.fillStyle='#e4f8ef';g.globalAlpha=alpha*spray;
    for(let i=0;i<9;i++){
      const a=i*2.4,d=beam+17*t;
      g.beginPath();g.arc(Math.sin(a)*d,Math.cos(a)*d*1.33,1.5-t,0,Math.PI*2);g.fill();
    }
  }
  g.restore();
  // Ease through the gaps between the sixteen painted bearings.
  const frame=Math.round(heading*8/Math.PI)*Math.PI/8;
  g.rotate(.75*(pitch*Math.sin(heading)-roll*Math.cos(heading))+(still?0:.72*(frame-heading)));
  g.translate(0,-lift*tile*.72);
  if(drawVessel(g,ship.type,0,0,heading,tile,ship.owner)&&load){
    // A second, short signal flies below the barge's house banner.
    const wind=still?0:sky.wind, flap=still?0:(.32+wind)*Math.sin(now*5.3+ship.id);
    g.translate(7.39*Math.sin(frame),5.13*Math.cos(frame)-21.5);
    g.strokeStyle='#513923';g.lineWidth=.52;
    g.fillStyle=load===1?'#f6f2db':'#e8ad44';
    g.beginPath();g.moveTo(0,0);
    g.quadraticCurveTo(3.45,-.67*flap,7.6+wind,1.1+flap);
    g.quadraticCurveTo(4.2,2.1-.57*flap,0,3);g.closePath();g.fill();g.stroke();
  }
  g.restore();
}
