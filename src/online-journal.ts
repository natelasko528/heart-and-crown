// Deterministic replays and recovery use the same authority boundary. A file
// supplies validated commands, never game objects, code, storage or room IDs.
import { applyOrder, createMatch, matchDigest, tickMatch, validRules, type MatchRules, type Order } from './online-match';
import { enoughSeats } from './online-lobby';
import { CONTENT, DT } from './sim/data';
import type { State } from './sim/sim';

export const JOURNAL_LIMIT=32*1024*1024;
const MAX_ROWS=200000;
type Entry=[number,number,number,Order]; // ordinal, simulation tick, seat, command
type RecordBook={
  format:'hc-replay-1'|'hc-replay-2'|'hc-replay-3';content?:number;seed:number;players:number;rules:MatchRules;
  tick:number;digest:string;commands:Entry[];
};
const bad=()=>new Error('This recording is incomplete or incompatible.');
const integer=(v:unknown,min:number,max:number):v is number =>
  typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;

export class Journal {
  private commands:Entry[]=[];
  private full=false;
  get length(){return this.commands.length}
  // A loaded recording keeps the format it came in, so passing it on does not change it.
  constructor(readonly seed:number,readonly players:number,readonly rules:MatchRules,private readonly format:RecordBook['format']='hc-replay-3'){}
  append(tick:number,seat:number,order:Order){
    if(order.kind==='signal')return;
    if(this.commands.length>=MAX_ROWS){this.full=true;return}
    // Do not copy the transport envelope, private pings, chat or voice.
    this.commands.push([this.commands.length,tick,seat,order]);
  }
  snapshot(s:State){
    if(this.full)throw new Error('Recording limit reached.');
    const teamEscort=this.rules.mode==='escort'&&this.players>2&&!s.legacyEscort;
    const format=this.format==='hc-replay-3'?this.format:teamEscort?'hc-replay-2':'hc-replay-1';
    const book:RecordBook={format,...(format==='hc-replay-3'?{content:CONTENT}:{}),seed:this.seed,players:this.players,rules:this.rules,
      tick:s.tick,digest:matchDigest(s),commands:this.commands};
    const data=JSON.stringify(book);
    if(data.length>JOURNAL_LIMIT)throw new Error('Recording limit reached.');
    return data;
  }
}

export class Playback {
  readonly state:State;
  readonly journal:Journal;
  private readonly book:RecordBook;
  private next=0;
  complete=false;
  get target(){return this.book.tick}
  constructor(text:string){
    if(text.length>JOURNAL_LIMIT)throw bad();
    const b=JSON.parse(text) as RecordBook;
    const stamped=b?.format==='hc-replay-3';
    if(stamped&&integer(b.content,CONTENT+1,1e9))throw new Error('This recording was made by a newer version of the game.');
    if(!b||(!stamped&&b.format!=='hc-replay-1'&&b.format!=='hc-replay-2')||Object.keys(b).length!==(stamped?8:7)||
      (stamped&&!integer(b.content,1,CONTENT))||!validRules(b.rules)||
      (b.format==='hc-replay-2'&&(b.rules.mode!=='escort'||b.players<3))||
      !integer(b.players,2,4)||!enoughSeats(b.rules.mode,b.players)||!integer(b.seed,0,0xffffffff)||
      !integer(b.tick,0,b.rules.minutes*60/DT)||typeof b.digest!=='string'||!/^[a-f0-9]{8}$/.test(b.digest)||
      !Array.isArray(b.commands)||b.commands.length>MAX_ROWS)throw bad();
    let previous=0;
    b.commands.forEach((r,i)=>{
      if(!Array.isArray(r)||r.length!==4||r[0]!==i||!integer(r[1],previous,b.tick)||
        !integer(r[2],0,b.players-1)||!r[3]||r[3].kind==='signal')throw bad();
      previous=r[1];
    });
    this.book=b;
    this.state=createMatch({seed:b.seed,players:b.players,...b.rules});
    if(b.format==='hc-replay-1'&&b.rules.mode==='escort'&&b.players>2)this.state.legacyEscort=true;
    this.journal=new Journal(b.seed,b.players,b.rules,b.format);
    this.orders();
  }
  private orders(){
    const b=this.book,s=this.state;
    while(this.next<b.commands.length&&b.commands[this.next][1]===s.tick){
      const [,,seat,order]=b.commands[this.next++];
      if(applyOrder(s,seat,order))throw bad();
      this.journal.append(s.tick,seat,order);
    }
    if(s.tick===b.tick){
      if(this.next!==b.commands.length||matchDigest(s)!==b.digest)throw bad();
      this.complete=true;
    }else if(s.over)throw bad();
  }
  step(){
    if(this.complete)return;
    tickMatch(this.state);this.orders();
  }
  async restore(current:()=>boolean,progress:(tick:number,total:number)=>void){
    while(!this.complete){
      if(!current())throw new Error('Recovery cancelled.');
      const end=performance.now()+12;
      do this.step();while(!this.complete&&performance.now()<end);
      progress(this.state.tick,this.target);
      if(!this.complete)await new Promise(r=>setTimeout(r,0));
    }
  }
}

// Base64 keeps every fragment under 10,000 ASCII bytes before the small
// metadata envelope. One fragment is in flight on the reliable link at once.
const PART=7200;
const MAX_PARTS=Math.ceil(JOURNAL_LIMIT/PART);
export async function fragments(text:string,compress:boolean){
  const bytes=new TextEncoder().encode(text);
  if(bytes.length>JOURNAL_LIMIT)throw bad();
  const gzip=compress&&typeof CompressionStream!=='undefined';
  const data=gzip?new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()):bytes;
  const parts:string[]=[];
  for(let i=0;i<data.length;i+=PART)parts.push(btoa(String.fromCharCode(...data.subarray(i,i+PART))));
  if(parts.length>MAX_PARTS)throw bad();
  return {parts,gzip};
}

export class Receiver {
  private parts:Uint8Array<ArrayBuffer>[]=[];
  readonly count:number;
  readonly gzip:boolean;
  get next(){return this.parts.length}
  get complete(){return this.next===this.count}
  constructor(count:unknown,gzip:unknown){
    if(!integer(count,1,MAX_PARTS)||typeof gzip!=='boolean')throw bad();
    this.count=count;this.gzip=gzip;
  }
  add(index:unknown,part:unknown){
    if(index!==this.next||this.complete||typeof part!=='string'||!part.length||part.length>PART*4/3||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(part))throw bad();
    const data=Uint8Array.from(atob(part),c=>c.charCodeAt(0));
    if(this.next+1!==this.count&&data.length!==PART)throw bad();
    this.parts.push(data);
  }
  async read(){
    if(!this.complete)throw bad();
    const input=new Blob(this.parts).stream();
    const reader=(this.gzip?input.pipeThrough(new DecompressionStream('gzip')):input).getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let text='',bytes=0;
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>JOURNAL_LIMIT){await reader.cancel();throw bad()}
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  }
}
