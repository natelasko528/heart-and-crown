import { evading, endActions } from './hero-actions';
// Direct control uses the interpolated match clock. No wall-clock timers
// can run an attack after pause, a return to the map, or a change of realm.
import type { State, Company } from './sim';
import { GENERAL, shotContact, type General } from './generals';
import { attackForms, power, weapon, weapons, type AttackForm, type Weapon } from './armory';
import type { Flight } from './hero-shot';
import type { BattleState } from './battle';
import { CADENCE, DT } from './data';

export const strokes = [
  {impact:.18, duration:.56, power:1},
  {impact:.20, duration:.62, power:1.12},
  {impact:.30, duration:.86, power:1.7},
] as const;
export const shield = {window:.38, duration:.86, recovery:1.6, counter:1.35};
type Point = {x:number;y:number};
export type Contact = Point & {company?:number;camp?:number;damage:number;blocked:boolean;down:boolean};
type Reply = {started:number;impact:number;ready:number;resolved:boolean;seen:number};
// The realm owns incoming attacks until contact breaks or their recovery
// ends. A camera change discards the player's controls and guard immediately.
const eps=1e-6;
const rivalWindup=3;
// Only the attacker's identity and elapsed simulation ticks survive a save.
// Recalculate every deadline and the resolved flag from the unit's cadence.
type Phase = [id:number, ticks:number];
export type ThreatCheckpoint = {at:number;companies:Phase[];rivals:Phase[]};
const longest=Math.max(...Object.values(CADENCE).map(c=>c.cycle));

export function validThreats(s:State){
  const targets=s.generals?.filter(g=>g.incoming!==undefined);
  if(!targets?.length)return true;
  const g=targets[0],data=g.incoming;
  if(targets.length!==1 || !data || !Number.isFinite(data.at) || data.at<0 ||
      data.at>s.time+eps || s.time-data.at>(s.over?DT:0)+eps)return false;
  const {at,companies,rivals}=data;
  const durations=new Map(s.companies.map(c=>[c.id,CADENCE[c.type].cycle]));
  function valid(list:Phase[],rival:boolean){
    const seen=new Set<number>();
    if(!Array.isArray(list) || list.length>(rival?s.kingdoms.length:s.nextId))return false;
    for(const entry of list){
      if(!Array.isArray(entry)||entry.length!==2)return false;
      const [id,ticks]=entry;
      if(!Number.isSafeInteger(id) || seen.has(id) || !Number.isSafeInteger(ticks) ||
          ticks<0 || ticks*DT>at+eps)return false;
      seen.add(id);
      if(rival){
        if(id<0 || id>=s.kingdoms.length || id===g.owner || ticks>=rivalWindup)return false;
      }else{
        // A company can die or board a ship later in the very same tick.
        if(id<1 || id>=s.nextId || ticks>=(durations.get(id)??longest))return false;
      }
    }
    return true;
  }
  return valid(companies,false) && valid(rivals,true) && companies.length+rivals.length>0;
}

