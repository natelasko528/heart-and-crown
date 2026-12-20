import { isVisible } from './render';
import { img } from './app';

import { ESCORT_TICKS, canEscort, caravanAt, CARGO, LOAD, TERMS, shipmentForecast, treatyView, type Cargo } from './online-treaties';
import { B, RES, type ResKey } from './sim/data';
import { countOf, fmtTime, storeCap, tradeQuote, upgradeInfo, type State } from './sim/sim';
import { battleTime } from './world/time';
import { project } from './world/view';

const art = (name:string) => `<img src="${img(name)}" alt="">`;
const act = (id:string, label:string, cls='') => `<button class="${cls}" data-match="${id}">${label}</button>`;
const stat = (key:string) => `<span data-stat="${key}"></span>`;
const load = (good:ResKey) => LOAD[good]+' '+good;
const cargo = (key:string, initial:ResKey, options:ResKey[]) =>
  `<select aria-label="${key}" data-cargo="${key}">${options.map(g=>
    `<option value="${g}" ${g===initial?'selected':''}>${load(g)}</option>`).join('')}</select>`;
const allianceRules = 'Share field vision and cease fire for 3 minutes. After 1 minute either ruler may end it with 15 seconds’ notice. Only one crown wins.';
const routeRules = `Exchange every ${TERMS.interval}s for up to 2 min. Each realm earns ${TERMS.bonus} gold, or ${TERMS.marketBonus} with a market, once per ${TERMS.interval}s across all routes. Enemies at war with both rulers can raid. Keep as many companies or generals as the raiders within 2½ tiles of the wagon. Escorts win ties.`;

export function negotiation(s:State, seat:number, target:number, player:string) {
  const k=s.kingdoms[target];
  const {offer,allied,alliance,route,locked}=treatyView(s,seat,target);
  const head=`<div class="mh-partner">${art(allied?'ui_pact':'ui_war')}<span><b>${player}</b>
    <small>${k.name} · ${stat('relation')}</small></span>${act('scores','All realms')}</div>`;
  if(!k.alive)return head+'<p>This realm has fallen.</p>';
  if(s.teams&&!locked)return head+'<p>Teams are locked. Choose your ally to trade or send aid.</p>';
  let main='';
  if(offer){
    const mine=offer.from===seat;
    const deal=offer.give?`You send ${load(mine?offer.give:offer.want)} and receive ${load(mine?offer.want:offer.give)} per trip.`:allianceRules;
    main=`<h3>${mine?'Sent':'Incoming'} ${offer.give?'trade route':'alliance'} · ${stat('expires')}</h3>
      <p>${deal}</p>${offer.give?'<p>'+routeRules+'</p>':''}<div class="mh-pair">${mine?
      act('withdraw:'+offer.id,'Withdraw offer'):act('accept:'+offer.id,'Accept','mh-primary')+act('decline:'+offer.id,'Decline')}</div>`;
  }else if(!allied){
    main=`<h3>Propose an alliance</h3><p>${allianceRules}</p>
      <p>Allies see your troops and scouts until peace ends. Trade, send aid and coordinate attacks.</p>
      ${act('ally','Send alliance offer','mh-primary')}`;
  }else if(route){
    main=`<h3>Trade route · ${stat('deliveries')}</h3>
      <div class="mh-manifest"><span>${art('ico_'+route.give)}Send ${load(route.give)}</span><span>${art('ico_'+route.want)}Get ${load(route.want)}</span></div>
      <p>${stat('arrival')}</p><div class="mh-pair">${act('trace','View route')}${act('cancel:'+route.id,'Cancel route','mh-danger')}</div>`;
  }else{
    main=`<h3>Open a trade route</h3><p>${routeRules}</p>
      <div class="mh-pair"><label>You send${cargo('give','food',CARGO)}</label><label>You receive${cargo('want','timber',CARGO)}</label></div>
      ${act('trade','Offer trade route','mh-primary')}`;
  }
  if(s.escorted!==undefined)main+='<p>Escort three deliveries to win. Any teammate can guard the middle half of the road within 2½ tiles of the wagon for one second.</p>';
  if(allied)main+='<div class="mh-forecast">'+stat('forecast')+'</div>';
  const gift=allied?`<h3>Send aid · 40s cooldown</h3><div class="mh-pair">${cargo('aid','gold',RES)}${act('gift','Send aid')}</div>`:'';
  const end=!locked&&alliance&&!alliance.ending?act('end:'+alliance.id,'End alliance · 15s notice','mh-danger'):'';
  return head+'<div class="mh-deal-main">'+main+'</div><div class="mh-deal-side">'+gift+
    `<div class="mh-receipt" role="status">${stat('receipt')}</div>`+end+'</div>';
}

