import * as THREE from 'three';

// A folded silk swallowtail. The chevrons are woven into the mesh, so
// neither face flickers through the cloth as the free edge moves in wind.
// Keep this under the ordinary flag's budget of 100 triangles.
export function honorStandard(beside:boolean){
  const positions:number[]=[],colors:number[]=[],uv:number[]=[],indices:number[]=[];
  function vertex(x:number,y:number,z:number,ink:THREE.Color,shade:number){
    positions.push(x,y,z);
    colors.push(ink.r*shade,ink.g*shade,ink.b*shade);
    uv.push(2.75,0);
  }
  const wood=new THREE.Color(0x67361d),gold=new THREE.Color(0xffc057);
  const silk=new THREE.Color(0x204d94),ivory=new THREE.Color(0xffedbf);
  const join=(i:number)=>indices.push(i,i+2,i+1,i+1,i+2,i+3);
  // The short, gilded spearhead and shaft share the bearer's grip pivot.
  for(const [lo,hi,r,R,ink] of [[0,.564,.011,.012,wood],[.564,.648,.03,.002,gold]] as const){
    for(let i=0;i<=6;i++){
      const a=i*Math.PI/3;
      if(i)join(positions.length/3-2);
      vertex(r*Math.cos(a),lo,r*Math.sin(a),ink,.7);
      vertex(R*Math.cos(a),hi,R*Math.sin(a),ink,1);
    }
  }
  // Each station describes the outer edge and the centre fold of the cloth.
  const stations=beside?[0,.08,.15,.188,.258,.32,.416]:[0,.08,.135,.218,.26,.32,.416];
  const point=(column:number,row:number,ink:THREE.Color)=>{
    const x=stations[column], crease=row===2;
    const u=x+(crease?(column===6?-.047:column===0||column===5?0:.049):0);
    const v=[0,.022,.13,.238,.26][row];
    const wave=u*13;
    vertex(u,.562-v-.021*Math.sin(wave-.1),.025*Math.sin(wave),ink,.83+.15*Math.cos(wave));
  };
  for(let col=0;col<6;col++){
    const body=col===(beside?1:2)?gold:beside&&col===3?ivory:silk;
    for(let row=0;row<4;row++){
      const ink=row===0||row===3?gold:body;
      join(positions.length/3);
      for(let i=col;i<=col+1;i++){
        point(i,row,ink);point(i,row+1,ink);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
