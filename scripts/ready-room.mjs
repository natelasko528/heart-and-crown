// Consent must be sent after the last player joins. Older revisions expire.
export async function readyRoom(pages){
  await Promise.all(pages.slice(1).map(async p=>{
    await p.waitForFunction(n=>document.querySelectorAll('#room-list li').length===n,{},pages.length);
    const ready=await p.waitForSelector('[data-room=ready]:enabled',{visible:true});
    await ready.evaluate(b=>b.scrollIntoView({block:'center',behavior:'instant'}));
    if(await ready.evaluate(b=>b.getAttribute('aria-pressed')!=='true')){
      if(p.viewport()?.hasTouch)await ready.tap();
      else await ready.click();
    }
  }));
  await pages[0].waitForSelector('[data-room=start]:enabled',{visible:true});
}
