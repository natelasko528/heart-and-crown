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

// Selecting the whole army at overview scale must not act like zooming
// every model in. Retain the earlier transition for a lone inspection.
export function closeOnMap(id:number,scale:number,held:boolean,inspecting:boolean,count:number){
  const entry=99+(id*17)%43-(inspecting?18:0);
  return scale>=Math.max(count>12?101:0,entry-(held?15:0));
}

export function chooseDetail(ranks:Rank[],mode:'map'|'field',scale:number,compact:boolean,cpu:boolean){
  let total=0,budget=cpu?88000:166000;
  for(const f of ranks){
    f.item.detail=undefined;
    total+=f.cost.base;
  }
  // Never spend the close-mesh budget on an off-centre bystander
  // before the formation the player is inspecting at the same zoom.
  const candidates=ranks.filter(f=>f.close).sort((a,b)=>
    (mode==='map'?Number(b.selected)-Number(a.selected):0)||a.priority-b.priority);
  for(const {item,cost} of candidates){
    if(cost.extra>budget)continue;
    budget-=cost.extra;
    total+=cost.extra;
    item.detail=mode;
  }
  // At 100 pixels per tile the silhouette error stays within half a pixel.
  // Retain the same ranks during small pinches and pans. First-person,
  // small selections and close companies keep their existing detail.
  // Select All uses the usual overview budget for distant formations.
  const target=cpu?140000:compact?190000:300000;
  if(mode==='map'&&total>target){
    const massSelection=ranks.length>12||ranks.filter(f=>f.selected).length>4;
    // Stagger each formation's exit from overview across the pinch.
    // Switching a whole cavalry screen at one scale caused a frame spike.
    const distant=ranks.filter(f=>f.cost.saving>0&&(massSelection||!f.selected)&&!f.close&&
      scale<=100+(massSelection?(f.c.id*17)%25:0)+(f.item.overview?3:0));
    const order=(f:Rank)=>f.priority+(f.item.overview?.45:0)-(f.selected?4:0);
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
