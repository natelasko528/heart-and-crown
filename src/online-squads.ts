// Private UI state, separate from the simulated room and its replay digest.
import { duty, type Field } from './online-troops';

type Slot = {name:string; ids:number[]};
type Members = {ids:number[]; aboard:number; busy:number; lost:number};
const names = ['Wolf', 'Stag', 'Hawk'];
const same = (a:number[], b:number[]) => a.length === b.length && a.every(id => b.includes(id));
const detail = (m:Members, verb='ready') => [
  m.ids.length+' '+verb, m.aboard && m.aboard+' aboard', m.busy && m.busy+' busy', m.lost && m.lost+' lost'
].filter(Boolean).join(' · ');

export function squadBook(s:Field, seat:number) {
  const slots:Slot[] = names.map(name => ({name, ids:[]}));
  let undo: {i:number; before:Slot} | undefined;
  let prompt: {i:number; ids:number[]; keyUntil?:number} | undefined;
  let last: {i:number; time:number} | undefined;

  // Keep membership in saved order, even after a ship returns its passenger
  // at the end of the roster. Never use a replacement recruit for a casualty.
  function members(source:Iterable<number>) {
    const m:Members = {ids:[], aboard:0, busy:0, lost:0};
    const ships = s.ships?.filter(v => v.owner===seat && v.hp>0);
    for (const id of new Set(source)) {
      const c = s.companies.find(u => u.id===id && u.owner===seat && u.hp>0);
      if (ships?.some(v => v.passenger?.id===id && v.passenger.owner===seat && v.passenger.hp>0)) m.aboard++;
      else if (!c || !Number.isSafeInteger(id) || id<=0) m.lost++;
      else if (duty(s,c)) m.busy++;
      else m.ids.push(id);
    }
    return m;
  }
  function read(i:number) {
    const {name,ids} = slots[i];
    return {name, total:ids.length, ...members(ids)};
  }
  function cancel() { prompt=last=undefined; }
  function change(i:number, next:Slot) {
    undo={i, before:slots[i]};
    slots[i]=next;
  }
  function rename(i:number, value:string) {
    cancel();
    const name=Array.from(value.trim().replace(/\s+/g,' ')).slice(0,16).join('') || names[i];
    if(name!==slots[i].name) change(i,{...slots[i],name});
  }
  function revert() {
    cancel();
    if (!undo) return '';
    const {i,before}=undo;
    undo=undefined;
    slots[i]=before;
    return 'Change undone';
  }
  function recall(i:number, touch:boolean, now=performance.now()) {
    const m=read(i);
    const focus=touch || !!last && last.i===i && now-last.time<=600;
    cancel();
    if (!touch && m.ids.length) last={i,time:now};
    const message=m.name+' · '+(m.total ? detail(m,m.ids.length?'selected':'ready') : 'Empty');
    return {ids:m.ids, focus, message, complete:!!m.total && m.ids.length===m.total};
  }
  function edit(i:number, action:'save'|'key'|'clear'|'confirm', selected:Iterable<number>, now=performance.now()) {
    const {name,ids}=slots[i], prior=prompt;
    const m=members(selected);
    cancel();
    if (action==='confirm') {
      if (!prior || prior.i!==i || prior.keyUntil!==undefined) return 'Edit cancelled.';
      if (!prior.ids.length) {
        change(i,{name,ids:[]});
        return name+' cleared.';
      }
      if (!same(prior.ids,m.ids)) return 'Selection changed. Choose Replace again.';
    } else if (action==='clear') {
      if (ids.length) prompt={i,ids:[]};
      return '';
    } else {
      if (!m.ids.length) return m.aboard || m.busy || m.lost ? detail(m) : 'Select companies first.';
      if (same(ids,m.ids)) return name+' already has this group.';
      const key=action==='key';
      if (ids.length && !(key && prior?.i===i && prior.keyUntil!==undefined && now<=prior.keyUntil && same(prior.ids,m.ids))) {
        prompt={i, ids:m.ids, keyUntil:key ? now+3000 : undefined};
        return key ? 'Press again to replace '+name+' with '+m.ids.length+'.' : '';
      }
    }
    change(i,{name,ids:m.ids});
    return name+' · '+detail(m,'saved');
  }
  return {read, members, rename, edit, revert, recall, cancel,
    hasSaved:()=>slots.some(slot=>slot.ids.length>0),
    undoName:()=>undo?.before.name,
    confirmation:()=>prompt && prompt.keyUntil===undefined ? {i:prompt.i,count:prompt.ids.length} : undefined};
}

