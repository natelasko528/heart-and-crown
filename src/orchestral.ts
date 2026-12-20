import { assetUrl } from './app';

// Only the current piece and a brief outgoing tail are decoded. At the
// masters' 32 kHz, a 90-second stereo piece occupies about 22 MiB.
const RATE = 32000;
const BLEND = 2.5;
const TRIM = 10 ** (-8 / 20);
type Recording = { name:string; buffer:AudioBuffer; seam:number };
type Playing = Recording & { source:AudioBufferSourceNode; fader:GainNode; start:number; offset:number };

// Fold the opening into the release with equal-power gains. After the first
// pass the audio clock jumps to the first sample that hasn't just played.
// This works even when a long frame prevents the browser timer from running.
function splice(name:string, buffer:AudioBuffer):Recording {
  const n=Math.min(Math.round(BLEND*buffer.sampleRate),Math.floor(buffer.length/4));
  if(n<2 || buffer.duration>150)throw new Error('Invalid music length');
  const end=buffer.length-n;
  // Rotate the two weights a quarter turn over the seam without calling
  // trigonometric functions for every sample on the game's main thread.
  const step=Math.PI/(2*(n-1)), sin=Math.sin(step), cos=Math.cos(step);
  for(let c=0;c<buffer.numberOfChannels;c++){
    const samples=buffer.getChannelData(c);
    let a=1,b=0;
    for(let i=0;i<n;i++){
      samples[end+i]=samples[end+i]*a+samples[i]*b;
      const next=a*cos-b*sin;
      b=a*sin+b*cos;
      a=next;
    }
  }
  return {name,buffer,seam:n/buffer.sampleRate};
}

function position(song:Playing,now:number) {
  const t=Math.max(0,now-song.start)+song.offset;
  const duration=song.buffer.duration;
  const loops=Math.max(0,Math.floor((t-song.seam)/(duration-song.seam)));
  return {time:t-loops*(duration-song.seam),loops};
}

export class OrchestralScore {
  private active?:Playing;
  private tail?:Playing;
  private tailEnd=0;
  private decoding=false;
  private bookmark?:Recording & {offset:number};
  private loading?:AbortController;
  private decoder?:BaseAudioContext;
  private wanted:string|null=null;
  private failed=false;
  private retryAt=0;
  private transitions=0;
  private failures=0;
  private level=0;
  since=0;

  constructor(private ctx:BaseAudioContext,private out:GainNode){}

  get key(){return this.wanted==='battle'?'war':this.wanted}

  // Give the existing sustained-activity selector a musical breathing point
  // every six seconds. Only rotate the alternate piece near the actual ending.
  phrase(now:number){
    if(!this.key)return null;
    const song=this.active;
    const age=now-this.since;
    const left=song&&song.name===this.wanted ? song.buffer.duration-position(song,now).time : Infinity;
    const lastPhrase=left<=BLEND+1;
    return {key:this.key,phraseEnd:lastPhrase?now:now+6-age%6,lastPhrase};
  }

  pauseLoad(){
    this.loading?.abort();
    this.loading=undefined;
  }
  retry(){this.retryAt=0}

  private fadeOut(song:Playing,seconds:number){
    const now=this.ctx.currentTime, gain=song.fader.gain, start=gain.value;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(start,now);
    for(let i=1;i<=16;i++)gain.linearRampToValueAtTime(start*Math.cos(i*Math.PI/32),now+seconds*i/16);
    song.source.stop(now+seconds+.01);
    this.tailEnd=now+seconds+.01;
  }

  private retire(seconds:number){
    if(!this.active)return;
    this.fadeOut(this.active,seconds);
    this.tail=this.active;
    this.active=undefined;
  }

  private play(recording:Recording,offset=0){
    const {ctx}=this,now=ctx.currentTime;
    const fade=this.active ? BLEND : this.failed ? .7 : .45;
    const source=ctx.createBufferSource(), fader=ctx.createGain();
    source.buffer=recording.buffer;
    source.loop=true;
    source.loopStart=recording.seam;
    source.loopEnd=recording.buffer.duration;
    source.connect(fader).connect(this.out);
    source.onended=()=>{
      source.disconnect();
      fader.disconnect();
      if(this.tail?.source===source)this.tail=undefined;
    };
    fader.gain.setValueAtTime(0,now);
    for(let i=1;i<=16;i++)fader.gain.linearRampToValueAtTime(TRIM*Math.sin(i*Math.PI/32),now+fade*i/16);
    source.start(now,offset);
    this.retire(fade);
    this.active={...recording,source,fader,start:now,offset};
    this.since=now;
    this.failed=false;
    this.transitions++;
  }

  private async load(name:string){
    const controller=this.loading=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch(assetUrl('assets/music/'+name+'.mp3'),{signal:controller.signal});
      if(!response.ok)throw new Error('Music unavailable');
      const bytes=await response.arrayBuffer();
      if(this.loading!==controller)return;
      this.decoder??=typeof OfflineAudioContext==='undefined'||this.ctx.sampleRate<=RATE?
        this.ctx:new OfflineAudioContext(2,1,RATE);
      // Browser decode cannot be aborted. Serialize it even when a newer
      // choice supersedes this request to bound temporary PCM allocation.
      this.decoding=true;
      let buffer:AudioBuffer;
      try { buffer=await this.decoder.decodeAudioData(bytes) }
      finally { this.decoding=false }
      if(this.loading!==controller)return;
      this.play(splice(name,buffer));
    } catch {
      // Superseded requests never change the music or engage the fallback.
      if(this.loading!==controller)return;
      this.failed=true;
      this.failures++;
      this.retryAt=this.ctx.currentTime+15;
      this.retire(.85);
    } finally {
      clearTimeout(deadline);
      if(this.loading===controller)this.loading=undefined;
    }
  }

  // True only after an actual transport or decoder failure. Keep an already
  // playing recording through a slow transition until its successor is ready.
  update(key:string|null,level:number,now:number){
    const name=key==='war'&&level===1?'battle':key;
    this.level=level;
    if(this.wanted!==name){
      this.pauseLoad();
      this.wanted=name;
      this.failed=false;
      this.since=now;
      // A rapid sequence of scene changes can otherwise keep a whole
      // procession of fading buffers alive. Let the oldest finish first.
      if(this.tail&&this.tailEnd-now>.25)this.fadeOut(this.tail,.2);
      if(!name){
        const p=this.active;
        if(p)this.bookmark={name:p.name,buffer:p.buffer,seam:p.seam,offset:position(p,now).time};
        this.retire(.1);
      }else{
        if(this.bookmark?.name!==name)this.bookmark=undefined;
      }
    }
    if(name&&name!==this.active?.name&&!this.loading&&!this.tail&&!this.decoding&&(!this.failed||now>=this.retryAt)){
      if(this.bookmark?.name===name){
        this.play(this.bookmark,this.bookmark.offset);
        this.bookmark=undefined;
      }else void this.load(name);
    }
    return this.failed;
  }

  info(){
    const current=this.active;
    const frame=current&&position(current,this.ctx.currentTime);
    return {wanted:this.wanted,playing:current?.name??null,level:this.level,
      state:!this.wanted?'off':this.failed?'fallback':this.loading||this.active?.name!==this.wanted?'loading':'playing',
      position:frame?.time??0,duration:current?.buffer.duration??0,loops:frame?.loops??0,
      transitions:this.transitions,failures:this.failures};
  }
}
