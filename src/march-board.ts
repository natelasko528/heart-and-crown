import { app } from './app';
import { MiniatureMap } from './miniature-map';
import { MAX_POSTS, issueMarch, type Post } from './sim/maneuvers';
import { type State, type Company, planGroup } from './sim/sim';
import { walkable } from './sim/terrain';
import './march-board.css';

const clamp=(x:number,max:number)=>Math.max(0,Math.min(max,x));
const cardinal=['N','NE','E','SE','S','SW','W','NW'];

export function marchBoard(s:State,cs:Company[],lead:boolean,sent:(receipt:string)=>void){
  if(s.multiplayer||s.over||!cs.length||document.querySelector('dialog[open]'))return;
  const tray=document.createElement('dialog');
  tray.id='march-board';
  tray.setAttribute('aria-labelledby','march-title');
  tray.innerHTML=`<header><div><strong id="march-title">March orders</strong>
    <small>${lead?'General + ':''}${cs.length} ${cs.length===1?'company':'companies'} · Paused</small></div>
    <button data-close aria-label="Cancel plan">×</button></header>
    <canvas width="720" height="720" tabindex="0" aria-label="Route on the battle map. Use arrows to pick a tile, Enter to place."></canvas>
    <div class="trip-tools">
    <div role="group" aria-label="Next waypoint">
      <button data-kind="move">Move</button><button data-kind="amove">Advance</button>
      <button data-loop>Loop</button>
    </div>
    <div class="trip-points" role="group" aria-label="Waypoints"></div>
    <p role="status"></p>
    <div><button data-undo>Undo</button><button data-clear>Clear</button><button data-go>March</button></div>
    </div>`;
  document.body.append(tray);
  const get=<T extends HTMLElement=HTMLButtonElement>(selector:string)=>tray.querySelector<T>(selector)!;
  const map=get<HTMLCanvasElement>('canvas'),status=get<HTMLParagraphElement>('p');
  const board=new MiniatureMap(),ctx=map.getContext('2d')!;
  const trip=cs[0].order.trip;
  const points:Post[]=trip?trip.posts.slice(trip.index).concat(trip.loop?trip.posts.slice(0,trip.index):[])
    .map(({x,y,kind,line})=>({x,y,kind,line})):[];
  let loop=trip?.loop??false,kind:Post['kind']='move',edit=-1,preview=-1;
  let cursor={x:Math.floor(cs[0].x),y:Math.floor(cs[0].y)};
  const size=map.width/s.w;
  let finger:{id:number;x:number;y:number;post:Post}|undefined;
  function render(draft?:Post){
    board.draw(map,s,0,[]);
    const path=points.slice();
    if(draft)path[edit>=0?edit:path.length]=draft;
    ctx.save();
    ctx.scale(size,size);
    const px=s.w/map.clientWidth;
    ctx.lineJoin=ctx.lineCap='round';
    if(path.length){
      const last=path[edit>=0?edit:draft||preview<0?path.length-1:preview];
      if(last?.line&&s.explored[last.y*s.w+last.x]&&walkable(s,last.x,last.y)){
        const {dx,dy}=last.line;
        const a=Math.atan2(-dx,dy);
        const slots=planGroup(s,cs,last.kind,last.x,last.y,{},last.line,true);
        for(const {o} of slots){
          if(!s.explored[o.ty*s.w+o.tx])continue;
          ctx.fillStyle='#fff0a8';
          ctx.fillRect(o.tx+.1,o.ty+.1,.8,.8);
        }
        ctx.save();
        ctx.translate(last.x+.5,last.y+.5);ctx.rotate(a);
        ctx.beginPath();ctx.moveTo(2,0);ctx.lineTo(4,0);ctx.moveTo(3,-.65);ctx.lineTo(4,0);ctx.lineTo(3,.65);
        ctx.strokeStyle='#0d251e';ctx.lineWidth=4*px;ctx.stroke();
        ctx.strokeStyle='#fee193';ctx.lineWidth=2*px;ctx.stroke();ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(cs[0].x,cs[0].y);
      for(const p of path)ctx.lineTo(p.x+.5,p.y+.5);
      if(loop&&path.length>1)ctx.lineTo(path[0].x+.5,path[0].y+.5);
      ctx.strokeStyle='#071611';ctx.lineWidth=4*px;ctx.stroke();
      ctx.strokeStyle='#ffdea0';ctx.setLineDash([5*px,3*px]);ctx.lineWidth=2*px;ctx.stroke();ctx.setLineDash([]);
    }
    path.forEach(({x,y,kind},i)=>{
      ctx.beginPath();ctx.arc(x+.5,y+.5,9*px,0,Math.PI*2);
      ctx.strokeStyle=i===edit?'white':'#19160d';ctx.lineWidth=2*px;
      ctx.fillStyle=kind==='move'?'#f7d488':'#8be2db';ctx.fill();ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#0e2523';
      ctx.font='bold '+12*px+'px system-ui';
      ctx.fillText(String(i+1),x+.5,y+.5);
    });
    if(document.activeElement===map&&!finger){
      ctx.strokeStyle='white';ctx.lineWidth=1.5*px;
      ctx.strokeRect(cursor.x-.3,cursor.y-.3,1.6,1.6);
    }
    ctx.restore();
  }
  function lineDescription(p:Post){
    if(!p.line)return '';
    const a=Math.round(Math.atan2(p.line.dy,p.line.dx)*4/Math.PI);
    return ' · '+p.line.width+' across · Facing '+cardinal[(a+8)%8];
  }
  function note(message:string,error=false){
    status.textContent=message;status.classList.toggle('error',error);
  }
  function update(){
    for(const b of tray.querySelectorAll<HTMLButtonElement>('[data-kind]'))b.setAttribute('aria-pressed',String(kind===b.dataset.kind));
    const row=get('.trip-points');
    row.innerHTML=points.map((p,i)=>`<button aria-label="Edit point ${i+1}, ${p.kind==='move'?'move':'advance'}${lineDescription(p)}" data-point="${i}" aria-pressed="${i===edit}" class="${p.kind}">${i+1}</button>`).join('')+
      (points.length<MAX_POSTS?`<button data-point="-1" aria-label="Add a waypoint" aria-pressed="${edit===-1}">+</button>`:'');
    if(edit===-1)row.scrollLeft=row.scrollWidth;
    else row.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    get('[data-loop]').setAttribute('aria-pressed',String(loop));
    get('[data-undo]').disabled=get('[data-clear]').disabled=!points.length;
    get('[data-undo]').textContent=edit===-1?'Undo':'Remove';
    get('[data-go]').textContent=loop?'Patrol':'March';
    get('[data-go]').disabled=points.length<(loop?2:1);
    if(edit!==-1)note('Point '+(edit+1)+' · Tap to move it or drag to set its front.'+lineDescription(points[edit]));
    else if(points.length===MAX_POSTS)note('Route full. Choose a number to edit a point.');
    else if(loop&&points.length<2)note('Place at least two points to patrol a loop.');
    else if(preview>=0&&points[preview]?.line)note('Point '+(preview+1)+lineDescription(points[preview])+'. Drag in reverse to face the other way.');
    else note(kind==='amove'?'Advance engages foes en route. Tap land or drag for a line.':'Tap land to add. Drag to form a line. Choose a number to edit.');
    render();
  }
  function place(p:Post){
    if(!s.explored[p.y*s.w+p.x]||!walkable(s,p.x,p.y)){
      render();note('Choose explored land or a ford.',true);return;
    }
    preview=edit!==-1?edit:points.length;
    if(edit!==-1)points[edit]=p;
    else if(points.length<MAX_POSTS)points.push(p);
    edit=-1;update();
  }
  function tile(e:PointerEvent){
    const r=map.getBoundingClientRect();
    return {x:clamp(Math.floor((e.clientX-r.left)*s.w/r.width),s.w-1),y:clamp(Math.floor((e.clientY-r.top)*s.h/r.height),s.h-1)};
  }
  function draft(e:PointerEvent):Post {
    const f=finger!,t=tile(e),dx=t.x-f.post.x,dy=t.y-f.post.y;
    const line=cs.length>1&&Math.hypot(e.clientX-f.x,e.clientY-f.y)>=10&&(dx||dy)?
      {dx,dy,width:Math.min(32,cs.length,Math.round(Math.hypot(dx,dy))+1)}:undefined;
    return {...f.post,line};
  }
  function cancel(){
    if(finger){finger=undefined;update()}
  }
  let previous:Post|undefined;
  map.onpointerdown=e=>{
    previous=undefined;
    if(!e.isPrimary||e.button!==0){cancel();return}
    if(edit<0&&points.length>=MAX_POSTS)return;
    cursor=tile(e);
    map.setPointerCapture(e.pointerId);
    finger={id:e.pointerId,x:e.clientX,y:e.clientY,post:{...cursor,kind}};
  };
  map.onpointermove=e=>{
    if(finger?.id!==e.pointerId)return;
    const p=draft(e);
    if(previous?.line?.dx===p.line?.dx&&previous?.line?.dy===p.line?.dy&&previous)return;
    previous=p;
    render(p);note('Point '+(edit<0?points.length+1:edit+1)+lineDescription(p));
  };
  map.onpointerup=e=>{
    if(finger?.id!==e.pointerId)return;
    const p=draft(e);finger=undefined;place(p);
  };
  map.onpointercancel=map.onlostpointercapture=cancel;
  map.oncontextmenu=e=>e.preventDefault();
  map.onkeydown=e=>{
    if(e.key.startsWith('Arrow')){
      e.preventDefault();
      cursor.x=clamp(cursor.x+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0),s.w-1);
      cursor.y=clamp(cursor.y+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0),s.h-1);
      render();note('Tile '+(cursor.x+1)+', '+(cursor.y+1)+' · Enter to place.');
    }else if(e.key==='Enter'){e.preventDefault();place({...cursor,kind})}
  };
  tray.onkeydown=e=>e.stopPropagation();
  tray.onclick=e=>{
    const b=(e.target as HTMLElement).closest('button');
    if(!b||finger)return;
    const d=b.dataset;
    if(d.close!==undefined){tray.close();return}
    if(d.go!==undefined){
      const reason=issueMarch(s,cs,lead,points,loop);
      if(reason){note(reason,true);return}
      tray.close();
      sent((loop?'Patrol':'Route')+' ordered · '+points.length+' points');
      return;
    }
    preview=-1;
    if(d.kind){
      kind=d.kind==='move'?'move':'amove';
      if(edit!==-1)points[edit].kind=kind;
    }else if(d.point!==undefined){
      edit=edit===Number(d.point)?-1:Number(d.point);
      if(edit>=0)kind=points[edit].kind;
    }else if(d.loop!==undefined)loop=!loop;
    else if(d.undo!==undefined){points.splice(edit,1);edit=-1}
    else if(d.clear!==undefined){points.length=0;edit=-1}
    update();
  };
  const speed=app.speed;
  const resize=new ResizeObserver(()=>{cancel();render()});
  tray.onclose=()=>{
    resize.disconnect();
    tray.remove();
    if(app.s===s&&!s.over&&!document.hidden&&app.speed===0)app.speed=speed;
    app.ui++;
  };
  tray.showModal();
  app.speed=0;app.ui++;
  update();
  resize.observe(map);
}
