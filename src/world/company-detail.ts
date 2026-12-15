import type { Library } from './library';
import { design } from './kit';
import overview from './company-overview.json';

export function addOverviewMeshes(models:Library){
  // A re-export can reorder vertices. Keep the full distance mesh until
  // scripts/company-overview.mjs has regenerated the matching indices.
  for(const [name,{hash,indices}] of Object.entries(overview)){
    const g=models.get(name+'-far')!;
    let current=0;
    for(const attr of [g.attributes.position,g.attributes.uv,g.index!]){
      const a=attr.array;
      for(const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))current=(Math.imul(current,31)+b)|0;
    }
    if(current!==hash)continue;
    // The two instance batches grow and dispose their buffers independently.
    // Preserve original vertex normals and joint UVs across the transition.
    models.set(name+'-overview',g.clone().setIndex(indices));
  }
}

export type Detail = {detail?:'field'|'map';overview?:boolean};
type Cost={base:number;extra:number;saving:number};
type Rank={item:Detail;cost:Cost;priority:number;close:boolean;selected:boolean;c:{id:number}};

// Cache one cost per formation variant, including its escorts and standard.
export function formationCosts(lib:Library){
  const costs=new Map<string,Cost>();
  return (type:string,id:string,formation:number)=>{
    const token=type+':'+formation;
    const found=costs.get(token);
    if(found)return found;
    let base=0,extra=0,saving=0,available=true;
    for(const p of design(id,formation)){
      if(p.key.startsWith('flag')){
        base+=lib.get(p.key)!.index!.count/3;
        continue;
      }
      const key=type==='bandits'||type==='brigands'?type:p.key;
      const far=lib.get(key+'-far')!.index!.count/3;
      base+=far;
      extra+=lib.get(key)!.index!.count/3-far;
      const mesh=lib.get(key+'-overview');
      if(!mesh)available=false;
      else saving+=far-mesh.index!.count/3;
    }
    const cost={base,extra,saving:available?saving:0};
    costs.set(token,cost);
    return cost;
  };
}

export function chooseDetail(ranks:Rank[],mode:'map'|'field',scale:number,compact:boolean,cpu:boolean){
  let total=0,budget=cpu?88000:166000;
  for(const f of ranks){
    f.item.detail=undefined;
    total+=f.cost.base;
  }
  const candidates=ranks.filter(f=>f.close).sort((a,b)=>a.priority-b.priority);
  for(const {item,cost} of candidates){
    if(cost.extra>budget)continue;
    budget-=cost.extra;
    total+=cost.extra;
    item.detail=mode;
  }
  // At 100 pixels per tile the nominal simplification error is half a pixel.
  // Retain the same ranks during small pinches and pans. First-person,
  // selected and close companies always keep their existing detail.
  const target=cpu?140000:compact?190000:300000;
  if(mode==='map'&&total>target){
    const distant=ranks.filter(f=>f.cost.saving>0&&!f.selected&&!f.item.detail&&
      scale<=94+(f.c.id*17)%7+(f.item.overview?8:0));
    const order=(f:Rank)=>f.priority+(f.item.overview?.45:0);
    distant.sort((a,b)=>order(b)-order(a));
    for(const f of ranks)f.item.overview=false;
    for(const f of distant){
      f.item.overview=true;
      total-=f.cost.saving;
      if(total<=target)break;
    }
  }else for(const f of ranks)f.item.overview=false;
  return total;
}
