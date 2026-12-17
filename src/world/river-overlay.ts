import { app } from '../app';
import type { State } from '../sim/sim';
import { hostile } from '../sim/sim';
import { knownWater, tradeChoices } from '../trade';
import { type Ship, tradeFigures, TRADE_MIN, possibleLandings } from '../sim/navy';
import { active, density, project, view } from './view';
import { battleTime } from './time';
import { shipPose, reducedWaterMotion } from './river-motion';

function clearOfPanels(x:number, y:number, margin:number) {
  if (x-margin<0 || x+margin>view.width || y-margin<app.hudTop ||
      y+margin>Math.min(view.height,app.hudBottom)) return false;
  for (const panel of app.tradePanels) {
    const dx=Math.max(panel.left-x,0,x-panel.right);
    const dy=Math.max(panel.top-y,0,y-panel.bottom);
    if (dx*dx+dy*dy<margin*margin) return false;
  }
  return true;
}

// Draw in screen space in either renderer so route details survive zooming.
export function riverOverlay(s:State,g:CanvasRenderingContext2D,visible:(s:State,x:number,y:number)=>boolean){
  app.tradePin=null;
  if(!s.ships?.length)return;
  const depth=active(), tile=density(), now=battleTime(s);
  const scale=depth?Math.sin(view.pitch):.55;
  const lift=tile*(depth?Math.cos(view.pitch):.78);
  const sea=(x:number,y:number)=>project(x,y,-.067);
  const glyph=(i:number)=>sea(i%s.w+.5,Math.floor(i/s.w)+.5);
  const seat=app.onlineSeat;
  const selected=s.ships.find(v=>v.id===app.ship && v.owner===seat);
  // Use the same visibility gate as both ship renderers. A hidden hull
  // must never leave a gap in the player's chart.
  const fleet:{v:Ship,x:number,y:number,health:boolean,crew:boolean,barY:number,crewY:number}[]=[];
  const barWidth=Math.round(Math.min(54,Math.max(27,tile*.61)));
  const ringY=tile*.54*scale;
  for(const v of s.ships){
    if(v.owner!==seat&&!visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
    const pose=shipPose(s,v,now),[x,y]=sea(pose.x,pose.y);
    if(x< -tile||x>view.width+tile||y< -tile-35||y>view.height+tile+35)continue;
    const show=v!==selected || (app.sail!=='land'&&app.sail!=='trade');
    const crew=!!(show&&v.passenger&&v.owner===seat);
    const health=!!(show&&(v.hp<v.maxHp||v===selected||v.owner!==seat));
    // Put our condition gauge below the waterline, clear of flags and
    // enemy gauges on the bank. Fall back to the mast near a panel.
    const below=y+ringY+7;
    const barY=Math.round(v.owner===seat && below+8<Math.min(view.height,app.hudBottom) ? below : y-.87*lift-11);
    fleet.push({v,x,y,health,crew,barY,crewY:y-.87*lift-26});
  }
  function obstructed(tx:number,ty:number,r:number,allowSelected=false){
    for(const ship of fleet){
      if(allowSelected && ship.v===selected)continue;
      const dx=Math.abs(tx-ship.x);
      if(dx<tile*.56+r && ty+r>ship.y-Math.max(tile*.58,.95*lift) && ty-r<ship.y+ringY+2)return true;
      if(ship.health && dx<barWidth/2+r+2 && Math.abs(ty-ship.barY-2)<r+4)return true;
      if(ship.crew && dx<r+11 && Math.abs(ty-ship.crewY)<r+13)return true;
    }
    return false;
  }
  g.save();
  if(!depth){g.translate(app.cam.x,app.cam.y);g.scale(1/app.cam.z,1/app.cam.z)}
  g.beginPath();g.rect(0,app.hudTop,view.width,view.height-app.hudTop);g.clip();
  g.lineCap='round';g.lineJoin='round';g.setLineDash([]);
  function line(color:string,width=1.6){
    g.strokeStyle='#071b22';g.lineWidth=width+2.6;g.stroke();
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
      const trading=app.sail==='trade';
      const chart=knownWater(s,origin);
      const best=trading ? tradeChoices(s,v,chart).best : undefined;
      for(const [i,steps] of chart){
        if(!steps || trading && steps<TRADE_MIN)continue;
        let [tx,ty]=glyph(i);
        if(tx < -24 || tx > view.width+24 || ty < app.hudTop-24 || ty > view.height+24)continue;
        if(trading) {
          // While choosing a trade, show the recommended port of call even
          // when our own barge crosses it. Never mask another vessel.
          const suggested=best && i===best.y*s.w+best.x;
          const radius=Math.min(15,tile*.32,depth ? tile*scale*.43 : tile);
          const margin=radius+3;
          if(!clearOfPanels(tx,ty,margin) || obstructed(tx,ty,margin,suggested))continue;
          // Tether an obstructed quote to open space beside the hull. Don't
          // take the tap target of any other stop, even through a turn.
          if (suggested && obstructed(tx,ty,margin)) {
            const gap=tile*.59+margin+6;
            const clear=(px:number)=>{
              if(!clearOfPanels(px,ty,margin) || obstructed(px,ty,margin))return false;
              for(const [other,distance] of chart){
                if(other===i || distance<TRADE_MIN)continue;
                const [u,w]=glyph(other);
                if(Math.hypot(px-u,ty-w)<margin*2)return false;
              }
              return true;
            };
            const px=[x-gap,x+gap].find(clear);
            if(px===undefined)continue;
            const edge=x+Math.sign(px-x)*tile*.48;
            g.beginPath();g.moveTo(edge,ty);g.lineTo(px,ty);line('#ffde84',1.8);
            g.beginPath();g.arc(edge,ty,2.6,0,Math.PI*2);g.fillStyle='#ffde84';g.fill();
            app.tradePin={ship:v.id,x:px,y:ty,radius:margin,tx:best.x,ty:best.y};
            tx=px;
          }
          const r=tradeFigures(s,v.owner,steps);
          g.beginPath();g.arc(tx,ty,radius,0,2*Math.PI);
          g.fillStyle=suggested?'#ffdf89':r.bonus?'#6d400c':'#103e43';g.fill();
          line(r.bonus?'#ffd36d':'#acf0ee',1.5);
          if(r.bonus) {
            g.beginPath();g.arc(tx,ty,radius*.78,0,2*Math.PI);
            g.strokeStyle=suggested?'#68360f':'#ffe7a1';g.lineWidth=1;g.stroke();
          }
          if(radius>=7) {
            g.fillStyle=suggested?'#301800':'#fff7db';g.textAlign='center';g.textBaseline='middle';
            g.font='700 '+Math.max(10,Math.round(radius*1.05))+'px system-ui';
            g.fillText(String(r.gold),tx,ty);
          }
          continue;
        }
        if(obstructed(tx,ty,tile*.17+2))continue;
        g.beginPath();g.ellipse(tx,ty,tile*.17,tile*.17*scale,0,0,2*Math.PI);
        g.fillStyle='#ffe4994a';g.fill();line('#ffe399',1.4);
      }
    }else if(v.path.length){
      const ink=v.order.kind==='trade'?'#ffe086':'#acf4fc';
      const [tx,ty]=glyph(v.path[v.path.length-1]);
      const destination = v.order.kind !== 'trade' || clearOfPanels(tx,ty,tile*.16+3);
      let arrow: [number,number,number] | undefined;
      g.beginPath();g.moveTo(x,y);
      if (!destination && clearOfPanels(x,y,20)) {
        // Stop the dashes at the arrow, leaving room for its tip and an
        // open gap before the first panel. A panned-away ship still shows
        // the rest of the route when the player looks ahead.
        let ax=x, ay=y;
        outer: for (const i of v.path) {
          const [bx,by]=glyph(i), dx=bx-ax, dy=by-ay;
          const pieces=Math.ceil(Math.hypot(dx,dy)/5);
          for(let j=1;j<=pieces;j++) {
            if(clearOfPanels(ax+j*dx/pieces,ay+j*dy/pieces,20))continue;
            const u=ax+(j-1)*dx/pieces, w=ay+(j-1)*dy/pieces;
            g.lineTo(u,w);
            if(Math.hypot(u-x,w-y)>tile*.68+9)arrow=[u,w,Math.atan2(dy,dx)];
            break outer;
          }
          g.lineTo(bx,by);
          ax=bx;ay=by;
        }
      } else for(const i of v.path)g.lineTo(...glyph(i));
      g.setLineDash([5,7]);g.lineDashOffset=reducedWaterMotion()?0:-now*12;
      line(ink);g.setLineDash([]);
      if (destination) {
        g.beginPath();g.ellipse(tx,ty,tile*.16,tile*.16*scale,0,0,2*Math.PI);line(ink);
      } else if(arrow){
        g.save();g.translate(arrow[0],arrow[1]);g.rotate(arrow[2]);
        g.beginPath();g.moveTo(9,0);g.lineTo(-7,-6);g.lineTo(-4,0);g.lineTo(-7,6);g.closePath();
        g.strokeStyle='#1e160e';g.lineWidth=3;g.stroke();g.fillStyle=ink;g.fill();g.restore();
      }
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
    if(app.sail!=='trade'){
      g.beginPath();g.ellipse(x,y,.54*tile,ringY,0,0,2*Math.PI);line('#ffe599',2.3);
    }
  }
  for(const {v,x,health,crew,barY,crewY:cy} of fleet){
    if(crew){
      g.beginPath();g.moveTo(x-9,cy-7);g.lineTo(x+9,cy-7);g.lineTo(x+9,cy+1);
      g.quadraticCurveTo(x+8,cy+7,x,cy+11);g.quadraticCurveTo(x-8,cy+7,x-9,cy+1);g.closePath();
      g.fillStyle='#174c44';g.fill();line('#ffe5a8',1.6);
      g.fillStyle='#fff7cc';g.beginPath();g.arc(x,cy-2,2.75,0,Math.PI*2);g.fill();
      g.beginPath();g.arc(x,cy+5,4.8,Math.PI,Math.PI*2);g.fill();
    }
    if(health){
      const left=Math.round(x-barWidth/2);
      const hp=Math.max(0,Math.min(1,v.hp/v.maxHp));
      const color=hp<.27||hostile(s,seat,v.owner)?'#ff806b':v.owner!==seat?'#ffdb89':'#a1f3a8';
      g.fillStyle='#07151a';g.fillRect(left-2,barY-2,barWidth+4,8);
      g.fillStyle='#523736';g.fillRect(left,barY,barWidth,4);
      g.fillStyle=color;g.fillRect(left,barY,Math.round(barWidth*hp),4);
      g.fillStyle='#ffffff66';g.fillRect(left,barY,Math.round(barWidth*hp),1);
    }
  }
  g.restore();
}
