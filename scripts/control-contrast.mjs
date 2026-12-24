import assert from 'node:assert/strict';
// Compare text against solid backgrounds and each stop of opaque linear gradients.
export async function checkContrast(page,pairs){
  const ratios=await page.evaluate(items=>{
    const style=q=>getComputedStyle(document.querySelector(q));
    const luminance=rgb=>rgb.match(/[0-9]+/g).slice(0,3).reduce((acc,n,i)=>{
      const v=n/255;
      return acc+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
    const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    return items.map(([q,b=q])=>{
      const bg=style(b), text=luminance(style(q).color);
      const stops=bg.backgroundImage.match(/rgb\([^)]+\)/g)??[bg.backgroundColor];
      if(stops.some(c=>!c.startsWith('rgb(')))throw Error('Non-opaque background on '+b);
      return [q,Math.min(...stops.map(c=>contrast(text,luminance(c))))];
    });
  },pairs);
  console.log('Control contrast',ratios);
  assert(ratios.every(([,v])=>v>=4.5));
}