function companyReply(c:Company,seen:number,ticks=0):Reply {
  const {cycle,windup}=CADENCE[c.type],prep=Math.max(3,windup);
  const started=seen-ticks*DT;
  return {started,impact:started+prep*DT,ready:started+cycle*DT,resolved:ticks>=prep,seen};
}
function rivalReply(g:General,seen:number,ticks=0):Reply {
  const started=seen-ticks*DT;
  return {started,impact:started+rivalWindup*DT,ready:g.strikeAt,resolved:false,seen};
}
class Threats {
  active?:Duel;
  readonly replies=new Map<Company,Reply>();
  readonly rivals=new Map<General,Reply>();
  constructor(readonly hero:General){}
  checkpoint(at:number){
    if(this.hero.hp<=0 || (!this.replies.size && !this.rivals.size)){
      delete this.hero.incoming;
      return;
    }
    const age=(r:Reply)=>Math.round((at-r.started)/DT);
    this.hero.incoming={
      at,
      companies:Array.from(this.replies,([c,r])=>[c.id,age(r)]),
      rivals:Array.from(this.rivals,([g,r])=>[g.owner,age(r)]),
    };
  }
  // Space the usual pressure damage out into visible, dodgeable beats.
  // Reserve no position or target on the RTS unit itself.
  approach(now:number,c:Company,dps:number){
    let r=this.replies.get(c);
    if(!r || now+eps>=r.ready){
      // Map pressure remains continuous outside committed attacks. Each
      // cycle pays for its windup and recovery once, at its impact tick.
      if(!this.active)return dps*DT;
      r=companyReply(c,now);
      this.replies.set(c,r);
    }
    r.seen=now;
    if(r.resolved || now+eps<r.impact)return 0;
    r.resolved=true;
    const amount=dps*CADENCE[c.type].cycle*DT;
    return this.active?this.active.receive(now,c,amount):amount;
  }
  expire(now:number){
    for(const [c,r] of this.replies)if(r.seen<now-eps)this.replies.delete(c);
    for(const [g,r] of this.rivals)if(r.seen<now-eps)this.rivals.delete(g);
  }
  // Allow the same chance to react to a rival general's first approach
  // as to a company. Leaving reach breaks the windup.
  challenge(now:number,g:General){
    if(g.strikeAt>now+rivalWindup*DT+eps)return false;
    let r=this.rivals.get(g);
    if(!r||r.seen<now-DT-eps){
      r=rivalReply(g,now);
      this.rivals.set(g,r);
    }
    r.seen=now;
    if(now+eps<r.impact)return false;
    this.rivals.delete(g);
    return true;
  }
}
// On a reload the first lookup can be before or after the clock advances.
// Anchor the reconstruction to the completed tick stored in the checkpoint.
const engagements=new WeakMap<State,Threats|null>();
// A room has one independent engagement per general. Only solo realms
// restore a checkpoint, while rooms replay accepted inputs from the seed.
const roomFights=new WeakMap<General,Threats>();
export function incoming(s:State,owner=0){
  if(s.multiplayer)return roomFights.get(s.generals![owner])??null;
  const live=engagements.get(s);
  if(live!==undefined)return live;
  const g=s.generals?.find(g=>g.incoming);
  if(!g?.incoming || g.hp<=0){
    if(g)delete g.incoming;
    engagements.set(s,null);
    return null;
  }
  const t=new Threats(g), {at,companies,rivals}=g.incoming;
  const units=new Map(s.companies.map(c=>[c.id,c]));
  for(const [id,ticks] of companies){
    const c=units.get(id);
    if(c && c.hp>0)t.replies.set(c,companyReply(c,at,ticks));
  }
  for(const [owner,ticks] of rivals){
    const rival=s.generals?.[owner];
    if(rival && rival.hp>0)t.rivals.set(rival,rivalReply(rival,at,ticks));
  }
  engagements.set(s,t);
  return t;
}
export const duel=(s:State,owner=0)=>(s.multiplayer?incoming(s,owner):engagements.get(s))?.active;
export function beginDuel(s:State,hero:General){
  const old=incoming(s,hero.owner);
  if(old && old.hero!==hero)delete old.hero.incoming;
  const d=new Duel(hero,old?.hero===hero?old:undefined,s);
  if(s.multiplayer)roomFights.set(hero,d.threats);
  else engagements.set(s,d.threats);
  return d;
}
export function endDuel(s:State,owner=0){
  const t=incoming(s,owner);
  if(!t)return;
  if(!s.multiplayer)endActions(t.hero);
  if(t.active?.drawing)t.active.cancel(s.time);
  t.active=undefined;
  if(t.hero.hp<=0||(!t.replies.size&&!t.rivals.size)){
    delete t.hero.incoming;
    if(s.multiplayer)roomFights.delete(t.hero);
    else engagements.set(s,null);
  }
}
export function expireThreats(s:State){
  for(let owner=0;owner<(s.multiplayer?s.kingdoms.length:1);owner++){
    const t=incoming(s,owner);
    if(!t)continue;
    t.expire(s.time);
    t.checkpoint(s.time);
    if(!t.active)endDuel(s,owner);
  }
}

