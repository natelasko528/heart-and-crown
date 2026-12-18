import assert from 'node:assert/strict';
import { matchSquads, squadBook, squadShortcut } from '../src/online-squads';

const company=(id:number,owner=1,hp=40)=>({id,owner,hp});
const a=company(10), b=company(20), c=company(30), enemy=company(40,0), fallen=company(50,1,0);
const key=(code:string, props:Partial<KeyboardEvent>={})=>({code,...props} as KeyboardEvent);

// Membership is a copy of own ready IDs. Neither the private room nor another
// local match gets squad names, company IDs or other data from this book.
{
  const field={companies:[a,b,c,enemy,fallen], ships:[], kingdoms:[{banners:{groups:[[20],[],[]]}}]};
  const original=JSON.stringify(field);
  const book=squadBook(field,1);
  assert.equal(book.hasSaved(),false);
  assert.equal(book.edit(0,'save',[]),'Select companies first.');
  assert.match(book.recall(2,false).message,/Empty/);
  const selection=[b.id,a.id,a.id,enemy.id,fallen.id,999,-1,NaN];
  book.edit(0,'save',selection);
  assert.equal(book.hasSaved(),true);
  book.edit(1,'save',new Set([b.id,c.id]));
  book.edit(2,'save',[c.id]);
  selection.length=0;
  book.recall(0,false).ids.pop();
  assert.deepEqual([0,1,2].map(i=>book.read(i).ids),[[20,10],[20,30],[30]]);
  book.rename(0,'  Iron    Guard  ');
  assert.equal(book.read(0).name,'Iron Guard');
  book.rename(1,' ');
  assert.equal(book.read(1).name,'Stag');
  book.rename(2,'A very long unbroken name');
  assert.equal(book.read(2).name.length,16);
  assert.equal(JSON.stringify(field),original);
  const fresh=squadBook(field,1);
  assert.equal(fresh.hasSaved(),false);
  assert.equal(fresh.read(0).name,'Wolf');
}

// A squad divided between the field, a barge and regrouping keeps its IDs.
// Readiness is checked again on every recall, including after returning ashore.
{
  const d=company(60), e=company(70);
  const field={companies:[a,b,c,d,e], ships:[{owner:1,hp:40,passenger:company(21),pickup:31}]};
  const book=squadBook(field,1);
  book.edit(0,'save',[10,20,30,60,70]);
  const routed={...c,route:0};
  field.companies=[e,routed,company(60,0),a,company(80)];
  field.ships[0].passenger=b;
  field.ships[0].pickup=e.id;
  assert.deepEqual(book.read(0),{name:'Wolf',total:5,ids:[10],aboard:1,busy:2,lost:1});
  assert.match(book.recall(0,true).message,/1 selected · 1 aboard · 2 busy · 1 lost/);
  field.ships[0].hp=0;
  assert.equal(book.read(0).lost,2);
  field.ships[0].hp=40;
  field.ships[0].owner=0;
  assert.equal(book.read(0).lost,2);
  const assigned={...c,proj:1};
  field.companies=[assigned];
  assert.equal(book.read(0).busy,1);
  field.companies=[c,a,b,e,company(80)];
  assert.deepEqual(book.read(0).ids,[10,20,30,70]);
  assert.equal(book.read(0).lost,1);
  field.companies=[];
  assert.deepEqual(book.recall(0,false).ids,[]);
  assert.equal(book.read(0).total,5);
  assert.equal(book.hasSaved(),true);
}

