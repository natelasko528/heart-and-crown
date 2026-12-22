import * as THREE from 'three';

// One instanced pass lays a solid token under every company: the house colour,
// a light rim and a dark halo. Friends stand on a round disc, foes on a red
// edged diamond, so the two differ without relying on colour. It is part of
// the scene, so the soldiers stand on it rather than under it.
export class TroopDiscs {
  private geo=new THREE.PlaneGeometry(2,2).rotateX(-Math.PI/2);
  private material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec3 house;attribute vec2 state;varying vec3 tint;varying vec2 kind;varying vec2 at;
      void main(){tint=house;kind=state;at=position.xz;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec3 tint;varying vec2 kind;varying vec2 at;
      void main(){
        bool foe=kind.x>.5,picked=kind.y>.5;
        // The diamond is drawn a little wider so both tokens cover the same ground.
        float d=foe?(abs(at.x)+abs(at.y))*.86:length(at);
        float aa=fwidth(d)*.9;
        vec3 rim=picked?vec3(1.,.69,.08):foe?vec3(.92,.045,.02):vec3(.87,.93,1.);
        float inner=picked?.6:.69,outer=picked?.86:.8;
        vec3 c=mix(tint,rim,smoothstep(inner-aa,inner+aa,d));
        c=mix(c,vec3(.006,.004,.003),smoothstep(outer-aa,outer+aa,d));
        float alpha=mix(.93,1.,smoothstep(inner-aa,inner+aa,d));
        alpha*=1.-smoothstep(outer,1.,d)*.98;
        if(alpha<.02)discard;
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`});
  private mesh!:THREE.InstancedMesh;
  private house!:THREE.InstancedBufferAttribute;
  private state!:THREE.InstancedBufferAttribute;
  private matrix=new THREE.Matrix4();
  private colour=new THREE.Color();
  private count=0;
  constructor(private scene:THREE.Scene){this.grow(64)}
  private grow(n:number){
    const old=this.mesh,geo=this.geo.clone();
    const house=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3),state=new THREE.InstancedBufferAttribute(new Float32Array(n*2),2);
    geo.setAttribute('house',house);geo.setAttribute('state',state);
    const mesh=new THREE.InstancedMesh(geo,this.material,n);
    mesh.frustumCulled=false;mesh.renderOrder=-1;
    if(old){
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);house.array.set(this.house.array);state.array.set(this.state.array);
      this.scene.remove(old);old.geometry.dispose();old.dispose();
    }
    this.mesh=mesh;this.house=house;this.state=state;this.scene.add(mesh);
  }
  begin(){this.count=0}
  add(x:number,y:number,z:number,radius:number,colour:string,foe:boolean,picked:boolean){
    if(this.count===this.mesh.instanceMatrix.count)this.grow(this.count*2);
    const i=this.count++,r=radius*(picked?1.2:1);
    // Turn with the camera is not needed: the diamond's points mark the compass.
    this.mesh.setMatrixAt(i,this.matrix.makeScale(r,1,r).setPosition(x,y+.022,z));
    this.colour.set(colour);
    this.house.setXYZ(i,this.colour.r,this.colour.g,this.colour.b);
    this.state.setXY(i,foe?1:0,picked?1:0);
  }
  flush(){
    this.mesh.count=this.count;this.mesh.visible=this.count>0;
    this.mesh.instanceMatrix.needsUpdate=this.house.needsUpdate=this.state.needsUpdate=true;
  }
  dispose(){this.scene.remove(this.mesh);this.mesh.geometry.dispose();this.mesh.dispose();this.geo.dispose();this.material.dispose()}
}
