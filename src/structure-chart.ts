import type { Building, State } from './sim/sim';

// A renderer's survey belongs to one viewer and one map. Never copy live
// construction, damage, upgrades or destruction to an unobserved tile.
export class StructureChart {
  private world?:State;
  private seat=-1;
  private memory=new Map<number,Building>();
  readonly buildings:Building[]=[];
  footprints:number[]=[];
  revision=0;
  update(s:State,seat:number,sight:Uint8Array){
    if(s!==this.world||seat!==this.seat){
      this.memory.clear();this.world=s;this.seat=seat;
      this.footprints=Array(s.w*s.h).fill(0);this.revision++;
    }
    const {memory,buildings,footprints}=this;
    buildings.length=0;
    for(const [i,last] of memory){
      if(!s.explored[i] || ((sight[i]||last.owner===seat)&&s.bAt[i]!==last.id)){
        memory.delete(i);footprints[i]=0;this.revision++;
      }else if(!sight[i]&&last.owner!==seat)buildings.push(last);
    }
    for(const b of s.buildings){
      const i=b.y*s.w+b.x;
      if(!s.explored[i])continue;
      const current=b.owner===seat||sight[i];
      const prev=memory.get(i);
      // Keeps are public landmarks on charted land, including in Versus.
      if(!current&&(prev||b.type!=='keep'))continue;
      if(!prev||prev.id!==b.id||prev.tier!==b.tier||prev.stage!==b.stage||prev.owner!==b.owner||prev.type!==b.type){
        const {id,type,x,y,owner,stage,tier}=b;
        memory.set(i,{id,type,x,y,owner,stage:current?stage:0,tier:current?tier:undefined,hp:1,maxHp:1,prog:1});
        if(footprints[i]!==id){footprints[i]=id;this.revision++}
      }
      buildings.push(current?b:memory.get(i)!);
    }
  }
}
