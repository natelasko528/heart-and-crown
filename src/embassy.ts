import { img } from './app';
import { escapeText } from './court';
import { RES, type ResKey } from './sim/data';
import { CHAPTERS, HOUSES, LOT, counteroffer, influence, negotiate, sendEnvoy, sign, type Offer } from './sim/dominion';
import type { State } from './sim/sim';
import './embassy.css';

export function embassyCard(s:State) {
  const d=s.dominion;
  return '<button class="item" data-a="embassy" id="realm-embassy"><img class="ic" src="'+img('ui_pact')+'" alt=""><span class="t"><b>Embassy · '+HOUSES[d?.house??'vale'].name+'</b>'+
    (d?.chapter?CHAPTERS[d.chapter].name+' · ':'')+'Trade goods and send envoys</span><span aria-hidden="true">›</span></button>';
}
export function campaignResult(s:State) {
  const chapter=s.dominion?.chapter;
  if(!chapter||!s.over)return '';
  const c=CHAPTERS[chapter];
  const directions=s.over.winner!==0?'Replay this map to rally your house.':c.next.length?'Choose the next chapter. Your house follows you.':'Three realms united. Your house bears the crown.';
  return '<section class="hc-next"><b>'+c.name+'</b><p>'+directions+'</p>'+
    (s.over.winner===0?c.next.map(next=>'<button class="btn" data-s="passage:'+next+'"><b>'+CHAPTERS[next].name+'</b><small>'+CHAPTERS[next].story+'</small></button>').join(''):'')+'</section>';
}
export function chapterIntro(s:State){
  const chapter=s.dominion?.chapter;
  if(!chapter)return '';
  return '<div class="panel parch hc-intro"><b>'+CHAPTERS[chapter].name+'</b> · '+CHAPTERS[chapter].story+'</div>';
}
const offer=():Offer=>({safe:false,lots:{timber:2,stone:-1}});
// The draft only lives while the paused Embassy page is open. Signing reads
// the simulated stocks again and checks both sides before transferring goods.
export function embassy(s:State) {
  const rivals=s.kingdoms.filter(k=>k.alive&&k.id&&s.met?.includes(k.id)&&!s.war[0][k.id]);
  const villages=(s.sites??[]).filter(v=>v.sk==='village'&&s.explored[v.y*s.w+v.x]);
  let target=rivals[0], draft=offer(), village=!target&&!!villages.length;
  return (action='')=>{
    let message='';
    const [op,value]=action.split(',');
    if(op==='villages'||op==='courts')village=op==='villages';
    if(op==='rival'){target=rivals.find(r=>r.id===+value)??target;draft=offer()}
    if(op==='safe')draft.safe=!draft.safe;
    if(op==='clear')draft={safe:false,lots:{}};
    const key=value as ResKey;
    if((op==='give'||op==='take')&&RES.includes(key)){
      draft.lots[key]=Math.min(5,Math.max(-5,(draft.lots[key]??0)+(op==='give'?1:-1)));
    }
    if(op==='counter'&&target)draft=counteroffer(s,target.id,draft)?.revised??draft;
    if(op==='sign'&&target){
      const why=sign(s,target.id,draft);
      message=why||'Caravan received.'+(draft.safe?' Safe passage holds for two minutes.':'');
      if(!why)draft=offer();
    }
    if(op==='envoy')message=sendEnvoy(s,+value)||'Envoy dispatched. Travel takes place while the map is running.';
    const house=HOUSES[s.dominion?.house??'vale'];
    const button=(id:string,text:string,on=false,off=false)=>'<button class="btn'+(on?' go':'')+'" data-s="embassy:'+id+'"'+(off?' disabled':'')+'>'+text+'</button>';
    const rivalName=(n:number)=>n<0?'Independent':n===0?'Your realm':s.met?.includes(n)?escapeText(s.kingdoms[n].name):'A rival';
    const purse=Math.floor(s.kingdoms[0].res.gold);
    function courts(){
      if(!target)return '<p>Scout another keep to meet its ruler. Only courts at peace can trade.</p>';
      const why=negotiate(s,target.id,draft);
      const counter=why?counteroffer(s,target.id,draft):undefined;
      return '<div class="hc-env-buttons">'+rivals.map(k=>button('rival,'+k.id,escapeText(k.name),k===target)).join('')+'</div>'+
        '<p>Choose lots to give and request. The court names its price as you negotiate.</p>'+
        RES.map(r=>{
          const n=draft.lots[r]??0;
          return '<div class="hc-lots"><b><img alt="" src="'+img('ico_'+r)+'">'+r+'<small>'+Math.floor(s.kingdoms[0].res[r])+' held</small></b>'+
            button('take,'+r,'Ask',false,n<=-5)+'<span>'+(n>0?'Give ':n<0?'Get ':'')+(Math.abs(n)*LOT[r])+'</span>'+button('give,'+r,'Offer',false,n>=5)+'</div>';
        }).join('')+
        '<div class="hc-env-buttons">'+button('safe',(draft.safe?'✓ ':'')+'Safe passage · 2 min',draft.safe)+button('clear','Clear')+'</div>'+
        '<div class="hc-quote" role="status">'+(why||'Terms accepted. The exchange takes effect immediately.')+'</div>'+
        (counter?button('counter','Review counteroffer · Give '+counter.extra+' more'):button('sign','Sign treaty',true,!!why));
    }
    function settlements(){
      return '<p>Each envoy costs 15 gold. You have '+purse+'. Gain 2 influence on arrival and reduce rival scores by 1. Lead with at least 3 to receive the village’s carts every minute. Rival envoys can win it back.</p>'+
        (villages.length?villages.map(v=>{
          const record=influence(s,v);
          const busy=record.from!==-1;
          return '<section class="hc-town"><b>'+escapeText(v.name)+' · '+v.x+', '+v.y+'</b>'+
            '<p>'+(record.holder<0?'Independent':record.holder===0?'Trading with you':'Trading with '+rivalName(record.holder))+'<br>Influence · '+record.scores.map((score,id)=>id&&!score?'':rivalName(id)+' '+score).filter(Boolean).join(' • ')+'</p>'+
            button('envoy,'+v.id,busy?rivalName(record.from)+' · '+Math.max(0,Math.ceil(record.due-s.time))+'s to arrival':record.scores[0]>=9?'Influence secured':'Send envoy · 15 gold',!busy,busy||purse<15||record.scores[0]>=9)+'</section>';
        }).join(''):'<p>Explore the valley to discover villages and send an envoy.</p>');
    }
    return '<section class="hc-embassy"><header><b>Embassy</b><button class="btn" data-s="embassy-close">Return</button></header>'+
      '<div class="panel parch"><b>'+house.name+'</b> · '+house.rule+
      '<div class="hc-env-buttons">'+button('courts','Treaties',!village)+button('villages','Villages · '+villages.length,village)+'</div>'+
      (message?'<div class="hc-quote" role="status">'+escapeText(message)+'</div>':'')+
      (village?settlements():courts())+'</div></section>';
  };
}
