// Local only. Synthetic microphone input and host candidates only.
// node scripts/voice-check.mjs runs Chromium via the repository's Puppeteer.
// FIREFOX=1 node scripts/voice-check.mjs uses optional Playwright Firefox.
// Set NO_ICE=1 for an explicit unavailable-route test in either browser.
// Exercise real RTP without accessing a microphone, STUN or the room service.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import puppeteer from 'puppeteer-core';
import {createRequire} from 'node:module';
import {stripTypeScriptTypes} from 'node:module';

const source=readFileSync(new URL('../src/online-voice.ts',import.meta.url),'utf8');
const js=stripTypeScriptTypes(source);
const server=createServer((req,res)=>{
  if(req.url==='/voice.js'){res.setHeader('content-type','text/javascript');res.end(js)}
  else {res.setHeader('content-type','text/html');res.end('<!doctype html><title>Voice</title>')}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const firefox=!!process.env.FIREFOX;
const browser=await (async()=>{
  if(firefox){
    const {firefox:engine}=createRequire(import.meta.url)('playwright');
    return engine.launch({executablePath:process.env.FIREFOX_PATH,headless:true,firefoxUserPrefs:{
      'media.navigator.streams.fake':true,'media.navigator.permission.disabled':true,
      'media.peerconnection.ice.loopback':true,'media.autoplay.default':0,'media.volume_scale':'0.0'
    }});
  }
  return puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',
    args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio',
      '--disable-background-networking','--disable-background-timer-throttling']});
})().catch(e=>{server.close();throw e});
try{
  const p=await browser.newPage();
  const wait=(fn,timeout)=>firefox?p.waitForFunction(fn,null,{timeout}):p.waitForFunction(fn,{timeout});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port);
  await p.evaluate(async noIce=>{
    const {voiceChat,validVoiceSignal}=await import('/voice.js');
    const check=(value,reason)=>{if(!value)throw Error(reason)};
    const sid='b'.repeat(24);
    const example={kind:'offer',sid,toSid:'a'.repeat(24),sdp:'v=0\r\nm=audio 9 RTP/SAVPF 111\r\n'};
    check(validVoiceSignal(example),'single audio section');
    for(const bad of [{...example,sid:'oops'},{...example,extra:0},{...example,sdp:example.sdp+'m=video 9 RTP/SAVPF 96\r\n'},
      {...example,sdp:example.sdp+'m=application 9 DTLS/SCTP 5000\r\n'},{...example,sdp:example.sdp+'x'.repeat(4300)},null]){
      check(!validVoiceSignal(bad),'invalid signal accepted');
    }
    const rtc=RTCPeerConnection;
    window.links=[];window.mics=[];
    window.RTCPeerConnection=class extends rtc {
      constructor(){super({iceServers:[],iceTransportPolicy:noIce?'relay':'all'});links.push(this)}
    };
    const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async options=>{
      check(options.video===false,'must never ask for a camera');
      const stream=await gum(options);
      mics.push(...stream.getTracks());return stream;
    };
    // A seat may be dismissed while the browser permission prompt is open.
    const fake=navigator.mediaDevices.getUserMedia;
    let done;
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{done=resolve});
    const cancelled=voiceChat(0,2,()=>false,()=>{});
    const attempt=cancelled.join();
    check(cancelled.state().pending,'permission status');
    cancelled.destroy();
    const late=await gum({audio:true,video:false});
    done(late);await attempt;
    check(late.getTracks()[0].readyState==='ended','dismissed prompt leaked capture');
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('','NotAllowedError')};
    const denied=voiceChat(0,2,()=>false,()=>{});
    await denied.join();
    check(!denied.state().joined&&denied.state().message.includes('Allow'),'permission denial');
    denied.destroy();
    navigator.mediaDevices.getUserMedia=fake;
    window.calls=Array.from({length:4},(_,id)=>voiceChat(id,4,(to,msg)=>{
      check(validVoiceSignal(msg),'invalid outbound signal');
      queueMicrotask(()=>calls[to].receive(id,structuredClone(msg)));return true;
    },()=>{}));
    window.ready=(n)=>calls.slice(0,n).every(c=>c.state().joined&&
      c.state().peers.length===n-1&&c.state().peers.every(p=>p.status==='connected'))&&
      document.querySelectorAll('audio').length===n*(n-1);
    check(mics.length===0,'unexpected microphone request');
    await calls[1].join();
    check(mics.length===1&&!mics[0].enabled&&links.length===0,'muted pending partner');
    await calls[0].join();
  },!!process.env.NO_ICE);
  if(process.env.NO_ICE){
    await wait(()=>calls.slice(0,2).every(c=>c.state().peers[0]?.status==='failed'),12000);
    assert(await p.evaluate(()=>{
      const warned=calls.every(c=>!c.state().joined||c.state().message.includes('could not connect'));
      for(const c of calls)c.destroy();
      return warned&&mics.every(t=>t.readyState==='ended')&&!document.querySelector('audio');
    }));
    console.log('Missing ICE route surfaced to both players. Microphones and audio outputs released.');
  }else{
    await wait(()=>ready(2),15000);
    assert(await p.evaluate(()=>calls[0].state().muted&&calls[1].state().muted&&links.length===2));
    await p.evaluate(()=>calls[0].toggleMic());
    await wait(async()=>{
      for(const pc of links)for(const value of (await pc.getStats()).values())
        if(value.type==='inbound-rtp'&&value.kind==='audio'&&value.bytesReceived>0&&value.totalAudioEnergy>0)return true;
      return false;
    },10000);
    assert(await p.evaluate(()=>{
      calls[1].mutePeer(0);
      const silenced=calls[1].state().peers[0].muted && [...document.querySelectorAll('audio')].some(el=>el.muted&&!el.srcObject.getAudioTracks()[0].enabled);
      calls[1].mutePeer(0);calls[0].toggleMic();
      return silenced&&mics.every(t=>!t.enabled)&&[...document.querySelectorAll('audio')].every(el=>!el.muted);
    }));
    console.log('Two voices passed. Confirmed real inbound audio energy, mic mute, per-peer mute and permission cleanup.');
    await p.evaluate(()=>Promise.all([calls[2].join(),calls[3].join()]));
    await wait(()=>ready(4),15000);
    assert(await p.evaluate(()=>links.length===12&&mics.length===4&&mics.every(t=>!t.enabled)));
    await p.evaluate(()=>calls[3].leave());
    await wait(()=>ready(3),15000);
    assert.equal(await p.evaluate(()=>mics.filter(t=>t.readyState==='live').length),3);
    await p.evaluate(()=>calls[3].join());
    await wait(()=>ready(4),15000);
    assert(await p.evaluate(()=>{
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
      for(const c of calls)c.destroy();
      return !document.querySelector('audio')&&links.every(pc=>pc.connectionState==='closed')&&mics.every(t=>t.readyState==='ended');
    }));
    console.log('Four voices passed. All six peer pairs connected. Leave, rejoin and page exit released every track and audio element.');
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close();server.close()}
