// The survey is a snapshot. It uses the same explored land and current line of sight as the main map.
import { app, img, isFine } from './app';
import { TS, isVisible } from './render';
import { SHIPS } from './sim/navy';
import { T, U } from './sim/data';
import type { State } from './sim/sim';
import { discoveredSites, siteReward } from './sim/sites';
import { generals, generalName, unavailable } from './sim/generals';
import './atlas.css';
import { escapeText } from './court';

const colors = ['#9d994d', '#dbc161', '#546535', '#9e825e', '#438694', '#86b7ae'];
export function atlasHtml(s: State) {
  const paths = colors.map(() => [] as string[]);
  const details: string[] = [], markers: string[] = [], links: string[] = [];
  const known = (x: number, y: number) => s.explored[y * s.w + x] === 1;
  let count = 0, left = s.w, top = s.h, right = 0, bottom = 0;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    if (!known(x, y)) continue;
    count++;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    const t = s.terrain[y * s.w + x];
    paths[t].push(`M${x} ${y}h1v1h-1Z`);
    if (t === T.FOREST) details.push(`M${x + .5} ${y + .08}l.4 .79h-.8Z`);
    if (t === T.HILL) details.push(`M${x} ${y + .8}l.5 -.7 .5 .7 -.5 -.35Z`);
  }
  const link = (x: number, y: number, label: string) =>
    links.push(`<button data-s="locate:${x},${y}">${escapeText(label)} <span aria-hidden="true">›</span></button>`);
  const you = '#7dcaff', rival = '#ff805e';
  const leader = generals(s)[0];
  const canSend = !unavailable(s, 0);
  if (canSend) {
    link(Math.floor(leader.x), Math.floor(leader.y), generalName(s, 0) + ' · General');
  }
  for (const b of s.buildings) {
    if (!known(b.x, b.y)) continue;
    const fill = b.owner === 0 ? you : rival;
    if (b.type==='harbor')link(b.x,b.y,b.owner?'Rival harbor':'Your harbor');
    if (b.type !== 'keep') {
      markers.push(`<rect x="${b.x + .13}" y="${b.y + .13}" width=".74" height=".74" fill="${fill}"/>`);
      continue;
    }
    link(b.x, b.y, b.owner === 0 ? 'Your keep' : s.kingdoms[b.owner].name);
    markers.push(`<path transform="translate(${b.x + .5} ${b.y + .5})" fill="${fill}" d="M-1,-1h.4v.5h.4V-1h.4v.5h.4V-1H1V1H.25V.4h-.5V1H-1Z"/>`);
  }
  for (const c of s.companies) {
    const x = Math.floor(c.x), y = Math.floor(c.y);
    if (c.owner !== 0 && !isVisible(s, x, y)) continue;
    link(x, y, (c.owner === 0 ? 'Your ' : c.owner < 0 ? 'Outlaw ' : 'Rival ') + U[c.type].name + ' · ' + Math.ceil(100 * c.hp / c.maxHp) + '%' + (c.stolen ? ' · Stolen supplies' : ''));
    markers.push(`<circle cx="${c.x}" cy="${c.y}" r=".47" fill="${c.owner === 0 ? you : rival}"/>`);
  }
  for(const v of s.ships??[]){
    const x=Math.floor(v.x),y=Math.floor(v.y);
    if(v.owner&&!isVisible(s,x,y))continue;
    link(x,y,(v.owner?'Rival ':'Your ')+SHIPS[v.type].name.toLowerCase()+' · '+Math.ceil(100*v.hp/v.maxHp)+'%');
    markers.push(`<path transform="translate(${v.x} ${v.y})" fill="${v.owner?rival:you}" d="M-.68 0H.68L.38 .41H-.38ZM-.41-.12H.22L-.41-.78Z"/>`);
  }
  for (const p of [...(s.proj ?? []), ...(s.camps ?? [])]) {
    if (!known(p.x, p.y) || ('owner' in p && p.kind === 'manuscript' && p.owner >= 0)) continue;
    link(p.x, p.y, 'name' in p ? p.name : p.kind === 'camp' ? 'Outlaw camp' + (p.stolen && isVisible(s, p.x, p.y) ? ' · Stolen supplies' : '') : 'Ruins');
    markers.push(`<path fill="#ffdb63" d="M${p.x + .5} ${p.y - .2}l.6 .7 -.6 .7 -.6 -.7Z"/>`);
  }
  // Fit the known land in a square, with a margin to make edge markers easy to see.
  const side = Math.min(s.w, Math.max(right - left, bottom - top, 9) + 3);
  const origin = (a: number, b: number) => Math.max(0, Math.min(s.w - side, Math.floor((a + b + 1 - side) / 2)));
  const near = `${origin(left, right)} ${origin(top, bottom)} ${side} ${side}`;
  // Number only the known locations, nearest to our keep first. Never expose hidden IDs or totals.
  const home = s.kingdoms[0];
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - home.hx, p.y - home.hy);
  const sites = discoveredSites(s).sort((a, b) => distance(a) - distance(b));
  if (canSend) markers.push(`<path transform="translate(${leader.x} ${leader.y})" fill="${you}"
    d="M-.72 .52l-.14-1 .51 .38L0-.79l.35 .69.51-.38-.14 1Z"/>`);
  const rewards = sites.map((v, i) => {
    const number = i + 1;
    markers.push(`<g transform="translate(${v.x + .5} ${v.y + .5}) scale(${Math.max(.5, side * .026)})">
      <circle r="1" fill="#ffdb7a"/><text y=".38" text-anchor="middle" stroke="none" fill="#25140b" font-family="system-ui" font-weight="800" font-size="1.12">${number}</text></g>`);
    return `<div class="expedition"><button class="discovery" data-s="locate:${v.x},${v.y}">
      <span class="site-number">${number}</span>
      <span><b>${escapeText(v.name)}</b><small>${escapeText(siteReward(v, s))}</small></span>
      <span aria-hidden="true">›</span></button>
      ${canSend && v.friend !== 0 ? `<button class="dispatch" data-s="dispatch:${v.id}"
        aria-label="Send general to ${escapeText(v.name)}">Send general</button>` : ''}</div>`;
  });
  const { x, y, z } = app.cam, map = document.getElementById('c')!;
  return `<div class="atlas">
    <div class="row"><h1 class="grow">The valley</h1><button class="btn" data-s="atlas-close">Close</button></div>
    <div class="atlas-tools"><span>${Math.round(100 * count / (s.w * s.h))}% explored · Paused</span>
      ${side < s.w ? '<button id="atlas-zoom" data-s="atlas-zoom">Full valley</button>' : ''}</div>
    <div class="atlas-layout">
    <svg id="survey" role="img" aria-label="Explored valley with current view outlined" style="background-image:radial-gradient(#ffdf9588,#88582677),url(${img('ui_parchment')})" viewBox="${near}" data-near="${near}">
      <defs><pattern id="mesh" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4V0H4" stroke="#654427" stroke-opacity=".25" stroke-width=".09" fill="none"/></pattern></defs>
      <g shape-rendering="crispEdges">${paths.map((d, i) => d.length ? `<path fill="${colors[i]}" d="${d.join('')}"/>` : '').join('')}</g>
      <path d="${details.join('')}" fill="#322413" opacity=".65"/>
      <rect width="${s.w}" height="${s.h}" fill="url(#mesh)"/>
      <rect x="${x/TS}" y="${y/TS}" width="${map.clientWidth/(TS*z)}" height="${map.clientHeight/(TS*z)}" stroke="#fff6d0" fill="#fff2" stroke-width=".16"/>
      <g stroke="#25140b" stroke-width=".15">${markers.join('')}</g>
    </svg>
    <div class="atlas-info">
      <p>Tap the map or a name to move your view.${isFine() ? ' Press G to return.' : ''}</p>
      <div class="legend"><span>● Yours</span><span>● Others</span><span>□ View</span><span>◆ Sites</span></div>
      <div class="atlas-index" role="group" aria-label="Map destinations">
        ${sites.length ? `<input type="radio" id="atlas-rewards" name="atlas-group" checked>
          <label for="atlas-rewards">Discoveries · ${sites.length}</label>
          <input type="radio" id="atlas-places" name="atlas-group">
          <label for="atlas-places">Other places</label>
          <div class="destinations atlas-rewards">
            <small>${canSend ? 'Claim rewards or negotiate a trade.' : 'General recovering. Send a company.'}</small>
            ${rewards.join('')}
          </div>` : '<small>Explore the fog to find rewards.</small>'}
        <div class="destinations atlas-places">${links.join('')}</div>
      </div>
    </div></div>
  </div>`;
}