// Shift is also available where browsers reserve Ctrl + number for tabs.
export function squadShortcut(e:KeyboardEvent) {
  if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey || e.metaKey || e.shiftKey && e.ctrlKey) return;
  const target=e.target as HTMLElement|null;
  if (target?.isContentEditable || target?.closest?.('input,textarea,select,[role="textbox"]')) return;
  const digit=/^Digit[123]$/.test(e.code) ? e.code.slice(-1) : e.key;
  if (/^[123]$/.test(digit)) return {i:Number(digit)-1, save:e.ctrlKey || e.shiftKey};
}

const button=(action:string,body:string)=>`<button type="button" data-squad="${action}">${body}</button>`;
const markup=`<section class="mh-squads" aria-label="Squads for this match">
  <b class="ms-title">Squads · Companies only</b>
  <small class="ms-keys">Shift + 1–3 saves. Press 1–3 to select, twice to center.</small>
  <div class="ms-quick">${names.map((_,i)=>button('pick:'+(i+1),'<b></b><small></small>')).join('')}
    ${button('edit','Edit')}</div>
  <div class="ms-editor" hidden>
    ${button('undo','Undo last change')}
    ${names.map((_,i)=>`<div class="ms-row">
      <label>${i+1}<input aria-label="Squad ${i+1} name" maxlength="16" autocomplete="off" enterkeyhint="done"></label>
      ${button('save:'+(i+1),'Save')}${button('clear:'+(i+1),'Clear')}
      <small></small><div class="ms-confirm" hidden><span></span>${button('confirm:'+(i+1),'Confirm')}${button('cancel','Cancel')}</div>
    </div>`).join('')}
  </div></section>`;

// Rebuilding the HUD for the same battlefield preserves membership, names
// and undo. A new match has a new Field, even when replaying the same seed.
const books=new WeakMap<Field,Map<number,ReturnType<typeof squadBook>>>();
function bookFor(s:Field,seat:number) {
  let seats=books.get(s);
  if(!seats){seats=new Map();books.set(s,seats)}
  const prior=seats.get(seat);
  if(prior){prior.cancel();return prior}
  const book=squadBook(s,seat);
  seats.set(seat,book);
  return book;
}

