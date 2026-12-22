// Master Gunners has no painting of its own. Compose its medallion from the fortification emblem
// (keep and towers), the forge sparks as muzzle fire, and a stack of iron shot.
import sharp from 'sharp';
const dir='public/assets/img/', S=176;
const cut=(file,left,top,size,out,feather=.18)=>{
  const mask=Buffer.from(`<svg width="${out}" height="${out}"><defs><radialGradient id="g"><stop offset="${1-feather}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="${out/2}" cy="${out/2}" r="${out/2}" fill="url(#g)"/></svg>`);
  return sharp(dir+file).extract({left,top,width:size,height:size}).resize(out,out).ensureAlpha().composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
};
const flash=await cut('tech_iron_working.webp',14,58,64,76,.6);
// Two cast-iron shot in the foreground, lit from the upper left like the emblems.
const shot=r=>Buffer.from(`<svg width="${2*r+6}" height="${2*r+6}"><defs><radialGradient id="i" cx=".34" cy=".3" r=".78"><stop offset="0" stop-color="#c9c6c0"/><stop offset=".16" stop-color="#77767a"/><stop offset=".55" stop-color="#2f3035"/><stop offset="1" stop-color="#0d0e12"/></radialGradient></defs><ellipse cx="${r+4}" cy="${r+5}" rx="${r}" ry="${r}" fill="#000" opacity=".45"/><circle cx="${r+2}" cy="${r+2}" r="${r}" fill="url(#i)" stroke="#8d6a2f" stroke-width=".8"/></svg>`);
const dusk=Buffer.from(`<svg width="${S}" height="${S}"><circle cx="88" cy="88" r="68" fill="#0a0e16" opacity=".22"/></svg>`);
await sharp(dir+'tech_fortification.webp').composite([
  {input:dusk},
  {input:flash,left:14,top:72,blend:'screen'},
  {input:flash,left:92,top:30,blend:'screen'},
  {input:shot(17),left:74,top:118},
  {input:shot(17),left:104,top:118},
  {input:shot(17),left:89,top:95},
]).webp({quality:90}).toFile(dir+'tech_gunnery.webp');