export function updateTreaty(s:State,seat:number,target:number,layer:HTMLElement,set:(key:string,value:string|number)=>void){
  const {offer,locked,alliance,route,cooldown,receipt}=treatyView(s,seat,target);
  const countdown=(until:number)=>fmtTime(Math.ceil(Math.max(0,until-s.time-1e-7)));
  set('relation',locked?'Teammate':alliance?(alliance.ending?'War in ':'Allied for ')+countdown(alliance.until):'At war');
  set('receipt',receipt);
  const pick=(key:string)=>layer.querySelector<HTMLSelectElement>('[data-cargo='+key+']')?.value as Cargo|undefined;
  const give=route?.give??(offer?.from===seat?offer?.give:offer?.want)??pick('give');
  const want=route?.want??(offer?.from===seat?offer?.want:offer?.give)??pick('want');
  if(give&&want){
    const estimate=shipmentForecast(s,seat,target,give,want);
    const stock=Math.floor(s.kingdoms[seat].res[give]);
    set('forecast',give===want?'Choose different goods.':!estimate.n?(estimate.warning||'No trips left before time runs out.'):
      stock+' '+give+' stored · Supplies for '+estimate.ok+' of '+estimate.n+' trips at current rates.'+
      (estimate.warning?' '+estimate.warning+'.':''));
    const btn=layer.querySelector<HTMLButtonElement>('[data-match="trade"]');
    if(btn)btn.disabled=give===want;
  }
  if(offer)set('expires',countdown(offer.until));
  if(!route){
    const trade=layer.querySelector<HTMLButtonElement>(offer?'[data-match^="accept:"]':'[data-match="trade"]');
    if(trade && (offer?.give || !offer) && (alliance?.ending || s.time+TERMS.interval>=Math.min(s.limit,alliance?.until??Infinity)-1e-7)){
      trade.disabled=true;
      if(trade.textContent!=='No time for another trip')trade.textContent='No time for another trip';
    }
  }
  if(route){
    set('deliveries',s.escorted===undefined?route.delivered+' delivered':
      'Guarded '+Math.round((route.guarded??0)*100/ESCORT_TICKS)+'% · Team '+s.escorted+'/3');
    const last=route.next>=Math.min(s.limit,alliance?.until??Infinity)-1e-7;
    set('arrival',last?'No further deliveries · Ends in '+countdown(Math.min(route.until,s.limit)):route.raider!==undefined?'Intercepted · No cargo lost. Retry in '+countdown(route.next):(!route.path.length?'Road blocked · Check again':route.paused?'Retry underway · Arrival':'Next trip')+' in '+countdown(route.next)+' · Ends in '+countdown(route.until));
  }
  const lock=(key:string,until:number,label:string)=>{
    const btn=layer.querySelector<HTMLButtonElement>('[data-match="'+key+'"]');
    if(!btn)return;
    btn.disabled=until>s.time+1e-7;
    const msg=btn.disabled?label+' in '+countdown(until):label;
    if(btn.textContent!==msg)btn.textContent=msg;
  };
  lock('gift',s.treaties?.nextAid?.[seat]??0,'Send aid');
  lock('ally',cooldown,'Send alliance offer');
  if(alliance&&!alliance.ending)lock('end:'+alliance.id,alliance.canEnd,'End alliance · 15s notice');
}

export function exchange(s:State,seat:number){
  const me=s.kingdoms[seat];
  if(!countOf(s,seat,'market',true)){
    const building=countOf(s,seat,'market')>0;
    return '<p>'+(building?'Your market is under construction. Prices will appear when it opens.':
      'Build a market to buy and sell goods for gold. A market also raises caravan income to '+TERMS.marketBonus+' gold.')+
      '</p><p>You can trade directly with allies and send aid without a market.</p>'+
      (building?'':act('build','Open Build','mh-primary'))+act('scores','Alliances & routes','mh-primary');
  }
  return `<p>Buy or sell one lot at your finished market. Each trade moves the price. For trade routes with other rulers, open Realms.</p>`+
    CARGO.map(r=>{
      const quote=(buy:boolean)=>{
        const q=tradeQuote(s,me,r,buy);
        return act(`market:${r}:${Number(buy)}:${q.gold}:${q.lot}`,(buy?'Buy ':'Sell ')+q.gold+'g');
      };
      return `<div class="mh-lot">${art('ico_'+r)}<span>${tradeQuote(s,me,r,true).lot} ${r}<small>${stat('market-'+r)}</small></span>${quote(true)}${quote(false)}</div>`;
    }).join('')+act('scores','Alliances & routes','mh-primary');
}

