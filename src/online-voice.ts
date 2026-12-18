// Room transport carries presence and bounded, single-use WebRTC handshakes.
// Media is sent only between participants over encrypted WebRTC audio tracks.
// No local or remote media, identifiers or SDP are saved with the match.
export type VoiceSignal =
  | {kind:'join'|'leave'|'ready';sid:string}
  | {kind:'offer'|'answer';sid:string;toSid:string;sdp:string};

const validID=(v:unknown)=>typeof v==='string' && /^[0-9a-f]{24}$/.test(v);
const encoder=new TextEncoder();

export function validVoiceSignal(value:unknown):value is VoiceSignal {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const v=value as Record<string,unknown>;
  if(!validID(v.sid))return false;
  if(v.kind==='join'||v.kind==='leave'||v.kind==='ready')return Object.keys(v).length===2;
  if((v.kind!=='offer'&&v.kind!=='answer')||Object.keys(v).length!==4||!validID(v.toSid))return false;
  const s=v.sdp;
  // Accept exactly one audio section. Data and video have no role in voice.
  return typeof s==='string' && s.length<=4300 && !s.includes('\0') && /^v=0\r?\n/.test(s) &&
    /^m=audio /m.test(s) && s.match(/^m=/gm)?.length===1 &&
    encoder.encode(s).length<=4300 && encoder.encode(JSON.stringify(v)).length<=5000;
}

type VoiceStatus='waiting'|'connecting'|'connected'|'failed';
export type VoiceState={
  supported:boolean;pending:boolean;joined:boolean;muted:boolean;blocked:boolean;message:string;
  peers:{seat:number;status:VoiceStatus;muted:boolean}[];
};
type Peer={
  sid:string;status:VoiceStatus;pc?:RTCPeerConnection;audio?:HTMLAudioElement;
  track?:MediaStreamTrack;blocked?:boolean;timer?:number;gathered?:()=>void;answered?:boolean;
};
const stop=(stream:MediaStream)=>stream.getTracks().forEach(track=>track.stop());
const unavailable='Voice needs a supported browser over HTTPS.';
const retry='Voice could not connect to everyone. Leave and rejoin voice to retry.';

