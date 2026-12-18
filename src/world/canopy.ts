import * as THREE from 'three';

// Real edges on the crowns cast into the same depth pass as the trunks.
// Keep each tree a single instanced draw and reuse it across the map.
export function canopy(key:string, geo:THREE.BufferGeometry) {
  const fir=key.startsWith('fir'), hedge=key.startsWith('hedge');
  const p=geo.getAttribute('position'), uv=geo.getAttribute('uv'), c=geo.getAttribute('color');
  const index=geo.index!;
  const distant:number[]=[];
  const points:number[]=[], colours:number[]=[], coords:number[]=[], triangles:number[]=[];
  for(let i=0;i<p.count;i++){
    points.push(p.getX(i),p.getY(i),p.getZ(i));
    colours.push(c.getX(i),c.getY(i),c.getZ(i),1);
    coords.push(uv.getX(i),uv.getY(i));
  }
  let seed=115+index.count+key.charCodeAt(key.length-1)*127;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const v=new THREE.Vector3(), a=new THREE.Vector3(), b=new THREE.Vector3(), d=new THREE.Vector3();
  for(let i=0;i<index.count;i+=3){
    const first=index.getX(i),second=index.getX(i+1),third=index.getX(i+2);
    triangles.push(first,second,third);
    distant.push(first,second,third);
    // The foliage tile excludes the timber beneath the crown.
    if(uv.getX(first)<1.5 || uv.getX(first)>2 || uv.getY(first)<.5)continue;
    a.fromBufferAttribute(p,first);b.fromBufferAttribute(p,second);d.fromBufferAttribute(p,third);
    v.copy(a).add(b).add(d).multiplyScalar(1/3);
    const radius=Math.hypot(v.x,v.z);
    if(radius<(hedge?.07:fir?.086:v.y>.61?.1:.23) || rand()>(fir?.88:hedge?.75:.35))continue;
    const angle=Math.atan2(v.z,v.x)+(rand()-.5)*.77;
    const length=(hedge?.052:fir?.098:.08)*(.55+rand()*.75);
    for(let j=-1;j<=1;j++){
      const yaw=angle+j*(fir?.32:.74);
      const dx=Math.cos(yaw),dz=Math.sin(yaw), reach=length*(1-.21*Math.abs(j));
      const width=length*(fir?.125:.18), rise=reach*(fir?-.24-rand()*.53:rand()-.36);
      const start=points.length/3;
      const r=(c.getX(first)+c.getX(second)+c.getX(third))/3;
      const g=(c.getY(first)+c.getY(second)+c.getY(third))/3;
      const blue=(c.getZ(first)+c.getZ(second)+c.getZ(third))/3;
      const tint=.96+.11*rand();
      // A folded spray runs from inside the crown to the windward tip.
      for(const side of [0,-1,1,0]){
        const k=side?.53:points.length/3===start?-.18:1;
        points.push(v.x+dx*reach*k+side*dz*width,
          v.y+rise*k+(side?.18*reach+.41*width*side:0),
          v.z+dz*reach*k-side*dx*width);
        const light=tint*(.87+.19*k);
        colours.push(r*light,g*light,blue*light,1);
        coords.push(1.75,.75);
      }
      triangles.push(start,start+1,start+3,start,start+3,start+2);
      // Below a pixel of spray width the folded side needles largely
      // overlap the centre spray. Keep every branch and its outer tip.
      if(j===0)distant.push(start,start+1,start+3,start,start+3,start+2);
    }
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colours,4));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
  geo.setIndex(triangles);
  geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();
  // Same colour, UV, normal and bounds. Only the face list changes.
  return new THREE.BufferGeometry().copy(geo).setIndex(distant);
}

// Wildflowers use individual petals, bent stems and a tiny raised heart.
// Fixed seeds avoid moving a flower when a player returns to a saved game.
export function flowers(seed:number){
  const pos:number[]=[], tint:number[]=[], uv:number[]=[], tris:number[]=[];
  const petal=new THREE.Color([0xe8be62,0xf1eee5,0xb23e29,0x957ab0,0xd19e38,0xc56f8a][seed]);
  const leaf=new THREE.Color(0x617835),pollen=new THREE.Color(0xc99234);
  const vertex=(x:number,y:number,z:number,c:THREE.Color,tone=1)=>{
    uv.push(2.75,0);pos.push(x,y,z);tint.push(c.r*tone,c.g*tone,c.b*tone,1);
    return pos.length/3-1;
  };
  for(let i=0;i<8;i++){
    const a=2.39996*(i+seed),r=.037+.127*Math.sqrt(i/8);
    const x=r*Math.cos(a),z=r*Math.sin(a),h=.072+.029*Math.sin(i*4.3+seed);
    const u=vertex(x-.008,0,z,leaf,.52);
    vertex(x+.008,0,z,leaf,.54);vertex(x,h,z+.01,leaf);
    vertex(x+.004,0,z-.01,leaf,.68);vertex(x-.027,h*.48,z+.014,leaf,1.12);
    tris.push(u,u+1,u+2,u,u+3,u+2,u+1,u+4,u+2);
    const heart=vertex(x,h+.005,z+.01,pollen);
    for(let j=0;j<5;j++){
      const theta=j*1.25664+a;
      const vx=Math.sin(theta),vz=Math.cos(theta);
      const bud=vertex(x,h,z+.01,petal,.62);
      for(const [k,w] of [[.017,-.01],[.026,0],[.017,.01]])
        vertex(x+k*vx+w*vz,h+.008-.006*vx,z+.01+k*vz-w*vx,petal);
      tris.push(bud,bud+1,bud+2,bud,bud+2,bud+3,heart,bud+1,bud);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(tint,4));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(tris); geo.computeVertexNormals(); geo.computeBoundingBox(); return geo;
}
