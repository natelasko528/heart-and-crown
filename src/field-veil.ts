// The memory wash uses only charted land and the local player's current
// sight. Never inspect terrain or actors behind the opaque exploration mask.
export class FieldVeil {
  readonly pixels:ImageData;
  private readonly cells:Uint32Array;
  private previous=-1;
  private tint=0;
  any=false;

  constructor(w:number,h:number){
    this.pixels=new ImageData(2*w,2*h);
    this.cells=new Uint32Array(this.pixels.data.buffer);
  }
  update(chart:ArrayLike<number>,sight:Uint8Array,alpha:number){
    if(this.previous!==alpha){
      this.previous=alpha;
      // Pack in platform byte order. A cool shadow distinguishes unwatched
      // land from the brown parchment without hiding roads in the dark.
      this.tint=new Uint32Array(new Uint8Array([14,28,48,alpha]).buffer)[0];
    }
    const {cells,pixels:{width}}=this;
    let dirty=false,any=false;
    for(let i=0,row=0;row<cells.length;row+=2*width){
      for(let p=row;p<row+width;p+=2,i++){
        const next=chart[i]===1&&!sight[i]?this.tint:0;
        if(next)any=true;
        if(next===cells[p])continue;
        cells[p]=cells[p+1]=cells[p+width]=cells[p+width+1]=next;
        dirty=true;
      }
    }
    this.any=any;
    return dirty;
  }
}