export function improvements(s:State,seat:number,id:number){
  const b=s.buildings.find(b=>b.owner===seat&&b.id===id);
  if(!b)return '<p>Building lost.</p>';
  const info=upgradeInfo(s,s.kingdoms[seat],b);
  const choices=info.opts.map(o=>{
    const bill=Object.entries(o.cost).map(([r,n])=>`<span>${art('ico_'+r)}${n}</span>`).join('');
    return `<button class="mh-card" data-match="upgrade:${id}:${o.tier}" ${o.ok?'':'disabled'}>
      <span><b>${o.def.name}</b><small>${o.def.desc?.split(', keeps plague')[0]||''} · ${o.def.time}s</small><span class="mh-cost">${bill}</span>
      <small>${o.why||(!o.afford?'Need supplies':'Upgrade')}</small></span></button>`;
  }).join('');
  return `<h3>${B[b.type].name} · ${b.x}, ${b.y}</h3><p>${info.why||'Choose a permanent specialization.'}</p>
    <div class="mh-list">${choices}</div>${b.type==='market'?act('exchange','Market exchange','mh-primary'):''}`;
}

// Draw each player's confirmed caravan roads over the existing map. Reuse
// projected points until the camera or the underlying path changes.
export function caravanLayer(hud:HTMLElement,s:State,seat:number){
  const ns='http://www.w3.org/2000/svg';
  const layer=document.createElementNS(ns,'svg');
  layer.classList.add('mh-roads');
  hud.prepend(layer);
  const roads=new Map<number,{line:SVGPolylineElement;dot:SVGGElement;zone:SVGEllipseElement;key:string;path:number[]}>();
  return ()=>{
    if(!s.treaties)return;
    const [x,y]=project(0,0),[a,b]=project(1,1);
    const key=[x,y,a,b].join('/');
    for(const pair of s.treaties.pairs){
      const observer=!canEscort(s,pair.a,pair.b,seat);
      const route=pair.route;
      const id=pair.a*8+pair.b;
      const at=route&&caravanAt(s,route,battleTime(s));
      const concealed=observer&&(!at||!s.war[seat][pair.a]||!s.war[seat][pair.b]||
        !isVisible(s,Math.floor(at.x),Math.floor(at.y)));
      let item=roads.get(id);
      if(!route||!at||concealed||!s.kingdoms[pair.a].alive||!s.kingdoms[pair.b].alive||!s.kingdoms[seat].alive){
        if(item){item.line.remove();item.dot.remove();roads.delete(id)}
        continue;
      }
      if(!item){
        const line=document.createElementNS(ns,'polyline'),dot=document.createElementNS(ns,'g');
        const ring=document.createElementNS(ns,'circle'), icon=document.createElementNS(ns,'image');
        ring.setAttribute('r','14');
        for(const axis of ['x','y'])icon.setAttribute(axis,'-11');
        for(const dim of ['width','height'])icon.setAttribute(dim,'22');
        icon.setAttribute('href',img('ico_'+route.give));
        const zone=document.createElementNS(ns,'ellipse');
        const reach=observer?'1.6':'2.5';
        zone.setAttribute('rx',reach);zone.setAttribute('ry',reach);
        zone.setAttribute('vector-effect','non-scaling-stroke');
        dot.append(zone,ring,icon);
        dot.classList.toggle('mh-hostile-wagon',observer);
        layer.append(line,dot);
        item={line,dot,zone,key:'',path:[]};roads.set(id,item);
      }
      const {path}=route;
      item.dot.classList.toggle('mh-raided',route.raider!==undefined);
      if(!observer&&(key!==item.key||path!==item.path)){
        item.line.setAttribute('points',path.map(t=>project(t%s.w+.5,Math.floor(t/s.w)+.5).join(',')).join(' '));
        item.key=key;item.path=path;
      }
      const [px,py]=project(at.x,at.y);
      if(item.zone.dataset.basis!==key){
        const [ex,ey]=project(1,0);
        item.zone.setAttribute('transform',`matrix(${ex-x} ${ey-y} ${a-ex} ${b-ey} 0 0)`);
        item.zone.dataset.basis=key;
      }
      item.dot.setAttribute('transform',`translate(${px},${py})`);

    }
  };
}

export function updatePrices(s:State,seat:number,root:HTMLElement,set:(key:string,value:string)=>void){
  const k=s.kingdoms[seat];
  for(const r of CARGO){
    const q=tradeQuote(s,k,r,true);
    const diff=Math.round((q.mul-1)*100);
    set('market-'+r,Math.floor(k.res[r])+' held · '+(diff? (diff>0?'+':'')+diff+'%':'Base price'));
    for(const buy of [true,false]){
      const btn=root.querySelector<HTMLButtonElement>('[data-match^="market:'+r+':'+Number(buy)+':"]');
      if(!btn)continue;
      const room=(r==='food'?k.rates.foodCap:storeCap(s,k))-k.res[r];
      const why=buy ? room<q.lot?'No room':k.res.gold<q.gold?'Need gold':'' :
        k.res[r]<q.lot?'Short '+Math.ceil(q.lot-k.res[r]):'';
      btn.disabled=!!why;
      const caption=why||((buy?'Buy ':'Sell ')+tradeQuote(s,k,r,buy).gold+'g');
      if(btn.textContent!==caption)btn.textContent=caption;
    }
  }
}