export function matchSquads(s:Field, seat:number, selection:()=>Iterable<number>,
  select:(ids:number[],focus:boolean,slot:number)=>void, notice:(message:string)=>void) {
  const book=bookFor(s,seat);
  let root:HTMLElement|undefined;
  let previous='',undoStatus='';
  function recall(i:number,touch:boolean) {
    const {ids,focus,message,complete}=book.recall(i,touch);
    if(ids.length) select(ids,focus,i);
    if(!complete)notice(message);
  }
  function update() {
    if (!root?.isConnected) return;
    const count=book.members(selection()).ids.length;
    const editor=root.querySelector<HTMLElement>('.ms-editor')!;
    const slots=names.map((_,i)=>book.read(i));
    const confirm=book.confirmation();
    const undoName=book.undoName();
    // Leave pressed controls and the active input untouched on ordinary ticks.
    if(undoName)undoStatus='';
    const view=JSON.stringify([editor.hidden,count,slots,confirm,undoName,undoStatus]);
    if (view===previous) return;
    previous=view;
    const edit=root.querySelector<HTMLButtonElement>('[data-squad=edit]')!;
    const undo=root.querySelector<HTMLButtonElement>('[data-squad=undo]')!;
    edit.setAttribute('aria-expanded',String(!editor.hidden));
    edit.setAttribute('aria-label',editor.hidden?'Edit squads':'Done editing squads');
    edit.textContent=editor.hidden?'Edit':'Done';
    undo.disabled=!undoName;
    undo.textContent=undoName?'Undo change to '+undoName:undoStatus||'Undo last change';
    const rows=editor.querySelectorAll<HTMLElement>('.ms-row');
    root.querySelectorAll<HTMLButtonElement>('[data-squad^="pick:"]').forEach((pick,i)=>{
      const m=slots[i], n=m.ids.length;
      const text=m.total ? n===m.total ? 'Select '+n : n+'/'+m.total+' ready' : count ? 'Save '+count : 'Empty';
      const summary=m.total ? detail(m) : 'Empty';
      pick.querySelector('b')!.textContent=(i+1)+' · '+m.name;
      pick.querySelector('small')!.textContent=text;
      pick.setAttribute('aria-label',(m.total?'Select ':'Save '+count+' to ')+'squad '+(i+1)+', '+m.name+', '+summary);
      pick.title=m.name+' · '+summary;
      pick.classList.toggle('ms-filled',!!m.total);
      const row=rows[i];
      const input=row.querySelector('input')!;
      if (input!==document.activeElement && input.value!==m.name) input.value=m.name;
      const save=row.querySelector<HTMLButtonElement>('[data-squad^="save:"]')!;
      const clear=row.querySelector<HTMLButtonElement>('[data-squad^="clear:"]')!;
      save.textContent=(m.total?'Replace ':'Save ')+count;
      save.setAttribute('aria-label',(m.total?'Replace members of ':'Save selection to ')+m.name);
      clear.setAttribute('aria-label','Clear '+m.name);
      save.disabled=!count;
      clear.disabled=!m.total;
      row.querySelector('small')!.textContent=summary;
      const prompt=row.querySelector<HTMLElement>('.ms-confirm')!;
      prompt.hidden=confirm?.i!==i;
      if (confirm?.i===i) prompt.querySelector('span')!.textContent=confirm.count ?
        'Replace '+m.name+' with '+confirm.count+'?' : 'Clear '+m.name+'?';
    });
  }
  function refresh(layer:HTMLElement) {
    const el=layer.querySelector<HTMLElement>('.mh-squads');
    if(!el)return;
    if(root!==el) {
      root=el;
      previous='';
      book.cancel();
      const editor=el.querySelector<HTMLElement>('.ms-editor')!;
      el.querySelectorAll('input').forEach((input,i)=>{
        input.onchange=()=>{book.rename(i,input.value);input.value=book.read(i).name;update()};
        input.onkeydown=e=>{
          if(e.isComposing || (e.key!=='Enter' && e.key!=='Escape'))return;
          e.stopPropagation();
          e.preventDefault();
          if(e.key==='Escape')input.value=book.read(i).name;
          input.blur();
        };
      });
      el.onclick=e=>{
        const control=(e.target as Element).closest<HTMLButtonElement>('[data-squad]');
        if (!control) return;
        const [action,num]=control.dataset.squad!.split(':'), i=Number(num)-1;
        let message='';
        if(action==='edit') {book.cancel();editor.hidden=!editor.hidden}
        else if(action==='undo') {undoStatus=book.revert();notice('')}
        else if(action==='cancel') book.cancel();
        else if(action==='pick' && book.read(i).total) recall(i,true);
        else if(action==='pick' || action==='save' || action==='clear' || action==='confirm')
          message=book.edit(i,action==='pick'?'save':action,selection());
        if(message)notice(message);
        update();
        if (action==='edit' && !editor.hidden) el.scrollIntoView({block:'nearest'});
        if(book.confirmation())el.querySelector<HTMLElement>('.ms-confirm:not([hidden])')?.scrollIntoView({block:'nearest'});
      };
    }
    update();
  }
  function hotkey(e:KeyboardEvent) {
    const key=squadShortcut(e);
    if (!key) return false;
    if (key.save) notice(book.edit(key.i,'key',selection()));
    else recall(key.i,false);
    update();
    return true;
  }
  function label(ids:number[],preferred?:number){
    if(!ids.length||!book.hasSaved())return '';
    // Multiple named squads can have the same members. Preserve the player's
    // choice and only infer a name when the ready roster matches exactly.
    const matching=names.map((_,i)=>book.read(i));
    const active=preferred===undefined?undefined:matching[preferred];
    if(active&&same(ids,active.ids))return active.name;
    const full=matching.filter(m=>m.total===ids.length&&same(ids,m.ids));
    return full.length===1?full[0].name:'';
  }
  // Field shortcuts share the same read/recall rules as the roster. Update
  // existing buttons in place so a tick cannot swallow a press.
  function field(bar:HTMLElement,preferred:number|undefined) {
    const selected=book.members(selection()).ids;
    const slots=names.map((_,i)=>book.read(i));
    const matching=slots.filter(m=>m.total===selected.length&&same(m.ids,selected));
    let any=false;
    bar.querySelectorAll<HTMLButtonElement>('[data-match^="slot:"]').forEach((btn,i)=>{
      const m=slots[i];
      if(btn.hidden!==!m.total)btn.hidden=!m.total;
      if(!m.total)return;
      any=true;
      const text=btn.querySelector('span')!;
      if(text.textContent!==m.name)text.textContent=m.name;
      const active=!!selected.length&&same(m.ids,selected)&&(i===preferred||matching.length===1&&matching[0]===m);
      if(btn.getAttribute('aria-pressed')!==String(active))btn.setAttribute('aria-pressed',String(active));
      const label='Squad '+(i+1)+' · '+m.name+' · '+detail(m);
      if(btn.title!==label){btn.title=label;btn.setAttribute('aria-label',label)}
      btn.classList.toggle('ms-unavailable',!m.ids.length);
    });
    return any;
  }
  return {sheet:()=>markup, label, refresh, hotkey, field, recall, hasSaved:book.hasSaved, hasUndo:()=>!!book.undoName()};
}