export function voiceChat(seat:number,seats:number,send:(to:number,signal:VoiceSignal)=>boolean,changed:()=>void){
  const supported=window.isSecureContext && typeof RTCPeerConnection!=='undefined' &&
    typeof navigator.mediaDevices?.getUserMedia==='function';
  const peers=new Map<number,Peer>(),silenced=new Set<number>(),gone=new Set<number>();
  let sid='',local:MediaStream|undefined,request=0,pending=false,destroyed=false,message='';
  const others=Array.from({length:seats},(_,i)=>i).filter(i=>i!==seat);
  function state():VoiceState{
    const participants=[...peers];
    return {supported,pending,joined:!!local,muted:!local?.getAudioTracks()[0]?.enabled,
      blocked:participants.some(([id,p])=>p.blocked&&!silenced.has(id)),
      message:!supported?unavailable:message||(participants.some(([,p])=>p.status==='failed')?retry:''),
      peers:participants.map(([id,p])=>({seat:id,status:p.status,muted:silenced.has(id)}))};
  }
  function close(p:Peer,status:VoiceStatus){
    const {pc,audio,track}=p;
    p.pc=undefined;p.audio=undefined;p.track=undefined;p.blocked=false;p.status=status;
    clearTimeout(p.timer);p.gathered?.();
    if(audio){audio.pause();audio.srcObject=null;audio.remove()}
    track?.stop();pc?.close();
  }
  function remove(id:number){
    gone.add(id);
    const p=peers.get(id);
    if(p){close(p,'waiting');peers.delete(id);changed()}
  }
  async function play(p:Peer){
    const audio=p.audio;
    if(!audio||audio.muted)return;
    try{await audio.play()}
    catch{
      if(p.audio===audio&&!audio.muted){p.blocked=true;changed()}
      return;
    }
    if(p.audio===audio&&p.blocked){p.blocked=false;changed()}
  }
  function mutePeer(id:number){
    if(!others.includes(id))return;
    const mute=!silenced.has(id),p=peers.get(id);
    if(mute)silenced.add(id);else silenced.delete(id);
    if(p?.audio&&p.track){
      p.track.enabled=!mute;p.audio.muted=mute;
      if(!mute)void play(p);
    }
    changed();
  }
  function retryAudio(){for(const p of peers.values())if(p.blocked)void play(p)}
  function fail(p:Peer){
    close(p,'failed');changed();
  }
  // A guest can reach the host while a different guest is reconnecting.
  // Ignore a delayed failure from an earlier call, including after leaving.
  function forwardFailed(id:number,session:string){
    if(destroyed||!local||sid!==session||gone.has(id))return;
    const p=peers.get(id);
    if(p?.status==='connected')return;
    message=retry;
    if(p)fail(p);else changed();
  }
  function checkRoute(p:Peer,pc:RTCPeerConnection){
    if(p.pc!==pc)return;
    // Some browsers finish gathering with no routes at all. If neither
    // side provided a candidate, an ICE connection cannot start.
    if(!pc.localDescription?.sdp.includes('a=candidate:')&&!pc.remoteDescription?.sdp.includes('a=candidate:'))fail(p);
  }
  // Wait briefly for a STUN route. Bundle candidates in the SDP so an ICE
  // burst from three simultaneous calls cannot fill the game command queue.
  async function describe(id:number,p:Peer,pc:RTCPeerConnection,kind:'offer'|'answer'){
    const desc=kind==='offer'?await pc.createOffer():await pc.createAnswer();
    if(p.pc!==pc)return;
    await pc.setLocalDescription(desc);
    if(p.pc!==pc)return;
    if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
      const timer=window.setTimeout(finish,2600);
      function finish(){
        clearTimeout(timer);p.gathered=undefined;pc.onicegatheringstatechange=null;resolve();
      }
      p.gathered=finish;
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')finish()};
    });
    if(p.pc!==pc)return;
    const payload={kind,sid,toSid:p.sid,sdp:pc.localDescription?.sdp??''};
    if(!validVoiceSignal(payload)||!send(id,payload))fail(p);
    else if(kind==='answer')checkRoute(p,pc);
  }
  // The lower seat always originates the offer. Duplicate presence or
  // descriptions never create an additional connection for the same session.
  async function connect(id:number,p:Peer,offer?:string){
    if(!local||p.pc||p.status==='failed')return;
    let pc:RTCPeerConnection|undefined;
    try{
      const connection=pc=p.pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      p.status='connecting';
      const deadline=()=>{if(p.pc===connection&&connection.connectionState!=='connected')fail(p)};
      p.timer=window.setTimeout(deadline,22000);
      connection.onconnectionstatechange=()=>{
        if(p.pc!==connection)return;
        const status=connection.connectionState;
        if(status==='failed'||status==='closed'){fail(p);return}
        if(status==='connected'){
          clearTimeout(p.timer);p.status='connected';changed();
        }else if(status==='disconnected'){
          clearTimeout(p.timer);p.timer=window.setTimeout(deadline,10000);p.status='connecting';changed();
        }
      };
      connection.ontrack=({track})=>{
        if(p.pc!==connection||track.kind!=='audio'||p.audio){track.stop();return}
        const audio=p.audio=document.createElement('audio');
        p.track=track;
        track.enabled=!silenced.has(id);audio.muted=silenced.has(id);
        audio.hidden=true;audio.setAttribute('playsinline','');
        audio.srcObject=new MediaStream([track]);
        track.onended=()=>{if(p.pc===connection)fail(p)};
        document.body.append(audio);
        void play(p);
      };
      connection.addTrack(local.getAudioTracks()[0],local);
      if(offer)await connection.setRemoteDescription({type:'offer',sdp:offer});
      if(p.pc===connection)await describe(id,p,connection,offer?'answer':'offer');
    }catch{if(p.pc===pc)fail(p)}
  }
  function receive(id:number,v:VoiceSignal){
    if(destroyed||!others.includes(id)||gone.has(id)||!validVoiceSignal(v))return;
    let p=peers.get(id);
    if(v.kind==='leave'){
      if(p?.sid===v.sid){close(p,'waiting');peers.delete(id);changed()}
      return;
    }
    if(v.kind==='join'||v.kind==='ready'){
      if(v.kind==='ready'&&!local)return;
      if(p?.sid===v.sid)return;
      if(p)close(p,'waiting');
      p={sid:v.sid,status:local?'connecting':'waiting'};
      peers.set(id,p);
      if(local){
        if(v.kind==='join'&&!send(id,{kind:'ready',sid})){fail(p);return}
        if(seat<id)void connect(id,p);
        else {
          const current=p;
          p.timer=window.setTimeout(()=>{if(peers.get(id)===current&&!current.pc)fail(current)},22000);
        }
      }
      changed();return;
    }
    if(!local||!p||p.sid!==v.sid||!('toSid' in v)||v.toSid!==sid)return;
    if(v.kind==='offer'&&id<seat&&!p.pc){
      clearTimeout(p.timer);void connect(id,p,v.sdp);
    }else if(v.kind==='answer'&&id>seat&&!p.answered&&p.pc?.signalingState==='have-local-offer'){
      p.answered=true;
      const pc=p.pc,current=p;
      void pc.setRemoteDescription({type:'answer',sdp:v.sdp}).then(
        ()=>checkRoute(current,pc),()=>{if(current.pc===pc)fail(current)});
    }
  }
  function leave(){
    request++;pending=false;message='';
    const previous=sid;
    sid='';
    if(local){stop(local);local=undefined}
    for(const p of peers.values())close(p,'waiting');
    if(previous)for(const id of others)if(!gone.has(id))send(id,{kind:'leave',sid:previous});
    if(!destroyed)changed();
  }
  async function join(){
    if(!supported||destroyed||pending||local)return;
    const attempt=++request;
    pending=true;message='';changed();
    try{
      const stream=await navigator.mediaDevices.getUserMedia({
        video:false,audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}
      });
      if(destroyed||attempt!==request){stop(stream);return}
      const track=stream.getAudioTracks()[0];
      if(!track||track.readyState!=='live'){stop(stream);throw new DOMException('','NotFoundError')}
      track.enabled=false;
      local=stream;
      track.onended=()=>{
        if(local===stream){leave();message='Microphone disconnected. Check the input and join again.';changed()}
      };
      pending=false;
      sid=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
      // Existing participants will confirm their current session. A fresh
      // acknowledgment is required before a new call can start.
      peers.clear();
      for(const id of others)if(!gone.has(id)&&!send(id,{kind:'join',sid}))message=retry;
    }catch(e){
      if(destroyed||attempt!==request)return;
      pending=false;
      if(local)leave();
      const error=(e as Error)?.name;
      message=error==='NotAllowedError'||error==='SecurityError'?'Allow microphone access in site settings, then join again.':
        error==='NotFoundError'?'No microphone found. Connect one and try again.':'Microphone unavailable. Check the input and try again.';
    }
    changed();
  }
  function toggleMic(){
    const track=local?.getAudioTracks()[0];
    if(!track||document.hidden)return;
    track.enabled=!track.enabled;changed();
  }
  function background(){
    const track=local?.getAudioTracks()[0];
    if(document.hidden&&track?.enabled){track.enabled=false;changed()}
  }
  function destroy(){
    if(destroyed)return;
    destroyed=true;
    leave();peers.clear();
    document.removeEventListener('visibilitychange',background);
    window.removeEventListener('pagehide',leave);
  }
  document.addEventListener('visibilitychange',background);
  window.addEventListener('pagehide',leave);
  return {state,join,leave,toggleMic,mutePeer,retryAudio,receive,forwardFailed,remove,destroy};
}
