import { parseKey } from './online-wire';

export const TICKET_LIFE=40000;
export const TICKET_STORE='hc_live_seat_v1';
export type Ticket={key:string;seat:number;seed:number;round:number;expires:number};
export const validTicketKey=(k:unknown):k is string=>typeof k==='string'&&k.length===24&&parseKey(k)===k;

// Only this tab keeps a short-lived return capability. Never put it into a
// URL, save file, message to another seat, screenshot or exported journal.
export function remember(key:string,seat:number,seed:number,round:number,expires=Date.now()+TICKET_LIFE){
  try{
    sessionStorage.setItem(TICKET_STORE,JSON.stringify({key,seat,seed,round,expires}));
    return true;
  }catch{return false}
}
export function discard(){
  try{sessionStorage.removeItem(TICKET_STORE)}catch{}
}
export function takeTicket():Ticket|undefined {
  try{
    const text=sessionStorage.getItem(TICKET_STORE);
    if(!text)return;
    sessionStorage.removeItem(TICKET_STORE);
    const t=JSON.parse(text) as Ticket;
    const now=Date.now();
    if(t&&validTicketKey(t.key)&&Number.isInteger(t.seat)&&t.seat>=1&&t.seat<4&&
      Number.isInteger(t.seed)&&t.seed>0&&t.seed<=0xffffffff&&Number.isSafeInteger(t.round)&&t.round>0&&
      Number.isSafeInteger(t.expires)&&t.expires>now&&t.expires<=now+TICKET_LIFE)return t;
  }catch{}
}