export class Duel {
  started=-100;
  ready:number;
  index=0;
  contact=-100;
  hit?:Contact;
  resolved=true;
  queued=false;
  shieldUp=-100;
  defended=-100;
  perfect=false;
  counterUntil=-100;
  counter=false;
  swungWeapon:Weapon;
  form:AttackForm;
  previousForm?:AttackForm;
  private nextForm:Record<Weapon,number>={sword:0,spear:0,axe:0,bow:0,crossbow:0};
  drawing=false;
  fired=-100;
  // Visual history for easing off a partial draw. Never restored as a shot.
  letDown=0;
  cancelled=-100;
  equipped=-100;
  stagger=-100;
  flight?:Flight;
  attacker?:Point;
  constructor(readonly hero:General,readonly threats=new Threats(hero),private readonly field?:State){
    this.ready=hero.strikeAt;
    this.swungWeapon=weapon(hero);
    this.form=attackForms[this.swungWeapon][0];
    threats.active=this;
  }
  private get replies(){return this.threats.replies}
  private get rivals(){return this.threats.rivals}
  get stroke(){
    const w=weapons[this.swungWeapon];
    if(this.swungWeapon==='sword')return strokes[this.index];
    return {impact:w.impact,duration:w.impact+w.recovery,power:w.damage/GENERAL.strikeDamage};
  }
  attacking(now:number){return this.drawing||!!this.flight||now+eps<this.ready}
  private wait(until:number){
    this.ready=this.hero.strikeAt=until;
  }
  switched(now:number){
    this.cancel(now);
    this.letDown=0;
    this.equipped=now;
    this.swungWeapon=weapon(this.hero);
    this.previousForm=undefined;
    this.form=attackForms[this.swungWeapon][this.nextForm[this.swungWeapon]];
    this.hit=undefined;
    this.index=0;
    this.started=this.shieldUp=this.fired=this.counterUntil=-100;
    this.counter=this.queued=false;
    this.wait(Math.max(this.ready,now+.36));
  }
  private advanceForm(id:Weapon){
    this.nextForm[id]=(this.nextForm[id]+1)%attackForms[id].length;
  }
  start(now:number){
    if(!Number.isFinite(now)||this.threats.active!==this||this.hero.hp<=0)return false;
    const id=weapon(this.hero),w=weapons[id];
    if(this.attacking(now)||!this.resolved){
      // Only melee strokes buffer another attack. Drawing always needs a
      // fresh press and a separate release, even after a long hold.
      if(!w.ranged&&this.started>=0)this.queued=true;
      return false;
    }
    this.swungWeapon=id;
    this.index=id==='sword'&&this.hit&&now-this.contact<1.55 ? (this.index+1)%3 : 0;
    // Count accepted strokes, never button repeats or rendered frames.
    // A cancelled draw retries the same form. Only firing consumes it.
    this.previousForm=this.form;
    this.form=this.index===2?'overhead':attackForms[id][this.nextForm[id]];
    if(!w.ranged&&this.index!==2)this.advanceForm(id);
    this.counter=now<this.counterUntil;
    this.started=now;
    this.drawing=w.ranged;
    if(this.drawing)this.shieldUp=-100;
    this.wait(now+(w.ranged?w.impact:this.stroke.duration));
    this.counterUntil=-100;
    this.resolved=this.queued=false;
    return true;
  }
  draw(now:number){
    if(!this.drawing||now<=this.started)return 0;
    const age=now-this.started,drawTime=this.stroke.impact;
    return age+eps>=drawTime ? 1 : age/drawTime;
  }
  cancel(now:number){
    if(!this.drawing)return false;
    this.letDown=this.draw(now);
    this.cancelled=now;
    this.drawing=false;
    this.resolved=true;
    this.started=-100;
    this.counter=false;
    this.wait(now+.18);
    return true;
  }
  release(now:number){
    const id=this.swungWeapon;
    if(!this.drawing||!Number.isFinite(now)||this.threats.active!==this||
        (id!=='bow'&&id!=='crossbow')||this.hero.hp<=0)return false;
    if(this.draw(now)<1){this.cancel(now);return false}
    const {x,y,yaw}=this.hero, {reach,recovery}=weapons[id];
    this.drawing=false;
    this.fired=now;
    this.advanceForm(id);
    this.wait(now+recovery);
    this.flight={weapon:id,x,y,yaw,reach,started:now,travelled:0,speed:id==='bow'?9:12,power:this.strength()};
    return true;
  }
  private strength(){
    return this.stroke.power*power(this.hero)*(this.counter?shield.counter:1);
  }
  // A sidestep or truce can spoil a committed swing. A launched shot
  // tracks its original heading, independent of subsequent camera turns.
  resolve(now:number, apply:(power:number)=>Contact|undefined){
    if(this.resolved||this.drawing||!Number.isFinite(now)||now+eps<this.started+this.stroke.impact)return false;
    const active=this.threats.active===this;
    if(this.flight){
      const hit=active&&this.field ? shotContact(this.field,this.hero,this.flight,now) : undefined;
      if(hit===null)return false;
      this.hit=hit;
      this.flight=undefined;
    }else this.hit=active ? apply(this.strength()) : undefined;
    this.resolved=true;
    this.contact=now;
    return true;
  }
  raise(now:number){
    if(now+eps<(this.hero.shieldReady??0))return false;
    this.cancel(now);
    this.shieldUp=now;
    this.hero.shieldReady=now+shield.recovery;
    return true;
  }
  shielded(now:number){return now>=this.shieldUp-eps && now<this.shieldUp+shield.duration}
  faces(source:Point){
    const g=this.hero,dx=source.x-g.x,dy=source.y-g.y;
    return dx*Math.sin(g.yaw)-dy*Math.cos(g.yaw)>=.26*Math.hypot(dx,dy);
  }
  receive(now:number,source:Point,amount:number,sustained=false){
    if(!sustained&&!this.field?.multiplayer&&evading(this.hero,now))return 0;
    if(!this.shielded(now)||!this.faces(source)){
      // A hard, unguarded blow spoils a nock or reload. Fort fire is
      // continuous and must never keep a player permanently interrupted.
      if(!sustained&&amount>=3){
        this.stagger=now;
        this.cancel(now);
      }
      return amount;
    }
    // Continuous fort fire has no single impact to time. It must neither
    // grant a counter nor spend the opportunity to parry a discrete hit.
    const guarded=amount*(weapon(this.hero)==='sword' ? .28 : .58);
    if(sustained)return guarded;
    const timed=now-this.shieldUp<=shield.window+eps && this.defended<this.shieldUp;
    if(now>this.defended+eps){
      this.perfect=timed;
      this.defended=now;
      this.attacker={x:source.x,y:source.y};
    }
    if(timed){
      this.counterUntil=now+shield.counter;
      return 0;
    }
    return guarded;
  }
  approach(now:number,c:Company,dps:number){return this.threats.approach(now,c,dps)}
  expire(now:number){this.threats.expire(now)}
  challenge(now:number,g:General){return this.threats.challenge(now,g)}
  warning(c:Company|General,now:number){
    // A selected general is attacked on the real company's windup, not
    // on a second first-person clock. Use that same deadline for parries.
    if('swing' in c&&c.swing?.target.kind==='general'){
      const a=c.swing;
      if(a.resolved||a.target.id!==this.hero.owner)return -1;
      return Math.min(1,Math.max(0,(now-a.started)/(a.impact-a.started)));
    }
    const r='downUntil' in c?this.rivals.get(c):this.replies.get(c);
    if(!r||now-r.seen>DT+eps)return -1;
    return !r.resolved ? Math.min(1,Math.max(0,(now-r.started)/(r.impact-r.started))) : -1;
  }
  danger(now:number){
    for(const c of this.field?.companies??[]){
      if(c.swing?.target.kind==='general'&&this.faces(c)&&this.warning(c,now)>.32)return true;
    }
    for(const c of this.replies.keys())if(this.faces(c)&&this.warning(c,now)>.32)return true;
    for(const g of this.rivals.keys())if(this.faces(g)&&this.warning(g,now)>.32)return true;
    return false;
  }
  pose(c:Company,b:BattleState,now:number):BattleState {
    const r=this.replies.get(c);
    if(!r || b.phase!=='idle')return b;
    const {started,impact,ready}=r;
    const phase=!r.resolved?'windup':now<impact+DT?'strike':'recovery';
    const from=phase==='windup'?started:phase==='strike'?impact:impact+DT;
    const to=phase==='windup'?impact:phase==='strike'?impact+DT:ready;
    return {...b,started,impact,ready,phase,progress:Math.max(0,Math.min(1,(now-from)/(to-from))),
      target:{id:-1,kind:'company',owner:this.hero.owner,x:this.hero.x,y:this.hero.y}};
  }
}
