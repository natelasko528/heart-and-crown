// One short-lived encrypted mailbox per direction of an invitation.
// This is a rendezvous and relay, never a source of match state or saves.
import { getCache } from '@vercel/functions';

const maxBytes = 25600;
const rates = new Map();
function limited(ip) {
  const now = Date.now();
  const entry = rates.get(ip) || {time:now, balance:70};
  entry.balance = Math.min(70,entry.balance+(now-entry.time)*.015);
  entry.time = now;
  if (rates.size >= 4096) rates.delete(rates.keys().next().value);
  rates.set(ip,entry);
  if(entry.balance < 1) return true;
  entry.balance--;
  return false;
}
export default async function room(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json');
  res.setHeader('X-Content-Type-Options','nosniff');
  const fail = code => { res.statusCode=code; res.end('null'); };
  if(req.method!=='POST') return fail(405);
  if(req.headers['content-type']!=='application/json' || req.headers['x-hc-room']!=='1') return fail(415);
  if(req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin') return fail(403);
  if(Number(req.headers['content-length'])>maxBytes) return fail(413);
  if(limited(req.headers['x-real-ip'] || req.socket?.remoteAddress)) return fail(429);
  let data;
  try {
    data=req.body;
    if(data===undefined){
      let raw='';
      for await(const chunk of req) {
        raw+=chunk;
        if(raw.length>maxBytes)return fail(413);
      }
      data=JSON.parse(raw);
    }
  } catch { return fail(400); }
  const {key,side,box}=data??{};
  if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||!['h','g'].includes(side)||
     typeof box!=='string'||!/^[A-Za-z0-9+/]{40,24576}={0,2}$/.test(box))return fail(400);
  try {
    const cache=getCache({namespace:'hc-rendezvous-v1'});
    // An older request can complete after pagehide. Give the goodbye packet
    // a separate mailbox so a delayed write cannot replace the result.
    const peer=key+(side==='h'?'g':'h');
    const [last,live]=await Promise.all([cache.get(peer+'-end'),cache.get(peer)]);
    const other=last??live;
    await cache.set(key+side+(data.end===true?'-end':''),box,{ttl:45,name:'private match'});
    res.end(JSON.stringify(typeof other==='string'?other:null));
  }catch { return fail(503); }
}