// Confirmation always refers to the slot and companies that were previewed.
// No implicit replacement on a second Save, an empty group, or a casualty.
{
  const field={companies:[a,b,c,enemy]};
  const book=squadBook(field,1);
  book.edit(0,'save',[10]);
  book.edit(0,'save',[20]);
  assert.deepEqual(book.confirmation(),{i:0,count:1});
  book.edit(0,'save',[20]);
  assert.deepEqual(book.read(0).ids,[10]);
  assert.match(book.edit(0,'confirm',[30]),/changed/);
  assert.deepEqual(book.read(0).ids,[10]);
  book.edit(0,'save',[20,30]);
  field.companies=[a,c];
  assert.match(book.edit(0,'confirm',[20,30]),/changed/);
  book.edit(0,'save',[30]);
  book.edit(0,'confirm',[30]);
  assert.deepEqual(book.read(0).ids,[30]);
  book.revert();
  assert.deepEqual(book.read(0).ids,[10]);
  book.edit(0,'clear',[]);
  book.cancel();
  book.edit(0,'confirm',[]);
  assert.deepEqual(book.read(0).ids,[10]);
  book.edit(0,'clear',[]);
  book.edit(0,'confirm',[]);
  assert.equal(book.hasSaved(),false);
  book.revert();
  assert.deepEqual(book.read(0).ids,[10]);
  assert.equal(book.undoName(),undefined);
  book.edit(0,'key',[30],100);
  book.edit(0,'key',[30],3300);
  assert.deepEqual(book.read(0).ids,[10]);
  book.edit(0,'key',[20,40],3400);
  assert.deepEqual(book.read(0).ids,[10]);
  book.edit(0,'key',[30],3500);
  book.edit(0,'key',[30],3800);
  assert.deepEqual(book.read(0).ids,[30]);
  assert.equal(book.recall(0,false,4000).focus,false);
  assert.equal(book.recall(0,false,4300).focus,true);
  assert.equal(book.recall(0,false,5000).focus,false);
  assert.equal(book.recall(0,true,5100).focus,true);
}

{
  const field={companies:[a,b]};
  const calls:number[][]=[], notes:string[]=[];
  const kit=matchSquads(field,1,()=>[20],ids=>calls.push(ids),text=>notes.push(text));
  assert.equal(kit.hasUndo(),false);
  for (const modifier of ['altKey','metaKey','isComposing','repeat','defaultPrevented'])
    assert.equal(kit.hotkey(key('Digit1',{[modifier]:true})),false);
  assert.equal(kit.hotkey(key('Digit1',{shiftKey:true,ctrlKey:true})),false);
  assert.equal(kit.hotkey(key('Digit1',{target:{isContentEditable:true} as HTMLElement})),false);
  assert.equal(kit.hotkey(key('Digit1',{target:{closest:()=>true} as unknown as HTMLElement})),false);
  assert.equal(squadShortcut(key('Digit4')),undefined);
  assert.deepEqual(squadShortcut(key('Digit3',{shiftKey:true,key:'#'})),{i:2,save:true});
  assert.equal(kit.hotkey(key('Digit1',{ctrlKey:true})),true);
  assert.equal(kit.hasUndo(),true);
  assert.equal(kit.hotkey(key('Digit1')),true);
  assert.deepEqual(calls,[[20]]);
  assert.equal(kit.label([20]),'Wolf');
  assert.equal(kit.label([10]),'');
  kit.hotkey(key('Digit2',{shiftKey:true}));
  assert.equal(kit.label([20]),'');
  assert.equal(kit.label([20],1),'Stag');
  const mount=(s:typeof field,seat:number)=>matchSquads(s,seat,()=>[],ids=>calls.push(ids),()=>{});
  const rebuilt=mount(field,1);
  assert.equal(rebuilt.label([20],1),'Stag');
  assert(rebuilt.hasUndo());
  assert(!mount(field,0).hasSaved());
  assert(!mount({companies:[a,b]},1).hasSaved());
  rebuilt.hotkey(key('Digit2'));
  assert.deepEqual(calls.pop(),[20]);
  field.companies=[a];
  assert.equal(kit.label([20],1),'');
  kit.hotkey(key('Digit1'));
  assert.deepEqual(calls,[[20]]);
  assert.match(notes[notes.length-1],/1 lost/);
}
console.log('Private squads passed selection, boarding, losses, recovery, confirmation, undo and shortcut checks.');
