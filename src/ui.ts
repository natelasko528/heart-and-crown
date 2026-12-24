import { rescuePoint } from './sim/marshal';
import { defendSite, wardens, dispatchWatch, nearestWatch } from './sim/pursuit';
import { packing, supplyText } from './sim/stolen';
import { NewsFeed, NEWS_GROUPS, type NewsItem } from './news';
import { boxTools, eligibleSelection, nearbyTools, rosterTools, selectionTools, soloArmy } from './solo-selection';
import { isBoxActive, selectables, type ArmySet } from './box-touch';
import { queueSite, staffed } from './sim/steward';
import { musterReport, stewardAction, stewardSheet } from './steward';
import { helmSheet, riverCommand } from './river-orders';
import { embassyCard } from './embassy';
import { buildSections, shelfOrder, sectionBands } from './pocket-build';
import { visibleLeader } from './rival';
import { issueGeneralAttack } from './sim/target-general';
import { bannerNames, bannerSheet } from './banners';
import { marchBoard } from './march-board';
import { shapes, standards, bannerMembers, setBannerShape, selectedBanner, type Shape } from './sim/banners';
import { openGeneral } from './hero';
import { canLeadArmy, leadArmy } from './sim/army-orders';
import { firstPerson, generalMap } from './hero-view';
import { generals, generalName, commandOrder, inspiredBy, rallyGeneral, unavailable } from './sim/generals';
import { interceptionTime, fieldLabel, issueFieldOrder, type FieldOrder } from './sim/general-orders';
import { officerBonus } from './sim/officers';
import { view as fieldView } from './world/view';
import { villageCart } from './sim/field-duty';
import { giveDuty, fieldDuty, towerDuty, readinessLabel } from './field-duty';
import { tradeChoices } from './trade';
import { rewardDelivery, chronicle, trainingSeconds, foundingBenefit, foundingSite, siteWorkers, foundingLabel, taxTerms } from './sim/sim';
import './worksites.css';
import { practicalStudy, PRACTICE_BONUS } from './sim/studies';
import { surveyPanel, measureTradePanels, clearShip, selectedShip, shipAt, fleetSheet, harborPanel, shipBar, vesselRow } from './fleet';
import { SHIPS, claimSurvey, tradeRoute, exploreRiver, queueShip, orderShip, isWater, embark, landTroops, landingWhy } from './sim/navy';
import { marchFactor, landSpeed } from './sim/terrain';
import { snowCover, snowTerrain } from './sim/snow';
import './orders.css';
import { glyph, skyReadout, syncHud, syncSheetControls, turnBuildingPage } from './mobile';
import { project, anchor, pan, active, view, density } from './world/view';
import { keyboardButton, replaceContents, pressed, directClick, trackPresses, trackSettledTap } from './focus';
// HUD and bottom sheets. Everything you act with sits in the lower part of the screen.
import { app, img, Tab, isFine, inputText, inputHtml } from './app';
import { B, BType, BUILD_ORDER, U, UNIT_ORDER, SEL_HINT_MS, UType, TECH, RES, ResKey, Cost, ERA_NAMES, CATHEDRAL_STAGES, PERSONALITY_BLURB, ADVANCE_NEEDS, STYLES, EDICTS, FORMATION, STANCE_DESC, OUTLAW, faceOf, rulerOf, HOUSE_SIG, DECREES } from './sim/data';
import { Company, Camp, Building, hostile, orderGroup, formationSlots, findPath, canReach, spawnTutorialBandit, spawnTutorialGuard } from './sim/sim';
import { researchRate, warSlowed, WAR_DRAG, weigh, keepTogether, queueStudy, RQ_MAX, buyArms, armsWhy, armsTier, armsCost } from './sim/sim'; // combat: battle odds, group pace, study queue, armoury
import { COMBAT, ARMS, ARMS_ORDER, COUNTER, ABIL, VOLLEY, CHARGE, T } from './sim/data';
import { battleState, battleEvents, useAbility, abilityWhy, onHillRanged, terrainOf, walled, bestVolleySpot, assaultOdds, autoSkills } from './sim/sim'; // tactics
import { isVisible, orderMark as markAt, ping } from './render';
import { haptic } from './platform';
import { switchMark, volumeRow } from './settings';
import { currentBattles } from './render';
import { reportFights } from './battle-report';
import { EventDef, State, Kingdom, getB, unlockedB, unlockedU, costOfB, costOfU, canAfford, canPlace, placeBuilding, demolish, fundCathedral, availableTechs, setResearch, trainCompany, armyInfo, armyRoster, loyaltyDrags, loyaltyFalling, companiesOf, orderCompany, declareWar, proposePeace, proposePact, EVENTS, resolveEvent, victoryInfo, prestige, strength, fmtTime, countOf, toast, isDone, has, techCost, setEdict, AMB, ambReward } from './sim/sim';
import { buildingSprite, centerOn, placeTiles, bestSite, clampCam, TS } from './render';
import { sfx } from './audio';
import { sagaInvite } from './saga';
import { tipHtml, dismissTip } from './tips';
import { rewardNews, rewardBanner, resetRewards } from './rewards';
import { missionRefresh, missionGo, goWhere, resetMissionUI, togglePeek, nowLine, goalSheetHtml, placeAim, clearPlaceAim } from './missionui';
// the late-game economy: upgrades, the market exchange, feasts, the cathedral's stages, The Flowering's works
import { sellSurplus, buildCivic, civicWhy, civicCost, ruinsInfo, ruinsWhy, rebuildRuins, storeCap, demolitionStorage, SELL_STEPS, tributaryRate, rushPrice, rushBuilding } from './sim/sim';
import { CIVIC, paceName, NOTICE_GAP, SUPPLY } from './sim/data';
import { looting } from './sim/raiding';
import { vassalGold } from './sim/fealty';
import { houseOf, unitName, musterWhy, callMuster, bowsWhy, hireBows, masonKeep, UpOpt, upgradeAll, upgradeAllInfo, levyWhy, callLevy, swordsWhy, swordsType, hireSellswords } from './sim/sim';
import { LEVY, SELLSWORDS, LABOUR, LOYALTY } from './sim/data';
import { gateReserve, siegeHireWhy, hireSiege, hireOver, goldIdle, endowFloor, CATH_RULES, siteTask, computeRates, tradeLot, foodReserve, sinkKeep, demandCardUp, ruinShare, ruinPrice, woodless } from './sim/sim'; // idle gold, the cathedral's gates
import { ENDOW, PICK } from './sim/data';
import { upgradeEffect, upgradeInfo, startUpgrade, tradeQuote, trade, canFeast, holdFeast, cathedralGate, cathedralStatus, cathedralEta, stageBill, stageSecs, pendingWork, chooseWork, workCost, cottageLoyDelta, sickCottages, tierDef } from './sim/sim';
import { TIERS, TRADE_RES, FEAST, WORKS, CATH_STAGE_NAMES } from './sim/data';
import { baseOutput, baseYield } from './sim/missions';
import { arrearsLevel, dryIn, feastCost, recentFeasts, flowering, flowerFrac, workWhy } from './sim/sim';
import { ARREARS, FAVOUR_MAX } from './sim/data';
import { pickCard, choosePick, type PickCard } from './sim/picks';
import { boonList } from './sim/realm';
import * as M from './sim/missions';
import { leagueForecast } from './sim/diplo';
import * as D from './sim/diplo'; // diplomacy: moods, intents, leagues
import { peaceVerdict, peacePrice, buyPeace, pactTerms, leaguePrice, buyOut, giftPrice, sendGift, stallPrice, stallWhy, stallProject, stallTarget, racing, projectOf, bribePrice, bribeWhy, bribeGarrison } from './sim/sim';

const $ = (id: string) => document.getElementById(id)!;
const last: Record<string, string> = {};
function set(id: string, html: string) {
  if (last[id] === html || pressed($(id))) return false;
  last[id] = html;
  // Do not carry focus from a request straight into its destructive confirmation.
  const requesting = id==='sheet' && document.activeElement?.id==='demolish' && !$('keepit');
  replaceContents($(id), inputHtml(html));
  if(requesting) $('keepit')?.focus({preventScroll:true});
  return true;
}
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const num = (v: number) => v >= 10000 ? (v / 1000).toFixed(0) + 'k' : Math.floor(v).toString();
const rate = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v * 60).toFixed(0);
const ICON: Record<string, string> = { food: 'ico_food', timber: 'ico_timber', stone: 'ico_stone', iron: 'ico_iron', gold: 'ico_gold', pop: 'ico_pop', loyalty: 'ico_loyalty', learning: 'ico_learning' };
const NAME: Record<string, string> = { food: 'Food', timber: 'Timber', stone: 'Stone', iron: 'Iron', gold: 'Gold', pop: 'People', loyalty: 'Loyalty', learning: 'Learning' };
/** A decision card's button: its price (what you are short of, if anything) and, when it cannot be taken, why. */
function evChoice(s: State, k: Kingdom, c: EventDef['choices'][number], i: number, data: any): string {
  const cost = c.costFn ? c.costFn(data) : c.cost; const short = cost ? RES.filter(r => (cost[r] ?? 0) > k.res[r]).map(r => `${Math.ceil(cost[r]! - k.res[r])} ${r}`) : [];
  const why = c.why ? c.why(s, k, data) : ''; const off = !!why || short.length > 0;
  return `<button class="btn" data-a="ev:${i}" ${off ? 'disabled' : ''}>${esc(c.label)}${cost && RES.some(r => cost[r]) ? costHtml(k, cost) : ''}<small>${esc(why || (short.length ? `You are short of ${short.join(' and ')}.` : c.hint))}</small></button>`;
}
function costHtml(k: Kingdom, c: Cost) { const p = RES.filter(r => c[r]).map(r => `<span class="${k.res[r] < c[r]! ? 'no' : ''}"><img src="${img(ICON[r])}" alt="${r}">${c[r]}</span>`).join(''); return `<div class="cost">${p || '<span>Free</span>'}</div>`; }
// Keep the phone choices still until a speed is picked. The phone's
// outside-tap and Back handlers dismiss the strip without changing speed.
/** "Not enough resources" says what is short: "Need 40 more iron and 20 more gold". */
const needText = (k: Kingdom, c: Cost | null | undefined, why: string) => { if (!c || !/^Not enough resources/.test(why)) return why; const m = RES.filter(r => k.res[r] < (c[r] ?? 0) - 1e-6).map(r => `${Math.ceil((c[r] ?? 0) - k.res[r])} more ${r}`); return m.length ? 'Need ' + m.join(' and ') + '.' : why; };
// Forecast at current net production. A missing supply or a storage limit
// needs an action from the player, so it cannot have a countdown.
function buildForecast(s:State,k:Kingdom,c:Cost) {
  let delay=0;
  for(const r of RES){
    const price=c[r]??0, short=price-k.res[r];
    if(short<=1e-6)continue;
    if(r==='food'&&price>k.rates.foodCap)return 'Build a granary to store more food';
    if(r!=='food'&&r!=='gold'&&price>storeCap(s,k))return 'Increase storage for '+r;
    const income=k.rates.net[r];
    if(income<=0)return 'No net '+r+' income';
    delay=Math.max(delay,short/income);
  }
  return delay>0?'About '+fmtTime(Math.ceil(delay))+' at current income':'';
}
export function say(text: string, kind = 'info', x?: number, y?: number) { const s = app.s; if (s && !s.multiplayer && !s.headless) { toast(s, 0, inputText(text), kind, x, y); if (kind !== 'bad') answers.add(s.toastN); } }
const answers = new Set<number>(); // toast numbers that answer a tap: always shown at once, above the news
const rulerIdx = (k: Kingdom) => Math.max(1, faceOf(k));

// ---- UI-only state that must outlive the sheet being rebuilt several times a second ----
let armed: { key: string; at: number; until: number } | null = null; // a pending "tap again to confirm"
const isArmed = (key: string) => !!armed && armed.key === key && performance.now() < armed.until;
const arm = (key: string) => { armed = { key, at: performance.now(), until: performance.now() + 6000 }; };
// a confirmation only counts after a short pause, so a double tap can never both arm and confirm
const confirmed = (key: string) => isArmed(key) && performance.now() - armed!.at > 450;
let preselected = -Infinity; // when a plot was chosen for the player: a double tap on a card must not build there
let pausedConstruction: {id:number; at:number; toast:number} | undefined;
let newBuilding: { id:number; ready:number } | undefined;
const settling = (id:number) => newBuilding?.id === id && performance.now() < newBuilding.ready;
let mapTapAt = -Infinity, mapTapX = 0, mapTapY = 0; // when and where a finger last tapped the map
/** Called for every real tap on the map (not for pans): the click that belongs to the same touch must not press a button that appears under it. */
export function noteMapTap(x: number, y: number) { mapTapAt = performance.now(); mapTapX = x; mapTapY = y; }
let placeInfo = false, builtHere = 0, lastSpeed = 1, sheetKind = '', placeKey = '', layoutKey = '', sheetTouch = false, sheetScrollAt = -Infinity;
export function resumeSpeed() { return lastSpeed; }
const rowX: Record<string, number> = {}; // scroll position of each card row
// the part of the screen where the map can be seen and touched (canvas pixels)
export const isWide = () => document.documentElement.classList.contains('wide'); // 900 px and wider: sheets are a side panel on the right (index.html)
export function freeWindow() { const a = $('app').getBoundingClientRect(), tut = $('tut'); let top = $('top').getBoundingClientRect().bottom;
  if (isWide()) { const col = $('bottom').getBoundingClientRect().left - a.left, open = $('sheet').childElementCount > 0 || $('cmd').childElementCount > 0 || $('event').style.display !== 'none'; return { top: top - a.top + 6, bottom: a.height - 6, w: open ? col : a.width }; } // the map beside the panel
  // In short landscape the mission and clock flank an open strip of map.
  // Frame the suggested plot in the centre gap between those controls.
  if (app.place && a.height < 360 && a.width > a.height) top = $('chips').getBoundingClientRect().bottom;
  if (tut.classList.contains('on')) top = Math.max(top, tut.getBoundingClientRect().bottom); const bot = $('bottom').getBoundingClientRect().top; return { top: top - a.top + 6, bottom: Math.max(top - a.top + 66, bot - a.top - 6), w: a.width }; }
function camTo(wx: number, wy: number) { const f = freeWindow(); anchor(wx / TS, wy / TS, f.w / 2, (f.top + f.bottom) / 2); clampCam(); }
export function centreTile(tx: number, ty: number) { camTo((tx + 0.5) * TS, (ty + 0.5) * TS); }
// Restrict the suggestion to the objective's highlighted tiles. Break ties near home.
function placementSites(s: State, p: NonNullable<typeof app.place>) {
  const sites = placeTiles(s, p.type).list;
  const g = app.goal;
  return g?.type === p.type && g.within < 99
    ? sites.filter(t => Math.hypot(t.x - g.near[0], t.y - g.near[1]) < g.within)
    : sites;
}
type WorkSite = ReturnType<typeof placementSites>[number];
function suggestSite(s: State, mode: string) {
  const p = app.place;
  if (!p) return;
  const sites = placementSites(s,p);
  const best = bestSite(s,mode==='study' ? sites.filter(t=>t.gain)
    : mode==='local'||mode==='frontier' ? sites.filter(t=>foundingSite(s,p.type,t.x,t.y)===mode) : sites);
  if (!best) return;
  p.x = best.x; p.y = best.y;
  placeInfo = false;
  const home=s.kingdoms[0];
  if (isWide() && Math.hypot(p.x-home.hx,p.y-home.hy)<=3) {
    // Include the keep and neighbouring plots when comparing opening sites.
    camTo((home.hx+p.x+1)*TS/2,(home.hy+p.y+1)*TS/2);
    keepTileVisible(p.x,p.y);
  } else centreTile(p.x, p.y);
}
// bring the glowing tiles of the building being placed into the visible map area
function focusPlace(s: State) {
  const p = app.place; if (!p) return; const pc0 = placeTiles(s, p.type); if (!pc0.list.length) return; const k = s.kingdoms[0]; const lit = placementSites(s, p); const pc = lit.length ? { ...pc0, list: lit } : pc0; /* with an objective: frame the tiles that satisfy it */
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, best = pc.list[0], bs = -1e9;
  const aim = placeAim && performance.now() < placeAim.until && p.type === 'cottage' ? placeAim.t : null; // the objective asked to build toward a place: start on the free tile nearest it
  for (const t of pc.list) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); const sc = aim ? -Math.hypot(t.x - aim[0], t.y - aim[1]) : t.v * 1000 - Math.hypot(t.x - k.hx, t.y - k.hy); if (sc > bs) { bs = sc; best = t; } }
  if (aim && p.x < 0) { p.x = best.x; p.y = best.y; clearPlaceAim(); }
  // One thumb: the best plot is already chosen, so building takes one tap. A tap elsewhere moves it.
  if (p.x < 0 && !builtHere) { const pick = bestSite(s, pc.list); if (pick) { p.x = pick.x; p.y = pick.y; preselected = performance.now(); } }
  const f = freeWindow(), fw = f.w - 16, fh = f.bottom - f.top - 16;
  const angle = active() ? view.yaw : 0, c = Math.abs(Math.cos(angle)), si = Math.abs(Math.sin(angle)), dim = density() / app.cam.z;
  const cols = x1 - x0 + 1, rows = y1 - y0 + 1;
  const fit = Math.min(fw / ((cols * c + rows * si) * dim), fh / ((cols * si + rows * c) * dim * (active() ? Math.sin(view.pitch) : 1)));
  // District recommendations use compact markers. Fit the five-row opening
  // around the keep on a short phone without putting either pick under Build.
  const floor = pc.list[0].district && innerWidth < 600 ? .59 : .72;
  const z = Math.max(floor, Math.min(app.cam.z, fit));
  app.cam.z = z;
  if (active()) {
    camTo((x0 + x1 + 1) / 2 * TS, (y0 + y1 + 1) / 2 * TS);
    const target = p.x >= 0 ? p : best;
    keepTileVisible(target.x, target.y);
    return;
  }
  let cx = (x0 + x1 + 1) / 2 * TS, cy = (y0 + y1 + 1) / 2 * TS; const hx = Math.max(0, fw / 2 / z - TS), hy = Math.max(0, fh / 2 / z - TS), bx = (best.x + 0.5) * TS, by = (best.y + 0.5) * TS;
  cx = Math.max(bx - hx, Math.min(bx + hx, cx)); cy = Math.max(by - hy, Math.min(by + hy, cy)); camTo(cx, cy);
}
function keepTileVisible(tx: number, ty: number) {
  keepPositionVisible(tx + 0.5, ty + 0.5);
}
function keepPositionVisible(x: number, y: number, margin = .75, f = freeWindow(), ease = 1) {
  const radius = density() * margin;
  const marginX = Math.min(f.w / 2, radius);
  const marginY = Math.min((f.bottom - f.top) / 2, radius);
  const [sx, sy] = project(x, y);
  const dx = sx - Math.max(marginX, Math.min(f.w - marginX, sx));
  const dy = sy - Math.max(f.top + marginY, Math.min(f.bottom - marginY, sy));
  if (dx || dy) { pan(dx * ease, dy * ease); clampCam(); }
}
// Re-measure after the order panel changes height. Short phones need the
// space below the alerts for both the hull and the first leg of its route.
function riverWindow() {
  const area = freeWindow();
  if (!isWide() && $('app').classList.contains('toastlow')) {
    area.bottom = Math.max(area.top+72,Math.min(area.bottom,$('toasts').getBoundingClientRect().top));
  }
  area.top = Math.min(area.bottom-72, Math.max(area.top,app.hudTop));
  return area;
}
function focusRiver(x:number, y:number) {
  const area = riverWindow();
  anchor(x,y,area.w/2,(area.top+area.bottom)/2);
  clampCam();
  return area;
}
// Follow just this voyage. Manual camera input releases the view immediately.
let follow: {ship:number; x:number; y:number; z:number; framed?:boolean; landed?:boolean} | undefined;
export function followCutter(s: State) {
  if (!follow) return;
  const v = selectedShip(s), c = app.cam;
  if (!v || v.id !== follow.ship || app.tab || app.sail || app.place || s.over ||
      Math.hypot(c.x-follow.x,c.y-follow.y,c.z-follow.z) > .01) { follow = undefined; return; }
  const sailing=v.order.survey!==undefined || v.order.kind==='return';
  if (!app.speed && sailing) {
    if (follow.framed) return;
    // Frame both ends while the player is deciding when to sail. Measure
    // in screen space to account for tilt and rotation in the 3D view.
    const f = riverWindow(), x = v.order.tx + .5, y = v.order.ty + .5;
    const [a,b] = project(v.x,v.y), [u,w] = project(x,y);
    const pad = 36;
    if (Math.min(a,u) < pad || Math.max(a,u) > f.w-pad ||
        Math.min(b,w) < f.top+pad || Math.max(b,w) > f.bottom-pad) {
      const fit = Math.min(1, (f.w-2*pad)/Math.max(1,Math.abs(a-u)),
        (f.bottom-f.top-2*pad)/Math.max(1,Math.abs(b-w)));
      c.z = Math.min(c.z,Math.max(active() ? .55 : .34, c.z*fit));
      focusRiver((x+v.x)/2,(y+v.y)/2);
      follow.z = c.z;
    }
    follow.framed = true;
  } else if (!sailing && !isWide()) {
    // The order panel changes height on the first landing. Its reward row
    // appears on the next UI refresh, after this frame has been drawn.
    if (!follow.landed) { follow.landed=true; app.ui++; return; }
    focusRiver(v.x,v.y);
  } else {
    keepPositionVisible(v.x, v.y, 1.85);
  }
  follow.x = c.x; follow.y = c.y;
  if (!sailing) follow = undefined;
}
// Follow one scout, even if the selected companies fan out. A pan, zoom or
// change of selection releases the camera without changing anyone's orders.
let scoutView: {
  unit: Company; selection: number[]; moved: number; x: number; y: number; z: number;
  area?: ReturnType<typeof freeWindow>;
} | undefined;
function watchScout(unit: Company) {
  selKey = app.sel.join(','); // supersede the delayed framing of a fresh selection
  scoutView = { unit, selection: app.sel, moved: app.flags.moved, ...app.cam };
}
export function followScout(s: State, dt: number) {
  const shot = scoutView;
  if (!shot) return;
  const { unit } = shot, c = app.cam;
  if (app.sel !== shot.selection || app.tab || app.place || app.selB || app.breakdown || app.ship ||
      app.order || app.ask || app.lasso || s.over || unit.order.kind !== 'scout' ||
      unit.route !== undefined || !s.companies.includes(unit) || currentBattles(s).length ||
      app.flags.moved !== shot.moved || Math.hypot(c.x-shot.x, c.y-shot.y, c.z-shot.z) > .001) {
    scoutView = undefined;
    app.ui++;
    return;
  }
  if (!shot.area || cardForced) return;
  // Leave room for the next discovery. Ease only near the edges so small
  // course corrections don't move the whole map.
  keepPositionVisible(unit.x, unit.y, 2.1, shot.area, 1 - Math.exp(-dt * 13));
  shot.x = c.x; shot.y = c.y; shot.z = c.z;
}
function revealSelection(s: State) {
  // The scout camera already follows changes in the size of the order panel.
  if (scoutView || isWide() || !app.sel.length || app.order || app.place || app.tab || app.breakdown || app.selB) return;
  const f = freeWindow(), deck = $('cmd').offsetHeight;
  // Leave distant troops off camera. Move just enough to clear the new controls.
  const nearby = selected(s).filter(c => {
    const [x, y] = scr(c);
    return x > 0 && x < f.w && y >= f.top && y < f.bottom + deck;
  });
  if (!nearby.length) return;
  const low = nearby.reduce((a, b) => scr(a)[1] > scr(b)[1] ? a : b);
  if (scr(low)[1] > f.bottom - density() * .75) keepPositionVisible(low.x, low.y);
}

export function openTab(t: Tab) { generalMap.select(null); clearShip(); const showing = app.tab === t && !app.breakdown && !app.selB && !app.place && !app.order; app.tab = showing ? '' : t; if (app.tab !== t || !showing) for (const key of Object.keys(rowX)) delete rowX[key]; app.place = null; app.selB = 0; app.order = null; app.breakdown = ''; app.ask = null; if (t !== 'army') app.selC = 0; if (t === 'realm') app.flags.realm = true; app.ui++; }
/** Start placing a building (the Show me action of an objective does this): same as picking its card. */
export function startPlace(type: BType) { clearShip(); app.place = { type, x: -1, y: -1 }; placeInfo = false; builtHere = 0; app.order = null; app.selB = 0; app.breakdown = ''; app.goal = null; app.ui++; }
/** After the goal is set: shrink the sheet and bring the lit tiles into the free part of the map. */
export function showPlaceGoal() { const s = app.s; if (!s || !app.place) return; app.ui++; refresh(); focusPlace(s); }
let avoidMission={right:0,bottom:0};
let karAt = 0, karWin = { top: 0, bottom: 0, w: 0 };
/** An arrow at the edge of the map pointing to your keep while it is off screen (tap it to centre); the Keep button glows too. Called every frame, cheap. */
export function keepArrow(s: State, hide: boolean) {
  const el = $('keepar'), home = $('home'), k = s.kingdoms[0], now = performance.now(); if (now - karAt > 250) { karAt = now; karWin = freeWindow();
    const r=$('mis').getBoundingClientRect(),appRect=$('app').getBoundingClientRect();
    avoidMission={right:r.right-appRect.left+38,bottom:r.bottom-appRect.top+34};
  }
  const z = app.cam.z, [sx,sy]=project(k.hx+.5,k.hy+.5), f = karWin, m = 26;
  const off = sx < -TS * z * 0.5 || sx > f.w + TS * z * 0.5 || sy < f.top - TS * z * 0.5 || sy > f.bottom + TS * z * 0.5;
  home.classList.toggle('lost', off && !hide); if (!off || hide || !k.alive || app.place || app.tab==='army' && view.width<600) { if (!el.hidden) el.hidden = true; return; }
  const cx = f.w / 2, cy = (f.top + f.bottom) / 2, dx = sx - cx, dy = sy - cy, hw = f.w / 2 - m - 32, hh = (f.bottom - f.top) / 2 - m - 8, kk = Math.min(hw / Math.max(1, Math.abs(dx)), hh / Math.max(1, Math.abs(dy)));
  let ax = cx + dx * kk, ay = cy + dy * kk; if (isWide() && ax < 410) { const col = Math.max($('mis').getBoundingClientRect().bottom, $('toasts').getBoundingClientRect().bottom) - $('app').getBoundingClientRect().top + 40; if (ay < col) ay = Math.min(f.bottom - m - 28, col); } /* the mission and news column stands at the top left of a wide screen */
  if(!isWide()&&ax<avoidMission.right&&ay<avoidMission.bottom){
    if(avoidMission.right<f.w-110)ax=avoidMission.right;
    else ay=Math.min(f.bottom-30,avoidMission.bottom);
  }
  if (innerWidth < 600) home.style.setProperty('--direction', Math.round(Math.atan2(dy, dx) * 180 / Math.PI + 90) + 'deg');
  // Keep the edge marker out of the dock and camera controls, including the bottom safe area.
  el.hidden = false;
  el.style.left = ax + 'px';
  el.style.top = isWide() ? `clamp(calc(var(--topH) + 92px), ${ay}px, calc(100% - var(--sab) - 104px))` : ay + 'px';
  (el.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
}
// A map selection never pauses the simulation or opens a modal.
export function selectGeneral(s:State,fromTap=false) {
  if(cardForced){say('Finish the court decision first.');return}
  closeSheet();setSel([]);
  app.selE=0;app.boxNext=false;app.hover=null;
  generalMap.select(s);
  if(fromTap)selectionTools.showNearby(s,'general');
  app.ui++;
  refresh();
}
export function fieldTarget(s:State,x:number,y:number,preferred?:FieldOrder['target']) {
  const why=issueFieldOrder(s,0,generalMap.attack?'attack':'move',x,y,preferred);
  if(why){warnTarget(why);sfx.deny()}
  else {
    dismissTargetHint();
    const field=generals(s)[0].field;
    orderMark(x+.5,y+.5,field?.kind==='attack'?'atk':'move');
    generalMap.attack=false;
    sfx.place();
  }
  app.ui++;refresh();
}
function fieldAction(s:State,action:string){
  const h=generals(s)[0];
  if(action==='select'){
    generalMap.attack=false;
    selectionTools.generalTools=!selectionTools.generalTools;
    return;
  }
  selectionTools.generalTools=false;
  if(action==='close'){generalMap.select(null);dismissTargetHint();return}
  if(action==='focus'){focusRiver(h.x,h.y);return}
  if(action==='attack'){generalMap.attack=!generalMap.attack;return}
  generalMap.attack=false;
  if(action==='enter'||action==='manage'){
    openGeneral(s,action==='enter'?'enter':'council');
    return;
  }
  const why=action==='explore'?issueFieldOrder(s,0,'explore',-1,-1):
    action==='hold'?commandOrder(s,0,'hold'):action==='rally'?rallyGeneral(s,0):'';
  if(why){warnTarget(why);sfx.deny();return}
  dismissTargetHint();
  if(action==='rally')sfx.horn();
  if(action==='explore'&&h.field)orderMark(h.field.x+.5,h.field.y+.5,'move');
}
const pocketTabs = `<button type="button" class="pocket-tabs" data-a="pocket-tabs" aria-controls="nav" aria-expanded="false">${glyph('tabs')}Tabs</button>`;
function fieldBar(s:State){
  const h=generals(s)[0],a=officerBonus(s,0);
  const strength=s.companies.filter(c=>inspiredBy(h,c,a.radius)).length;
  const wait=Math.max(0,Math.ceil(h.readyAt-s.time-.00001)),buff=Math.max(0,Math.ceil(h.rallyUntil-s.time-.00001));
  const name=esc(generalName(s,0)),intent=generalMap.attack;
  const target=h.field?.target;
  const rival=target?.type==='general'&&visibleLeader(s,0,target.id);
  const camp=target?.type==='camp' && knownCamp(s,target.id);
  const line=selectionTools.status()||(intent?'Tap a foe, camp or land':rival?
    'Attacking '+esc(generalName(s,rival.owner))+' · '+Math.ceil(rival.hp)+' HP':camp?'Bandit camp · '+Math.ceil(camp.hp)+' / '+camp.maxHp+' HP':
    h.field||h.order!=='hold'?fieldLabel(h)+' · Tap land to redirect' :'Tap land to move or a foe to attack');
  const btn=(id:string,label:string,attrs='',art='')=>`<button id="field-${id}" data-a="field:${id}" ${attrs}>${art?`<img class="field-art" src="${img(art)}" alt="">`:''}${label}</button>`;
  const group=app.boxNext||selectionTools.protect||s.companies.some(c=>c.owner===0)
    ? btn('select','Group','aria-expanded="'+selectionTools.generalTools+'"') : '';
  return `<section class="orders general-orders" aria-label="General orders">
    ${nearbyTools(s)}
    <div class="field-head">
      ${btn('focus',`<i class="hero-medal" data-portrait="${h.officer?.id??'rowan'}" aria-hidden="true"></i><span><b>${name}</b><small>${Math.ceil(h.hp)} HP <em>${a.radius?strength+' inspired':'No bonus'}</em></small></span>`,'title="Find your general"')}
      ${btn('enter','First person',fieldView.failed?'disabled title="First person needs WebGL 2"':'')}
      ${btn('close','×','aria-label="Deselect general"')}
    </div>
    <div class="field-note"><span>${line}</span>${group}<button data-a="speed:t" id="field-clock" aria-label="${app.speed?'Pause':'Resume'}">${orderIcon(app.speed?'pause':'play')}${app.speed?decidingRaid()?'¼×':app.speed+'×':'Play'}</button>${pocketTabs}</div>
    ${group&&selectionTools.generalTools?boxTools(s):''}
    <div class="field-buttons">
      ${btn('attack',intent?'Cancel':'Attack','aria-pressed="'+intent+'"','ord_assault')}
      ${btn('explore','Explore','aria-pressed="'+(h.field?.kind==='explore')+'"','ord_scout')}
      ${btn('hold','Hold','','ord_hold')}
      ${btn('rally',buff?'Rally '+buff+'s':wait?'In '+wait+'s':'Rally',wait?'disabled aria-label="Rally recharging"':'','ui_muster')}
      ${btn('manage','Manage','','ui_realm')}
    </div>
  </section>`;
}

export function commandGeneral(s:State){
  if(cardForced){say('Finish the court decision first.');return}
  closeSheet();
  setSel([]);
  app.selE=0;app.boxNext=false;app.hover=null;
  openGeneral(s);
  refresh();
}

export function closeSheet() { armed = null; generalMap.select(null); app.tab = ''; app.goal = null; for (const key of Object.keys(rowX)) delete rowX[key]; app.place = null; app.selB = 0; app.selC = 0; app.order = null; app.breakdown = ''; app.ui++; }

export function initUI(actions: { embassy?:()=>void; atlas: () => void; story: () => void; quit: () => void; missions?: () => void; briefing?: () => void; settings?: () => void; about?: () => void }) {
  window.addEventListener('keydown', e => {
    const s = app.s;
    if (s?.multiplayer || e.key.toLowerCase() !== 'i' || e.repeat || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!s || s.over || $('screen').classList.contains('on') || $('rotate').offsetHeight || cardForced || app.lasso) return;
    if (e.target instanceof HTMLElement && (e.target.matches('input,textarea,select') || e.target.isContentEditable)) return;
    e.preventDefault();
    nextIdle(s);
  });
  $('app').addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'Enter' && e.key !== ' ')) return;
    const el = e.target;
    if (keyboardButton(el) && el instanceof HTMLElement && el.matches('#mis-line, #mis-peek')) {
      e.preventDefault();
      if (!e.repeat) el.click();
    }
  });
  $('nav').innerHTML = ([['build', 'Build', 'B'], ['army', 'Army', 'T'], ['learn', 'Learn', 'L'], ['realm', 'Realm', 'R'], ['menu', 'Menu', 'M']] as [Tab, string, string][]).map(([t, l, key]) => `<button data-a="tab:${t}" id="nav-${t}" title="${l} (${key})"><img src="${img('ui_' + t)}" alt="">${l}</button>`).join('');
  trackPresses();
  $('float').addEventListener('pointerdown',()=>{floatTapAt=performance.now()});
  // "All in view" (a tap); a long press on it takes every company, wherever it is
  { const sa = $('selall'); let lp = 0, fired = false; sa.addEventListener('pointerdown', () => { fired = false; clearTimeout(lp); lp = window.setTimeout(() => { const s = app.s; if (!s) return; const mine = companiesOf(s, 0); if (!mine.length) return; fired = true; selectArmy(s); refresh(); }, 450); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) sa.addEventListener(ev, () => clearTimeout(lp)); sa.addEventListener('click', e => { if (fired) { e.stopPropagation(); fired = false; } }, true); }
  // the sheet is not rebuilt under a finger that is scrolling it: a rebuild would cut the scroll short
  const shEl = $('sheet');
  shEl.addEventListener('touchstart', () => { sheetTouch = true; }, {passive:true});
  for (const type of ['touchend','touchcancel'] as const) {
    shEl.addEventListener(type, e => { sheetTouch=e.touches.length>0; }, {passive:true});
  }
  window.addEventListener('blur',()=>{sheetTouch=false;});
  shEl.addEventListener('click',()=>{sheetScrollAt=-Infinity;},true);
  shEl.addEventListener('scroll', () => { sheetScrollAt = performance.now(); }, { capture: true, passive: true });
  trackSettledTap(shEl, () => sheetScrollAt);
  document.getElementById('app')!.addEventListener('click', ev => {
    const el = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null; if (!el || el.hasAttribute('disabled')) return;
    if (!directClick(ev) && performance.now() - mapTapAt < 350 && Math.hypot(ev.clientX - mapTapX, ev.clientY - mapTapY) < 56) return; // only the tap-through of the same finger, never a quick press elsewhere
    if (el.id === 'tip-line') dismissTip();
    const [a, arg] = el.dataset.a!.split(':'); const s = app.s; if (!s) return; const k = s.kingdoms[0];
    if (a!=='nearby') selectionTools.nearby=undefined;
    if (a!=='selbox' && !(a==='cmd'&&arg==='info') && !(a==='field'&&arg==='select')) app.boxNext=false;
    if ((a === 'rush' || a === 'demolish') && settling(app.selB)) return;
    if (armed && armed.key !== el.dataset.a && !(a === 'demolish' && armed.key === 'demolish:' + app.selB)) armed = null;
    if (el.closest('#float')) floatTapAt = performance.now();
    if (!directClick(ev) && (a === 'ev' || a === 'pick' || a === 'noticeok') && performance.now() - cardAt < 600) return; // the card has only just appeared: this tap was aimed at what it covered
    sfx.tap();
    switch (a) {
      case 'bannerall': setSel(companiesOf(s,0).map(c=>c.id),s); break;
      case 'bannerrally': closeSheet(); setSel([]); app.selE=0; app.boxNext=addMode=false; app.order={kind:'rally'}; break;
      case 'bannersave': case 'bannerpick': bannerKey(s,+arg,a==='bannersave'); return;
      case 'bannerjoin': {
        const b=standards(k);
        b.join=b.join===+arg ? undefined : +arg;
        break;
      }
      case 'shape': {
        if(!shapes.includes(arg as Shape))break;
        const slot=selectedBanner(s,k,selected(s));
        if(slot>=0)setBannerShape(k,slot,arg as Shape);
        else standards(k).shape=arg as Shape;
        break;
      }
      case 'rallyhero': {
        const b=standards(k);
        b.reinforce=!b.reinforce;k.rally=undefined;
        say(b.reinforce?'New recruits will march to your general.':'New recruits will muster at the keep.','receipt');
        break;
      }
      case 'marchboard': {
        marchBoard(s,selected(s),generalMap.army===s,message=>{
          app.tab=''; app.flags.marched=true; app.ui++;
          sfx.muster(); say(message,'receipt'); refresh();
        });
        return;
      }
      case 'tab': openTab(arg as Tab); break;
      case 'steward': {
        if (s.multiplayer) break;
        if (arg === 'queue' && app.place) {
          const why = queueSite(s,k,app.place);
          if (why) { say(why,'warn'); break; }
          placeInfo = false;
          openTab('realm');
          app.breakdown = 'steward-plots';
        } else if (['jobs','forge','history','plots'].includes(arg.split('-')[0])) {
          app.breakdown = 'steward-'+arg;
        } else if (!stewardAction(s,k,arg)) say('The steward could not apply this order. Check the list again.','warn');
        break;
      }
      case 'dock': {
        const dock = getB(s, +arg);
        if (dock?.type === 'harbor' && !dock.owner) {
          closeSheet(); setSel([]); app.selB=dock.id; app.selE=0; refresh();
          const area = focusRiver(dock.x+.5,dock.y+.5);
          // Keep the home crest below the alerts when returning to a near port.
          const [hx,hy]=project(k.hx+.5,k.hy+.5);
          const [,dy]=project(dock.x+.5,dock.y+.5);
          const alerts=$('toasts').getBoundingClientRect();
          const top = isWide() && hx<alerts.right+density()*.5 ? alerts.bottom : app.hudTop;
          if(hx>0 && hx<area.w && hy>=$('top').getBoundingClientRect().bottom-10 && hy<top+20) {
            pan(0,-Math.max(0,Math.min(top+20-hy,area.bottom-dy-28)));clampCam();
          }
        }
        break;
      }
      case 'helm': {
        const [action,key,...values]=arg.split(',');
        if(s.multiplayer) break;
        if(action==='open') { app.breakdown='helm-'+Number(key); break; }
        const why=riverCommand(s,action,+key,values);
        if(why) {say(why,'warn');sfx.deny();break;}
        if(action==='ferry') {
          chooseShip(s,+key,true);
          if(selectedShip(s)?.passenger) app.sail='land';
        } else sfx.ship();
        break;
      }
      case 'ship': chooseShip(s,+arg,true); break;
      case 'launch': {
        const dock = getB(s,app.selB);
        if(!dock || dock.owner || (arg!=='barge' && arg!=='cutter'))break;
        const why=queueShip(s,dock,arg);
        if(why){say(why,'warn');sfx.deny()}else sfx.place();
        break;
      }
      case 'charts': {
        surveyPanel(s,arg==='routes');
        const v=selectedShip(s);
        if(v) {app.ui++; refresh(); focusRiver(v.x,v.y);}
        break;
      }
      case 'survey': {
        const why=claimSurvey(s,arg);
        if(why){warnTarget(why);sfx.deny();break}
        sfx.place();dismissTargetHint();
        const ship=selectedShip(s);
        if(ship && !isWide() && !app.sail && ship.order.kind==='hold'){
          refresh();focusRiver(ship.x,ship.y);
        }
        break;
      }
      case 'best-run': {
        const ship=selectedShip(s);
        if(!ship || app.sail!=='trade')break;
        const route=tradeChoices(s,ship)[arg==='bulk'?'bulk':'best'];
        if(!route || el.dataset.route!==`${route.x},${route.y},${route.gold}`){
          warnTarget('The route changed. Check the new rate.'); break;
        }
        const why=orderShip(s,ship,'trade',route.x,route.y);
        if(why){warnTarget(why);sfx.deny();break;}
        dismissTargetHint();app.sail='';sfx.sail();
        refresh();focusRiver(ship.x,ship.y);
        orderMark(route.x+.5,route.y+.5,'move');
        break;
      }
      case 'sail': {
        const v=selectedShip(s);
        if(!v)break;
        if(arg==='focus')focusRiver(v.x,v.y);
        else if(arg==='explore' || arg==='alternate'){
          const why=exploreRiver(s,v,arg==='alternate',el.dataset.survey);
          if(why){warnTarget(why);sfx.deny()}
          else{
            dismissTargetHint();app.sail='';sfx.sail();
            follow = {ship:v.id, x:app.cam.x, y:app.cam.y, z:app.cam.z};
          }
        }
        else if(arg==='embark'){
          const candidate=s.companies.find(c=>c.id===Number(el.dataset.company));
          const why=el.dataset.company&&!candidate ? 'That company is no longer available.' : embark(s,v,candidate);
          if(why){warnTarget(why);sfx.deny()}
          else {dismissTargetHint();app.sail='';if(v.pickup)sfx.sail()}
        }
        else if(arg==='land'&&v.passenger)app.sail=app.sail==='land'?'':'land';
        else if(arg==='trade' && (v.passenger || v.pickup)){
          warnTarget(v.pickup?'Cancel the pickup before trading.':'Land the company before trading.');
          sfx.deny();
        }
        else if(arg==='move'||arg==='trade'||arg==='patrol'){
          app.sail=app.sail===arg?'':arg;
          if(app.sail==='trade'){
            const best=tradeChoices(s,v).best;
            if(best){
              refresh();
              focusRiver(best.x+.5,best.y+.5);
            }
          }
        }
        else if(arg==='stop'||arg==='home'||arg==='cancel-pickup'){
          const why=orderShip(s,v,arg==='home'?'return':'hold');
          if(why){say(why,'warn');sfx.deny()}else {dismissTargetHint();app.sail='';if(arg==='home'){
            follow={ship:v.id, x:app.cam.x, y:app.cam.y, z:app.cam.z};
            sfx.sail();
          } else sfx.ship()}
        }
        break;
      }
      case 'general': commandGeneral(s);return;
      case 'buymaps':
        if (M.deliverMaps(s,true)) { app.ui++; refresh(); sfx.good(); }
        else sfx.deny();
        return;
      case 'build-tabs':
        $('app').classList.toggle('build-nav');
        app.ui++; refresh(); return;
      case 'pocket-tabs':
        $('app').classList.toggle('tabs-open');
        app.ui++; refresh(); return;
      case 'pocket-general':
      case 'study-explore': {
        if (!canLeadArmy(s,0)) return;
        const h = generals(s)[0];
        selectGeneral(s);
        if (generalMap.realm === s) focusRiver(h.x, h.y);
        return;
      }
      case 'field': if(generalMap.realm===s)fieldAction(s,arg);break;
      case 'armyinfo': {
        const sh = $('sheet');
        const top = sh.scrollTop > 16 ? 0 : $('traincards').getBoundingClientRect().bottom - sh.querySelector('h2')!.getBoundingClientRect().bottom;
        sh.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        break;
      }
      case 'sheet-scroll': {
        const tray = $('sheet');
        const atEnd = tray.scrollTop + tray.clientHeight >= tray.scrollHeight - 3;
        const step = Math.max(60, tray.clientHeight - (tray.querySelector('h2')?.offsetHeight ?? 0) - 40);
        tray.scrollTo({ top: atEnd ? 0 : tray.scrollTop + step,
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        break;
      }
      case 'shelf': turnBuildingPage(Number(arg)); break;
      case 'close': closeSheet(); break;
      case 'speed': deciding=undefined; app.speed = arg === 't' ? (app.speed ? 0 : lastSpeed) : +arg; if (app.speed) lastSpeed = app.speed; if (el.closest('#speed') && innerWidth < 600) $('speed').classList.toggle('open'); break;
      case 'hud': $('app').classList.toggle('hudoff'); break;
      case 'mispeek': togglePeek(); break;
      case 'home': centreTile(k.hx, k.hy); break;
      case 'ly-up': { const b = getB(s, +arg); if (b) { app.breakdown = ''; app.tab = ''; app.place = null; app.selB = b.id; centreTile(b.x, b.y); say('Choose Almshouse in this cottage\'s sheet.', 'info'); } break; }
      case 'chip': clearShip(); app.breakdown = app.breakdown === arg ? '' : arg; app.flags.breakdown = true; app.place = null; app.order = null; app.selB = 0; break;
      case 'build': {
        const study = M.buildingStudy(s, arg as BType);
        if (study) { goWhere(study.where, study.hint); break; }
        clearShip(); if(arg==='harbor')setSel([]); app.place = app.place?.type === arg ? null : { type: arg as BType, x: -1, y: -1 }; placeInfo = false; builtHere = 0; app.order = null; app.selB = 0; app.breakdown = ''; break;
      }
      case 'suggest': suggestSite(s, arg); break;
      case 'pinfo': placeInfo = !placeInfo; placeKey = ''; break;
      case 'confirm': {
        const p = app.place;
        if (!p || p.x < 0 || ev.detail && performance.now() - preselected < 350) break;
        const placed = placeBuilding(s,k,p.type,p.x,p.y);
        if (!placed) { sfx.deny(); say('You cannot build that there right now.', 'warn'); break; }
        // Guard the newly exposed actions even if a slow paint delays the second click.
        if (ev.detail) noteMapTap(ev.clientX, ev.clientY);
        if (p.type === 'harbor') {
          app.selB = placed.id;
          newBuilding = {id:placed.id, ready:performance.now()+650};
        }
        sfx.place();
        if (!app.speed && p.type !== 'wall') {
          say(`${B[p.type].name} placed. Resume to start work.`, 'info');
          pausedConstruction = {id:placed.id, at:s.time, toast:s.toastN};
        }
        p.x = -1;
        builtHere++;
        if (s.tut >= 0 || p.type !== 'wall') { app.place = null; app.tab = ''; }
        break;
      }
      case 'demolish': { const b = getB(s, app.selB); if (b) { const key = 'demolish:' + b.id; if (confirmed(key)) { armed = null; demolish(s, b); app.selB = 0; } else if (!isArmed(key)) arm(key); } break; }
      case 'disarm': armed = null; break;
      case 'fund': if (fundCathedral(s, k, arg === undefined ? undefined : +arg)) sfx.place(); else { sfx.deny(); say('That cannot be done yet.', 'warn'); } break;
      case 'masons': { const cb = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral'); if (cb) { cb.rest = !cb.rest; sfx.place(); say(cb.rest ? 'The masons down tools. Your stone and gold stay in the stores.' : 'The masons are back at work.', 'info'); } break; }
      case 'upg': { const b = getB(s, app.selB); if (b) { const why = startUpgrade(s, k, b, +(arg ?? 2)); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.place(); } break; }
      case 'upgall': { const b = getB(s, app.selB); if (b) { const n = upgradeAll(s, k, b.type, +arg); if (!n) { sfx.deny(); say('None could be upgraded: not enough resources.', 'warn'); } else { sfx.place(); say(`${n} ${n === 1 ? B[b.type].name.toLowerCase() : B[b.type].plural.toLowerCase()} ${n === 1 ? 'is' : 'are'} being specialised.`, 'good'); } } break; }
      case 'levy': { const b = getB(s, app.selB); const why = callLevy(s, k, b ?? undefined); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.horn(); say('Farmers and smiths take up spears: two companies of levies.', 'good'); } break; }
      case 'questgive': { const why = M.questGive(s); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.coins(); break; }
      case 'rush': { const b = getB(s, app.selB); if (b) { const why = rushBuilding(s, k, b); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.coins(); sfx.place(); say(`The artisans work through the night: ${B[b.type].name} is finished.`, 'good'); } } break; }
      case 'civic': { const why = CIVIC[arg] ? civicWhy(s, k, arg) : 'Unknown work.'; if (why) { sfx.deny(); say(CIVIC[arg] ? needText(k, civicCost(s, k, arg), why) : why, 'warn'); } else { sfx.place(); say(buildCivic(s, k, arg), 'good'); } break; }
      case 'rebuild': { const n = rebuildRuins(s, k); if (n) { sfx.place(); say(`Masons and carpenters set to work on ${n} ${n === 1 ? 'ruin' : 'ruins'}.`, 'good'); } else { sfx.deny(); say('Nothing could be rebuilt: not enough resources.', 'warn'); } break; }
      case 'sellabove': { const i = SELL_STEPS.indexOf(k.sellAbove ?? 0); k.sellAbove = SELL_STEPS[(i + 1) % SELL_STEPS.length]; sfx.place(); break; }
      case 'endtrib': { if (k.tributary !== undefined) { const f = s.kingdoms[k.tributary]; k.tributary = undefined; sfx.horn(); say(`You stop paying ${f.name}. They will ask again, and they will not ask kindly.`, 'warn'); } break; }
      case 'swords': { const why = hireSellswords(s, k); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.coins(); break; }
      case 'house': { const why = houseOf(s, 0) === 'haven' ? hireBows(s, k) : callMuster(s, k); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.horn(); say(houseOf(s, 0) === 'haven' ? 'Crossbows step off the Greyhaven boat.' : 'The Vale answers: two companies of spearmen.', 'good'); } break; }
      case 'siegehire': { const why = hireSiege(s, k); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.coins(); break; }
      case 'buystone': k.buyStone = !k.buyStone; sfx.place(); say(k.buyStone ? 'The masons will buy stone at the market whenever they run short.' : 'The masons will make do with your own stone.', 'info'); break;
      case 'endow': k.endow = !k.endow; k.rates = computeRates(s, k); sfx.place(); say(k.endow ? `Your scholars are endowed: +${Math.round(ENDOW.share * 100)}% learning while the gold lasts.` : 'The endowment ends.', 'info'); break;
      case 'sellsurplus': { const g = arg as ResKey; const r = sellSurplus(s, k, g); if (r.why) { sfx.deny(); say(r.why, 'warn'); } else { sfx.coins(); say(`Sold ${r.lots} lots of ${g} for ${r.gold} gold.`, 'good'); } break; }
      case 'sell': case 'buy': { const why = trade(s, k, arg as ResKey, a === 'buy'); if (why) { sfx.deny(); say(why, 'warn'); } else sfx.coins(); break; }
      case 'feast': { const price = feastCost(s, k), why = holdFeast(s, k); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.good(); say(`The whole realm feasts: −${price} food, +${FEAST.loy} loyalty for a while.`, 'good'); } break; }
      case 'picklater': pickSince = -1e9; cardForced = false; if (app.speed === 0 && speedBeforeCard) app.speed = speedBeforeCard; speedBeforeCard = 0; break; // it waits as a chip
      case 'pick': { const [key, i] = arg.split(','); const p = pickCard(s), why = choosePick(s, key, +i); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.done(); if (p && p.kind !== 'boon') say(p.kind === 'bid' ? `Contract taken: ${p.opts[+i].label}.` : `${p.opts[+i].label}: the next act begins.`, 'good'); } break; }
      case 'work': { const [wi, wo] = arg.split(',').map(Number); const why = chooseWork(s, k, wi, wo); if (why) { sfx.deny(); say(why, 'warn'); } else { sfx.done(); say(`${WORKS[wi].name}: ${WORKS[wi].opts[wo].label.toLowerCase()}. ${WORKS[wi].opts[wo].hint}.`, 'good'); } break; }
      case 'gomarket': { const m = s.buildings.find(b => b.owner === 0 && b.type === 'market' && isDone(b)); if (m) { app.selB = m.id; app.breakdown = ''; centreTile(m.x, m.y); } break; }
      case 'tech': { if (!availableTechs(k).includes(arg)) { sfx.deny(); say(`${TECH[arg]?.name ?? 'That study'} cannot be started yet: ${lockWhy(k, arg) || (TECH[arg]?.excl && k.techs.includes(TECH[arg].excl!) ? 'you chose its rival for good.' : 'it is not open to you now.')}`, 'warn'); break; } // round 9: a locked study used to be a dead button that did nothing, silently
        if (setResearch(s, k, arg)) { sfx.done(); k.chosen = true; } break; } // every study keeps its progress, so switching needs no second tap
      case 'swear': case 'provision': case 'encamp': case 'rearm': case 'station': case 'sortie': {
        const answer=giveDuty(s,selected(s),a,arg);
        // The village order already shows rest and its replacement, Refresh.
        // A second receipt could cover the village and outlive the order.
        if(a==='swear'&&selected(s)[0]?.honors?.oath){
          requestAnimationFrame(()=>$('sheet').querySelector('.oath-choice.sworn')?.scrollIntoView({block:'start',behavior:'instant'}));
        }else if(answer&&!(a==='encamp'&&$('sheet').querySelector('[data-village]')&&selected(s).some(c=>c.camped))) say(answer,'receipt');
        break;
      }
      case 'train': { const w = unitPath(s, k, arg as UType); if (w) {
          if (s.tut >= 0) {
            sfx.deny();
            warnTarget(U[arg as UType].name + ' are locked. Train Spearmen for now. Check Details for requirements.');
          } else { sfx.tap(); goUnitPath(w); }
          break;
        }
        dismissTargetHint();
        const r = trainCompany(s, k, arg as UType); if (r) { sfx.deny(); say(needText(k, costOfU(k, arg as UType), r), 'warn'); } else sfx.place(); break; }
      case 'unitgo': { const w = unitPath(s, k, arg as UType); if (w) { sfx.tap(); goUnitPath(w); } break; }
      case 'arms': { const r = buyArms(s, k, arg); if (r) { sfx.deny(); say(needText(k, armsCost(k, arg), r), 'warn'); } else { sfx.done(); say(`${ARMS[arg].name}: tier ${armsTier(k, arg)} for the whole army.`, 'good'); } break; }
      case 'rq': { if (queueStudy(k, arg)) { sfx.place(); k.chosen = true; const lf = TECH[arg].final ? D.leagueForecast(s) : ''; if (lf) say(`The Flowering is queued. Beware: ${lf}`, 'bad'); } else if ((k.rq ?? []).length >= RQ_MAX && !(k.rq ?? []).includes(arg)) { sfx.deny(); say(`The queue holds ${RQ_MAX} studies after the current one.`, 'warn'); } else sfx.tap(); break; }
      case 'selc': { const mine = companiesOf(s, 0); if (+arg === -1) setSel(wholeArmy(s,mine.length) ? [] : mine.map(c => c.id),s); else { const on = app.sel.includes(+arg); setSel(on ? app.sel.filter(i => i !== +arg) : [...app.sel, +arg]); const c = mine.find(c => c.id === +arg); if (c && !on) centreTile(Math.floor(c.x), Math.floor(c.y)); } app.order = null; break; }
      case 'cmd': command(s, arg); break;
      case 'desel': app.boxNext = false; setSel([]); app.order = null; app.selE = 0; addMode = false; break;
      case 'addmode': addMode = !addMode; app.boxNext = false; orderPanel = ''; break;
      case 'selall': selectInView(s); break;
      case 'askyes': if (app.ask && performance.now() - app.ask.at > 500) confirmWar(s); break;
      case 'askno': app.ask = null; break;
      case 'selarmy': selectArmy(s); break;
      case 'commander-toggle':
        generalMap.army=generalMap.army===s||!app.sel.length||!canLeadArmy(s,0)?null:s;
        break;
      case 'watch-farm': {
        const [id,site]=arg.split(',').map(Number);
        const [c]=selected(s),farm=getB(s,site);
        if(cardForced||s.multiplayer||app.sel.length!==1||c?.id!==id||c.honors?.oath?.kind!=='rescues'||
          c.honors.oath.kept||!farm||farm.owner!==0||farm.hp<=0||!isDone(farm)||farm.type!=='farm')break;
        if(wardens(s)!==c){say('Wardens are busy. Select them and tap a farm to redirect.','warn');break;}
        if(!canReach(s,c,farm.x,farm.y)){say('No land route. Tap another farm.','warn');break;}
        orderGroup(s,[c],'guard',farm.x,farm.y,{id:farm.id});
        closeSheet();centreTile(farm.x,farm.y);orderMark(farm.x+.5,farm.y+.5,'guard');
        say('Wardens sent · Guard the farm for 45s','receipt');break;
      }
      case 'defend-site': {
        const [id,site]=arg.split(',').map(Number);
        const why=defendSite(s,id,site);
        if(why){say(why,'warn');break;}
        const b=getB(s,site)!;
        centreTile(b.x,b.y);
        say('Wardens guarding your '+B[b.type].name.toLowerCase(),'receipt');
        sfx.muster();break;
      }
      case 'raidsend': { const [rx, ry] = (el.dataset.a!.split(':')[1] ?? '').split(',').map(Number); selectArmy(s); if (Number.isFinite(rx)) centreTile(rx, ry); say('Your army is ready. Tap the raiders to attack them.', 'info'); break; }
      case 'nextidle': nextIdle(s); return;
      case 'selidle': { const ids = idleCos(s).map(c => c.id); if (ids.length) { setSel(ids); sfx.muster(); } break; }
      case 'selbox': {
        selectionTools.queue(arg==='add'||arg==='remove'?arg:'replace');
        addMode=false;orderPanel='';generalMap.attack=false;
        if (app.boxNext && !app.sel.length && !generalMap.realm) say('Drag around troops or your general. Hold anywhere on the map to start a box too.');
        break;
      }
      case 'select-only':
        selectionTools.protect=!selectionTools.protect;
        selectionTools.generalTools=false;
        orderPanel=''; addMode=generalMap.attack=false;
        break;
      case 'sel-previous': {
        const prior=selectionTools.recall(s);
        if(prior)applySoloArmy(s,prior);
        else say('That group is no longer available.');
        break;
      }
      case 'nearby': {
        const choices=selectionTools.nearby;
        if(!choices)break;
        selectionTools.nearby=undefined;
        const valid=eligibleSelection(s,choices);
        const choice=arg==='all'?valid:{ids:valid.ids.filter(id=>id===+arg),general:arg==='general'&&valid.general};
        if(choice.ids.length||choice.general)applySoloArmy(s,choice);
        else say('That unit is no longer available.');
        break;
      }
      case 'unselect': {
        if(!app.sel.includes(+arg))break;
        const next=soloArmy(s);
        applySoloArmy(s,{ids:next.ids.filter(id=>id!==+arg),general:next.general});
        if(app.sel.length)orderPanel='info';
        break;
      }
      case 'selkind': { const ids = selectables(s,0).filter(c => c.type === arg).map(c => c.id); if (ids.length) { setSel(ids); sfx.muster(); } break; }
      case 'sieyes': { const a = siegeAsk; const b = a ? getB(s, a.id) : undefined; if (a && b && performance.now() - a.at > 400) attackBuilding(s, selected(s), b, true); break; }
      case 'sieno': siegeAsk = null; break;
      case 'plan': planStep(s, +arg); break;
      case 'supplies': {
        // A delayed news item must never track the raider through fog.
        const item = feed.items.find(i => i.go?.a === 'supplies:' + arg);
        if (item) item.done = item.read = true;
        const target = visibleCarrier(s, +arg);
        if (!target) { say('Supplies out of sight. Scout for the raiders or their camp.', 'info'); break; }
        closeSheet(); setSel([]); app.boxNext=addMode=false;
        inspectedCarriers.add(target);
        deciding=app.speed?target:undefined;
        app.selE=target.id;
        refresh();
        if(active()&&view.height<500&&view.width>view.height){
          // Frame the band and a nearby defender between the HUD and orders.
          const f=freeWindow();
          app.cam.z=Math.max(.8,Math.min(1.66,(f.bottom-f.top)/126));
          anchor(target.x,target.y,f.w*.55,f.top+(f.bottom-f.top)*.56);
          clampCam();
        }else centreTile(Math.floor(target.x), Math.floor(target.y));
        break;
      }
      case 'watch': {
        const [id,unit]=arg.split(',').map(Number);
        if (id!==app.selE || cardForced) break;
        const carrier=visibleCarrier(s,id);
        if(!carrier){app.selE=0;warnTarget('Raider out of sight');break;}
        const why=dispatchWatch(s,carrier,unit);
        if(why){say(why,'warn');break;}
        deciding=undefined;
        const guard=s.companies.find(c=>c.id===unit)!;
        watchOrder={s,id:unit,band:id,rescues:guard.honors?.rescues??0,amount:supplyText(carrier.stolen!)};
        orderMark(carrier.x,carrier.y,'atk');sfx.muster();
        break;
      }
      case 'watch-back': {
        const c=s.companies.find(c=>c.id===+arg&&c.owner===0&&c.order.rescue&&c.order.id===app.selE);
        if(c?.then && !cardForced && !s.multiplayer){
          watchOrder=undefined;
          orderCompany(s,c,c.then);
          deciding=app.speed?visibleCarrier(s,app.selE):undefined;
        }
        break;
      }
      case 'intercept': {
        if (+arg !== app.selE || cardForced) break;
        const carrier = visibleCarrier(s, +arg);
        if (!carrier) { app.selE=0; warnTarget('Raider out of sight'); break; }
        selectGeneral(s);
        fieldTarget(s, Math.floor(carrier.x), Math.floor(carrier.y), { type: 'company', id: carrier.id });
        break;
      }
      case 'oath-scout': {
        const [c]=selected(s);
        const role=c?.honors?.oath?.kind;
        if(!cardForced&&!s.multiplayer&&app.sel.length===1&&(role==='away'||role==='beside')){
          selectGeneral(s);
          fieldAction(s,'explore');
        }
        break;
      }
      case 'camp': {
        const camp=knownCamp(s,+arg);
        if (!camp) { say('The camp is gone.', 'info'); break; }
        closeSheet(); setSel([]); app.boxNext=addMode=false;
        app.selE=camp.id;
        refresh(); centreTile(camp.x,camp.y);
        break;
      }
      case 'campgeneral': {
        const camp=knownCamp(s,+arg);
        if (camp && camp.id===app.selE && !cardForced) {
          selectGeneral(s);
          fieldTarget(s,camp.x,camp.y,{type:'camp',id:camp.id});
        }
        break;
      }
      case 'camparmy': {
        const camp=knownCamp(s,+arg);
        if (!camp || camp.id!==app.selE) break;
        const army=companiesOf(s,0);
        if (army.length) attackCamp(s,army,camp,true);
        else { app.selE=0;openTab('army'); }
        break;
      }
      case 'atkall': {
        const e = s.companies.find(c => c.id === app.selE), cp = s.camps?.find(c => c.id === app.selE);
        if (e && !isVisible(s, Math.floor(e.x), Math.floor(e.y))) { app.selE=0; warnTarget('Target out of sight'); break; }
        const mine = companiesOf(s, 0); if (!mine.length) { sfx.deny(); say('You have no companies. Raise some in the Army tab.', 'warn'); break; } setSel(mine.map(c => c.id)); if (e) attackCompanyOrAsk(s, mine, e); else if (cp) attackCamp(s, mine, cp); app.selE = 0; break; }
      case 'rival':
        if(app.selE<0 && (arg==='army'||arg==='leader'))attackLeader(s,-app.selE,arg);
        break;
      case 'eclose': app.selE = 0; break;
      case 'rally': app.order = app.order?.kind === 'rally' ? null : { kind: 'rally' }; app.selB = 0; break;
      case 'rallyclr': k.rally = undefined; say('New companies will muster at the keep again.', 'info'); break;
      case 'find': { const c = selected(s)[0] ?? companiesOf(s, 0)[0]; if (c) centreTile(Math.floor(c.x), Math.floor(c.y)); break; }
      case 'ord': app.order = null; break; // Cancel on the bar of an order that was waiting for a tap
      case 'tax': k.tax = +arg; break;
      case 'edict': if (setEdict(s, k, arg)) { sfx.horn(); say(`${EDICTS[arg].name} is proclaimed across the realm.`, 'info'); } else { sfx.deny(); say(`The heralds are still on the road. A new edict can be proclaimed in ${Math.ceil(k.edictAt - s.time)}s.`, 'warn'); } break;
      case 'war': { const key = 'war:' + arg; if (confirmed(key)) { armed = null; const o = s.kingdoms[+arg], hadPact = !!s.pact[0][o.id]; declareWar(s, 0, +arg); sfx.horn(); void o; void hadPact; /* declareWar itself now tells the player, on every path that starts a war */ } else if (!isArmed(key)) arm(key); break; }
      case 'peace': { const o = s.kingdoms[+arg], why = peaceVerdict(s, o, k); if (proposePeace(s, k, o)) { say(`${o.ruler} accepts your peace. A truce of three minutes holds.`, 'good'); sfx.good(); } else { say(`${o.ruler} refuses. ${why}`, 'warn'); sfx.deny(); } break; }
      case 'buypeace': { const o = s.kingdoms[+arg], r = buyPeace(s, k, o); if (r) { say(r, 'warn'); sfx.deny(); } else { say(`${o.ruler} takes your gold. Peace, and a truce of four minutes.`, 'good'); sfx.good(); } break; }
      case 'gift': { const o = s.kingdoms[+arg], r = sendGift(s, k, o); if (r) { say(r, 'warn'); sfx.deny(); } else { say(`${o.ruler} receives your gifts warmly: relations +10.`, 'good'); sfx.good(); } break; }
      case 'bribe': { const o = s.kingdoms[+arg], why = bribeWhy(s, k, o); if (why) { say(why, 'warn'); sfx.deny(); } else { const what = bribeGarrison(s, k, o); say(`Your gold found ${o.name}'s captains: ${what}.`, 'good'); sfx.good(); } break; }
      case 'stall': { const o = s.kingdoms[+arg], why = stallWhy(s, k, o); if (why) { say(why, 'warn'); sfx.deny(); } else { const what = stallProject(s, k, o); say(`Your gold found willing hands: ${what}. ${o.name} suspects you (relations −8).`, 'good'); sfx.good(); } break; }
      case 'buyout': { const o = s.kingdoms[+arg], r = buyOut(s, k, o); if (r) { say(r, 'warn'); sfx.deny(); } else { say(`${o.ruler} takes your gold and stands down for three minutes.`, 'good'); sfx.good(); } break; }
      case 'pact': { const o = s.kingdoms[+arg], t = pactTerms(s, k, o); if (proposePact(s, k, o)) { say(`A trade pact is signed with ${o.name}. ${t.why} Markets +15% for both, and while relations stay friendly they will not join a league against you.`, 'good'); sfx.good(); } else { say(t.why, 'warn'); sfx.deny(); } break; }
      case 'ev': { const msg = resolveEvent(s, +arg); if (msg) say(msg, 'info'); break; }
      case 'raidb': { const b = getB(s, app.selB); if (b) { const tb = arg === 'assault' ? getB(s, s.kingdoms[b.owner].keepId) ?? b : b; if (!companiesOf(s, 0).length) { sfx.deny(); say('You have no companies. Raise some in the Army tab.', 'warn'); } else if (s.war[0][b.owner]) sendAll(s, arg as 'raid' | 'assault', b.x, b.y, b.owner); else { app.ask = { k: b.owner, what: 'b', id: tb.id, at: performance.now() }; app.selB = 0; sfx.warn(); } } break; } // at peace this starts a war, so it asks first, naming the realm
      case 'keys': keysOpen = !keysOpen; break;
      case 'sound': app.settings.sound = !app.settings.sound; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } break;
      case 'mus': case 'sfxv': app.settings[a === 'mus' ? 'music' : 'sfxVol'] = +arg; try { localStorage.setItem('hc_settings', JSON.stringify(app.settings)); } catch { } if (a === 'sfxv') sfx.done(); break;
      case 'embassy': actions.embassy?.(); break;
      case 'atlas': actions.atlas(); break;
      case 'saga': actions.story(); break;
      case 'quit': actions.quit(); break;
      case 'noticeok': notice = null; noticeEnd = performance.now(); break;
      case 'mis': {
        // On a phone the goal line opens a short half sheet; the whole page is behind its "More".
        if (el.closest('#mis') && (innerWidth < 600 || innerHeight < 500)) {
          const open = app.breakdown !== 'goal'; closeSheet(); if (open) { setSel([]); app.boxNext = false; app.breakdown = 'goal'; }
        } else { if (app.breakdown === 'goal') app.breakdown = ''; actions.missions?.(); }
        break;
      }
      case 'brief': actions.briefing?.(); break;
      case 'settings': actions.settings?.(); break;
      case 'about': actions.about?.(); break;
      case 'mgo': missionGo(s, arg); break;
      case 'tuttoggle': tutFold = !tutFold; break;
      case 'tuttimber':
      case 'tutnext': {
        if(s.tut<0 || (a==='tuttimber' && s.tut!==STEPS.length-1))break;
        if(s.tut===STEPS.length-1){
          const res=a==='tuttimber'?'timber':'stone';
          const lot=rewardDelivery(res,res==='timber'?20:15,storeCap(s,k)-k.res[res]);
          k.res[res]+=lot.kept;
          k.res.gold+=lot.gold;
          const loot=[lot.kept && '+'+lot.kept+' '+res,lot.sold && '+'+lot.gold+' gold from surplus'].filter(Boolean).join(' · ');
          const msg='Recovered supplies · '+loot;
          say(msg,'receipt'); chronicle(s,msg);
        }
        s.tut++; if (s.tut >= STEPS.length) { s.tut = -1; setSel([]); sfx.done(); } break;
      }
      case 'evopen': closeSheet(); app.order = null; app.selE = 0; /* your army stays selected */ cardForced = true; cardForcedAt = performance.now(); forcedNotice = pillIsNotice ? notice : null; if (app.speed) { speedBeforeCard = app.speed; app.speed = 0; } break; // the pill always opens the card, and the realm waits while you read it
      case 'tutskip': s.tut = -1; if (app.tab === 'menu') closeSheet(); break;
      case 'tx': { const n = +arg, at = toastAt.get(n); if (!openToast.has(n)) { openToast.add(n); const i = feed.items.find(x => x.n === n); if (i) { i.read = true; i.vis = 0; } const h = liveToasts.find(x => x.n === n); if (h) h.at = performance.now(); } else if (at) { if (s.explored[at[1] * s.w + at[0]]) centreTile(at[0], at[1]); else say('That place lies beyond the fog. Send scouts to see it.', 'info'); } break; }
      case 'tipok': dismissTip(); break;
      case 'lane': laneUntil = performance.now() + 7000; break;
      case 'tmore': {
        // Snapshot the list so incoming news cannot shift a location out from under a finger.
        closeSheet(); app.breakdown = 'news'; news = feed.items.map(i => ({ ...i })).reverse();
        feed.readAll();
        break;
      }
      case 'newsat': {
        const pos = news.find(t => t.n === +arg);
        if (pos?.x !== undefined && pos.y !== undefined && s.explored[pos.y * s.w + pos.x]) {
          closeSheet(); centreTile(pos.x, pos.y); ping(pos.x, pos.y);
        }
        break;
      }
      case 'toast': { const [x, y] = arg.split(',').map(Number); if (s.explored[y * s.w + x]) centreTile(x, y); else say('That place lies beyond the fog. Send scouts to see it.', 'info'); break; }
    }
    app.ui++; refresh();
    if (a === 'cmd' && orderPanel) revealSelection(s);
    if (a === 'build' && app.place) focusPlace(s); // after the sheet has shrunk to the placement bar
  });
}
// ---- direct command: select companies on the map, then tap where they should go or what they should attack ----
export const selected = (s: State): Company[] => app.sel.length
  ? selectables(s,0).filter(c=>app.sel.includes(c.id)) : [];
let selAt = 0;
/** An order mark on the map, with a short buzz under the finger (the vibration setting). */
const orderMark = (fx: number, fy: number, kind: 'move' | 'atk' | 'guard') => { markAt(fx, fy, kind); haptic(kind === 'atk' ? 18 : 10); };
const SELHINT = 'hc_selhint'; let selHintUntil = 0;
/** Once, the first time the player takes command outside the tutorial: a line over the command bar on how to take more than one company. */
function selHint() { const s = app.s; if (!s || s.tut >= 0) return; try { if (localStorage.getItem(SELHINT)) return; localStorage.setItem(SELHINT, '1'); } catch { return; } selHintUntil = performance.now() + SEL_HINT_MS; }
const selHintLine = () => performance.now() < selHintUntil && app.sel.length === 1 ? `<div id="selhint">${isFine() ? 'Shift+click adds troops. Drag with Shift to select.' : 'Hold and drag to select. Tap portrait for groups.'}</div>` : '';
// Keep map-selection changes separate from explicit order targets. Crossing a
// troop, fort or rival while drawing a rectangle never dispatches a command.
export function soloBoxAllowed(){
  return !app.tab&&!app.selB&&!app.selE&&!app.breakdown&&!app.ship&&!app.place&&!app.sail&&
    !app.order&&!app.ask&&!app.lasso&&!generalMap.attack&&!siegeAsk&&!cardForced;
}
export function interruptTap(){
  lastOwnTap={id:0,at:0};
}
export function applySoloArmy(s:State,army:ArmySet) {
  interruptTap();
  closeSheet();
  app.selE=0;app.hover=null;app.boxNext=addMode=false;
  selectionTools.generalTools=false;
  setSel(army.ids,army.general?s:undefined);
  if(!army.ids.length&&army.general)generalMap.select(s);
  // Drag-selection must leave the camera where the player placed it.
  selKey=app.sel.join(',');
  if(army.ids.length||army.general)sfx.muster();
}
export function selectionOnly(){return (selectionTools.protect||addMode)&&soloBoxAllowed()}
export function protectedTap(s:State,fx:number,fy:number,leader:boolean,add=false){
  // Explicitly selecting a company is fine, but terrain and enemies are inert.
  const persistent=addMode,adding=addMode||add;
  const current=soloArmy(s);
  const picked=leader?null:pickAt(s,fx,fy).own;
  if(leader&&canLeadArmy(s,0)){
    applySoloArmy(s,adding?{...current,general:!current.general}:{ids:[],general:true});
  }else if(picked&&selectables(s,0).includes(picked)){
    const ids=current.ids.includes(picked.id)?current.ids.filter(id=>id!==picked.id):[...current.ids,picked.id];
    applySoloArmy(s,adding?{ids,general:current.general}:{ids:[picked.id],general:false});
  }else{
    interruptTap();sfx.deny();
    say('Selection only. Tap a friendly unit to change the group.');
  }
  addMode=persistent&&!!app.sel.length;
  if(!adding&&(leader||picked))selectionTools.showNearby(s,leader?'general':picked!.id);
}
function wholeArmy(s:State,n:number) {
  return n>0&&app.sel.length===n&&(generalMap.army===s||!canLeadArmy(s,0));
}
function marchLeader(s:State,mode:Parameters<typeof leadArmy>[2],x=0,y=0,guide?:Company,preferred?:FieldOrder['target']){
  if(generalMap.army!==s)return;
  const why=leadArmy(s,0,mode,x,y,guide,preferred);
  if(why)warnTarget('General stayed behind. '+why);
}
export function setSel(ids: number[],army?:State) {
  if(ids.length&&app.s){
    const ready=new Set(selectables(app.s,0).map(c=>c.id));
    ids=ids.filter(id=>ready.has(id));
  }
  selectionTools.nearby=undefined;
  generalMap.army=army&&ids.length&&canLeadArmy(army,0)?army:null;
  generalMap.select(null); clearShip(); orderPanel = ''; if (ids.length) { haptic(8); selHint(); } selAt = performance.now(); app.sel = ids; app.selC = ids[0] ?? 0; app.ask = null; if (ids.length) app.selE = 0; app.ui++; }
export function bannerKey(s:State,i:number,save:boolean) {
  const k=s.kingdoms[0], name=bannerNames[i];
  if (!name || s.over || firstPerson(s)) return;
  if (save) {
    const ids=selected(s).map(c=>c.id);
    if(!ids.length) say('Select companies to save a banner.','warn');
    else {
      standards(k).groups[i]=ids;
      setBannerShape(k,i,standards(k).shape);
      say(`${name} banner saved · ${ids.length} selected`,'receipt');
    }
  } else {
    const cs=bannerMembers(s,k,i);
    if(!cs.length) say(`${name} has no troops on land.`,'warn');
    else {
      const b=standards(k);
      setBannerShape(k,i,b.shapes?.[i]??b.shape);
      closeSheet(); setSel(cs.map(c=>c.id)); app.boxNext=addMode=false;
      refresh(); focusRiver(cs[0].x,cs[0].y); sfx.muster();
      say(`${name} recalled · ${cs.length} selected · ${standards(k).shape}`,'receipt');
    }
  }
  app.ui++; refresh();
}
const scr = (c: { x: number; y: number }) => project(c.x,c.y);
function visibleInField(c:{x:number;y:number},f:ReturnType<typeof freeWindow>){
  const [x,y]=scr(c);
  return x>0&&x<f.w&&y>f.top-6&&y<f.bottom+6;
}
function inView(s:State){
  const frame=freeWindow();
  return selectables(s,0).filter(c=>visibleInField(c,frame));
}
function selectInView(s: State) {
  const visible=inView(s);
  const lead=canLeadArmy(s,0)&&visibleInField(generals(s)[0],freeWindow());
  if(!visible.length){
    if(lead)selectGeneral(s);
    else {selectArmy(s);say('No units in view. Selected the whole army.','info')}
    return;
  }
  setSel(visible.map(c=>c.id),lead?s:undefined);
  sfx.muster();app.tab='';app.selB=0;
}
export function selectArmy(s: State) {
  const ids=selectables(s,0).map(c=>c.id);
  if(!ids.length){
    if(canLeadArmy(s,0))selectGeneral(s);
    else {sfx.deny();say('No companies ready. The general is recovering.','warn')}
    return;
  }
  closeSheet();setSel(ids,s);app.boxNext=addMode=false;sfx.muster();
}
/** Drag-box from a long press: every company of yours inside it. */
export function boxSelect(s: State, x0: number, y0: number, x1: number, y1: number) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
  const inb = selectables(s,0).filter(c => { const [x, y] = scr(c); return x >= ax - 10 && x <= bx + 10 && y - 8 >= ay - 14 && y - 8 <= by + 14; });
  if (inb.length) { setSel(inb.map(c => c.id)); app.tab = ''; app.selB = 0; sfx.muster(); } else sfx.deny(); app.ui++;
}
const realmOf = (s: State, owner: number) => owner < 0 ? 'Outlaws' : s.kingdoms[owner].name;
function attackCompany(s: State, sel: Company[], e: Company) {
  for (const c of sel) orderCompany(s, c, { kind: 'attack', tx: Math.floor(e.x), ty: Math.floor(e.y), k: e.owner, id: e.id, tt: 'c' });
  marchLeader(s,'attack',Math.floor(e.x),Math.floor(e.y),undefined,{type:'company',id:e.id});
  orderMark(e.x, e.y, 'atk'); sfx.muster();
}
function attackCompanyOrAsk(s: State, sel: Company[], e: Company) { if (hostile(s, 0, e.owner)) attackCompany(s, sel, e); else { app.ask = { k: e.owner, what: 'c', id: e.id, at: performance.now() }; sfx.warn(); } }
// Only a requested intercept slows play. A speed command, leaving the
// target, or sending help immediately hands the clock back to the player.
const inspectedCarriers=new WeakSet<Company>();
let deciding:Company|undefined;
export function decidingRaid(){
  if(deciding && (!deciding.stolen||app.selE!==deciding.id||app.sel.length||app.tab||app.ship||firstPerson(app.s!)))deciding=undefined;
  return !!deciding;
}
function visibleCarrier(s: State, id: number) {
  return s.companies.find(c => c.id === id && c.stolen && c.hp > 0 && isVisible(s, Math.floor(c.x), Math.floor(c.y)));
}
function knownCamp(s:State,id?:number) {
  return s.camps?.find(cp=>cp.id===id && cp.kind==='camp' && cp.hp>0 && s.explored[cp.y*s.w+cp.x]);
}

// A guard can obscure the whole tent in the 3D picker. Reserve the centre
// of the marked ground for the camp, leaving the edges for individual troops.
export function campAtPointer(s:State,px:number,py:number) {
  const scale=density(), squash=active()?Math.sin(view.pitch):1;
  for (const cp of s.camps??[]) {
    if (cp.kind!=='camp' || !s.explored[cp.y*s.w+cp.x]) continue;
    const [x,y]=project(cp.x+.5,cp.y+.5);
    const dx=(px-x)/Math.max(11,.46*scale), dy=(py-y)/Math.max(11,.49*scale*squash);
    if (dx*dx+dy*dy<=1) return cp;
  }
}

export function campTap(s:State,cp:Camp) {
  if (generalMap.realm===s) { fieldTarget(s,cp.x,cp.y,{type:'camp',id:cp.id}); return; }
  const troops=selected(s);
  if (troops.length) attackCamp(s,troops,cp);
  else { app.selE=cp.id; app.selB=0; app.tab=''; app.breakdown=''; }
  app.ui++; refresh();
}

function attackCamp(s: State, sel: Company[], cp: Camp, select=false) {
  const army=sel.filter(c=>canReach(s,c,cp.x,cp.y) || (cp.kind==='camp' && U[c.type].range>1.5 &&
    Math.hypot(cp.x+.5-c.x,cp.y+.5-c.y)<=U[c.type].range));
  if (!army.length) { sfx.deny(); warnTarget('No land route. Land troops on the camp’s side first.'); return; }
  if (select) setSel(army.map(c=>c.id));
  for (const c of army) orderCompany(s, c, { kind: 'attack', tx: cp.x, ty: cp.y, k: -1, id: cp.id, tt: 'camp' });
  marchLeader(s,'attack',cp.x,cp.y,undefined,cp.kind==='camp'?{type:'camp',id:cp.id}:undefined);
  orderMark(cp.x+.5, cp.y+.5, 'atk'); sfx.muster();
  if (army.length<sel.length) say(army.length+' of '+sel.length+' companies can reach the target.', 'warn');
  else say(cp.kind === 'camp' ? 'Your troops will clear the guards and destroy the camp.' : 'Take the ruins. Defeat the brigands to claim the hoard.', 'info');
}
// an assault the forecast says will fail waits for a second, deliberate yes (the command bar says why and what would help)
let siegeAsk: { id: number; at: number; text: string; plan: ReturnType<typeof assaultOdds>['plan'] } | null = null;
/** Round 8: a step of the assault plan, done or shown with one tap (a raid to draw the garrison, the towers, the keep's works, Learn, the training card, the mission page). */
function planStep(s: State, i: number) {
  const a = siegeAsk, st = a?.plan[i], kb = a ? getB(s, a.id) : undefined; if (!a || !st || !kb) return; const sel = selected(s), me = s.kingdoms[0], foe = kb.owner;
  const hit = (b: Building | undefined, words: string) => { if (b && sel.length) { siegeAsk = null; attackBuilding(s, sel, b, true); say(words, 'info'); } else { sfx.deny(); say('Select your companies first.', 'warn'); } };
  const theirs = s.buildings.filter(b => b.owner === foe && !['keep', 'wall'].includes(b.type) && s.explored[b.y * s.w + b.x]);
  const near = (list: Building[], bx: number, by: number) => list.slice().sort((p, q) => Math.hypot(p.x - bx, p.y - by) - Math.hypot(q.x - bx, q.y - by))[0];
  switch (st.act) {
    case 'towers': hit(near(theirs.filter(b => b.type === 'tower'), kb.x, kb.y), 'They march on the nearest tower of the keep. Trebuchets outrange it; the rest keep clear of its fire.'); break;
    case 'garrison': { const out = theirs.filter(b => b.type !== 'tower' && Math.hypot(b.x - kb.x, b.y - kb.y) >= 5); const b = near(out.length ? out : theirs.filter(q => q.type !== 'tower'), kb.x, kb.y); if (!b) { sfx.deny(); say('No outlying building of theirs is known yet. Scout their lands first.', 'warn'); break; } hit(b, `They ride to burn that ${B[b.type].name}. The garrison comes out to defend it: beat it there, away from the keep's arrows, then storm the keep.`); break; }
    case 'works': siegeAsk = null; closeSheet(); app.selB = me.keepId; app.ui++; say('Tap Siege works under Great works: each adds 20% to every blow on a keep.', 'info'); break;
    case 'research': siegeAsk = null; closeSheet(); goWhere({ tab: 'learn', sel: '#tech-siege_engineering' }, 'Choose Siege Engineering: it follows Iron Working and lets your barracks train trebuchets.'); break;
    case 'engines': siegeAsk = null; closeSheet(); goWhere({ tab: 'army', sel: '#train-siege' }, 'Train trebuchets here (they need iron and a barracks); bring them with the army.'); break;
    case 'road': siegeAsk = null; closeSheet(); goWhere({ panel: true }, 'Open your mission and take the Road of the Sword: its barracks field more companies.'); break;
    default: sfx.deny();
  }
}
function attackBuilding(s: State, sel: Company[], b: Building, force = false) {
  const keep = b.type === 'keep'; let odds = '';
  if (keep) { const f = assaultOdds(s, sel, b.owner); const num = (x: number) => x.toFixed(1);
    // round 7: a plan with numbers, each step possible for this realm now (towers, works, the garrison, engines within the army limit)
    const planTxt = f.plan.length ? ` Plan: ${f.plan.map((p, i) => `${i + 1}. ${p.step} (odds ${num(p.ratio)})`).join(' ')}${f.plan[f.plan.length - 1].ratio < 1.5 ? ' Even then it stays close.' : ''}` : f.free === 0 && f.ratio < 1.5 ? ' Your army is at its limit: win the field first, build barracks, or take the Road of the Sword.' : '';
    const help = f.more ? `bring ${f.more} more trebuchet${f.more > 1 ? 's' : ''}` : '';
    const numTxt = ` Odds ${num(f.ratio)} against the 1.5 that makes it likely: ${sel.filter(c => c.type === 'siege').length} trebuchet${sel.filter(c => c.type === 'siege').length === 1 ? '' : 's'}, ${f.towers} tower${f.towers === 1 ? '' : 's'} at their keep.`;
    const shotTxt = sel.some(c => c.type === 'siege') && f.loads ? (f.escorted ? ` One load of ${SUPPLY.shots} shots will not bring the keep down: the foot with them reload the trebuchets in ${SUPPLY.reload} seconds.` : ` One load of ${SUPPLY.shots} shots will not bring the keep down and no spearmen or archers march with them: bring foot to reload them in ${SUPPLY.reload} seconds.`) : '';
    const awayTxt = shotTxt + (f.away ? ` Their army is away and will be back about ${f.away} s after you arrive.` : '') + (f.third ? ` ${f.third[0].toUpperCase()}${f.third.slice(1)}.` : '');
    if (f.ratio < 0.85 && !force) { if (!app.sel.length) setSel(sel.map(c => c.id)); app.selB = 0; app.tab = ''; siegeAsk = { id: b.id, at: performance.now(), plan: f.plan, text: `<b>This assault will likely fail.</b>${numTxt}${f.plan.length ? '' : planTxt}${awayTxt}` }; sfx.warn(); return; }
    odds = (f.ratio >= 1.5 ? ` The odds look good (${num(f.ratio)}).` : f.ratio >= 0.85 ? ` It will be close (${num(f.ratio)}${help ? `; ${help} to make sure` : ''}).` : ` Against the odds (${num(f.ratio)}).`) + awayTxt.replace(/<[^>]+>/g, ''); }
  siegeAsk = null; for (const c of sel) orderCompany(s, c, { kind: keep ? 'assault' : 'raid', tx: b.x, ty: b.y, k: b.owner, ...(keep ? {} : { id: b.id }) }); keepTogether(sel, b.x + 0.5, b.y + 0.5); // they march as one body, at the pace of the slowest
  marchLeader(s,'attack',b.x,b.y);
  const engines = sel.filter(c => c.type === 'siege').length;
  orderMark(b.x + 0.5, b.y + 0.5, 'atk'); sfx.horn(); say(keep ? `Your banners march on the keep of ${s.kingdoms[b.owner].name}${engines ? `, keeping pace with the trebuchets. They form up ${COMBAT.formUp} tiles out until the engines are in place, then storm it together.` : '. Without trebuchets they will barely scratch its walls.'}${odds}` : `Your men ride to burn that ${B[b.type].name}.`, keep && !engines ? 'warn' : 'info');
}
// the one place a war can start from the map: the player has read the realm's name and pressed the red button
type Force='leader'|'army'|'selection';
function attackLeader(s:State,owner:number,force:Force){
  const target=visibleLeader(s,0,owner);
  if(!target){app.selE=0;warnTarget('General out of sight');return}
  if(!hostile(s,0,owner)){
    app.ask={what:'general',k:owner,id:owner,force,at:performance.now()};
    sfx.warn();return;
  }
  const all=force==='army';
  const ids=force==='leader'?[]:all?companiesOf(s,0).map(c=>c.id):app.sel;
  const lead=force==='leader'||(all?canLeadArmy(s,0):generalMap.army===s);
  const why=issueGeneralAttack(s,0,ids,owner,lead);
  if(why){warnTarget(why);sfx.deny();return}
  if(all)selectArmy(s);
  else if(force==='leader'&&generalMap.realm!==s)selectGeneral(s);
  generalMap.attack=false;app.selE=0;app.ask=null;app.flags.marched=true;
  dismissTargetHint();orderMark(target.x,target.y,'atk');sfx.horn();
}

export function rivalTap(s:State,owner:number){
  if(!visibleLeader(s,0,owner)||cardForced||s.over)return;
  if(generalMap.realm===s||app.sel.length)attackLeader(s,owner,app.sel.length?'selection':'leader');
  else {closeSheet();app.selE=-owner;app.ask=null;app.hover=null}
  app.ui++;refresh();
}

function rivalBar(s:State,owner:number){
  const target=visibleLeader(s,0,owner);
  if(!target){app.selE=0;return ''}
  const atWar=hostile(s,0,owner),health=Math.ceil(target.hp/target.maxHp*100);
  const canLead=canLeadArmy(s,0),army=companiesOf(s,0).length;
  return `<section class="orders rival-orders" aria-label="Rival general">
    <div class="rival-head">
      <img src="${img('ui_war')}" alt="">
      <div><b>${esc(generalName(s,owner))}</b><small>${esc(s.kingdoms[owner].name)} · ${atWar?'Enemy general':'At peace'}</small></div>
      <span>${health}% HP</span>
      <button data-a="eclose" id="e-close" aria-label="Deselect rival general">${orderIcon('x')}</button>
    </div>
    <div class="rival-actions">
      <button data-a="rival:army" id="rival-army" ${army?'':'disabled'}>${army?(atWar?'Attack with army':'Send army…'):'No army'}</button>
      <button data-a="rival:leader" id="rival-leader" ${canLead?'':'disabled'}>${canLead?(atWar?'Attack with general':'Send general…'):'Recovering'}</button>
    </div>
  </section>`;
}

function confirmWar(s: State) {
  const a = app.ask; app.ask = null; if (!a) return; let sel = selected(s); if (!sel.length) sel = companiesOf(s, 0);
  if(a.what==='general'){
    if(!a.force || !visibleLeader(s,0,a.k) || performance.now()-a.at>6000){
      warnTarget('Target lost. No war declared.');return;
    }
    declareWar(s,0,a.k);
    attackLeader(s,a.k,a.force);return;
  }
  declareWar(s, 0, a.k); // the sim announces it (and the torn-up pact)
  if (a.what === 'c') { const e = s.companies.find(c => c.id === a.id); if (e && sel.length) attackCompany(s, sel, e); else sfx.horn(); }
  else { const b = getB(s, a.id); if (b && sel.length) attackBuilding(s, sel, b); else sfx.horn(); }
}
/** Choosing a stance never overwrites a destination. Brace explicitly halts just the spearmen. */
function command(s: State, kind: string) {
  const sel = selected(s);
  if (!sel.length) return;
  const k = s.kingdoms[0];
  app.ask = null;
  if (kind === 'more' || kind === 'info' || kind === 'skills') {
    orderPanel = orderPanel === kind ? '' : kind;
    selHintUntil = 0;
    return;
  }
  if (kind === 'autoab') {
    k.autoAb = !autoSkills(s, k);
    sfx.place();
    return;
  }
  if (kind === 'speedcycle') {
    lastSpeed = (app.speed || lastSpeed) % 3 + 1;
    if (app.speed) app.speed = lastSpeed;
    return;
  }
  const stance = stanceKeys.indexOf(kind);
  if (stance >= 0) {
    for (const c of sel) c.stance = stance;
    sfx.place();
    return;
  }
  orderPanel = '';
  if (kind === 'focus') {
    if (scoutView) { scoutView = undefined; return; }
    const unit = sel.find(c => c.order.kind === 'scout') ?? sel[0];
    refresh();
    camTo(unit.x * TS, unit.y * TS);
    if (unit.order.kind === 'scout') watchScout(unit);
    return;
  }
  if (kind === 'ability' || kind.startsWith('skill-')) {
    // A mixed formation can use one skill without spending the others' cooldowns.
    const units = kind === 'ability' ? sel : sel.filter(c => c.type === kind.slice(6));
    const ready = units.filter(c => !abilityWhy(s, c));
    const done: string[] = [];
    for (const c of ready) {
      if (c.type === 'archers') continue;
      const r = useAbility(s, c);
      if (!r) done.push(ABIL[c.type]!.name);
      else if (r === 'No foe within reach') say(`No foe within ${CHARGE.reach} tiles to charge.`, 'warn');
    }
    if (done.length) { sfx.horn(); say(`${[...new Set(done)].join(', ')}!`, 'info'); }
    if (ready.some(c => c.type === 'archers')) {
      app.order = { kind: 'volley' };
      if (app.speed > 1) { volleySpeed = app.speed; app.speed = 1; }
    } else if (!done.length) sfx.deny();
    return;
  }
  if (kind === 'volleyauto') {
    let n = 0;
    for (const c of sel) if (ABIL[c.type]?.id === 'volley' && !abilityWhy(s, c)) {
      const p = bestVolleySpot(s, c, 1);
      if (p && !useAbility(s, c, p[0], p[1])) { n++; orderMark(p[0], p[1], 'atk'); }
    }
    if (n) { sfx.arrows(); app.order = null; }
    else { sfx.deny(); say('No foes within reach of your archers.', 'warn'); }
    return;
  }
  if (kind === 'amove' || kind === 'patrol') { app.order = { kind }; return; }
  app.order = null;
  if (kind === 'stop' || kind === 'brace') {
    marchLeader(s,'hold');
    for (const c of sel) {
      if (kind === 'brace') {
        if (!canBrace(s, c)) continue;
        c.stance = 1;
      }
      orderCompany(s, c, { kind: 'hold', tx: Math.floor(c.x), ty: Math.floor(c.y), k: -1 });
    }
    sfx.place();
  } else if (kind === 'scout') {
    for (const c of sel) if (c.type !== 'siege') orderCompany(s, c, { kind: 'scout', tx: -1, ty: -1, k: -1 });
    const scout = sel.find(c => c.order.kind === 'scout');
    if (scout) {
      marchLeader(s,'scout',-1,-1);
      watchScout(scout);
    }
    sfx.muster();
  } else if (kind === 'recall') {
    marchLeader(s,'recall');
    for (const c of sel) orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 });
    orderMark(k.hx + 0.5, k.hy + 1.5, 'guard');
    sfx.muster();
  }
}
export function sendAll(s: State, kind: 'raid' | 'assault', x: number, y: number, target: number) {
  let mine = selected(s); if (!mine.length) mine = companiesOf(s, 0); if (!mine.length) { say('You have no companies. Train some in the Army tab.', 'warn'); return; }
  const tk = s.kingdoms[target]; { const kb = kind === 'assault' ? getB(s, tk.keepId) : undefined; if (kb) { app.order = null; attackBuilding(s, mine, kb); return; } } /* an assault is forecast first */ for (const c of mine) orderCompany(s, c, { kind, tx: kind === 'assault' ? tk.hx : x, ty: kind === 'assault' ? tk.hy : y, k: target }); keepTogether(mine, (kind === 'assault' ? tk.hx : x) + 0.5, (kind === 'assault' ? tk.hy : y) + 0.5); sfx.horn();
  marchLeader(s,'attack',kind==='assault'?tk.hx:x,kind==='assault'?tk.hy:y);
  say(kind === 'assault' ? `Your banners march on the keep of ${tk.name}.` : `Your companies ride to raid ${tk.name}.`, 'info'); app.order = null;
}
// a tap on the map while a command waits for its place (attack-move, patrol, rally point). None of these can start a war.
export function orderTap(s: State, tx: number, ty: number): boolean {
  const o = app.order; if (!o) return false; const sel = selected(s); const [x, y] = formationSlots(s, tx, ty, 1)[0];
  if (o.kind === 'rally') {
    const k=s.kingdoms[0];
    if(!findPath(s,k.id,k.hx,k.hy,x,y).length){
      say('No land route from the keep. Choose a reachable rally point.','warn');
      sfx.deny(); return true;
    }
    if(k.banners)k.banners.reinforce=false;
    k.rally = { x, y }; orderMark(x + 0.5, y + 0.5, 'guard'); sfx.place(); say('New companies will muster at that banner.', 'info'); app.order = null; return true; }
  if (!sel.length) { app.order = null; return true; }
  if (o.kind === 'volley') { let n = 0, far = 0; for (const c of sel) if (ABIL[c.type]?.id === 'volley' && !abilityWhy(s, c)) { const r = useAbility(s, c, tx + 0.5, ty + 0.5); if (!r) n++; else if (r === 'Too far') far++; }
    if (n) { orderMark(tx + 0.5, ty + 0.5, 'atk'); sfx.arrows(); app.order = null; } else { sfx.deny(); say(far ? `Too far: a volley reaches about ${VOLLEY.reach} tiles (further from a hill).` : 'No archers ready to loose a volley.', 'warn'); } return true; }
  if (o.kind === 'amove') { if (!sel.some(c => canReach(s, c, x, y))) { sfx.deny(); say('They cannot reach that place.', 'warn'); return true; } orderGroup(s, sel, 'amove', tx, ty); marchLeader(s,'attack',x,y); orderMark(tx + 0.5, ty + 0.5, 'atk'); sfx.muster(); app.flags.marched = true; app.order = null; return true; }
  if (o.kind === 'patrol') {
    if (o.x === undefined) { o.x = x; o.y = y; orderMark(x + 0.5, y + 0.5, 'move'); sfx.place(); return true; }
    orderGroup(s, sel, 'patrol', o.x, o.y!, { px: x, py: y });
    const guide=sel.find(c=>c.order.kind==='patrol');
    if(guide)marchLeader(s,'patrol',o.x,o.y!,guide);
    orderMark(x + 0.5, y + 0.5, 'move'); sfx.muster(); /* the marker on the map says it; no toast */ app.order = null; return true;
  }
  app.order = null; return true;
}
// what lies under the finger
function pickAt(s: State, fx: number, fy: number, exact=false) {
  const tx = Math.floor(fx), ty = Math.floor(fy), px = 1 / density(); let own: Company | undefined, other: Company | undefined; // round 14: a finger finds the nearest company within PICK.own css pixels (foes PICK.foe), however far out the map is zoomed
  const rOwn = Math.max(0.85, (app.sel.length ? PICK.ownSel : PICK.own) * px), rOther = Math.max(0.85, PICK.foe * px); let dOwn = rOwn, dOther = rOther;
  for (const c of s.companies) {
    // A minimap pin designates a tile. The battlefield camera's zoom and
    // portrait offsets must never turn a nearby unit into its target.
    if(exact&&(Math.floor(c.x)!==tx||Math.floor(c.y)!==ty))continue;
    const d = Math.hypot(c.x - fx, c.y - (exact||active() ? 0 : 0.2) - fy); if (c.owner === 0) { if (d < dOwn) { dOwn = d; own = c; } continue; } if (d >= dOther) continue; const cx = Math.floor(c.x), cy = Math.floor(c.y); if (!(cx >= 0 && cy >= 0 && cx < s.w && cy < s.h && isVisible(s, cx, cy))) continue; dOther = d; other = c; }
  const seen = tx >= 0 && ty >= 0 && tx < s.w && ty < s.h && !!s.explored[ty * s.w + tx];
  const camp = seen && s.camps ? s.camps.find(c => s.explored[c.y*s.w+c.x] && Math.hypot(c.x + 0.5 - fx, c.y + 0.4 - fy) < 0.75) : undefined;
  const b = seen && s.bAt[ty * s.w + tx] ? getB(s, s.bAt[ty * s.w + tx]) : undefined;
  // an ambiguous tap favours what is yours: your company over a foreign one beside it (unless the foreign one is clearly nearer),
  // and your building over troops standing guard beside it, unless the finger is right on a company's ring
  if (camp?.kind==='camp' && Math.hypot(camp.x+.5-fx,camp.y+.5-fy)<.44) {
    own=undefined; other=undefined;
  }
  if (own && other) {
    // In the guided encounter the highlighted ring can overlap the selected
    // company. Don't turn that explicit target tap into a reselection.
    if (other.tut && app.sel.includes(own.id)) own = undefined;
    else if (dOwn <= dOther + 0.3) other = undefined;
    else own = undefined;
  }
  if (own && b && b.owner === 0 && Math.hypot(own.x - fx, own.y + 0.12 - fy) > Math.max(0.45, PICK.nearB * px)) own = undefined;
  if (other && !other.tut && b && b.owner === 0 && dOther > 0.4) other = undefined;
  return { own, other, camp, b, seen };
}
/** Mouse hover: the tile outlined on the map, the cursor and the tooltip text for what lies under the pointer (the building, company or lair, and what a click or right click would do). */
export function hoverAt(s: State, fx: number, fy: number): { tip: string; cur: string } {
  const tx = Math.floor(fx), ty = Math.floor(fy); app.hover = null; if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) return { tip: '', cur: '' };
  if (app.place) { const why = canPlace(s, s.kingdoms[0], app.place.type, tx, ty); app.hover = { x: tx, y: ty, ok: !why }; return { tip: why ? esc(why) : `<b>${B[app.place.type].name}</b>: click to choose this place`, cur: why ? 'not-allowed' : 'pointer' }; }
  if (app.order) return { tip: 'Click the ground to give the order, right click to cancel', cur: 'crosshair' };
  const ship=shipAt(s,fx,fy,isVisible);
  if(ship && !app.sail && !app.sel.length)return {tip:`<b>${SHIPS[ship.type].name}</b> · ${Math.round(ship.hp/ship.maxHp*100)}% hull<br>${ship.owner?esc(s.kingdoms[ship.owner].name):ship.id===app.ship?'Selected · use Stop to cancel orders':'Click to take command'}`,cur:'pointer'};
  if(app.ship){
    const vessel=selectedShip(s);
    if(!app.sail && !isWater(s,tx,ty) && pickAt(s,fx,fy).own)
      return {tip:'Click to take command of this company',cur:'pointer'};
    if(vessel?.passenger && (app.sail==='land'||(!app.sail&&!isWater(s,tx,ty)))){
      const why=landingWhy(s,vessel,tx,ty);
      app.hover={x:tx,y:ty,ok:!why};
      return {tip:why?esc(why):'Land '+U[vessel.passenger.type].name+' here',cur:why?'not-allowed':'crosshair'};
    }
    const ok=!!s.explored[ty*s.w+tx]&&isWater(s,tx,ty);app.hover={x:tx,y:ty,ok};
    return {tip:ok?'Choose an explored route':'Choose river water or a ford',cur:ok?'crosshair':'not-allowed'};
  }
  const hit = pickAt(s, fx, fy), sel = selected(s); const act = (foe: boolean) => sel.length ? (foe ? 'Click or right click to attack' : 'Right click to march here') : 'Click to take command';
  if (hit.own) { const c = hit.own; return { tip: `<b>${U[c.type].name}</b> · ${Math.round(c.hp / c.maxHp * 100)}% strength${c.order.kind !== 'hold' ? ' · ' + (ORDER_NOW[c.order.kind] ?? '') : ''}<br>${app.sel.includes(c.id) ? 'Selected: right click ground to march' : 'Click to take command'}`, cur: 'pointer' }; }
  if (hit.other) { const c = hit.other, foe = hostile(s, 0, c.owner); return { tip: `<b>${esc(realmOf(s, c.owner))}</b> ${U[c.type].name} · ${Math.round(c.hp / c.maxHp * 100)}%<br>${foe ? enemyHint(s, c) + '<br>' + act(true) : sel.length ? 'At peace: attacking means war' : 'Click to look'}`, cur: sel.length && foe ? 'crosshair' : 'pointer' }; }
  if (hit.camp) return { tip: `<b>${hit.camp.kind === 'camp' ? 'Bandit camp' : 'Ruins guarded by brigands'}</b><br>${act(true)}`, cur: sel.length ? 'crosshair' : 'pointer' };
  if (hit.b) { const b = hit.b; app.hover = { x: b.x, y: b.y, ok: true }; const mine = b.owner === 0; const built = !isDone(b) ? 'under construction' : `${Math.round(b.hp / b.maxHp * 100)}% sound`;
    return { tip: `<b>${B[b.type].name}</b>${mine ? '' : ' · ' + esc(realmOf(s, b.owner))} · ${built}<br>${mine ? (sel.length ? (b.type === 'keep' ? 'Right click to send the selection home' : 'Right click to guard it') : 'Click for details') : sel.length ? 'Click or right click to attack' : 'Click for details'}`, cur: 'pointer' }; }
  if(sel.length && s.explored[ty*s.w+tx]){
    const t=s.terrain[ty*s.w+tx], pace=Math.min(...sel.map(c=>landSpeed(c.type,t,snowCover(s))));
    if(pace<1)return {tip:pace?terrainLabel(t,pace,snowCover(s)):'Deep water · Cross at a ford',cur:'default'};
  }
  return { tip: '', cur: sel.length ? 'default' : '' };
}
function chooseShip(s:State, id:number, focus=false) {
  const ship=s.ships?.find(v=>v.id===id&&!v.owner&&v.hp>0);
  if(!ship)return;
  closeSheet(); setSel([]); app.ship=id; app.selE=0; app.boxNext=false; addMode=false;
  haptic(8); sfx.ship();
  if(focus){refresh();focusRiver(ship.x,ship.y)}
}
let lastOwnTap = { id: 0, at: 0 };
/** Every tap on the map that is not placing a building comes here. */
export function mapTap(s: State, fx: number, fy: number, cmd = false, add = false, exact = false) { // cmd: a right click, which orders the selection and never selects; add: Shift held, which adds to the selection
  orderPanel = '';
  const am = addMode || add;
  const tx = Math.floor(fx), ty = Math.floor(fy); const sel = selected(s); if (sel.length !== app.sel.length) setSel(sel.map(c => c.id),generalMap.army===s?s:undefined); // the fallen leave the selection
  if (app.order) { orderTap(s, tx, ty); return; }
  const ship=selectedShip(s);
  if(ship||(!sel.length&&!cmd)){
    const v=shipAt(s,fx,fy,isVisible);
    if(!cmd && !app.sail && v && !v.owner){
      if(v!==ship) chooseShip(s,v.id);
      return;
    }
    if(ship){
      // Taking command of a company just landed should require one tap.
      if(!cmd && !app.sail && !isWater(s,tx,ty)){
        const company=pickAt(s,fx,fy).own;
        if(company){if(selectables(s,0).includes(company))setSel([company.id]);return}
      }
      const action=app.sail||(!isWater(s,tx,ty)&&ship.passenger?'land':'move');
      const why=action==='land'?landTroops(s,ship,tx,ty):orderShip(s,ship,action,tx,ty);
      if(why){warnTarget(why);sfx.deny()}
      else {dismissTargetHint();app.sail='';orderMark(tx+.5,ty+.5,'move');if(action!=='land'||ship.landing)sfx.sail()}
      return;
    }
    if(v?.owner&&!s.bAt[ty*s.w+tx]){
      say(`${s.kingdoms[v.owner].name} · ${SHIPS[v.type].name} · ${Math.round(v.hp/v.maxHp*100)}% hull`);
      return;
    }
  }
  const hit = pickAt(s, fx, fy, exact), now = performance.now(); app.ask = null;
  if (hit.own && !(cmd && sel.length)) { const c = hit.own;
    if(!selectables(s,0).includes(c)){
      interruptTap();
      say('This company is on duty.','info');
      return;
    }
    if (lastOwnTap.id === c.id && now - lastOwnTap.at < 480) { const same = inView(s).filter(o => o.type === c.type); setSel([...new Set([c.id, ...same.map(o => o.id)])]); sfx.muster(); lastOwnTap = { id: 0, at: 0 }; } // double tap: all of that kind in view
    else if (!am && app.sel.length === 1 && (() => { const cur = s.companies.find(o => o.id === app.sel[0]); return !!cur && Math.hypot(cur.x - c.x, cur.y - c.y) < 0.7; })()) { // tapping a pile again steps through every company in it (from the one now selected, whichever the tap landed nearest)
      const cur = s.companies.find(o => o.id === app.sel[0])!; const pile = selectables(s,0).filter(o => Math.hypot(o.x - cur.x, o.y - cur.y) < 0.7 || Math.hypot(o.x - c.x, o.y - c.y) < 0.7).sort((a, b) => a.id - b.id); const nx = pile[(pile.indexOf(cur) + 1) % pile.length]; setSel([nx.id]); lastOwnTap = { id: nx.id, at: now }; }
    else { setSel(am ? (app.sel.includes(c.id) ? app.sel.filter(i => i !== c.id) : [...app.sel, c.id]) : [c.id]); lastOwnTap = { id: c.id, at: now }; } // a tap takes command of that company alone; with "+ Add" on, it joins or leaves the selection
    if(!am&&!exact&&lastOwnTap.id)selectionTools.showNearby(s,c.id);
    app.tab = ''; app.selB = 0; app.breakdown = ''; return; }
  if (sel.length) {
    if (hit.other) { attackCompanyOrAsk(s, sel, hit.other); return; }
    if (hit.camp) { attackCamp(s, sel, hit.camp); return; }
    if (hit.b && hit.b.owner !== 0) { if (s.war[0][hit.b.owner]) attackBuilding(s, sel, hit.b); else { app.ask = { k: hit.b.owner, what: 'b', id: hit.b.id, at: now }; sfx.warn(); } return; }
    if (hit.b) { const b = hit.b, k = s.kingdoms[0];
      if (b.type === 'keep') { marchLeader(s,'recall'); for (const c of sel) orderCompany(s, c, { kind: 'recall', tx: k.hx, ty: k.hy + 1, k: -1 }); orderMark(b.x + 0.5, b.y + 0.5, 'guard'); sfx.muster(); /* the marker on the map says it; no toast */ }
      else { orderGroup(s, sel, 'guard', b.x, b.y, { id: b.id }); marchLeader(s,'guard',b.x,b.y); orderMark(b.x + 0.5, b.y + 0.5, 'guard'); sfx.place(); /* the marker on the map says it; no toast */ }
      return; }
    const slot = formationSlots(s, tx, ty, 1)[0];
    if (Math.hypot(slot[0] - tx, slot[1] - ty) > 2.5 || !sel.some(c => canReach(s, c, slot[0], slot[1]))) { sfx.deny(); say('They cannot reach that place.', 'warn'); return; }
    orderGroup(s, sel, 'move', tx, ty); marchLeader(s,'move',slot[0],slot[1]); orderMark(tx + 0.5, ty + 0.5, 'move'); sfx.place(); app.flags.marched = true; return;
  }
  if (!hit.seen) return;
  if (hit.other) { app.selE = hit.other.id; app.selB = 0; app.tab = ''; app.breakdown = ''; return; }
  if (hit.camp) { app.selE = hit.camp.id; app.selB = 0; app.tab = ''; app.breakdown = ''; return; }
  app.selE = 0;
  if (hit.b) { app.selB = hit.b.id; app.breakdown = ''; if (app.tab !== 'army') app.tab = ''; }
  else closeSheet();
}
let keysOpen = false;
const KEYS_HELP = '<span class="keys">Space: pause or resume<br>1 2 3: game speed<br>Shift + 4–6 saves a banner, 4–6 selects it<br>B Build, T Army, L Learn, R Realm, M Menu<br>J opens your general and first-person controls.<br>K opens the story.<br>I selects the next idle company<br>Esc: close the sheet, cancel, deselect (then opens the menu)<br>Arrow keys or W A S D: pan (hold Shift for faster)<br>+ and -: zoom, H: home, G: survey the map, N: live minimap<br>In 3D, Q and E rotate, V tilts, 0 resets the camera.<br>Alt+drag or middle drag to orbit and tilt.<br>Enter: confirm a placement, or the steward\'s Go on<br>Click: select, place, order. Drag: pan. Right click: order the selected companies<br>Shift+drag: box-select, Shift+click: add. Wheel: zoom</span>';
const CMD_TIP: Record<string, string> = {
  amove: 'March to a spot and fight foes along the way', stop: 'Stop and hold this ground',
  scout: 'Follow the scouts into the fog. Drag the map to stop following.', patrol: 'Patrol between two points',
  recall: 'Return to the keep to heal', autoab: 'Toggle automatic skills for the whole army',
  brace: 'Stop spearmen on dry ground to resist charges', more: 'Stances and other orders'
};
const ORDER_NOW: Record<string, string> = { hold: 'Holding ground', scout: 'Scouting', raid: 'Raiding', assault: 'Assaulting a keep', recall: 'Marching home', move: 'Marching', amove: 'Attack-moving', attack: 'Attacking', patrol: 'On patrol', guard: 'Standing guard' };
// the bar above the navigation: orders for the selection, a war that waits for a yes, or what a foreign company is
function cmdBar(s: State): string {
  if(generalMap.realm===s)return fieldBar(s);
  const ship=selectedShip(s);
  if(ship)return app.tab||app.breakdown||app.selB?'':shipBar(s,ship,orderIcon);
  if (app.ask) { const a = app.ask, o = s.kingdoms[a.k]; const e = a.what === 'c' ? s.companies.find(c => c.id === a.id) : undefined, b = a.what === 'b' ? getB(s, a.id) : undefined;
    const leader=a.what==='general'&&visibleLeader(s,0,a.k);
    if (!o || !o.alive || s.war[0][a.k] || (!e && !b && !leader) || performance.now() - a.at > 6000 /* unanswered, the question goes away after six seconds */) { app.ask = null; } else return `<div class="inf wrap">You are <b>at peace</b> with <b>${esc(o.name)}</b>. Attacking ${leader ? 'their general' : e ? `their ${U[e.type].name}` : `their ${B[b!.type].name}`} means <b>war with ${esc(o.name)}</b>${s.pact[0][a.k] ? ', tears up your trade pact, and every court will trust you less' : ''}.</div><div class="bts"><button data-a="askno" id="ask-no" class="calm">Stay at peace</button><button data-a="askyes" id="ask-yes" class="war">Declare war on ${esc(o.name)}</button></div>`; }
  if (siegeAsk) { const b = getB(s, siegeAsk.id); if (!b || !selected(s).length || performance.now() - siegeAsk.at > 20000) siegeAsk = null; else return `<div class="inf wrap">${siegeAsk.text}${siegeAsk.plan.length ? `<span class="plan">Plan, tap a step to do it:</span>${siegeAsk.plan.map((p, i) => `<button class="planb" data-a="plan:${i}" id="plan-${i}">${i + 1}. ${p.step} <em>odds ${p.ratio.toFixed(1)}${p.ratio < 1.5 && i === siegeAsk!.plan.length - 1 ? (p.ratio < 0.85 ? ', still short' : ', still close') : ''}</em> ›</button>`).join('')}` : ''}</div><div class="bts"><button data-a="sieno" id="siege-no" class="calm">Not yet</button><button data-a="sieyes" id="siege-yes" class="war">Storm it anyway</button></div>`; }
  const sel = selected(s);
  if (sel.length && !app.order) return formationBar(s, sel);
  if(app.selE<0&&!sel.length)return rivalBar(s,-app.selE);
  if (app.selE && !sel.length) {
    const e = s.companies.find(c => c.id === app.selE), cp = s.camps?.find(c => c.id === app.selE);
    const n = companiesOf(s, 0).length;
    if (cp?.kind==='camp' && knownCamp(s,cp.id)) return campOrders(s,cp,n);
    if (e && e.owner !== 0 && isVisible(s, Math.floor(e.x), Math.floor(e.y))) {
      const war = hostile(s, 0, e.owner);
      const home=e.owner<0 && knownCamp(s,e.camp);
      if(e.stolen){
        const sent=s.companies.find(c=>c.owner===0&&c.order.rescue&&c.order.id===e.id&&c.then);
        if(sent)return `<section class="orders pursuit responding" aria-label="Watch orders">
          <div role="status"><b>${U[sent.type].name} sent</b> · ${packing(s,e)?'Flee in '+packing(s,e)+'s':'Fleeing'}
          <small>One hit, then back to post</small></div>
          <button data-a="watch-back:${sent.id}" id="watch-back">Recall now</button>
          <button data-a="eclose" id="e-close" aria-label="Close">${orderIcon('x')}</button></section>`;
        const watch=nearestWatch(s,e), seconds=packing(s,e);
        const who=watch?U[watch.type].name:'';
        const eta=seconds?interceptionTime(s,e):undefined;
        const late=eta!==undefined&&eta>=(e.stolen.depart??0)-s.time;
        const ride=eta===undefined?'Send general':eta>20?'Long ride':('General ~'+Math.ceil(eta)+'s');
        const advice=late?'Likely late':rescuePoint(s)?'Ride out':'+1 training point';
        return `<section class="orders camp-orders pursuit" aria-label="Recover stolen supplies">
        <div><b>${app.speed&&decidingRaid()?'Orders · ¼ speed':'Bandits'}</b> · ${seconds?'Flee in '+seconds+'s':'Fleeing'}
          <small>Hit once for ${supplyText(e.stolen)}${e.camp === -1 ? ' · No camp' : ''}</small></div>
        <button data-a="eclose" id="e-close" aria-label="Close">${orderIcon('x')}</button>
        <button data-a="intercept:${e.id}" id="camp-general" ${unavailable(s,0)?'disabled':''} aria-label="Send general · ${ride} · ${advice}" class="skill ${late?'long-ride':''}">${ride}<span>${advice}</span></button>
        ${watch?`<button data-a="watch:${e.id},${watch.id}" id="send-watch">Send ${who.toLowerCase()}<span>Return to post</span></button>`:''}
        ${n?`<button data-a="atkall" id="e-attack">Pursue · ${n}<span>Keep fighting</span></button>`:'<button id="e-attack" disabled>No troops</button>'}
        ${home?`<button id="outlaw-home" data-a="camp:${home.id}">Show bandit camp</button>`:''}</section>`;
      }
      const relation = e.owner < 0 ? e.paid!==undefined?'Hired · no camp':home?'Outlaws':e.camp && e.camp>0 && e.order.kind!=='recall'?'Camp uncharted':'No active camp' : `${esc(realmOf(s, e.owner))} · ${war ? 'At war' : 'At peace'}`;
      return targetBar(`<b>${U[e.type].name} · ${Math.round(e.hp / e.maxHp * 100)}%</b><br>${relation}
        <span class="order-note">${war ? enemyHint(s, e) : 'Attacking declares war.'}</span>`, war ? 'Attack' : 'War…', n,home||undefined);
    }
    if (cp?.kind==='ruin' && s.explored[cp.y*s.w+cp.x]) { const guards = s.companies.filter(c => c.owner < 0 && c.camp === cp.id && c.order.kind === 'hold'); const odds = n && guards.length ? ` · ${guards.length} guard${guards.length > 1 ? 's' : ''}, you'd be <b>${ODDS(weigh(s, companiesOf(s, 0), guards).share).toLowerCase()}</b>` : guards.length ? ` · ${guards.length} guards` : ' · unguarded';
      return targetBar(`<b>Brigands’ ruin</b>${odds} · hoard ${OUTLAW.ruinLoot.gold}g`, 'Attack', n); }
    app.selE = 0; }
  return '';
}

// Only one panel opens at a time. Pause, Deselect and More stay under the same fingers.
let orderPanel: '' | 'info' | 'skills' | 'more' = '';
let addMode = false, volleySpeed = 0;
const stanceKeys = ['attack', 'defend', 'holdfire'];
const stanceNames = ['Pursue', 'Defend', 'Hold fire'];
const stanceNotes = ['Pursue nearby foes.', 'Fight nearby and fall back when wounded.', 'Wait for a direct attack order.'];
const shortOrders: Record<Company['order']['kind'], string> = {
  hold: 'Ready', move: 'Moving', amove: 'Advancing', guard: 'Guarding', scout: 'Scouting',
  raid: 'Raiding', assault: 'Besieging', attack: 'Attacking', patrol: 'Patrolling', recall: 'Returning'
};
const orderPaths: Record<string, string> = {
  dock: 'M12 6V21M3 13Q4 21 12 21Q20 21 21 13M7 9H17M9 4A3 3 0 1 0 15 4A3 3 0 1 0 9 4',
  amove: 'M4 19 12 11 20 19 M4 12 12 4 20 12',
  brace: 'M3 16H21 M4 12 8 4 12 12 M12 12 16 4 20 12 M8 9V21 M16 9V21',
  patrol: 'M3 7H21L17 3 M21 17H3L7 21',
  scout: 'M3 13 13 8 16 14 6 19Z M13 8 18 5 22 13 16 14 M11 17 8 22 M12 16 16 22',
  stop: 'M5 5h14v14H5z M9 9h6v6H9z',
  recall: 'M3 10 12 3 21 10 M5 9V21H19V9 M9 13 12 16 15 13 M12 10v6',
  more: 'M4 14 12 6 20 14 M5 19h14',
  wall: 'M4 5 12 2 20 5V12Q20 18 12 22Q4 18 4 12Z M12 3V21 M5 10H19',
  volley: 'M3 21 21 3 M14 3h7v7 M4 5Q16 4 19 20L5 19Z',
  charge: 'M3 21 18 6 M14 6 21 3 18 10Z M3 13 11 21 M3 8 8 3',
  pots: 'M13 2C14 9 6 9 8 14Q6 13 5 10C0 26 24 25 19 10Q18 15 16 13Q18 8 13 2Z',
  skills: 'M12 2 15 9 22 12 15 15 12 22 9 15 2 12 9 9Z',
  pause: 'M8 5V19 M16 5V19', play: 'M6 4 19 12 6 20Z', x: 'M5 5 19 19 M19 5 5 19',
  info: 'M6 15 12 9 18 15'
};
function orderIcon(name: string) {
  return `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${orderPaths[name]}"/></svg>`;
}
function orderButton(id: string, label: string, icon = '', attrs = '') {
  const title = CMD_TIP[id];
  return `<button data-a="cmd:${id}" id="cmd-${id}" ${attrs}${title ? ` title="${title}"` : ''}>${icon ? orderIcon(icon) : ''}${label}</button>`;
}
function skillButton(s: State, sel: Company[], type: UType, mixed: boolean) {
  const a = ABIL[type]!, units = sel.filter(c => c.type === type);
  const ready = units.filter(c => !abilityWhy(s, c)).length;
  const left = Math.ceil(Math.min(...units.filter(c => c.route === undefined).map(c => (c.ab ?? 0) - s.time)));
  const label = ready ? a.short : Number.isFinite(left) ? `${left}s` : 'Routing';
  const note = ready ? `${ready} ready` : Number.isFinite(left) ? `Ready in ${left}s` : 'Routing';
  const body = mixed ? `<b>${a.name}</b><small>${note}</small>` : label;
  return orderButton(mixed ? 'skill-' + type : 'ability', body, mixed ? '' : a.id,
    `class="skill" title="${a.desc}" aria-label="${a.name}. ${note}. ${a.desc}"${ready ? '' : ' disabled'}`);
}
function stanceIndex(sel: Company[]) {
  const st = sel[0].stance ?? 0;
  return sel.every(c => (c.stance ?? 0) === st) ? st : -1;
}
function canBrace(s: State, c: Company) {
  return c.type === 'militia' && c.route === undefined && terrainOf(s, c) !== T.FORD &&
    (c.cohesion ?? 100) >= FORMATION.braceMin;
}
function stancePanel(st: number) {
  const stance = stanceKeys.map((id, i) => orderButton(id, stanceNames[i], '',
    `aria-pressed="${st === i}" title="${STANCE_DESC[i]}"`)).join('');
  const note = st < 0 ? 'Choose a stance for everyone selected.' : stanceNotes[st];
  return `<div class="order-grid" role="group" aria-label="Stance">${stance}<button data-a="tab:banners" id="cmd-banners">Banners</button></div>
    <div class="order-note">${note}</div>`;
}
function tactics(s: State, sel: Company[]) {
  const auto = autoSkills(s, s.kingdoms[0]), hasSpears = sel.some(c => c.type === 'militia');
  const brace = hasSpears ? orderButton('brace', 'Brace', 'brace', sel.some(c => canBrace(s, c)) ? '' : 'disabled') : '';
  const scout = sel.some(c => c.type !== 'siege') ? orderButton('scout', 'Scout', 'scout') : '';
  const toggle = orderButton('autoab', `Skills<br>${auto ? 'Auto' : 'Manual'}`, '', `aria-pressed="${auto}" aria-label="Automatic skills for the whole army"`);
  return brace + orderButton('patrol', 'Patrol', 'patrol') + scout + toggle;
}
function fieldReport(s: State, sel: Company[], kinds: UType[]) {
  const stats = sel.map(c => battleState(s, c));
  const cohesion = Math.round(stats.reduce((total, a) => total + a.cohesion, 0) / sel.length);
  const morale = Math.round(sel.reduce((total, c) => total + (c.mor ?? 100), 0) / sel.length);
  const support = stats.filter(a => a.supported).length;
  const roster = kinds.map(t => `${U[t].name} ×${sel.filter(c => c.type === t).length}`).join(' · ');
  const spear = sel.find(c => c.type === 'militia');
  const hint = sel.some(c => c.route !== undefined) ? 'Routed troops rally as morale recovers.'
    : sel.some(c => terrainOf(s, c) === T.FORD) ? 'Leave the ford. Troops take extra damage there.'
    : sel.some(c => (c.cohesion ?? 100) < FORMATION.braceMin) ? `Recover cohesion beside an ally within ${FORMATION.support} tiles.`
    : stats.some(a => a.braced) ? 'Braced spearmen resist charges and melee attacks.'
    : stats.some(a => a.phase === 'windup') ? 'Moving now interrupts the next strike.'
    : sel.some(c => onHillRanged(s, c)) ? 'High ground boosts range and damage.'
    : sel.some(c => terrainOf(s, c) === T.FOREST) ? 'Forest cover protects against arrows.'
    : spear ? `More → Brace stops spearmen to resist charges.`
    : kinds.length === 1 && kinds[0] !== 'siege' ? `${U[kinds[0]].name} ${counterShort(kinds[0])}.`
    : `Keep allies within ${FORMATION.support} tiles for support.`;
  let dealt = 0, taken = 0;
  for (const e of battleEvents(s)) {
    if (e.owner === 0 && app.sel.includes(e.source)) dealt += e.damage;
    if (e.targetOwner === 0 && app.sel.includes(e.target)) taken += e.damage;
  }
  const honors=sel.length===1?sel[0].honors:undefined;
  const service=honors?`<div>${U[sel[0].type].name} · ${honors.wins} wins · ${honors.rescues} rescues</div>`+
    (honors.first?`<div>First victory with ${esc(honors.first.officer)} · ${fmtTime(honors.first.at)}</div>`:''):'';
  const exchange = dealt || taken ? `<div>Last 2s · ${Math.round(dealt)} dealt · ${Math.round(taken)} taken</div>` : '';
  return `${boxTools(s)}${rosterTools(sel,generalMap.army===s)}${kindChips(s,sel)}<div class="order-report">${service}${kinds.length > 1 ? `<b>${roster}</b>` : ''}
    <div>Morale ${morale} · Cohesion ${cohesion} · ${support ? `${support} supported` : 'Isolated'}</div>${exchange}
    <div>${paceLabel(s,sel)}</div><div class="order-note">${hint}</div></div>`;
}
function terrainLabel(t:number,pace:number,cover:number) {
  const depth=cover*snowTerrain(t);
  if(depth>.74)return 'Deep snow · Hills · '+Math.round(100*pace)+'% pace';
  return `${depth>.03?'Snow · ':''}${t===T.HILL?'Highlands':t===T.FOREST?'Forest':t===T.FORD?'Ford':'Open land'} · ${Math.round(100*pace)}% pace`;
}
function paceLabel(s:State,sel:Company[]) {
  const c=sel.reduce((a,b)=>marchFactor(s,a)<=marchFactor(s,b)?a:b);
  return terrainLabel(terrainOf(s,c),marchFactor(s,c),snowCover(s));
}
function formationStatus(s: State, sel: Company[], st: number) {
  if (addMode) return 'Tap troops to add';
  if (selectionTools.status()) return selectionTools.status();
  if (sel.some(c => c.route !== undefined)) return 'Routing';
  if (sel.some(c => c.rest !== undefined)) return 'Recovering';
  const order=sel[0].order;
  if(order.kind==='attack' && order.tt==='general' && order.id!==undefined &&
    sel.every(c=>c.order.tt==='general'&&c.order.id===order.id)){
    const rival=visibleLeader(s,0,order.id);
    return rival?'Enemy general · '+Math.ceil(rival.hp)+' HP':'Last known position';
  }
  if(order.kind==='attack' && order.tt==='camp' && sel.every(c=>c.order.id===order.id)) {
    const target=knownCamp(s,order.id);
    if (target) return 'Camp · '+Math.ceil(target.hp)+' HP';
  }
  const skill = sel.find(c => (c.abOn ?? 0) > s.time);
  if (skill) return `${ABIL[skill.type]!.name} · ${Math.ceil(skill.abOn! - s.time)}s`;
  if(sel.every(c=>c.camped))return 'Resting';
  if(sel.some(c=>c.ammo===0))return 'Out of shots · Army';
  if(sel.some(c=>c.billet))return 'To tower';
  if (sel.some(c => battleState(s, c).braced)) return 'Spears braced';
  if (sel.some(c => c.braceAt !== undefined && c.braceAt > s.time)) return 'Bracing';
  if (sel.some(c => c.form !== undefined && s.time - c.form < 1)) return 'Forming up';
  if (sel.some(c => c.reload !== undefined)) return 'Reloading';
  if (sel.some(c => (c.mor ?? 100) < 50)) return 'Shaken';
  const fighting = sel.some(c => c.swing || (c.fight > 0 && s.time - c.fight < 2));
  if (!fighting && villageCart(s,sel))return 'Village rest · Army';
  if (!fighting && scoutView && scoutView.selection === app.sel && scoutView.unit.order.kind === 'scout') return 'Following scout';
  if(!fighting && sel.some(c=>marchFactor(s,c)<1 && (c.order.kind!=='hold'||snowCover(s)*snowTerrain(terrainOf(s,c))>.03)))return paceLabel(s,sel);
  if(!fighting&&sel.every(c=>c.order.meeting))return 'Joining general';
  const trip=sel[0]?.order.trip;
  if(!fighting&&trip&&sel.every(c=>c.order.trip?.loop===trip.loop&&c.order.trip.posts.length===trip.posts.length)){
    const kind=trip.loop?'Patrol':'Route';
    return sel.every(c=>c.order.trip?.index===trip.index)?kind+' · '+(trip.index+1)+'/'+trip.posts.length:kind+' · Regrouping';
  }
  const doing = fighting ? 'In combat' : sel.every(c => c.order.kind === sel[0].order.kind) ? shortOrders[sel[0].order.kind] : 'Mixed orders';
  return st >= 0 && doing !== 'Mixed orders' ? `${doing} · ${stanceNames[st]}` : doing;
}
function formationBar(s: State, sel: Company[]) {
  const kinds = UNIT_ORDER.filter(t => sel.some(c => c.type === t));
  const st = stanceIndex(sel);
  const hp = Math.max(0, Math.round(100 * sel.reduce((a, c) => a + c.hp, 0) / sel.reduce((a, c) => a + c.maxHp, 0)));
  const title = generalMap.army===s ? `General + ${sel.length}` : sel.length === 1 ? esc(sel[0].honors?.name??sel[0].honors?.oath?.title??U[sel[0].type].name) : `${sel.length} selected`;
  const detail = formationStatus(s, sel, st);
  const compact = !!(app.tab || app.breakdown || app.selB || cardForced);
  if (compact || (orderPanel === 'skills' && kinds.length < 2)) orderPanel = '';
  const group = orderPanel === 'info', more = orderPanel === 'more', skills = orderPanel === 'skills';
  const extra = more ? stancePanel(st) : group ? fieldReport(s, sel, kinds)
    : skills ? `<div class="order-grid skills">${kinds.map(t => skillButton(s, sel, t, true)).join('')}</div>` : '';
  const skill = kinds.length > 1 ? orderButton('skills', 'Skills', 'skills', `class="skill" aria-expanded="${skills}"`)
    : skillButton(s, sel, sel[0].type, false);
  const status = `<button id="cmd-info" data-a="cmd:info" aria-expanded="${group}" title="Company details and group selection"${compact ? ' disabled' : ''}>
    <span class="portrait ${sel[0].type}" style="background-image:url('${img('card_' + sel[0].type)}')"></span>
    <span class="unit-detail"><span class="unit-title"><b>${title}</b><strong>${hp}%</strong></span>
    <span class="unit-health" aria-hidden="true"><i style="width:${hp}%" class="${hp > 50 ? 'sound' : hp > 25 ? 'hurt' : 'critical'}"></i></span>
    <span>${detail}</span></span>${compact ? '' : orderIcon('info')}</button>`;
  const pause = `<button data-a="speed:t" id="cmd-pause" aria-label="${app.speed ? 'Pause' : 'Resume'}" title="Pause or resume (Space)">${orderIcon(app.speed ? 'pause' : 'play')}${app.speed ? app.speed + '×' : 'Play'}</button>`;
  const close = `<button data-a="desel" id="cmd-x" title="Deselect (Esc)">${orderIcon('x')}Deselect</button>`;
  const actions = more ? tactics(s, sel) : orderButton('amove', 'Advance', 'amove') + orderButton('stop', 'Stop', 'stop')
    + skill + orderButton('recall', 'Retreat', 'recall');
  const row = compact ? '' : `<div class="order-grid ${more ? 'secondary' : 'primary'}" role="group" aria-label="Orders">
    ${actions}${orderButton('more', more ? 'Less' : 'More', 'more', `aria-expanded="${more}"`)}</div>`;
  return `<div class="orders">${extra || compact ? '' : nearbyTools(s)||selHintLine()}
    <div class="order-head">${status}${pause}${close}${pocketTabs}</div>${row}
    ${extra ? `<div id="order-extra" class="${orderPanel}">${extra}</div>` : ''}</div>`;
}
function enemyHint(s: State, c: Company) {
  if (c.route !== undefined) return 'Routing. They cannot counterattack.';
  if (walled(s, c) || battleState(s, c).braced) return 'Avoid charging. Use archers.';
  if (terrainOf(s, c) === T.FORD) return 'Exposed in the ford.';
  if (onHillRanged(s, c)) return 'Longer range on the hill.';
  if (terrainOf(s, c) === T.FOREST) return 'Trees shield them from arrows.';
  const counter = UNIT_ORDER.reduce((a, b) => COUNTER[b][c.type] > COUNTER[a][c.type] ? b : a);
  return `${U[counter].name} counter them.`;
}
function campOrders(s:State, cp:Camp, n:number) {
  const guards=s.companies.filter(c=>c.owner<0 && c.camp===cp.id && c.hp>0 && c.order.kind==='hold' &&
    isVisible(s,Math.floor(c.x),Math.floor(c.y)));
  const sight=isVisible(s,cp.x,cp.y);
  const lookout=guards.length?guards.length+(guards.length===1?' guard':' guards'):sight?'No sentries at the tent':'Last seen';
  const bounty=s.bounty?.camp===cp.id ? ' · +'+s.bounty.gold+'g in '+fmtTime(Math.max(0,s.bounty.until-s.time)) : '';
  const odds=n&&guards.length?' · '+ODDS(weigh(s,companiesOf(s,0),guards).share).toLowerCase():'';
  const why=unavailable(s,0);
  return `<section class="orders camp-orders" aria-label="Bandit camp">
    <div><b>Bandit camp</b> · ${Math.ceil(cp.hp)} / ${cp.maxHp} HP
      <small>${lookout}${odds} · ${OUTLAW.campLoot.gold}g loot${bounty}${sight && cp.stolen ? ' · Recover ' + supplyText(cp.stolen) : ''}</small></div>
    <button data-a="eclose" id="e-close" aria-label="Close">${orderIcon('x')}</button>
    <button data-a="campgeneral:${cp.id}" class="skill" id="camp-general" ${why?'disabled':''}>${why?'Recovering':'Send general'}</button>
    <button data-a="camparmy:${cp.id}" id="e-attack">${n?'Send all ('+n+')':'Raise troops'}</button>
  </section>`;
}
function targetBar(text: string, label: string, count: number, home?:Camp) {
  return `<div class="orders target"><div>${text}</div>
    <button data-a="atkall" id="e-attack" class="skill" ${count ? '' : 'disabled'}>${count ? label : 'No army'}</button>
    <button data-a="eclose" id="e-close" aria-label="Close">${orderIcon('x')}</button>
    ${home?`<button id="outlaw-home" data-a="camp:${home.id}">Show bandit camp</button>`:''}</div>`;
}

/** Companies standing with nothing to do (holding ground, not in a fight). */
const idleCos = (s: State) => companiesOf(s, 0).filter(c =>
  c.order.kind === 'hold' && c.route === undefined && c.rest === undefined && c.tgt === undefined && s.time - c.fight > 3
);
/** Move to an available company without issuing or changing any orders. */
function nextIdle(s: State) {
  const idle = idleCos(s);
  if (!idle.length) {
    say(companiesOf(s, 0).length ? 'No idle companies right now.' : 'Raise a company in the Army tab first.', 'info');
    refresh();
    return;
  }
  const index = app.sel.length === 1 ? idle.findIndex(c => c.id === app.sel[0]) : -1;
  const c = idle[(index + 1) % idle.length];
  closeSheet();
  app.boxNext = addMode = false;
  armed = siegeAsk = null;
  setSel([c.id]);
  sfx.muster();
  // Use the free area after the roster closes and the command bar appears.
  refresh();
  camTo(c.x * TS, c.y * TS);
}
/** Quick selection chips for the whole army, an idle company or a type. */
function kindChips(s: State, sel: Company[]): string {
  const mine = companiesOf(s, 0), all: Record<string, number> = {}; for (const c of mine) all[c.type] = (all[c.type] ?? 0) + 1; const cnt: Record<string, number> = {}; for (const c of sel) cnt[c.type] = (cnt[c.type] ?? 0) + 1;
  const kinds = (Object.keys(all) as UType[]).filter(t => !(cnt[t] === all[t] && sel.length === all[t]));
  const focus = scoutView ? 'Unfollow' : sel.some(c => c.order.kind === 'scout') ? 'Follow' : 'Find';
  const chips: string[] = [`<button data-a="cmd:focus" id="cmd-focus" class="kchip">${focus}</button>`];
  if (!isFine()) chips.push(`<button data-a="addmode" id="seladd" class="kchip${addMode ? ' on' : ''}" aria-pressed="${addMode}">+ Add</button>`);
  chips.push(`<button data-a="cmd:speedcycle" id="cmd-speedcycle" class="kchip" title="Change speed (1, 2 or 3)">Speed ${app.speed || lastSpeed}×</button>`);
  if(canLeadArmy(s,0))chips.push(`<button data-a="commander-toggle" id="cmd-leader" aria-pressed="${generalMap.army===s}" class="kchip">${generalMap.army===s?'Remove general':'Add general'}</button>`);
  if (!wholeArmy(s,mine.length)) chips.push(`<button data-a="selarmy" id="selarmy" class="kchip">All army <i>${mine.length+Number(canLeadArmy(s,0))}</i></button>`);
  const idle = idleCos(s); if (idle.some(c => !app.sel.includes(c.id))) chips.push(`<button data-a="selidle" id="selidle" class="kchip">Idle <i>${idle.length}</i></button>`);
  if (idle.length > 1) chips.push(`<button data-a="nextidle" id="cmd-nextidle" class="kchip" title="Find the next idle company (I)" aria-keyshortcuts="I">Next idle ›</button>`);
  if (Object.keys(all).length > 1) for (const t of kinds) chips.push(`<button data-a="selkind:${t}" id="selkind-${t}" class="kchip">All ${esc(U[t].name.toLowerCase())} <i>${all[t]}</i></button>`);
  return `<div class="kchips">${chips.join('')}</div>`;
}
/** "beats Knights, fears Archers": the short form for the one-row selection line. */
function counterShort(t: UType) { const l = counterLine(t).match(/strong vs (\w+) \/ weak vs (\w+)/); return l ? `beats ${l[1]}, fears ${l[2]}` : ''; }
/** "strong vs Knights / weak vs Archers" from the counter table. */
export function counterLine(t: UType) { const others = (['militia', 'archers', 'knights'] as UType[]).filter(o => o !== t); const best = others.sort((a, b) => COUNTER[t][b] - COUNTER[t][a])[0], worst = others.sort((a, b) => COUNTER[a][t] - COUNTER[b][t])[others.length - 1];
  return `strong vs ${U[best].name} / weak vs ${U[worst].name}`; }
interface Notice { reward?: string; at: number; born: number; pillAt?: number; title: string; html: string; urgent?: boolean }
let notice: Notice | null = null, noticeEnd = -1e9; const noticeQ: Notice[] = []; /* round 8: when the last card closed; the next ordinary one waits NOTICE_GAP s (an urgent one does not) */ // announcements wait their turn; none is dropped unread
interface LiveToast { n: number; at: number; extended?: boolean; html: string; kind: string; text: string } // an answer to a tap
// Targeting errors belong only to the current order, unlike battle news.
let targetHint: {id:number; ship:number; sail:typeof app.sail; place:typeof app.place} | null = null;
function dismissTargetHint() {
  if (!targetHint) return;
  const i = liveToasts.findIndex(t => t.n === targetHint?.id);
  if (i >= 0) liveToasts.splice(i, 1);
  feed.drop(targetHint.id);
  targetHint = null;
}
export function warnTarget(message:string) {
  if (!app.s) return;
  dismissTargetHint();
  say(message,'warn');
  targetHint = {id:app.s.toastN, ship:app.ship, sail:app.sail, place:app.place};
}
// Only a current dispatch can report a watch returning. Do not revive old
// receipts on reload, or invent a return if the player changed its orders.
let watchOrder:{s:State; id:number; band:number; rescues:number; amount:string; at?:number}|undefined;
function watchReturn(s:State){
  const order=watchOrder;
  if(!order)return;
  const guard=order.s===s&&s.companies.find(c=>c.id===order.id);
  if(!guard||guard.hp<=0){watchOrder=undefined;return}
  if(guard.order.rescue)return;
  if(guard.returnedFrom!==order.band||s.time-(order.at??=s.time)>30){watchOrder=undefined;return}
  if(Math.hypot(guard.x-guard.order.tx-.5,guard.y-guard.order.ty-.5)<.35){
    watchOrder=undefined;
    const status=U[guard.type].name+' back at post';
    const delivered=(guard.honors?.rescues??0)>order.rescues;
    const receipt=delivered&&liveToasts.find(t=>t.text.startsWith('Recovered '+order.amount)&&!t.html.includes('watch-home'));
    if(receipt){
      receipt.html=receipt.html.replace('</span>',`<small class="watch-home" role="status">${esc(status)}</small></span>`);
      receipt.at=performance.now();receipt.extended=true;
    }else say(delivered?'Recovered '+order.amount+' · '+status:status,'receipt');
  }
}
let shownToast = 0; const liveToasts: LiveToast[] = [], feed = new NewsFeed();
/** Which decision card or notice is waiting right now ('' for none); the mission page closes when a new one arrives. */
export const cardNow = () => app.s?.event ? 'e' + app.s.event.id + app.s.event.until : notice ? 'n' + notice.born : pickShown;
// boons, contracts and the acts of The Flowering: a full card for a while, then a chip that waits
const PICK_FOLD = 20000;
let pickKey = '', pickSince = 0, pickShown = '', pillIsNotice = false;
function pickHtml(s: State, k: Kingdom, p: PickCard) {
  return `<div class="pic" style="background-image:url(${img(p.pic)})"><h3>${esc(p.title)}</h3></div>${p.until !== undefined ? '<div class="timer"><u id="evt"></u></div>' : ''}<p>${esc(p.text)}</p><div class="ch">${p.opts.map((o, i) => `<button class="btn" data-a="pick:${p.key},${i}" id="pick-${i}" ${o.why ? 'disabled' : ''}>${o.art ? `<img class="pk" src="${img(o.art)}" alt="">` : ''}${esc(o.label)}${o.cost ? costHtml(k, o.cost) : ''}<small>${esc(o.why || o.hint)}</small></button>`).join('')}<button class="btn later" data-a="picklater" id="picklater">Decide later</button></div>`;
}
let cardAt = 0, cardKey = '', floatTapAt = 0; // when the decision card or notice now on screen first appeared; when a floating button was last tapped
let laneUntil = 0; // phones: the lane shows one item until "+N" is tapped
function toastHtml(t: State['toasts'][number], cnt = 1, tier = '') {
  return `<div class="toast ${t.kind}${t.text.startsWith('Recovered ')?' recovered':''}${tier ? ' ' + tier : ''}${t.text.endsWith(' under attack!') ? ' danger' : ''}${openToast.has(t.n) ? ' open' : ''}" data-a="tx:${t.n}"><span class="tx">${esc(t.text)}${cnt > 1 ? ` <b class="cnt">×${cnt}</b>` : ''}</span>${t.x !== undefined ? '<i>›</i>' : ''}${t.go ? `<button class="tgo" data-a="${t.go.a}" id="toast-go">${esc(t.go.label)}</button>` : ''}</div>`;
}
const openToast = new Set<number>(), toastAt = new Map<number, [number, number] | null>(); // toasts: opened to full text; where each points
let lastSimT = -1, cardForced = false, speedBeforeCard = 0, cardForcedAt = 0; let forcedNotice: Notice | null = null; // the notice tapped open from its pill: it stays open until answered
// screens under ~700 px tall: a card would cover half the map, so it waits as a pill with a clear tap to decide
let vh = innerHeight;
addEventListener('resize', () => {
  vh = innerHeight;
  requestAnimationFrame(() => {
    $('sheet').style.maxHeight = '';
    snapSheet($('sheet'), sheetKind);
    if (app.s && app.place) {
      if (app.place.x >= 0) centreTile(app.place.x, app.place.y);
      else focusPlace(app.s);
    } else if (app.s) revealSelection(app.s);
  });
});
 const shortScreen = () => vh < 700; // read once: innerHeight on every refresh forced a layout // game time at the last refresh (the decision card's clock stops while you fight)
/** Phones: the sheet ends on a whole row (never a half-cut card or line); what is below is reached by scrolling, with the fade at its foot saying so. */
function snapSheet(sh: HTMLElement, kind: string) {
  // Preserve the current viewport through delayed measurements and live
  // updates. Clearing the height mid-scroll used to move targets under the nav.
  if (kind !== sheetKind || sh.scrollTop > 4 || pressed(sh)) return;
  const d = document.documentElement; sh.style.maxHeight = '';
  if (!sh.childElementCount || kind === 'place' || kind === 'order') return;
  if (d.classList.contains('wide') || d.classList.contains('tab')) {
    // A side sheet uses CSS zoom. Fit whole roster and armoury rows inside
    // its visible space, leaving the rest reachable via More or scrolling.
    if (kind.startsWith('army') && sh.offsetHeight) {
      const box = sh.getBoundingClientRect(), scale = box.height / sh.offsetHeight;
      for (const item of sh.querySelectorAll<HTMLElement>('.list > .item, .unitwhy > .uw')) {
        const row = item.getBoundingClientRect();
        if (row.top >= box.bottom) break;
        if (row.bottom > box.bottom && row.top > box.top + box.height * .62) {
          sh.style.maxHeight = Math.floor((row.top - box.top - 2) / scale) + 'px';
          break;
        }
      }
    }
    return;
  }
  const lim = Math.round(innerHeight * (innerWidth < 600 ? .4 : .48)), box = sh.getBoundingClientRect(); if (box.height <= 0) return;
  // Leave the map clear above the unit picker. The rest of the army
  // sheet scrolls under its heading, including the unlock paths and roster.
  if (kind.startsWith('army') && innerWidth < 600) {
    const train = sh.querySelector('#traincards');
    if (train) {
      sh.style.maxHeight = Math.min(lim, Math.ceil(train.getBoundingClientRect().bottom - box.top + 4)) + 'px';
      return;
    }
  }
  if (sh.scrollHeight <= lim) { sh.style.maxHeight = sh.scrollHeight + 'px'; return; }
  const rows = Array.from(sh.querySelectorAll(':scope > :not(.list):not(h2), :scope > .list > *')).map(e => (e as HTMLElement).getBoundingClientRect()).filter(r => r.height > 4); let best = 0;
  for (let i = 0; i < rows.length; i++) { const need = Math.ceil((i + 1 < rows.length ? rows[i + 1].top : rows[i].bottom + 20) - box.top); if (need <= lim && need > best) best = need; } // the cut falls where the next row begins, so no sliver of it shows
  sh.style.maxHeight = (best >= 150 ? best : lim) + 'px';
}
// ---- Battles and raids in progress ----
const raidLog: { source?:Company; t?: number; x: number; y: number; name: string }[] = [];
// Keep recent enemy strikes for 25 s. Outlaw bands have a fixed destination,
// so use the live orders, including while travelling and after a reload.
function updateRaids(s: State) {
  for (let i = raidLog.length - 1; i >= 0; i--) {
    const r = raidLog[i];
    if (r.t === undefined || s.time - r.t > 25 || !s.bAt[r.y * s.w + r.x]) raidLog.splice(i, 1);
  }
  for (const c of s.companies) {
    const o = c.order;
    if (c.owner >= 0 || c.hp <= 0 || o.kind !== 'raid' || o.k !== 0 || !o.id) continue;
    const b = getB(s, o.id);
    if (b && b.owner === 0 && b.hp > 0) raidLog.push({ source:c, x: b.x, y: b.y, name: B[b.type].name.toLowerCase() });
  }
}
function raidChip(s: State): string {
  if (!raidLog.length) return '';
  const at = new Map<string, string>(); for (const r of raidLog) at.set(r.x + ',' + r.y, r.name); const names = [...new Set(at.values())]; const last = raidLog[raidLog.length - 1];
  const duty=wardens(s), site=last.source?.order.kind==='raid'&&last.source.order.id;
  const send = duty&&site&&duty.order.id!==site&&!app.sel.length?
    `<button class="toast good battle raidsend" data-a="defend-site:${duty.id},${site}" id="raid-send">Send Wardens</button>`:
    companiesOf(s, 0).length && !app.sel.length
    ? `<button class="toast good battle raidsend" data-a="raidsend:${last.x},${last.y}" id="raid-send">Select army</button>` : '';
  const location = at.size > 1 ? `${at.size} sites` : names[0];
  const base=knownCamp(s,last.source?.camp);
  const camp=base ? `<button class="toast battle raidsend" data-a="camp:${base.id}" id="raid-camp" aria-label="Show bandit camp">Camp</button>` : '';
  const origin=last.source?.paid!==undefined?'Hired raid':last.source?.camp && last.source.camp>0 && !base?(innerWidth<600?'Raid':'Raid · camp hidden'):'Raid';
  return `<div class="raid-row"><button class="toast bad battle raid" data-a="toast:${last.x},${last.y}" id="raid"><span class="bt"><span>${origin}</span><i class="sep"> · </i><span>${esc(location)}</span></span><span class="go">›</span></button>${camp}${send}</div>`;
}
// Raiders in your workplaces (a realm's, not a bandit camp's): work has stopped there until troops drive them off.
function lootChip(s: State): string {
  const at = looting(s).filter(b => b.owner === 0); if (!at.length) return '';
  const b = at[0], where = at.length > 1 ? `${at.length} sites` : B[b.type].name.toLowerCase();
  return `<div class="raid-row"><button class="toast bad battle raid" data-a="toast:${b.x},${b.y}" id="loot"><span class="bt">Looting · ${esc(where)}</span><span class="go">›</span></button></div>`;
}
let alertAt = -1e9; const seenBattle = new Map<number, number>();
// Pre-fight comparison for an outlaw camp.
const ODDS = (f: number) => f > 0.62 ? 'Winning' : f > 0.53 ? 'Ahead' : f >= 0.47 ? 'Even' : f >= 0.38 ? 'Behind' : 'Losing';
// Tactical conditions at the current positions.
type Side = { kind: string; ty?: UType; w?: number }; // w: how much it is deciding the fight right now
function factorsNow(s: State, b: { mine: Company[]; foes: Company[] }): Side[] {
  const out: Side[] = []; const rec = (c: Company) => c.flank !== undefined && s.time - c.flank < 2.5; const ty = (cs: Company[]) => cs[0]?.type;
  const n = (cs: Company[]) => cs.length / Math.max(1, b.mine.length + b.foes.length); // share of the fight it touches
  const rT = b.foes.filter(c => c.route !== undefined), rM = b.mine.filter(c => c.route !== undefined);
  if (rT.length) out.push({ kind: 'routT', ty: ty(rT), w: 3 * n(rT) }); if (rM.length) out.push({ kind: 'routM', ty: ty(rM), w: 3 * n(rM) });
  const wT = b.foes.filter(c => walled(s, c)), wM = b.mine.filter(c => walled(s, c)); if (wT.length) out.push({ kind: 'wallT', w: 1.6 * n(wT) }); if (wM.length) out.push({ kind: 'wallM', w: 1.6 * n(wM) });
  const brace = (c: Company) => !rec(c) && battleState(s, c).braced;
  const exposed = (c: Company) => (c.cohesion ?? 100) < FORMATION.braceMin;
  const melee = (c: Company) => U[c.type].range < 1.5;
  const readyM = b.foes.some(melee) ? b.mine.filter(brace) : [];
  const readyT = b.mine.some(melee) ? b.foes.filter(brace) : [];
  const weakM = b.mine.filter(exposed), weakT = b.foes.filter(exposed);
  if (readyM.length) out.push({ kind: 'braceM', w: 1.45 * n(readyM) });
  if (readyT.length) out.push({ kind: 'braceT', w: 1.45 * n(readyT) });
  if (weakM.length) out.push({ kind: 'weakM', w: 1.5 * n(weakM) });
  if (weakT.length) out.push({ kind: 'weakT', w: 1.5 * n(weakT) });
  const fT = b.foes.filter(rec), fM = b.mine.filter(rec); if (fT.length) out.push({ kind: 'flankT', ty: ty(fT), w: 2 * n(fT) }); if (fM.length) out.push({ kind: 'flankM', ty: ty(fM), w: 2 * n(fM) });
  const hM = b.mine.filter(c => onHillRanged(s, c)), hT = b.foes.filter(c => onHillRanged(s, c)); if (hM.length) out.push({ kind: 'hillM', w: 1.4 * n(hM) }); if (hT.length) out.push({ kind: 'hillT', w: 1.4 * n(hT) });
  const dT = b.foes.filter(c => terrainOf(s, c) === T.FORD), dM = b.mine.filter(c => terrainOf(s, c) === T.FORD); if (dT.length) out.push({ kind: 'fordT', w: 1.3 * n(dT) }); if (dM.length) out.push({ kind: 'fordM', w: 1.3 * n(dM) });
  const fo = b.foes.filter(c => terrainOf(s, c) === T.FOREST); if (fo.length && b.mine.some(c => U[c.type].range > 1.5)) out.push({ kind: 'forestT', w: 1 * n(fo) });
  const lead = (cs: Company[]) => { const n: Record<string, number> = {}; for (const c of cs) if (c.type !== 'siege') n[c.type] = (n[c.type] ?? 0) + 1; return Object.keys(n).sort((a, c) => n[c] - n[a])[0] as UType | undefined; };
  const lm = lead(b.mine), lt = lead(b.foes); if (lm && lt) { if (COUNTER[lm][lt] >= 1.5) out.push({ kind: 'ctrM', ty: lm, w: 0.9 }); else if (COUNTER[lt][lm] >= 1.5) out.push({ kind: 'ctrT', ty: lt, w: 0.9 }); }
  const nmine = b.mine.length, nfoe = b.foes.length; if (nmine >= 2 * nfoe + 1) out.push({ kind: 'numM', w: 1.2 }); else if (nfoe >= 2 * nmine + 1) out.push({ kind: 'numT', w: 1.2 });
  return out.sort((a, c) => (c.w ?? 0) - (a.w ?? 0));
}
const nm = (t?: UType) => t ? U[t].name.toLowerCase() : 'men';
const poss = (n: string) => n.endsWith('s') ? n + "'" : n + "'s"; // knights' flank, spearmen's flank
const GOOD = new Set(['routT', 'wallM', 'braceM', 'weakT', 'flankT', 'hillM', 'fordT', 'ctrM', 'numM']);
const NOW_TXT: Record<string, (f: Side) => string> = {
  braceM: () => 'Your spearmen resist charges', braceT: () => 'Their spearmen are braced',
  weakM: () => 'Your line has low cohesion', weakT: () => 'Their formation is breaking',
  numM: () => 'You far outnumber them', numT: () => 'They far outnumber you', routT: f => `Their ${nm(f.ty)} are routing`, routM: f => `Your ${nm(f.ty)} are routing`, wallT: () => 'Their shield wall holds', wallM: () => 'Your shield wall holds', flankT: f => `You have their ${poss(nm(f.ty))} flank`, flankM: f => `Your ${nm(f.ty)} are flanked`, hillM: () => 'Your archers hold the hill', hillT: () => 'Their archers hold the hill', fordT: () => 'They are caught in the ford', fordM: () => 'You are caught in the ford', forestT: () => 'They shelter in the forest', ctrM: f => `Your ${nm(f.ty)} counter them`, ctrT: f => `Their ${nm(f.ty)} counter you` };
function battleChip(s: State): string {
  if (s.tut >= 0 && s.companies.some(c => c.tut && c.awaitingOrder)) return ''; // the first fight starts when you order it
  const bs = currentBattles(s); if (!bs.length) return keepRaceChip(s); const now = performance.now();
  const b = bs.slice().sort((a, c) => c.mine.length + c.foes.length - a.mine.length - a.foes.length)[0];
  const [sx, sy] = scr(b), f = freeWindow(); const off = sx < 0 || sx > f.w || sy < f.top || sy > f.bottom;
  // a fight that starts out of sight is announced (once per place, at most every 20 s)
  for (const x of bs) { const seen = seenBattle.get(x.key); if (seen === undefined || now - seen > 15000) { const [ax, ay] = scr(x); const away = ax < 0 || ax > f.w || ay < f.top || ay > f.bottom; if (away && now - alertAt > COMBAT.hitToast * 1000) { alertAt = now; sfx.warn(); } } seenBattle.set(x.key, now); }
  const what = `${b.mine.length} vs ${b.foes.length || 'fort'}` + (b.lost ? ` · ${b.lost} lost` : '');
  const danger = b.health <= 50 || b.lost >= b.mine.length || b.mine.some(c => c.route !== undefined);
  const fac = factorsNow(s, b).find(f => !danger || !GOOD.has(f.kind));
  const why = b.fortFire ? 'Your troops took fort fire' :
    fac ? NOW_TXT[fac.kind](fac) : danger ? 'Heavy losses' : '';
  const whyGood = !b.fortFire && !!fac && GOOD.has(fac.kind);
  // the share race for a keep two realms are breaking: whoever did more of the damage takes it (sim shares())
  const kr = keepRace(s, b); let race = kr && kr.n >= 2 && kr.mine ? 'Keep: ' + kr.text : '';
  if (!race) { const g = keepRace(s); if (g && (g.kb.owner === 0 || g.mine || g.n >= 2)) race = `${g.kb.owner === 0 ? 'Your keep' : 'Keep of ' + s.kingdoms[g.kb.owner].name} ${Math.round(g.kb.hp / g.kb.maxHp * 100)}%: ${g.text}`; } // a keep under assault elsewhere still shows its race
  // A comparison of local troop counts cannot predict a keep assault.
  return `<button class="toast battle ${danger || b.fortFire ? 'bad' : 'warn'}${off ? ' off' : ''}" data-a="toast:${Math.floor(b.x)},${Math.floor(b.y)}" id="battle"><span class="bt">⚔ ${what}${bs.length > 1 ? ` <i>+${bs.length - 1}</i>` : ''}</span><span class="hp"><u style="width:${b.health}%"></u><b>Your HP ${b.health}%</b></span>${off ? '<span class="go">›</span>' : ''}${why ? `<span class="why ${whyGood ? 'g' : 'b'}">${esc(why)}</span>` : ''}${race ? `<span class="why race">${esc(race)}</span>` : ''}</button>`;
}
/** The share race for a keep being broken: whoever did more of the damage takes it (sim shares()). Nearest such keep to (near), or any keep hurt in the last 6 s. */
function keepRace(s: State, near?: { x: number; y: number }): { kb: Building; text: string; n: number; mine: boolean } | null {
  const now = s.time; const cand = s.buildings.filter(x => x.type === 'keep' && x.dmgBy && x.hp < x.maxHp - 0.5 && (near ? Math.hypot(x.x + 0.5 - near.x, x.y + 0.5 - near.y) < 7 : now - (x.hurtAt ?? -1e9) < 6 && s.explored[x.y * s.w + x.x] === 1));
  const kb = cand.sort((x, y) => near ? Math.hypot(x.x - near.x, x.y - near.y) - Math.hypot(y.x - near.x, y.y - near.y) : (y.owner === 0 ? 1 : 0) - (x.owner === 0 ? 1 : 0) || (y.hurtAt ?? 0) - (x.hurtAt ?? 0))[0]; if (!kb) return null;
  const by = Object.entries(kb.dmgBy!).filter(([o, v]) => +o !== kb.owner && v > 0); const tot = by.reduce((a, [, v]) => a + v, 0); if (!tot) return null;
  const text = by.sort((x, y) => (+x[0] === 0 ? -1 : +y[0] === 0 ? 1 : y[1] - x[1])).slice(0, 3).map(([o, v]) => `${+o === 0 ? 'you' : s.kingdoms[+o]?.name ?? 'outlaws'} ${Math.round(v / tot * 100)}%`).join(' · ');
  return { kb, text, n: by.length, mine: by.some(([o]) => +o === 0) };
}
/** With no fight of yours on, a keep under assault still shows its race (yours, one you are storming, or two rivals racing for a third's keep). */
function keepRaceChip(s: State): string {
  const r = keepRace(s); if (!r || (r.kb.owner !== 0 && !r.mine && r.n < 2)) return ''; const kb = r.kb, own = kb.owner === 0;
  const name = own ? 'Your keep' : `${esc(poss(s.kingdoms[kb.owner].name))} keep`, hp = Math.round(kb.hp / kb.maxHp * 100);
  return `<button class="toast battle ${own ? 'bad' : 'warn'}" data-a="toast:${kb.x},${kb.y}" id="keeprace"><span class="bt">🏰 ${name} · ${hp}% · stormed</span><span class="why race">${own ? 'Taking it: ' : 'Keep: '}${esc(r.text)}</span></button>`;
}
// The Build shelf can cover the settlement on short and narrow screens.
// Temporarily fit the keep in the visible strip, unless the player is looking
// elsewhere. Only return the camera if the player left it where we put it.
let shelfView: { company?:number; village?: number; before: typeof app.cam; after: typeof app.cam; width: number; height: number } | undefined;
function frameCommandShelf(k: Kingdom) {
  const cam = app.cam;
  const shelf = app.tab === 'build' ? $('cards') : app.tab === 'army' ? $('traincards') : null;
  const shortLandscape = view.height < 500 && view.width > view.height;
  const smallTown = app.tab === 'build' && view.width < 600 && view.height <= 700;
  const villageId=app.tab==='army'?$('sheet').querySelector<HTMLElement>('[data-village]')?.dataset.village:undefined;
  const village=villageId?app.s?.sites?.find(v=>v.id===Number(villageId)):undefined;
  const crew = app.tab==='army' && !village && !isWide() && app.s ?
    (app.sel.length?selected(app.s):companiesOf(app.s,0)):undefined;
  const focus=crew?.length===1?crew[0]:undefined;
  const open = !!shelf && !app.place && (shortLandscape || smallTown || !!village || !!focus) && !isWide();
  if (shelfView && (!open || focus?.id!==shelfView.company || village?.id!==shelfView.village || view.width!==shelfView.width || view.height!==shelfView.height)) {
    const {before,after,width,height} = shelfView;
    if (view.width === width && view.height === height && Math.hypot(cam.x-after.x,cam.y-after.y) < .01 &&
        Math.abs(cam.z-after.z) < .001) Object.assign(cam,before);
    shelfView=undefined;
  }
  if (!open || shelfView) return;
  if(focus){
    const [u,v]=project(focus.x,focus.y);
    // Keep an on-screen formation visible when the roster opens. Browsing
    // a distant army should never drag the camera away from the current front.
    if(u<0||u>view.width||v<0||v>view.height)return;
    const f=freeWindow(),before={...cam};
    f.top=Math.max(f.top,$('mis').getBoundingClientRect().bottom+6);
    // Scrolling from training to the roster expands the portrait sheet
    // to 52dvh. Frame once for that height so a swipe never hides a rank.
    if(view.width<600 && view.height>view.width){
      const extra=Math.max(0,view.height*.52-$('sheet').getBoundingClientRect().height);
      f.bottom=Math.min(f.bottom,Math.max(f.top+85,f.bottom-extra));
    }
    if(f.bottom-f.top<74)return;
    cam.z=Math.min(cam.z,Math.max(active()?.55:.34,(f.bottom-f.top)/115));
    anchor(focus.x,focus.y,f.w/2,(f.top+f.bottom)/2+density()*.14);
    clampCam();
    shelfView={company:focus.id,before,after:{...cam},width:view.width,height:view.height};
    return;
  }
  if (village && app.s) {
    // Frame the actual cart and the company only once. Pans during an
    // order still belong to the player and prevent restoration on close.
    const x=village.x+.5,y=village.y+.5;
    const crew=selected(app.s).filter(c=>Math.hypot(c.x-x,c.y-y)<=2);
    if(!crew.length)return;
    const f=freeWindow(), before={...cam};
    const panel=$('sheet').getBoundingClientRect();
    if(panel.left>view.width*.25)f.w=panel.left-$('app').getBoundingClientRect().left;
    else if(view.width<600&&view.height>view.width){
      // Reserve the fully expanded Army panel and the fixed selection strip
      // even during its opening animation or a subsequent scroll.
      const cmd=Math.max(62,$('cmd').getBoundingClientRect().height);
      f.bottom=Math.min(f.bottom,view.height*.48-56-cmd);
    }
    f.top=Math.max(f.top,$('mis').getBoundingClientRect().bottom+6);
    const points=[[x,y],...crew.map(c=>[c.x,c.y])];
    const projected=points.map(([u,v])=>project(u,v));
    const xs=projected.map(([u])=>u),ys=projected.map(([,v])=>v);
    const dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys);
    const [cx,cy]=projected[0],ox=cx-(Math.min(...xs)+dx/2),oy=cy-(Math.min(...ys)+dy/2);
    const fit=Math.min(1.2,f.w/(dx+1.9*density()),(f.bottom-f.top)/(dy+1.7*density()));
    cam.z=Math.max(active()?.55:.34,cam.z*fit);
    anchor(x,y,f.w/2+ox*fit,(f.top+f.bottom)/2+oy*fit+density()*.12);
    clampCam(view.width-f.w);
    shelfView={village:village.id,before,after:{...cam},width:view.width,height:view.height};
    return;
  }
  const x=k.hx+.5, y=k.hy+.5, [px,py]=project(x,y);
  const f=freeWindow();
  if (Math.abs(px-f.w/2)>density()*1.5 || Math.abs(py-view.height/2)>density()*1.5 ||
      py<f.top+(f.bottom-f.top)*.33 || f.bottom-f.top<64) return;
  const before={...cam};
  // Leave room for the flag above the roof and the general below the keep.
  cam.z = Math.min(cam.z,(f.bottom-f.top)/(active() ? 205 : 202));
  anchor(x,y,f.w/2,f.top+(f.bottom-f.top)*(shortLandscape ? .4 : .43));
  clampCam();
  shelfView={before,after:{...cam},width:view.width,height:view.height};
}

export function refresh() {
  const s = app.s; if (!s) return; const k = s.kingdoms[0], r = k.rates; if (app.goal && !app.place) app.goal = null;
  // Escape, controller Back and map selection can all close the prompt
  // without clicking its Cancel button. Never re-arm it on a later visit.
  if (armed?.key.startsWith('demolish:') && armed.key!=='demolish:'+app.selB) armed=null;
  // resource chips
  const yard = storeCap(s, k), isFull = (x: string) => x === 'food' ? k.res.food >= r.foodCap - 1 : x === 'timber' || x === 'stone' || x === 'iron' ? k.res[x as ResKey] >= yard - 1 : x === 'gold' ? goldIdle(s, k) : false; // a full store (or idle gold) wears a gold rim
  const roomy = innerWidth >= 600;
  const chip = (key: string, val: string, net?: number, bad = false, extra = '') => `<button class="chip${bad ? ' bad' : ''}${isFull(key) ? ' full' : ''}" aria-label="${NAME[key]} ${val}${net !== undefined ? `, ${rate(net)} per minute` : ''}${isFull(key) ? key === 'gold' ? ' (idle)' : ' (full)' : ''}" title="${key === 'loyalty' ? 'Loyalty: tap to see what pulls it down and what raises it' : NAME[key] + ': where it comes from and goes'}" data-a="chip:${key}" id="chip-${key}"><img class="stock-art" src="${img(ICON[key])}" alt=""><span class="stock-name" aria-hidden="true">${NAME[key]}</span><b>${val}</b>${extra}${net !== undefined && Math.abs(net) > 0.004 ? `<i class="${net >= 0 ? 'up' : 'dn'}">${rate(net)}</i>` : roomy ? `<small>${net === undefined ? NAME[key] : '±0'}</small>` : ''}</button>`;
  set('chips', RES.map(x => chip(x, num(k.res[x]), r.net[x], (x === 'food' && (k.starving || (r.net.food < 0 && k.res.food < 40))) || (x === 'gold' && (arrearsLevel(k) > 0 || dryIn(k) < ARREARS.warn)))).join('') + chip('pop', `${k.pop}/${r.popCap}`, undefined, r.staff < 0.7) + chip('loyalty', `${Math.round(k.loyalty)}`, undefined, k.loyalty < LOYALTY.low || (loyaltyFalling(k) && k.loyalty < 60), loyaltyFalling(k) ? '<i class="dn">▼</i>' : r.loyTarget > k.loyalty + 2 ? '<i class="up">▲</i>' : ''));
  const t = k.researching ? TECH[k.researching] : null; const left = s.limit - s.time; const tc = k.researching ? techCost(s, k.researching) : 1;
  const am = s.amb ? AMB[s.amb.id] : null; const amHtml = am ? `<div class="amb"><img src="${img('ui_goal')}" alt=""><span>${esc(am.label(s.amb!.target))} <b>${Math.min(am.cur(s, k), s.amb!.target)}/${s.amb!.target}</b></span><i>${ambReward(am)}</i></div>` : '';
  const progress = Math.min(100, k.rprog / tc * 100).toFixed(0);
  const study = t
    ? `<span>${esc(t.name)}</span><b>${progress}%</b><u style="width:${progress}%"></u>`
    : !availableTechs(k).length ? '<span>No studies available</span>'
    : k.chosen && k.idleAt !== undefined ? s.time-k.idleAt>=45 ? '<span>Choose a study · Your decision</span>' : `<span>Pick a study · Auto in ${Math.ceil(45-s.time+k.idleAt)}s</span>`
    : '<span>Choose a study</span>';
  const clock = app.speed === 0 ? 'Paused' : left < 300 ? glyph('hourglass') + fmtTime(Math.max(0, left)) : fmtTime(s.time);
  set('strip', `<span class="era">${ERA_NAMES[k.era]}${skyReadout(s.time, s.seed)}</span><button class="study" data-a="tab:learn" title="Study: open Learn (L)">${glyph('learn')}<div>${study}</div></button><button class="clock${app.speed === 0 ? ' paused' : ''}" data-a="speed:t" id="clock" aria-label="${app.speed ? `Pause at ${fmtTime(s.time)}` : `Resume at ${lastSpeed}×`}" title="Pause or resume (Space)"><span>${clock}</span></button>`);
  void amHtml; // the ambition now shows on the mission page as a side goal (see missionui.ts)
  const slowing=app.speed && decidingRaid();
  set('speed', [0, 1, 2, 3].map(v => {
    const resume = !v && !app.speed;
    const slow=slowing&&app.speed===v;
    const label = slow ? `Quarter speed. Return to ${v}×` : v ? `Speed ${v}×` : resume ? `Resume at ${lastSpeed}×` : 'Pause';
    return `<button data-a="speed:${resume ? 't' : v}" class="${app.speed === v ? 'on' : ''}" aria-pressed="${app.speed === v}" aria-label="${label}" title="${label} (${v || 'Space'})">${slow?'¼×':v ? v + '×' : resume ? '▶' : '❚❚'}</button>`;
  }).join(''));
  for (const tb of ['build', 'army', 'learn', 'realm', 'menu']) $('nav-' + tb).className = (app.tab === tb || (tb==='army' && (app.tab==='fleet'||app.tab==='banners'))) && !app.breakdown && !app.place && !app.selB ? 'on' : '';
  const dot = (id: string, on: boolean) => { const el = $('nav-' + id); const has2 = !!el.querySelector('.dot'); if (on && !has2) el.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); else if (!on && has2) el.querySelector('.dot')!.remove(); };
  dot('learn', !k.researching && availableTechs(k).length > 0); dot('army', companiesOf(s, 0).some(c => s.time - c.fight < 2)); dot('build', !!s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.prog === -1));
  reportFights(s, currentBattles(s));
  // news: src/news.ts decides what deserves the map; what a card, banner or live chip already says only goes to the log
  for (const ts of s.toasts) if (ts.n > shownToast) { shownToast = ts.n; const now = performance.now(); toastAt.set(ts.n, ts.x !== undefined ? [ts.x, ts.y!] : null);
    // Recovery is a live order while the sack is visible. The news
    // archive must not compete with that shortcut or revive it in fog.
    if (ts.go?.a.startsWith('supplies:')){feed.add(ts,now,true);sfx.toast(ts);continue;}
    if (answers.delete(ts.n) || ts.kind === 'receipt' && !/^Trade barge delivered/.test(ts.text)) { /* a receipt answers what you just did */ const i = liveToasts.findIndex(t => t.text === ts.text); if (i >= 0) liveToasts.splice(i, 1); const answer = { n: ts.n, at: now, extended:ts.text.startsWith('Recovered ')||ts.text.endsWith(' back at post'), kind: ts.kind, text: ts.text, html: toastHtml(ts) };
      if(ts.text.startsWith('Oath kept · ')){
        const pending=liveToasts.findIndex(t=>t.text.startsWith('Wardens guarding'));
        if(pending>=0)liveToasts.splice(pending,1);
        liveToasts.splice(liveToasts[0]?.text.startsWith('Recovered ')?1:0,0,answer);
      }else if (ts.text.startsWith('Recovered ')) {
        liveToasts.unshift(answer);
        if ($('watch-back') && !visibleCarrier(s,app.selE)) app.selE=0;
      } else liveToasts.push(answer); feed.add(ts, now, true); sfx.toast(ts); continue; }
    if (rewardNews(s, ts)) { feed.add(ts, now, true); continue; }
    if (ts.pic) { feed.add(ts, now, true); const same = (n: Notice | null) => !!n && n.title === (ts.title ?? 'News') && n.html.includes(esc(ts.text)); if (same(notice) || noticeQ.some(same)) continue; noticeQ.push({ at: now, born: now, urgent: ts.kind === 'bad', reward: ts.reward, title: ts.title ?? 'News', html: `<div class="pic tall" style="background-image:url(${img(ts.pic)})"><h3>${esc(ts.title ?? '')}</h3></div><p>${esc(ts.text)}</p><div class="ch"><button class="btn" data-a="noticeok" style="flex:1;min-height:48px">So be it</button></div>` }); sfx.toast(ts); continue; }
    // Outlaw warnings are represented by live orders. Let the outcome
    // (including a building burning down) through as ordinary news.
    if (/are pillaging your|riding for your/.test(ts.text)) { feed.add(ts, now, true); continue; }
    const raidTarget = /^Your ([A-Z][\w' ]*?) is under attack!/.exec(ts.text);
    if (raidTarget && ts.x !== undefined && ts.y !== undefined) {
      raidLog.push({ t: ts.t, x: ts.x, y: ts.y, name: raidTarget[1].toLowerCase() });
      feed.add(ts, now, true); continue;
    }
    // the battle and looting chips stay up for as long as it lasts
    const onChip = (/under attack!|were destroyed\.|break and run/.test(ts.text) && !!currentBattles(s).length) || (/is looting your/.test(ts.text) && looting(s).some(b => b.owner === 0));
    const item = feed.add(ts, now, onChip);
    if (s.time - ts.t > 30) item.done = true; // old by the time we are looking: it waits in the log, counted if it matters
    else if (!item.done && !item.vis) sfx.toast(ts); }
  // a hint that no longer holds goes away: "Your scholars are busy with X" once they are on something else, or free
  for (let i = liveToasts.length - 1; i >= 0; i--) { const m = /^Your scholars are busy with (.+?);/.exec(liveToasts[i].text ?? ''); if (m && (!k.researching || TECH[k.researching].name !== m[1])) liveToasts.splice(i, 1); }
  if (targetHint && (targetHint.place !== app.place || targetHint.ship !== app.ship ||
      targetHint.sail !== app.sail || (app.place && app.place.x >= 0))) dismissTargetHint();
  // what is open decides how much room everything else may take
  const busy = !!(app.tab || app.selB || app.breakdown || app.place || app.order), mapMode = !!(app.place || app.order), now = performance.now();
  // Release a lost selection immediately, so the map controls and decision clock return.
  if (app.sel.length) {
    const survivors = selected(s);
    if (survivors.length !== app.sel.length) {
      app.sel = survivors.map(c => c.id);
      app.selC = app.sel[0] ?? 0;
      if (!survivors.length) { app.ask = null; app.boxNext = false; }
      if ((!survivors.length && app.order?.kind !== 'rally') ||
          (app.order?.kind === 'volley' && !survivors.some(c => c.type === 'archers'))) app.order = null;
    }
  }
  if(app.selE<0&&(busy||app.ship||app.sel.length||s.over))app.selE=0;
  if(app.ship&&!selectedShip(s))clearShip();
  if(app.sail==='land'&&!selectedShip(s)?.passenger)app.sail='';
  if(generalMap.army&&(generalMap.army!==s||!app.sel.length||!canLeadArmy(s,0)))generalMap.army=null;
  if(generalMap.realm && (generalMap.realm!==s || busy || app.sel.length || app.ship || app.selE || app.ask || s.over || generals(s)[0].hp<=0))
    generalMap.select(null);
  selectionTools.remember(s);
  if(busy||(!app.sel.length&&generalMap.realm!==s)||app.ship||app.ask||generalMap.attack||cardForced)selectionTools.nearby=undefined;
  if(generalMap.realm!==s)selectionTools.generalTools=false;
  if((!app.sel.length&&generalMap.realm!==s)||busy||app.ship||app.selE||app.ask||generalMap.attack||cardForced)selectionTools.protect=false;
  if(app.boxNext&&!soloBoxAllowed()&&!app.lasso)app.boxNext=false;
  const troops = app.sel.length > 0 || !!app.ship || generalMap.realm===s;
  // while you command or your troops are fighting, decision cards and notices wait as a pill, and the card's clock stops
  const fighting = companiesOf(s, 0).some(c => s.time - c.fight < 5 && (Math.hypot(c.x - k.hx, c.y - k.hy) < 9 || (() => { const [x, y] = scr(c), f = freeWindow(); return x >= 0 && x <= f.w && y >= f.top && y <= f.bottom; })())), commanding /* only a fight near home or on screen folds the tracker and holds the cards */ = troops || (!!app.order && app.order.kind !== 'rally') || fighting;
  // a card tapped open from its pill is shown in full (the game pauses until it is answered); one that is only a pill keeps its time
  if (cardForced && (forcedNotice ? notice !== forcedNotice : !s.event && !pickCard(s))) { cardForced = false; forcedNotice = null; if (app.speed === 0 && speedBeforeCard) app.speed = speedBeforeCard; speedBeforeCard = 0; }
  // opening a sheet puts an oath, contract or act card back to its chip: it never sits on top of what you opened
  if (cardForced && !forcedNotice && !s.event && busy) { cardForced = false; pickSince = -1e9; if (app.speed === 0 && speedBeforeCard) app.speed = speedBeforeCard; speedBeforeCard = 0; }
  // Leave map controls in place when a scout triggers a decision on a phone.
  // Tapping its countdown opens the full card and pauses the simulation.
  const compactCard = shortScreen() || view.width < 600 || $('speed').classList.contains('open');
  const cardBusy = !cardForced && (busy || commanding || compactCard);
  const cardFrozen = !cardForced && (busy || commanding || firstPerson(s)); // its clock stops only while a sheet is open or you command or fight, not because the screen is short
  if (volleySpeed && app.order?.kind !== 'volley') { if (app.speed === 1) app.speed = volleySpeed; volleySpeed = 0; } // back to the speed you had before aiming
  if (cardFrozen && lastSimT >= 0 && s.time > lastSimT) { const dt = s.time - lastSimT; if (s.event) s.event.until += dt; if (s.bid) s.bid.until += dt; if (k.boonAt !== undefined) k.boonAt += dt; } lastSimT = s.time;
  const pc = s.event || notice?.urgent ? null : pickCard(s);
  if (pc && pc.key !== pickKey) { pickKey = pc.key; pickSince = performance.now(); }
  if (app.speed === 0 && performance.now() - pickSince < PICK_FOLD) pickSince = performance.now(); // nothing folds away while the realm waits
  const pickBusy = cardBusy || (!cardForced && performance.now() - pickSince > PICK_FOLD);
  const appEl = $('app'); appEl.classList.toggle('busy', busy || troops); appEl.classList.toggle('selmode', troops && !app.tab && !app.place); appEl.classList.toggle('mapmode', mapMode); appEl.classList.toggle('cardup', (!cardBusy && !!(s.event || notice)) || (!!pc && !pickBusy));
  if (pausedConstruction && (app.speed || s.time !== pausedConstruction.at || !getB(s, pausedConstruction.id))) {
    feed.read(pausedConstruction.toast);
    pausedConstruction = undefined;
  }
  // Bound the map of tap targets to current news, including paused play.
  if (toastAt.size > 200) for (const n of toastAt.keys()) if (n <= shownToast - 150) { toastAt.delete(n); openToast.delete(n); }
  for (let i = liveToasts.length - 1; i >= 0; i--) if (now - liveToasts[i].at > (openToast.has(liveToasts[i].n) || liveToasts[i].extended ? 10000 : 4500)) liveToasts.splice(i, 1);
  updateRaids(s);
  const warnHint = liveToasts.some(x => x.kind === 'warn');
  // decision card and announcements: a full card when the map is free, a small pill under the top bar while a sheet is open
  // a card never lands under a finger that has just used the speed or home buttons it would cover
  const ev = now - floatTapAt < 900 ? null : s.event; const evEl = $('event'); let pill = '';
  const pick = now - floatTapAt < 900 ? null : pc; pickShown = ''; pillIsNotice = false;
  if (!notice && noticeQ.length && (s.tut < 0 || s.tut >= STEPS.length || noticeQ[0].urgent) && (noticeQ[0].urgent || now - noticeEnd >= NOTICE_GAP * 1000)) { notice = noticeQ.shift()!; notice.at = now; }
  // round 7: a news pill that sits over the map (a sheet is open, you command, or the screen is short) never waits for ever for a tap: after 8 s it folds away, unless it is urgent
  if (notice && !notice.urgent && cardBusy && !ev && !(cardForced && notice === forcedNotice) && now - (notice.pillAt ??= now) > 8000) { notice = null; noticeEnd = now; }
  if (notice) { if (cardFrozen || ev || (cardForced && notice === forcedNotice)) notice.at = now; else if (now - notice.at > (cardBusy ? 15000 : 9000)) { notice = null; noticeEnd = now; } } // the time runs only while it can be read (as a card, or as a pill on a short screen); one tapped open waits for its OK; then the next in line
  evEl.className = 'parch';
  if (ev && cardBusy) {
    evEl.style.display = 'none'; last.event = '';
    const title = esc(EVENTS[ev.id].title);
    const timer = (cardFrozen ? '⏸ ' : '') + Math.max(0, Math.ceil(ev.until - s.time)) + 's';
    // While setting a course, share one row with a live warning. Both
    // messages still open independently, including the paused decision.
    pill = app.ship && view.width < 600 && warnHint
      ? `<button class="toast warn fleet-event" data-a="evopen" id="evpill"><span><b>${title}</b><br>${timer} · <u>Decide</u> ›</span></button>`
      : `<button class="toast warn" data-a="evopen" id="evpill"><img src="${img(EVENTS[ev.id].pic ?? 'ev_' + ev.id)}" alt="" onerror="this.remove()"><span><b>${title}</b>${view.width < 460 ? '<br>' : ' · '}${timer} · <u>Decide</u> ›</span></button>`;
  }
  else if (ev) { const d = EVENTS[ev.id]; evEl.style.display = ''; const pct = Math.min(100, Math.max(0, (ev.until - s.time) / 45 * 100));
    if (set('event', `<div class="pic" style="background-image:url(${img(EVENTS[ev.id].pic ?? 'ev_' + ev.id)})"><h3>${esc(d.title)}</h3></div><div class="timer"><u id="evt"></u></div><p>${esc(d.text(s, ev.data))}</p><div class="ch">${d.choices.map((c, i) => evChoice(s, k, c, i, ev.data)).join('')}</div>`)) sfx.card(ev.id + ev.until);
    const u = document.getElementById('evt'); if (u) u.style.width = pct + '%';
  }
  else if (pick && !pickBusy && !(cardForced && forcedNotice)) { evEl.className = 'parch pick'; evEl.style.display = ''; pickShown = pick.key; if (notice) notice.at = now;
    if (set('event', pickHtml(s, k, pick))) sfx.card(pick.key);
    const u = document.getElementById('evt'); if (u && pick.until !== undefined) u.style.width = Math.max(0, Math.min(100, (pick.until - s.time) / Math.max(1, pick.until - pick.at) * 100)) + '%';
  }
  else if (notice && !notice.urgent && !(cardForced && notice === forcedNotice) &&
    (currentBattles(s).length || (!notice.reward && warnHint &&
      (app.ship || (app.selB && getB(s,app.selB)?.type==='harbor'))))) { notice.at = now; evEl.style.display = 'none'; last.event = ''; } // ordinary news waits while the battle chip is up
  else if (notice && now - floatTapAt >= 900 && cardBusy) { evEl.style.display = 'none'; last.event = ''; pillIsNotice = true; pill = notice.reward
    ? `<button class="toast receipt" data-a="evopen" id="evpill"><span><b>${esc(notice.title)} ›</b><br>${esc(notice.reward)}</span></button>`
    : `<button class="toast ${notice.urgent ? 'bad' : 'warn'}" data-a="evopen" id="evpill"><span><b>${esc(notice.title)}</b> · tap to read ›</span></button>`; }
  else if (notice && now - floatTapAt >= 900) { evEl.style.display = ''; set('event', notice.html); }
  else { evEl.style.display = 'none'; last.event = ''; }
  if (pick && pickBusy && !pill) pill = `<button class="toast warn" data-a="evopen" id="evpill"><img src="${img(pick.pic)}" alt=""><span><b>${esc(pick.title)}</b>${view.width < 460 ? '<br>' : ' · '}${pick.until !== undefined ? Math.max(0, Math.ceil(pick.until - s.time)) + 's · ' : ''}<u>Decide</u> ›</span></button>`;
  { const ck = evEl.style.display === 'none' ? '' : ev ? 'e' + ev.id + ev.until : pickShown ? pickShown : notice ? 'n' + notice.born : ''; if (ck !== cardKey) { cardKey = ck; if (ck) cardAt = now; } }
  // One lane, most pressing first. Only a new toast slides in: the list is rebuilt several times a second (the battle chip), which used to restart every toast's fade.
  const phone = innerWidth < 600 || innerHeight < 500, raid = raidChip(s), loot = lootChip(s), battle = battleChip(s);
  watchReturn(s);
  const hints = liveToasts.map(x => openToast.has(x.n) ? x.html.replace('class="toast ', 'class="toast open ') : x.html); /* an answer to a tap rides above the event pill, so it is always seen */
  const quietLane = !phone || !(battle || raid || hints.length || s.event || notice || (pc && !pickBusy));
  // A thief can be intercepted (or disappear in fog) while the warning is queued.
  // Keep the news but retire the shortcut as soon as the carrier leaves sight.
  for (const item of feed.items) {
    if (item.go?.a.startsWith('supplies:') && !visibleCarrier(s, +item.go.a.slice(9))) {
      delete item.go;
    }
  }
  const picked = feed.pick(now, phone ? 1 : 3, quietLane ? phone ? 1 : 2 : 0);
  const urgent = picked.filter(i => i.tier === 'alert' || i.tier === 'decide'), passing = picked.filter(i => !urgent.includes(i) && (!phone || !urgent.length || i.kind === 'receipt')).slice(0, phone ? 1 : Math.max(0, 3 - urgent.length));
  const card = (i: NewsItem) => { const h = toastHtml(i, i.cnt, i.tier); return i.vis < 280 ? h.replace('class="toast ', 'class="toast fresh ') : h; };
  const thief=!s.multiplayer&&!busy&&!app.selE&&!troops&&s.companies.find(c=>
    c.stolen&&c.hp>0&&!inspectedCarriers.has(c)&&isVisible(s,Math.floor(c.x),Math.floor(c.y)));
  const find=thief?`<button class="toast bad find-sack" data-a="supplies:${thief.id}">Stolen supplies · Find ›</button>`:'';
  const rows: { html: string; item?: NewsItem }[] = [find,...hints, raid, loot, battle, pill].filter(Boolean).map(html => ({ html }));
  rows.push(...[...urgent, ...passing].map(item => ({ html: card(item), item })));
  // Phones fold the lane to its first row, but a decision waiting and fresh danger are never folded away.
  const must = rows.filter((r, i) => i === 0 || r.html === pill || r.item === urgent[0] && !!r.item);
  const hidden = rows.length - must.length;
  const folding = hidden > 0 && now > laneUntil && phone;
  const drawn = (folding ? must : rows).flatMap(r => r.item ? [r.item] : []);
  const covered = $('screen').classList.contains('on') || appEl.classList.contains('hero-active') || !!appEl.querySelector(':scope > .court');
  feed.shown(covered ? [] : drawn, now, n => openToast.has(n));
  const waiting = feed.unread(s.time, drawn), danger = waiting.some(i => i.tier === 'alert');
  const journal = waiting.length ? `<button class="toast more" data-a="tmore" id="tmore" aria-label="${waiting.length} unread warnings and decisions. Read the news"><span>News</span><b class="${danger ? 'news-alert' : 'news-count'}">${waiting.length > 9 ? '9+' : waiting.length}</b></button>` : '';
  const tip = !rows.length && !journal ? tipHtml(s, k, busy || commanding || !!ev || !!notice || !!pickShown) : '';
  set('toasts', folding
    ? `<div class="lane">${must[0].html}<button class="lane-n" data-a="lane" id="lane-more" aria-label="Show ${hidden} more">+${hidden}</button></div>${must.slice(1).map(r => r.html).join('')}`
    : rows.map(r => r.html).join('') + journal + tip);
  // direct command: the bar, and the select-all / deselect buttons beside the map
  if (!app.sel.length) { addMode = false; orderPanel = ''; }
  if (!pressed($('cmd'))) {
    const chips = $('cmd').querySelector('.kchips:not(.solo-roster)');
    const roster = $('cmd').querySelector('.solo-roster');
    const nearby = $('nearby-units');
    const extra = $('order-extra');
    const html = app.place ? '' : cmdBar(s);
    if (set('cmd', html)) {
      const panel = $('order-extra');
      if (nearby && $('nearby-units')) $('nearby-units').scrollLeft = nearby.scrollLeft;
      if (panel && panel.className === extra?.className) {
        panel.scrollTop = extra.scrollTop;
        const row = panel.querySelector('.kchips:not(.solo-roster)');
        if (row && chips) row.scrollLeft = chips.scrollLeft;
        const list = panel.querySelector('.solo-roster');
        if (list && roster) list.scrollLeft = roster.scrollLeft;
      }
    }
  }
  if(generalMap.realm===s && generalMap.focus){
    const g=generals(s)[0];focusRiver(g.x,g.y);generalMap.focus=false;
  }
  if(!isBoxActive()){ const sk = app.sel.join(','); if (sk !== selKey && performance.now() - selAt > 520) { // after a pause, so a double tap is not spoilt by the camera moving under it
    selKey = sk; const cs = selected(s); if (cs.length) keepTileVisible(Math.floor(cs.reduce((a, c) => a + c.x, 0) / cs.length), Math.floor(cs.reduce((a, c) => a + c.y, 0) / cs.length)); } } // the bar that just appeared must not hide the troops it commands
  { const n = companiesOf(s, 0).length, show = n > 0 && !troops, sa = $('selall'); if (sa.hidden === show) sa.hidden = !show;
    const aa = $('armyall'), bq = $('boxq'), total=n+Number(canLeadArmy(s,0));
    if (aa.hidden === show) aa.hidden = !show; if (aa.dataset.n !== String(total)) { aa.dataset.n = String(total); aa.querySelector('i')!.innerHTML = '<span>All </span>army ' + total; }
    const showBox = show && (!isFine()||navigator.maxTouchPoints>0); if (bq.hidden === showBox) bq.hidden = !showBox; bq.classList.toggle('on', app.boxNext); bq.setAttribute('aria-pressed',String(app.boxNext)); }
  // the sheet: keep each card row where the finger left it, and start a different sheet from its top
  const sh = $('sheet'); const row = sh.querySelector('.cards') as HTMLElement | null; if (row && row.id) rowX[row.id] = row.scrollLeft;
  const kind = app.place ? 'place' : app.order ? 'order' : app.breakdown ? 'b:' + app.breakdown : app.selB ? 'sel' + app.selB : app.tab + (app.tab === 'army' ? app.selC : '');
  const holdSheet = kind === sheetKind && (sheetTouch || now - sheetScrollAt < 180);
  const newConfirmation = armed?.key === 'demolish:' + app.selB && !$('keepit');
  let sheetNew = false;
  if (!holdSheet && set('sheet', sheet(s, k))) { sheetNew = true; const r2 = sh.querySelector('.cards') as HTMLElement | null; if (r2 && r2.id && rowX[r2.id]) r2.scrollLeft = rowX[r2.id]; }
  if (kind !== sheetKind) { sheetKind = kind; sh.scrollTop = 0; sheetNew = true; }
  if (sheetNew) sh.dataset.panel = kind.split(':')[0].replace(/\d+$/, '');
  if (sheetNew) { snapSheet(sh, kind); syncSheetControls(); setTimeout(() => snapSheet(sh, kind), 350); } /* again once the pictures have their size */
  // A storage warning can push both confirmation buttons below the fold.
  if (newConfirmation && sheetNew) $('keepit')?.scrollIntoView({block:'nearest',behavior:'instant'});
  const threat = s.companies.some(c => c.owner !== 0 && hostile(s, 0, c.owner) && !(c.owner < 0 && c.order.kind === 'hold') /* outlaws guarding their lair or a road project do not come for you */ && Math.hypot(c.x - k.hx, c.y - k.hy) < 9) || Object.keys(k.warn).some(key => key.startsWith('atk') && s.time - k.warn[key] < 20);
  if (threat || raidLog.length) scoutView = undefined;
  missionRefresh(s, k, { busy: busy || commanding || threat, mapMode, card: (!cardBusy && !!(s.event || notice)) || !!pickShown }); // while you command, fight or are threatened, the tracker folds to one row
  tutorial(s, k);
  rewardBanner($('screen').classList.contains('on') || $('event').style.display !== 'none');
  syncHud(kind, t ? Math.min(1,k.rprog/tc) : -1, t?.name??'');
  // tell the CSS how tall the top bar and the steward card are, so toasts and the card never sit under them
  const tutEl = $('tut'); const lk = $('top').offsetHeight + ':' + (tutEl.classList.contains('on') ? tutEl.offsetHeight + 6 : 0) + ':' + $('bottom').offsetHeight + ':' + $('mis').offsetHeight;
  if (lk !== layoutKey) { karAt = -1e9; layoutKey = lk; const [a, b] = lk.split(':'); appEl.style.setProperty('--topH', a + 'px'); appEl.style.setProperty('--tutH', b + 'px'); appEl.style.setProperty('--botH', lk.split(':')[2] + 'px'); appEl.style.setProperty('--misH', lk.split(':')[3] + 'px'); }
  frameCommandShelf(k);
  // Keep a raid at the top from first warning through contact. If other
  // news changes sides to clear a fight, wait for the player's press to end.
  if (!pressed($('toasts'))) {
    const fight = currentBattles(s)[0], f = freeWindow();
    appEl.classList.toggle('toastlow', !raidLog.length && !!fight && scr(fight)[1] < (f.top + f.bottom) / 2);
  }
  // A battle banner below the fight must not hide every ring and health bar above it.
  const upperToasts = !isWide() && !appEl.classList.contains('toastlow') && $('toasts').childElementCount;
  app.hudBottom = (app.place || s.ships?.length) && !isWide() ? $('bottom').getBoundingClientRect().top : Infinity;
  app.hudTop = Math.max($('top').getBoundingClientRect().bottom, upperToasts ? $('toasts').getBoundingClientRect().bottom : 0);
  if (scoutView) scoutView.area = riverWindow();
  if (app.place && !isWide()) app.hudTop = Math.max(app.hudTop, $('mis').getBoundingClientRect().bottom, document.getElementById('clock')?.getBoundingClientRect().bottom ?? 0);
  if (app.sail==='trade' || (app.ship && selectedShip(s)?.order.kind==='trade')) measureTradePanels();
  // a chosen tile must never end up under the placement bar
  const pk = app.place && app.place.x >= 0
    ? [app.place.x, app.place.y, Math.round(app.hudBottom), innerWidth, innerHeight].join(',') : '';
  if (pk !== placeKey) {
    placeKey = pk;
    if (pk) keepTileVisible(app.place!.x, app.place!.y);
  }
}
export function resetUI() { deciding=undefined; $('app').classList.remove('tabs-open'); clearShip(); shelfView=undefined;
  pausedConstruction = newBuilding = undefined;
  targetHint = null;
  lastSpeed = app.speed || 1; volleySpeed = 0;
  addMode = false; orderPanel = '';
  selectionTools.reset();
  generalMap.select(null);generalMap.army=null;
  app.sel = []; app.selE = 0; app.boxNext = false; siegeAsk = null; app.ask = null; app.lasso = null;
  tutB = false; stagedAt = ''; tutSeen = -2; tutFold = false; resetMissionUI(); resetRewards();
  // A new realm reuses company and message IDs and starts its clock over at zero.
  follow = undefined;
  scoutView = undefined;
  watchOrder=undefined;
  news = []; shownToast = app.s?.toastN ?? 0; liveToasts.length = 0; feed.reset(); answers.clear();
  openToast.clear(); toastAt.clear();
  for (const t of app.s?.toasts ?? []) feed.add(t, 0, true); // the saved reign's news is in the log, already read
  raidLog.length = 0; seenBattle.clear(); alertAt = -1e9;
  selKey = ''; selHintUntil = 0; lastOwnTap = { id: 0, at: 0 };
  cardKey = ''; cardForced = false; forcedNotice = notice = null; noticeQ.length = 0; pickKey = pickShown = '';
  lastSimT = -1; speedBeforeCard = 0; noticeEnd = -1e9;
  armed = null; placeInfo = false; builtHere = 0; sheetKind = ''; placeKey = '';
  $('app').classList.remove('hudoff'); $('speed').classList.remove('open');
  for (const key of Object.keys(rowX)) delete rowX[key];
  for (const key of Object.keys(last)) delete last[key];
}

function menuSheet(s: State) {
  return `${head('Menu', 'ui_menu', '', true)}
    <div class="list menu-grid">
      <button class="item" data-a="mis" id="menu-mission"><img class="ic" src="${img('ui_goal')}" alt=""><span class="t"><b>Your mission</b>Goals and rewards</span></button>
      <button class="item" data-a="tmore" id="menu-news"><img class="ic" src="${img('ui_realm')}" alt=""><span class="t"><b>Recent news</b>Find events</span></button>
      <button class="item" data-a="settings" id="menu-settings"><img class="ic" src="${img('ui_settings')}" alt=""><span class="t"><b>Settings</b>Time &amp; weather</span></button>
      <button class="item" data-a="quit"><img class="ic" src="${img('ui_home')}" alt=""><span class="t"><b>Save and leave</b>Back to title</span></button>
      ${sagaInvite(s, 'menu')}
      ${s.tut >= 0 ? '<button class="item menu-link" data-a="tutskip" id="menu-skip">Skip tutorial</button>' : ''}
      <button class="item menu-link" data-a="brief" id="menu-brief">Mission briefing</button>
      <button class="item menu-link" data-a="about" id="menu-about">About &amp; privacy</button>
      ${isFine() || isWide() ? `<button class="item menu-link" data-a="keys" id="menu-keys" aria-expanded="${keysOpen}"><span class="t"><b>Keyboard and mouse</b>${keysOpen ? KEYS_HELP : ''}</span></button>` : ''}
      <button class="item" data-a="sound" role="switch" aria-checked="${app.settings.sound}"><img class="ic" src="${img('ui_sound')}" alt=""><b>Sound</b>${switchMark(app.settings.sound)}</button>
      ${volumeRow('music', 'menu')}${volumeRow('sfx', 'menu')}
    </div>
    <div class="menu-summary">
      <b>${paceName(s.limit)} reign · ${s.limit / 60} min</b> <span>Map seed ${s.seed}</span>
      <p>Take every rival keep, finish the Great Cathedral or complete The Flowering. At the time limit, highest prestige wins.</p>
    </div>`;
}
function head(title: string, icon?: string, tools = '', scroll = false) {
  const more = scroll ? '<button id="sheet-scroll" data-a="sheet-scroll" aria-controls="sheet" hidden>More ↓</button>' : '';
  return `<h2>${icon ? `<img src="${img(icon)}" width="28" height="28" alt="">` : ''}${title}${tools}${more}<button class="x" data-a="close" aria-label="Close">×</button></h2>`;
}
function kv(parts: [string, number][], unit: string, perMin = true) { return parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span>${v === 0 ? '' : `<b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(perMin ? v * 60 : v).toFixed(perMin ? 1 : 0)}${unit}</b>`}</div>`).join(''); }

function sheet(s: State, k: Kingdom): string {
  const r = k.rates;
  if (app.place) return placeBar(s, k);
  if (app.order) return orderBar();
  if (app.breakdown === 'goal') return head('Next goal', 'ui_goal', '', true) + goalSheetHtml(s);
  if (!s.multiplayer && app.breakdown.startsWith('steward-')) return head('Steward','ui_realm','<button class="fleet-open" data-a="tab:realm">Realm</button>',true) + stewardSheet(s,k,app.breakdown.slice(8),costHtml);
  if (app.breakdown) return breakdown(s, k, app.breakdown);
  if (app.selB) { const b = getB(s, app.selB); if (b) return buildingSheet(s, k, b); app.selB = 0; }
  switch (app.tab) {
    case 'build': return buildSheet(s, k);
    case 'army': return armySheet(s, k);
    case 'banners': return head('Banners','ui_army','<button class="fleet-open" data-a="tab:army">Army</button>',true)+bannerSheet(s,selected(s));
    case 'fleet': return head('River fleet','ui_fleet','<button class="fleet-open" data-a="tab:army">Army</button>', true) + fleetSheet(s,costHtml);
    case 'learn': return learnSheet(s, k);
    case 'realm': return realmSheet(s, k);
    case 'menu': return menuSheet(s);
  }
  void r; return '';
}

/** The loyalty chip: where it stands, what pulls it down, what it risks, and the few things that lift it right now (each a button). */
function loyaltyBody(s: State, k: Kingdom): string {
  const r = k.rates, L = k.loyalty, tgt = Math.round(r.loyTarget), dir = r.loyTarget < L - 0.6 ? 'falling' : r.loyTarget > L + 0.6 ? 'rising' : 'steady';
  const drags = loyaltyDrags(k, 3), cot = Math.max(1, countOf(s, 0, 'cottage', true)); type Act = { gain: number; label: string; hint: string; a: string; id: string; ok: boolean; why?: string };
  const acts: Act[] = [];
  if (k.tax > 0) acts.push({ gain: k.tax === 2 ? 12 : 7, label: k.tax === 2 ? 'Lower taxes to Fair' : 'Lower taxes to Light', hint: `+${k.tax === 2 ? 12 : 7} loyalty now, ${((taxTerms(k).income-taxTerms(k,k.tax-1).income)*60).toFixed(1)} less gold/min`, a: `tax:${k.tax - 1}`, id: 'ly-tax', ok: true });
  const fw = canFeast(s, k); acts.push({ gain: FEAST.loy, label: 'Hold a feast', hint: fw ? fw : `+${FEAST.loy} loyalty for a while, costs ${feastCost(s, k)} food`, a: 'feast', id: 'ly-feast', ok: !fw, why: fw });
  const fe = k.era >= 1 ? civicWhy(s, k, 'festival') : 'Needs the Feudal Age.'; if (k.era >= 1) acts.push({ gain: 14, label: 'Hold a festival', hint: fe ? fe : `+14 loyalty for a while, costs ${Object.entries(civicCost(s, k, 'festival')).map(([n, v]) => v + ' ' + n).join(', ')}`, a: 'civic:festival', id: 'ly-festival', ok: !fe, why: fe });
  if (k.edict === 'war') acts.push({ gain: 8, label: 'End War Footing', hint: '+8 loyalty, troops hit 20% softer again', a: 'edict:none', id: 'ly-edict', ok: true });
  if (k.starving || k.res.food < 30) acts.push({ gain: k.starving ? 25 : 4, label: 'Feed the people: build a farm', hint: k.starving ? 'Starvation costs 25 loyalty' : 'Food is nearly gone', a: 'build:farm', id: 'ly-farm', ok: true });
  const alms = k.era >= 1 ? s.buildings.find(b => b.owner === 0 && b.type === 'cottage' && isDone(b) && (b.tier ?? 1) === 1 && b.up === undefined) : undefined;
  if (alms) acts.push({ gain: 6 / cot, label: 'Make an almshouse', hint: `Pick a cottage, then Almshouse: its score +6 (about +${(6 / cot).toFixed(1)} for the realm each)`, a: `ly-up:${alms.id}`, id: 'ly-alms', ok: true });
  if (countOf(s, 0, 'monastery', true) < 5) acts.push({ gain: 1, label: 'Build a monastery', hint: '+1 loyalty each, up to 5; it also nudges nearby cottages', a: 'build:monastery', id: 'ly-mon', ok: true });
  acts.push({ gain: 2, label: 'Build cottages beside a market or monastery', hint: 'A cottage there scores high; one beside a mine, quarry or barracks scores low', a: 'build:cottage', id: 'ly-cot', ok: true });
  if ((r.idle ?? 0) > LABOUR.settle) acts.push({ gain: Math.min(LABOUR.idleLoyMax, ((r.idle ?? 0) - LABOUR.settle) * LABOUR.idleLoy), label: 'Give idle hands work: build a farm or quarry', hint: `${r.idle} people have no job`, a: 'build:farm', id: 'ly-idle', ok: true });
  if (r.parts.loyalty.some(p => p[0] === 'War weariness' && p[1] < -2)) acts.push({ gain: 5, label: 'Make peace', hint: 'War weariness fades slowly once the fighting stops: open Realm', a: 'tab:realm', id: 'ly-peace', ok: true });
  const top = acts.filter(x => x.ok).sort((a, b) => b.gain - a.gain).slice(0, 3); const later = acts.filter(x => !x.ok && x.why).slice(0, 1);
  const lose = L < LOYALTY.riot ? `<p class="note" style="color:#8a2a20"><b>Riots have begun:</b> every ~22 seconds rioters burn one building (never the keep or cathedral) and no settlers come. Output is at ${Math.round((0.7 + 0.006 * L) * 100)}%.</p>` : `<p class="note">Can low loyalty lose the game? Not by itself: the keep and cathedral never burn from it. Below ${LOYALTY.riot} rioters burn a building every ~22 s, no settlers come and output falls, which leaves you easy prey for a rival.</p>`;
  const dr = drags.length ? drags.map(([n, v]) => `<div class="kv"><span>${esc(n)}</span><b class="n">−${Math.abs(Math.round(v * 10) / 10)}</b></div>`).join('') : '<p class="note" style="margin:0">Nothing is pulling it down right now.</p>';
  const btn = (x: Act) => `<button class="btn wide ly" data-a="${x.a}" id="${x.id}"><span>${x.label}<small>${esc(x.hint)}</small></span></button>`;
  return `<div class="lyhead"><b>${Math.round(L)}</b><span>of 100, ${dir}${dir !== 'steady' ? ` toward ${tgt}` : ''}. People work at ${Math.round((0.7 + 0.006 * L) * 100)}% and pay ${Math.round((0.6 + 0.008 * L) * 100)}% of their taxes.</span></div>
    <label class="f" style="margin-top:2px">Pulling it down now</label>${dr}
    <label class="f">What lifts it</label>${top.map(btn).join('') || '<p class="note">Nothing is available right now.</p>'}${later.map(x => `<p class="note" style="margin:2px 0">${esc(x.label)}: ${esc(x.why!)}</p>`).join('')}${lose}
    <label class="f">Everything that counts</label>${kv(r.parts.loyalty, '', false)}<div class="kv tot"><span>Heading toward</span><b>${tgt}</b></div>`;
}
let news: NewsItem[] = [];
function newsSheet(s: State): string {
  const row = (t: NewsItem) => {
    const located = t.x !== undefined && t.y !== undefined && s.explored[t.y * s.w + t.x];
    const tag = located ? 'button' : 'div';
    const kind = t.tier === 'alert' ? 'Alert' : t.tier === 'decide' ? 'Your decision' : t.tier === 'loss' ? 'Loss' : t.tier === 'reward' ? 'Good news' : 'Dispatch';
    return `<${tag} class="item${t.tier === 'alert' ? ' urgent' : ''}"${located ? ` data-a="newsat:${t.n}"` : ''}>
      <span class="t"><b>${t.read ? '' : '<em class="unread">New</em> '}${fmtTime(t.t)} · ${esc(t.title || kind)}${t.cnt > 1 ? ` ×${t.cnt}` : ''}</b>${esc(t.text)}${located ? '<i class="go">Show on map ›</i>' : ''}</span>
    </${tag}>`;
  };
  const rows = NEWS_GROUPS.map(([name, tiers]) => { const of = news.filter(t => tiers.includes(t.tier)).sort((a, b) => b.t - a.t); return of.length ? `<h3 class="news-group">${name} <small>${of.length}</small></h3>${of.map(row).join('')}` : ''; }).join('');
  return head('Recent news', 'ui_realm') + (rows ? `<div class="list" id="news-list">${rows}</div>` : '<p>Your heralds have no news yet.</p>');
}
function breakdown(s: State, k: Kingdom, key: string): string {
  if (key === 'news') return newsSheet(s);
  if (key.startsWith('helm-')) return head('Orders','ui_fleet','<button class="fleet-open" data-a="tab:fleet">Fleet</button>',true) + helmSheet(s,Number(key.slice(5)));
  const r = k.rates; let body = '';
  if (key === 'pop') body = `<p>People fill jobs. Homes let more people settle; they come while there is food and loyalty is above 25.</p>
    <div class="kv"><span>People</span><b>${k.pop}</b></div><div class="kv"><span>Room in homes</span><b>${r.popCap}</b></div><div class="kv"><span>Jobs to fill</span><b>${r.need}</b></div>
    <div class="kv tot"><span>Jobs filled</span><b class="${r.staff < 1 ? 'n' : 'p'}">${Math.round(r.staff * 100)}%</b></div>
    <div class="kv"><span>Idle, working as labourers</span><b class="${(r.idle ?? 0) > 0 ? 'p' : ''}">${r.idle ?? Math.max(0, k.pop - r.need)}${(r.labour ?? 1) > 1 ? ` · building +${Math.round(((r.labour ?? 1) - 1) * 100)}% faster` : ''}</b></div>${s.time < k.plagueUntil ? `<div class="kv"><span>Plague: ${sickCottages(s, 0)} ${sickCottages(s, 0) === 1 ? 'house' : 'houses'} sick</span><b class="n">${k.plagueDead ?? 0} dead of at most ${k.plagueCap ?? '?'}</b></div><p class="note" style="color:#8a2a20">No settlers come while the plague lasts; they return when it has passed.${countOf(s, 0, 'infirmary', true) ? '' : ' An infirmary near your cottages contains it.'}</p>` : ''}
    ${s.multiplayer?'':'<button class="sw-link" data-a="steward:jobs">Set worker priorities ›</button>'}
    <p class="note">${r.staff < 1 && k.pop >= r.popCap - 2 ? 'There are more jobs than workers. Build cottages, or make some townhouses.' : r.staff < 1 && s.time < k.plagueUntil ? `There are more jobs than workers: the plague has emptied houses, and ${r.popCap - k.pop} beds stand free. Settlers fill them once it has passed.` : r.staff < 1 ? `There are more jobs than workers, but ${r.popCap - k.pop} beds stand free: settlers are on their way (one every few seconds while there is food and loyalty is above 25).` : k.starving ? 'No one settles while the people starve.' : k.loyalty < 25 ? 'No one settles in a realm in revolt.' : (r.idle ?? 0) >= LABOUR.settle ? `<b>Settlers have stopped coming:</b> ${r.idle} people already have no work. Build workplaces (farms, quarries, mines, monasteries) to give them jobs. Past ${LABOUR.settle} idle, each idle hand costs a little loyalty.` : k.pop >= r.popCap ? 'Homes are full. Build cottages, or make some townhouses, to grow.' : 'New settlers are arriving.'} People without a job are labourers: they speed every building site, upgrade and the cathedral's masons. Each company you train takes 2 people.</p>`;
  else if (key === 'loyalty') body = loyaltyBody(s, k);
  else { const net = key === 'learning' ? r.learning : r.net[key as ResKey]; const have = key === 'learning' ? '' : `<div class="kv"><span>In store</span><b>${num(k.res[key as ResKey])}${key === 'food' ? ' / ' + r.foodCap : key === 'gold' ? '' : ' / ' + storeCap(s, k)}</b></div>`;
    const cap = key==='food' ? r.foodCap : key==='gold'||key==='learning' ? Infinity : storeCap(s,k);
    const full = net>0 && k.res[key as ResKey]>=cap;
    const overflow = full ? '<div class="kv tot"><span>Storage full</span><b>+0 stored</b></div><p class="note">Spend supplies or build a granary to make room.</p>' : '';
    body = `${have}${key === 'gold' ? wagesNote(k) : ''}${overflow}${key === 'food' ? feastRow(s, k) : ''}${key === 'gold' ? goldUses(s, k) : ''}${TRADE_RES.includes(key as ResKey) ? tradeRows(s, k, [key as ResKey], true) : ''}${kv(r.parts[key], '')}<div class="kv tot"><span>${full?'Surplus per minute':'Each minute'}</span><b class="${net >= 0 ? 'p' : 'n'}">${net >= 0 ? '+' : '−'}${Math.abs(net * 60).toFixed(1)}</b></div><p class="note">Output also rises and falls with loyalty (now ×${(0.7 + 0.006 * k.loyalty).toFixed(2)}).${key === 'food' && net < 0 ? ' You are eating more than you grow.' : ''}</p>`; }
  return head(NAME[key] ?? key, ICON[key]) + body;
}

function buildSheet(s: State, k: Kingdom): string {
  const order=shelfOrder();
  let ready=0;
  const cards = order.map(t => { const un = unlockedB(k, t), c = costOfB(s, k, t), d = B[t]; const uniqueDone = d.unique && countOf(s, 0, t) > 0;
    const need = k.era < d.era ? ERA_NAMES[d.era] : d.tech && !has(k, d.tech) ? TECH[d.tech].name : '';
    const why = need && k.era >= d.era ? 'Learn ' + need : need;
    const affordable = canAfford(k, c);
    if (un && !uniqueDone && affordable) ready++;
    const action = uniqueDone ? 'disabled' : !un ? `aria-label="${d.name} needs ${need}. Show the next study"` : '';
    return `<button class="card${!un || uniqueDone ? ' lock' : ''}${un && !affordable ? ' poor' : ''}" data-a="build:${t}" ${action} id="card-${t}" title="${esc(d.name + ': ' + d.desc + (why ? ' (' + why + ')' : '')).replace(/"/g, '&quot;')}"><img class="sp" src="${img(buildingSprite(s, { type: t, owner: 0 }))}" alt=""><b>${d.name}</b>${un ? (uniqueDone ? '<small>Built</small>' : costHtml(k, c)) : `<small class="unlock">${why}&nbsp;›</small>`}${un && t === 'lumber' && woodless(s, k) && (c.stone || c.gold) ? '<small>Includes timber shortfall</small>' : ''}</button>`; }).join('');
  const pager = '<span class="shelf-controls"><button data-a="shelf:-1" aria-label="Previous buildings" aria-controls="cards">‹</button><span id="shelf-page" aria-live="polite"></span><button data-a="shelf:1" aria-label="Next buildings" aria-controls="cards">›</button></span>';
  const heading=order===BUILD_ORDER?'Build':'<span class="build-name">Build</span><button data-a="build-tabs" id="build-tabs" aria-controls="nav" aria-expanded="false">Tabs</button>';
  return head(heading, 'ui_build', (order===BUILD_ORDER?'':buildSections(ready))+pager, true) + (order===BUILD_ORDER?'':sectionBands) + `<div class="cards" id="cards">${cards}</div><p class="note" style="margin:0">Each repeat costs a little more.</p>`;
}
// While a building is being placed the sheet shrinks to this bar, so the map is free. The card list comes back with Back / Done.
// Both previews use the same set of legal tiles as a tap on the map.
function siteOptions(s:State, type:BType, sites:WorkSite[], chosen?:WorkSite) {
  if (!sites.length || !foundingSite(s,type,sites[0].x,sites[0].y)) return '';
  const best = bestSite(s,sites);
  const buttons = (['local','frontier'] as const).map(zone=>{
    const tile = bestSite(s,sites.filter(t=>foundingSite(s,type,t.x,t.y)===zone));
    if (!tile) return '';
    const local=zone==='local';
    const title=local?'Near keep':'Farther out';
    const bonus=foundingLabel(type,zone,s);
    return `<button type="button" id="${tile===best?'suggest':'suggest-'+zone}" data-a="suggest:${zone}"
      aria-pressed="${chosen===tile}" title="${title}: ${bonus}${local?', one fewer worker':''}">
      <b>${title} · ${Math.round(tile.v*60)}${tile.gain?' ✦':''}</b><small>${bonus}${local?', 1 fewer worker':''}</small></button>`;
  }).join('');
  return `<div class="site-choices" role="group" aria-label="Optional: where the first ${B[type].name} stands">${buttons}</div>`;
}
function placeBar(s: State, k: Kingdom): string {
  const p = app.place!, d = B[p.type], pc = placeTiles(s, p.type), c = costOfB(s, k, p.type), afford = canAfford(k, c), cot = p.type === 'cottage';
  const showV = !!d.out || cot; const unit = cot ? ' loyalty' : d.out ? ' ' + d.out + ' a minute' : ''; const chosen = p.x >= 0;
  const goal = app.goal?.type === p.type && app.goal.within < 99 ? app.goal : null;
  const sites = placementSites(s, p);
  const outside = chosen && goal && Math.hypot(p.x - goal.near[0], p.y - goal.near[1]) >= goal.within;
  const selected = chosen ? pc.list.find(t => t.x === p.x && t.y === p.y) : undefined;
  const options = !builtHere && !goal ? siteOptions(s,p.type,sites,selected) : '';
  const district = selected && foundingSite(s,p.type,p.x,p.y);
  const study = sites.find(t => t.gain)?.gain;
  const pct = Math.round(PRACTICE_BONUS * 100) + '%';
  const benefit = selected?.loss
    ? selected.loss === selected.gain ? 'Masonry slows until this quarry opens.' : 'Fills a hill. Removes your Masonry bonus.'
    : selected?.gain ? `✦ Study ${TECH[selected.gain].name} ${pct} faster once built.`
    : study && !chosen && !goal && showV ? `✦ Study ${TECH[study].name} ${pct} faster. Base ${d.out}/min.` : '';
  const guildSite = p.type==='market' && M.openingOf(s)==='cathedral' && (s.mis?.ch ?? 0)<3;
  const hint = p.type==='market' && pc.list.length ? (guildSite ? 'Guild quarter needs 3 cottages. Choose a 3+ site.' : 'Numbers count nearby cottages and open plots.') : options && !selected?.loss
    ? `Base ${d.out}/min${study && (!chosen || selected?.gain)?'<br>✦ Study '+TECH[study].name+' '+pct+' faster':''}`
    : benefit && !outside ? benefit : p.type==='harbor' ? !pc.list.length?'Claim a riverbank by building within two tiles of deep water.':chosen?'The pier faces the bank. Leave fords open.':'Tap highlighted water beside a bank.'
    : !pc.list.length ? (p.type === 'quarry' || p.type === 'mine' ? 'No free hill inside your lands. Build toward the hills to claim them.' : p.type === 'lumber' ? 'No free tile beside a forest in your lands. Build toward the woods.' : 'No free tile in your lands. Buildings claim the land two tiles around them.')
    : p.type === 'cathedral' ? CATH_RULES + (chosen ? ' Tap another tile to move it.' : ' Pick a spot near them.')
    : goal && !sites.length ? 'No free tile meets this objective. Make room near the marker.'
    : outside ? 'This site is outside the objective. Pick a gold tile to count.'
    : goal && !chosen && !builtHere ? `Pick a gold tile for this goal. ${esc(goal.label)}.`
    : chosen ? (cot ? 'Homes below the average score lower loyalty. Tap another tile to move it.' : 'Tap another tile to move it.') : !afford ? buildForecast(s,k,c)+'. Pick a site now.' : builtHere ? 'Built. Tap another glowing tile for one more, or Done.' : showV ? `Tap a tile to preview. Numbers show ${cot ? 'loyalty' : 'base ' + d.out + ' per minute'}.` : 'Tap a glowing tile.';
  let info = '', act = '';
  const y = chosen ? baseYield(s, k, { ...p, owner: 0 }) : null; const val = (v: number) => (cot ? v : v * 60).toFixed(cot ? 0 : 1);
  const workers = district==='local' ? Math.max(0,d.workers-1) : d.workers;
  if (placeInfo) info = `<div class="pinfo"><p>${d.desc}${workers ? ` Needs ${workers} worker${workers===1?'':'s'}.` : ''}</p>${y && y.parts.length ? y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${val(Math.abs(v))}</b></div>`).join('') + (showV ? `<div class="kv tot"><span>${cot ? 'Site loyalty' : 'Base yield'}</span><b>${val(y.v)}${unit}</b></div>` : '') : ''}</div>`;
  if (!s.multiplayer && placeInfo && chosen && p.type !== 'cathedral') info = info.replace('<div class="pinfo">','<div class="pinfo"><button class="sw-link" id="steward-queue" data-a="steward:queue">Plan this site</button>');
  if (placeInfo && d.out) info += '<p>Base yield includes completed studies. Staffing, loyalty, winter and edicts can change the final amount.</p>';
  if (options && placeInfo) {
    const trade = p.type==='lumber' ? 'Near the keep you get timber at once. Farther out your scribes learn faster.'
      : p.type==='quarry' ? 'Near the keep you get stone at once. Farther out the quarry earns gold.'
      : 'Near the keep the farm houses 2 more people. Farther out you may field one more company.';
    info += `<p>Only your first ${d.name} gets a bonus. Near the keep means within three steps: one fewer worker. Diagonals count as two steps.</p>
      <p>${trade} ${p.type==='farm'?'':'Goods fill the stores first; any excess sells for up to 5 gold.'} Bonuses start when construction finishes.</p>`;
  }
  if (p.type === 'harbor') {
    info = `<div class="yard-prices" aria-label="Ship prices">${(['cutter','barge'] as const).map(ship =>
      `<span>${ship === 'cutter' ? 'Cutter' : 'Barge'}${costHtml(k, SHIPS[ship].cost)}</span>`).join('')}</div>` + info;
  }
  if (chosen) { const ok = afford && !canPlace(s, k, p.type, p.x, p.y); const dl = cot ? cottageLoyDelta(s, k, p.x, p.y) : 0; const site = p.type === 'cathedral' ? (() => { const fake = { owner: 0, x: p.x, y: p.y } as Building; return ([['cottage:3:3', 'cottages'], ['market:1:3', 'market'], ['monastery:1:4', 'monastery']] as [string, string][]).map(([n, l]) => { const t = siteTask(s, fake, n)!; return `${l} ${Math.min(t[0], t[1])}/${t[1]}${t[0] >= t[1] ? ' ✓' : ''}`; }).join(' · '); })() : '';
    const route = p.type === 'harbor' && selected ? tradeRoute(s, {owner:0, x:p.x, y:p.y}) : null;
    const shortSite = guildSite && selected?.market && selected.market.homes + selected.market.plots < 3;
    const gives = !afford ? buildForecast(s,k,c) : shortSite ?
      `Only ${selected.v}/3 known cottage spaces · Try Best site` : selected?.market && y ?
      `${Math.round(y.v*60)} base gold/min · ${selected.market.homes} homes + ${selected.market.plots} plots` : district && y ?
      `${Math.round(y.v*60)} base ${d.out}/min · ${foundingLabel(p.type,district,s)}` : route ? (route.gold ? `Barge · ${route.gold} gold every ~${Math.ceil(route.seconds)}s` : 'Explore 3 river steps to trade') : site ? `near here: ${site}` : cot && y ? `${dl>=0?'+':'−'}${Math.abs(dl).toFixed(1)} loyalty vs planned homes · Site ${Math.max(-10,Math.min(12,y.v))}` : showV && y ? `Base yield · ${val(y.v)}${unit}` : '';
    act = `<div class="row act"><button class="btn go wide" data-a="confirm" id="confirm" ${ok ? '' : 'disabled'}>${afford ? 'Build ' + d.name + ' here' : needText(k, c, 'Not enough resources')}${gives ? `<small>${gives}</small>` : ''}</button></div>`; }
  const best = sites.reduce((v, t) => Math.max(v, t.v), -Infinity);
  const switchToStudy = study && showV && !selected?.gain &&
    (chosen && selected && selected.v >= best || !sites.some(t => t.gain && t.v >= best));
  const suggest = options ? '' : switchToStudy && !builtHere
    ? `<button class="btn sm go" data-a="suggest:study" id="suggest" title="Preview a site that speeds up ${TECH[study].name}">✦ Study</button>`
    : sites.length && (showV || goal) && !builtHere
    ? `<button class="btn sm${chosen ? '' : ' go'}" data-a="suggest" id="suggest" style="padding:4px 8px" title="Preview the ${showV ? 'highest scoring' : 'nearest matching'} site">${showV ? 'Best site' : 'Find site'}</button>`
    : '';
  // A second tap at the same point must still be a preview. Reserve the
  // full confirmation row before selecting a site, including Best site.
  if (!act && (options || suggest)) {
    act = `<div class="row act"><div class="plot-ready"><b>Choose a site</b><small>Preview a location before you build.</small></div></div>`;
  }
  return `<div class="pbar"><div class="row"><button class="pmain" data-a="pinfo" id="pinfo" aria-expanded="${placeInfo}" aria-label="About ${d.name}. ${hint.replace('<br>',' ')}"><img src="${img(buildingSprite(s, { type: p.type, owner: 0 }))}" alt=""><span class="t"><b>${d.name}</b>${costHtml(k, c)}<span class="note">${hint}</span></span><span class="i">${placeInfo ? '×' : 'i'}</span></button><div style="display:grid;gap:6px">${suggest}<button class="btn sm" data-a="build:${p.type}" id="pback">${builtHere ? 'Done' : 'Back'}</button></div></div>${options}${info}${act}</div>`;
}
// Same idea while an order waits for a tap on the map.
function orderBar(): string { const o = app.order!, kind = o.kind;
  const title = kind === 'amove' ? 'Advance' : kind === 'patrol' ? 'Patrol' : kind === 'rally' ? 'Rally point' : kind === 'volley' ? 'Volley' : 'Order';
  const note = kind === 'volley' ? `Tap within range or choose Best spot.` : kind === 'amove' ? 'Tap a destination. Fight foes on the way.' : kind === 'patrol' ? (o.x === undefined ? 'Tap the start of the patrol.' : 'Tap the other end of the patrol route.') : kind === 'rally' ? 'Tap the map where new companies should muster.' : 'Tap the map.';
  return `<div class="pbar"><div class="row"><div class="pmain"><img src="${img(kind === 'amove' ? 'ord_raid' : kind === 'rally' ? 'banner_0' : 'ord_hold')}" alt=""><span class="t"><b>${title}</b><span class="note">${note}</span></span></div>${kind === 'volley' ? '<button class="btn sm go" data-a="cmd:volleyauto" id="volley-auto">Best spot</button>' : ''}<button class="btn sm" data-a="ord:${kind}" id="pback">Cancel</button></div></div>`;
}

function buildingSheet(s: State, k: Kingdom, b: any): string {
  const d = B[b.type as BType], own = b.owner === 0, o = s.kingdoms[b.owner];
  let body = `<div class="row"><img src="${img(buildingSprite(s, b))}" width="72" height="72" alt="" style="object-fit:contain"><div class="grow"><p style="margin:0">${own ? d.desc : `Belongs to ${o.name}.`}</p><div class="bar ${b.hp / b.maxHp > 0.5 ? 'g' : 'r'}"><u style="width:${b.hp / b.maxHp * 100}%"></u></div></div></div>`;
  body += nowLine(s, k, b)+towerDuty(s,b);
  const founding = foundingBenefit(s,b);
  if (founding) {
    const local=founding==='local', ongoing=!local || b.type==='farm';
    const offer = ongoing || !isDone(b) ? ' · '+foundingLabel(b.type,founding,s,true) : '';
    body += `<p class="note">${local?'Near keep':'Farther out'}${offer}${isDone(b)?'':' on completion'}
      ${local?' · One fewer worker ('+siteWorkers(s,b)+' total)':''}</p>`;
  }
  if (own) {
    if (b.type === 'cathedral') body = cathedralBlock(s, k, b) + body;
    else if (!isDone(b)) body += `<p class="note">Under construction: ${Math.round(b.prog * 100)}%.</p><div class="row" style="margin:4px 0"><button class="btn${k.res.gold >= rushPrice(b) ? ' go' : ''} wide" data-a="rush" id="rush" ${!settling(b.id) && k.res.gold >= rushPrice(b) ? '' : 'disabled'}>Hire artisans to finish it now<small>${rushPrice(b)} gold${k.res.gold >= rushPrice(b) ? '' : ': not enough gold'}</small></button></div>`;
    else { body = (b.type === 'market' ? tradeRows(s, k, TRADE_RES, false) : '') + (TIERS[b.type as BType] ? upBlock(s, k, b) : '') + (b.type === 'keep' ? ruinsRow(s, k) + feastRow(s, k) + defenceRow(s, k, true, true, true) + tributaryRow(s, k) : b.type === 'market' ? defenceRow(s, k, false, true) : '') + body + (b.type === 'keep' ? civicBlock(s, k) : ''); // the primary action first, so it is never below the fold
      if (d.out || b.type === 'cottage') { const y = baseYield(s, k, b); body += y.parts.map(([l, v]) => `<div class="kv"><span>${esc(l)}</span><b class="${v >= 0 ? 'p' : 'n'}">${v >= 0 ? '+' : '−'}${Math.abs(b.type === 'cottage' ? v : v * 60).toFixed(b.type === 'cottage' ? 0 : 1)}</b></div>`).join('') + `<p class="note">${b.type === 'cottage' ? 'Loyalty from this cottage\'s surroundings.' : `Base yield per minute with studies and upgrades, before staffing (${Math.round(staffed(k,b.type) * 100)}%), loyalty, winter and edicts.`}</p>`; } }
    if ((b.type === 'keep' || b.type === 'barracks') && isDone(b)) body += `<div class="row" style="margin-top:8px"><button class="btn wide" data-a="rally" id="rally"><img src="${img('banner_0')}" width="24" height="24" alt="">${k.rally ? 'Move rally point' : 'Set rally point'}<small>where new companies muster</small></button>${k.rally ? '<button class="btn sm" data-a="rallyclr" id="rallyclr">Clear</button>' : ''}</div>`;
    if (b.type==='harbor'){
      if(isDone(b))body=harborPanel(s,b,costHtml)+body;
      if(b.launch||s.ships?.some(v=>v.home===b.id))body+='<p class="note">Demolition cancels construction. Ships without another reachable berth will be lost.</p>';
    }
    if (b.type==='keep')body+='<button class="btn wide" data-a="general">General · First person</button><button class="btn wide" data-a="tab:fleet">River fleet</button>';
    if (b.type !== 'keep' && isArmed('demolish:' + b.id)) {
      const storage = demolitionStorage(s,b);
      if (storage) {
        const { foodCap, yard, losses } = storage;
        const materials = yard === undefined ? '' : ` and ${yard} each of timber, stone and iron`;
        const warning = losses.length ? `<strong>You will lose ${losses.join(', ')}.</strong> ` : '';
        body += `<p id="demolition-storage">${warning}Storage will fall to ${foodCap} food${materials}.</p>`;
      }
      const description = storage ? ' aria-describedby="demolition-storage"' : '';
      body += `<div class="row" style="margin-top:10px"><button class="btn wide" data-a="disarm" id="keepit" style="flex:2"${description}>Keep it</button><button class="btn war wide" data-a="demolish" id="demolish"${description}>Yes, pull it down</button></div>`;
    } else if (b.type !== 'keep') body += `<div class="row" style="margin-top:10px"><button class="btn wide" data-a="demolish" id="demolish" ${settling(b.id) ? 'disabled' : ''}><img src="${img('ui_demolish')}" width="24" height="24" alt="">Pull it down</button></div>`;
  } else {
    const war = s.war[0][b.owner]; const n = companiesOf(s, 0).length;
    body += `<p class="note">${war ? 'You are at war.' : `You are at peace with ${o.name}. Attacking will declare war; you will be asked first.`} ${n ? `${n} ${n === 1 ? 'company' : 'companies'} ready.` : 'You have no companies yet.'}</p><div class="row">${b.type !== 'keep' ? `<button class="btn war wide" data-a="raidb:raid" ${n ? '' : 'disabled'}><img src="${img('ord_raid')}" width="26" height="26" alt="">${war ? 'Raid this' : 'Raid (declares war)…'}</button>` : ''}<button class="btn war wide" data-a="raidb:assault" ${n ? '' : 'disabled'}><img src="${img('ord_assault')}" width="26" height="26" alt="">${war ? 'Assault their keep' : 'Assault (declares war)…'}</button></div>`;
  }
  const td = tierDef(b); return head(own ? `${d.name}${td && (b.tier ?? 1) > 1 ? ` · ${td.name}` : ''}` : `${o.name}: ${d.name}`, undefined, '', b.type === 'harbor') + body;
}
// ---- economy panels ----
const RES_NAME: Record<string, string> = { food: 'food', timber: 'timber', stone: 'stone', iron: 'iron', gold: 'gold', learning: 'learning' };
/** The upgrade offer of a building: before and after in its own numbers, the price, and what stands in the way. */
function upBlock(s: State, k: Kingdom, b: Building): string {
  const u = upgradeInfo(s, k, b), d = B[b.type], ts = TIERS[b.type]!;
  if (b.up !== undefined) { const to = ts[(b.upTo ?? 2) - 1]; return `<div class="upg"><b>Becoming a ${to.name}</b> · ${Math.round(b.up * 100)}%<div class="bar"><u style="width:${b.up * 100}%"></u></div><span class="note">It goes on working while the builders are at it. Idle labourers speed them.</span></div>`; }
  if ((b.tier ?? 1) > 1) return `<p class="note" style="margin-top:0">${esc(u.cur!.name)} · ${esc(upgradeEffect(u.cur!, staffed(k,b.type)))}. Specialised for good.</p>`;
  if (u.why) return `<p class="note" style="margin-top:0">${esc(u.why)}</p>`;
  const now = d.out ? baseOutput(s, k, b) : 0;
  const row = (o: UpOpt) => { const all = upgradeAllInfo(s, k, b.type, o.tier); const eff = d.out ? `Base ${RES_NAME[d.out]} ${Math.round(now)} → ${Math.round(now * o.def.mul)}${o.def.workers > u.cur!.workers ? ', +1 worker' : ''}` : `homes ${u.cur!.housing} → ${o.def.housing}`;
    return `<div class="row uprow"><span class="ln grow"><b>${o.def.name}</b> · ${esc(upgradeEffect(o.def, staffed(k,b.type)))}<br><span class="note" style="margin:0">${eff}</span>${o.why ? `<span class="note" style="color:#8a2a20;margin:0">${esc(o.why)}</span>` : ''}</span>
      <button class="btn${o.ok ? ' go' : ''}" data-a="upg:${o.tier}" id="upg-${o.tier}" ${o.ok ? '' : 'disabled'}>${o.ok || o.why ? 'Upgrade' : 'Too dear'}${costHtml(k, o.cost)}</button>${all.n >= 2 ? `<button class="btn all" data-a="upgall:${o.tier}" id="upgall-${o.tier}" ${o.why || !canAfford(k,all.cost) ? 'disabled' : ''}>All<small>${all.n} ${d.plural.toLowerCase()}</small>${costHtml(k,all.cost)}</button>` : ''}</div>`; };
  return `<div class="upg"><span class="ln"><b>Specialise it</b>, once and for good:</span>${u.opts.map(row).join('')}</div>`;
}
/** Ruins left by raids, riots or war: one tap rebuilds them where they stood. */
function ruinsRow(s: State, k: Kingdom): string { const r = ruinsInfo(s, k); if (!r.list.length) return ''; const why = ruinsWhy(s, k), ok = !why && !!ruinPrice(k, r.cost); /* payable, if need be with stone or gold for the timber */
  return `<div class="row" style="margin:0 0 6px"><button class="btn${ok ? ' go' : ''} wide" style="flex-direction:column;gap:0" data-a="rebuild" id="rebuild" ${why ? 'disabled' : ''}>Rebuild the ruins: ${r.list.length} ${r.list.length === 1 ? 'building' : 'buildings'}${costHtml(k, r.cost)}<small>${why ? esc(why) : `${ok ? 'each where it stood' : 'as many as you can pay for'}, producers first; timber that is short is paid in stone (1½ each) or gold`}</small></button></div>${ruinShare(s, k) < 1 ? `<p class="note" style="margin:-2px 0 6px;color:#2f6b2a"><b>The people rally to rebuild:</b> the ruins cost half for ${fmtTime((k.aidUntil ?? 0) - s.time)} more${(k.rallyUntil ?? 0) > s.time ? `, and loyalty stays at 35 or more for ${fmtTime((k.rallyUntil ?? 0) - s.time)}` : ''}.</p>` : ''}`; }
/** A tributary's payments, and the way out of them. */
function tributaryRow(s: State, k: Kingdom): string { if (k.tributary === undefined || !s.kingdoms[k.tributary]) return ''; const f = s.kingdoms[k.tributary];
  return `<p class="note" style="margin:2px 0">You are a tributary of ${esc(f.name)}: ${Math.round(tributaryRate(k) * 60)} gold a minute, −6 loyalty, and no demands.</p><div class="row" style="margin:0 0 6px"><button class="btn wide" data-a="endtrib" id="endtrib">Stop paying ${esc(f.name)}<small>they will demand again</small></button></div>`; }
/** Great works: the late sink for stone, timber and iron (and gold for hired guards). */
function civicBlock(s: State, k: Kingdom): string {
  const road = k.road ?? ''; const ids = Object.keys(CIVIC).filter(id => CIVIC[id].road === '' || CIVIC[id].road === road || (CIVIC[id].road === '*' && (road === 'cathedral' || road === 'conquest')));
  const rows = ids.map(id => { const d = CIVIC[id], why = civicWhy(s, k, id), n = k.civic?.[id] ?? 0, c = civicCost(s, k, id);
    return `<div class="row uprow"><span class="ln grow"><b>${d.name}</b>${d.max < 99 ? ` (${n}/${d.max})` : ''} · ${esc(d.desc)}${why && why !== 'Not enough resources.' ? `<span class="note" style="margin:0;color:#8a2a20">${esc(why)}</span>` : ''}</span><button class="btn${why ? '' : ' go'}" data-a="civic:${id}" id="civic-${id}" ${why ? 'disabled' : ''}>${n >= d.max ? 'Done' : id === 'garrison' ? 'Hire' : id === 'festival' ? 'Hold' : d.gold ? 'Buy' : 'Build'}${n < d.max ? costHtml(k, c) : ''}</button></div>`; }).join('');
  return `<div class="upg" style="margin-top:8px"><span class="ln"><b>Great works</b>: where the stone, timber and iron go. Yards hold ${storeCap(s, k)} of each.</span>${rows}</div>`;
}
/** The house's signature: a button for Rowan Vale and Greyhaven, a line of what it does for the others. */
function houseRow(s: State, k: Kingdom): string {
  const h = houseOf(s, 0); if (!h) return '';
  if (h === 'anvil') return `<p class="note">Ironfell Shieldbearers: your spearmen take ${Math.round((1 - HOUSE_SIG.shields) * 100)}% less harm from arrows.</p>`;
  if (h === 'archive') return `<p class="note">Larkmere Wardens: your spearmen see ${HOUSE_SIG.wardens} tiles far (others see 4).</p>`;
  const why = h === 'vale' ? musterWhy(s, k) : bowsWhy(s, k);
  return `<div class="row" style="margin:4px 0"><button class="btn wide" style="flex-direction:column;gap:0" data-a="house" id="house-skill" ${why ? 'disabled' : ''}>${h === 'vale' ? 'Muster the Vale' : 'Hire harbour crossbows'}<small>${esc(why || (h === 'vale' ? `${HOUSE_SIG.muster.companies} spearmen free, once in each age` : `Archers at once for ${HOUSE_SIG.bows.gold} gold, no barracks needed`))}</small></button></div>`;
}
/** Defence the economy can buy: the levy (people and food) and sellswords (gold alone). */
function defenceRow(s: State, k: Kingdom, levy: boolean, swords: boolean, siege = false): string {
  const lw = levyWhy(s, k), sw = swordsWhy(s, k); let h = '';
  const sg = siege && has(k, 'siege_engineering') ? (() => { const w = siegeHireWhy(s, k); return `<div class="row" style="margin:4px 0"><button class="btn wide" style="flex-direction:column;gap:0" data-a="siegehire" id="siegehire" ${w ? 'disabled' : ''}>Hire a trebuchet crew<small>${esc(w || `${U.siege.name} now for ${SELLSWORDS.siege} gold, up to ${hireOver(k)} over the limit`)}</small></button></div>`; })() : '';
  if (levy) h += `<button class="btn wide" style="flex-direction:column;gap:0" data-a="levy" id="levy" ${lw ? 'disabled' : ''}>Call the levy<small>${esc(lw || `${LEVY.companies} spearmen now, −${LEVY.people} people, −${LEVY.cost.food} food`)}</small></button>`;
  if (swords) h += `<button class="btn wide" style="flex-direction:column;gap:0" data-a="swords" id="swords" ${sw ? 'disabled' : ''}>Hire sellswords<small>${esc(sw || `${U[swordsType(k)].name} now for ${SELLSWORDS.gold} gold`)}</small></button>`;
  return `<div class="row" style="margin:4px 0;align-items:stretch">${h}</div>${sg}`;
}
/** "Buy stone when short": the masons' standing order at the market. */
function buyStoneRow(s: State, k: Kingdom): string {
  const mk = s.buildings.some(b => b.owner === 0 && b.type === 'market' && isDone(b)), q = tradeQuote(s, k, 'stone', true);
  return `<button class="item${k.buyStone ? ' sel' : ''}" data-a="buystone" id="buystone" style="min-height:48px;margin:4px 0"><span class="t"><b>Buy stone when short: ${k.buyStone ? 'on' : 'off'}</b>${mk ? `The masons buy ${tradeLot(k)} stone for ${q.gold} gold whenever stone holds them back, and stop when the price doubles or gold falls to ${sinkKeep(s, k, 'gold')} (wages and the next demand)${demandCardUp(s) ? '. Paused while a demand waits for your answer' : ''}.` : 'Needs a finished market.'}</span></button>`;
}
/** Endowed scholars: gold a minute for more learning. */
function endowRow(s: State, k: Kingdom): string {
  const g = Math.round((k.rates.endow ?? 0) * 60), add = Math.round((k.rates.endow ?? 0) / ENDOW.price * 60), paused = k.endow && (k.res.gold <= endowFloor(s, k) || demandCardUp(s));
  return `<button class="item${k.endow ? ' sel' : ''}" data-a="endow" id="endow" style="min-height:48px;margin:4px 0"><span class="t"><b>Endow the scholars: ${k.endow ? paused ? demandCardUp(s) ? 'paused, a demand waits' : 'paused, gold is low' : 'on' : 'off'}</b>+${Math.round(ENDOW.share * 100)}% learning (+${add} a minute) for ${g} gold a minute, paid only while the treasury holds over ${endowFloor(s, k)}: wages and the price of the next demand are kept back.</span></button>`;
}
/** Where gold can go, your road's use first: shown in the gold breakdown, with a word when it is piling up. */
/** An empty treasury: what it costs now, or what it will cost and when. */
function wagesNote(k: Kingdom): string {
  const lv = arrearsLevel(k), dry = dryIn(k); if (!lv && dry >= ARREARS.warn) return '';
  return `<p class="note" id="wages" style="color:#8a2a20;margin:0 0 6px"><b>${lv ? `Wages unpaid: −${ARREARS.loy[lv - 1]} loyalty${lv >= 2 ? ', no training, soldiers desert' : ''}${lv >= 3 ? ', universities shut' : ''}.` : `Gold runs out in about ${Math.ceil(dry)}s.`}</b> Left empty: −${ARREARS.loy[0]} loyalty after ${ARREARS.at[0]}s, −${ARREARS.loy[1]} and no training after ${ARREARS.at[1]}s, −${ARREARS.loy[2]} and no university learning after ${ARREARS.at[2]}s.</p>`;
}
function goldUses(s: State, k: Kingdom): string {
  const c = s.buildings.find(b => b.owner === 0 && b.type === 'cathedral' && b.stage < CATHEDRAL_STAGES); const rows: [string, string][] = [];
  if (c) rows.push(['cathedral', buyStoneRow(s, k)]); if (k.researching) rows.push(['learning', endowRow(s, k)]); rows.push(['conquest', defenceRow(s, k, false, true, true) + (() => { const f = s.kingdoms.find(o => o.alive && o.id !== k.id && s.war[k.id][o.id]); return `<p class="note" style="margin:2px 0">${f ? `At war: bribe ${esc(f.name)}'s garrison in Realm (${bribePrice(s, k, f)} gold): its levy, a company at home and part of its keep's strength.` : 'At war, you may bribe an enemy garrison in Realm.'}</p>`; })()]);
  if (k.era >= 1 && k.road) rows.push([k.road, charterRow(s, k)]);
  rows.sort((a, b) => (b[0] === k.road ? 1 : 0) - (a[0] === k.road ? 1 : 0));
  return `<div class="upg" style="margin:0 0 6px"><span class="ln">${goldIdle(s, k) ? '<b style="color:#8a2a20">Gold is piling up.</b> Put it to work:' : '<b>Uses for gold</b>'}</span>${rows.map(r => r[1]).join('')}</div>`;
}
/** Sell and buy at your market: one row per good. compact: a single row inside a resource's breakdown. */
function tradeRows(s: State, k: Kingdom, goods: ResKey[], compact: boolean): string {
  const has1 = s.buildings.some(b => b.owner === 0 && b.type === 'market' && isDone(b));
  if (!has1) return compact ? `<p class="note">${unlockedB(k, 'market') ? 'Build a market to sell what piles up and buy what runs short.' : 'With Guilds (Feudal Age) a market lets you sell what piles up and buy what runs short.'}</p>` : '';
  const rows = goods.map(r => { const sq = tradeQuote(s, k, r, false), bq = tradeQuote(s, k, r, true); const trend = sq.mul < 0.97 ? ' <i class="dn">price low</i>' : sq.mul > 1.03 ? ' <i class="up">price high</i>' : '';
    return `<div class="trow"><img src="${img(ICON[r])}" alt="${r}"><span class="tn">${num(k.res[r])}${trend}</span><button class="btn" data-a="sell:${r}" id="sell-${r}" ${k.res[r] >= sq.lot ? '' : 'disabled'}>Sell ${sq.lot}<small>+${sq.gold} gold</small></button><button class="btn" data-a="buy:${r}" id="buy-${r}" ${k.res.gold >= bq.gold ? '' : 'disabled'}>Buy ${bq.lot}<small>−${bq.gold} gold</small></button></div>`; }).join('');
  const ord = k.sellAbove ?? 0, ordRow = `<button class="item" data-a="sellabove" id="sellabove" style="min-height:48px;margin:4px 0"><span class="t"><b>Standing order · ${ord ? `keep ${ord}` : 'off'}</b>${ord ? `Sell ${tradeLot(k)} at a time from the surplus.${ord > foodReserve(k) ? ' Keep ' + foodReserve(k) + ' food.' : ''}${ord + tradeLot(k) > storeCap(s,k) ? ' Build more storage to sell other goods.' : ''} Tap to change.` : 'Tap to sell surplus in whole lots.'}</span></button>`;
  return `<div class="trade">${compact ? '' : '<label class="f" style="margin:6px 0 2px">Trade</label>'}${compact ? '' : ordRow}${rows}${compact ? `<button class="item" data-a="gomarket" style="min-height:48px;margin-top:4px"><img class="ic" src="${img(buildingSprite(s, { type: 'market', owner: 0 }))}" alt=""><span class="t"><b>All goods at the market ›</b></span></button>` : '<p class="note">Prices sag with every lot you sell and climb with every lot you buy; they recover in a minute or two.</p>'}</div>`;
}
/** A feast: a full larder turned into loyalty. */
function feastRow(s: State, k: Kingdom): string {
  const why = canFeast(s, k), full = k.res.food >= k.rates.foodCap - 1;
  const spent = k.loyBuff >= FAVOUR_MAX - 0.5, dear = recentFeasts(s, k);
  return `<div class="row" style="margin:4px 0"><button class="btn${full && !why && !spent ? ' go' : ''} wide" data-a="feast" id="feast" ${why ? 'disabled' : ''}>Hold a feast<small>${why ? esc(why) : `−${feastCost(s, k)} food, +${FEAST.loy} loyalty for a while${spent ? '. Feasts and festivals add at most +' + FAVOUR_MAX + ', and you are there' : dear ? '. Dearer while the last is fresh in mind' : ''}`}</small></button></div>${full ? '<p class="note" style="color:#8a2a20">The larder is full: more food is going to waste.</p>' : ''}`;
}
/** The cathedral: the stage, what it waits for or what the masons are drawing, and how long at this pace. */
function cathedralBlock(s: State, k: Kingdom, b: Building): string {
  if (b.stage >= CATHEDRAL_STAGES) return '<p style="margin-top:0"><b>The Great Cathedral is complete.</b></p>';
  const g = cathedralGate(s, k, b), n = b.stage + 1, eta = cathedralEta(s, k), lf = leagueForecast(s);
  let h = `<p style="margin:0 0 4px"><b>Stage ${n} of ${CATHEDRAL_STAGES}: ${CATH_STAGE_NAMES[n - 1]}</b></p>${lf ? `<p class="note" style="margin:0 0 4px;color:#8a2a20">⚔ ${esc(lf)}</p>` : ''}`;
  if (g) return h + `<p style="margin:0 0 4px">${esc(g.text)}</p><div class="row" style="align-items:stretch">${g.opts.map((o, i) => `<button class="btn${o.why ? '' : ' go'} wide" style="flex-direction:column;gap:0;min-height:56px" data-a="fund:${i}" id="fund${i ? '-' + i : ''}" ${o.why ? 'disabled' : ''}>${esc(o.label)}${o.cost ? costHtml(k, o.cost) : ''}<small>${esc(o.why || (o.learn ? `−${o.learn} learning` : o.hint))}</small></button>`).join('')}</div>${g.opts.some(o => /^Short of .*stone/.test(o.why)) ? buyStoneRow(s, k) : ''}<div style="height:6px"></div>`;
  const bill = stageBill(s, k), secs = stageSecs(s, k), st = cathedralStatus(s, k, b), pace = Math.round(Math.min(1, k.cathPace ?? 1) * 100);
  const draw = RES.filter(r => bill[r]).map(r => `${RES_NAME[r]} ${Math.round(bill[r]! / secs * 60)}`).join(' · ');
  h += `<div class="bar y"><u style="width:${Math.max(0, b.prog) * 100}%"></u></div><p class="note" style="margin:2px 0 4px">${b.rest ? 'The masons are resting: nothing is drawn from your stores.' : st.startsWith('masons short') ? `<b style="color:#8a2a20">Working at ${pace}%: ${st}.</b> Another ${k.cathShort === 'gold' ? 'market' : k.cathShort === 'iron' ? 'mine' : k.cathShort === 'timber' ? 'lumber camp' : 'quarry'}${k.cathShort === 'gold' ? ', or selling surplus at a market,' : `, or buying ${k.cathShort} at a market${k.cathShort === 'stone' && !k.buyStone ? ' (turn on Buy stone when short)' : ''},`} speeds them.` : 'Working at full pace.'} At full pace they draw a minute: ${draw}.${isFinite(eta) && eta < 5400 ? ` Finished in about ${fmtTime(eta)} at this pace.` : ` Finish: stalled: ${st.startsWith('masons short') ? st : 'the income cannot pay for the stages left'}.`}</p>`;
  { const left = (k.siteUntil ?? 0) - s.time, m = k.siteMul ?? 1; if (left > 0 && m !== 1) h += `<p class="note" style="margin:0 0 4px;color:${m > 1 ? '#2f6b2a' : '#8a2a20'}"><b>${m === 0 ? 'The masons are on strike' : m > 1 ? `The masons work ${Math.round((m - 1) * 100)}% faster` : `The masons work ${Math.round((1 - m) * 100)}% slower`}</b> for ${fmtTime(left)} more.</p>`; }
  if (k.debt) h += `<p class="note" style="margin:0 0 4px;color:#8a2a20">A patron's loan: ${k.debt} gold falls due in ${fmtTime(Math.max(0, (k.debtAt ?? 0) - s.time))}.</p>`;
  const rv = gateReserve(s, k), rvTxt = rv ? ` While they build, they put aside ${RES.filter(r => rv.cost[r]).map(r => `${rv.cost[r]} ${r}`).join(' and ')} for the next stage (${rv.label}), so it can be paid the moment this one is done.` : '';
  return h + `<p class="note" style="margin:0 0 4px">They always leave ${masonKeep(s, k, 'gold')} gold in the strongroom for wages and a tribute.${esc(rvTxt)}</p>${buyStoneRow(s, k)}<div class="row" style="margin-bottom:4px;align-items:stretch"><button class="btn wide" data-a="masons" id="masons">${b.rest ? 'Back to work' : 'Rest the masons'}<small>${b.rest ? 'they draw from your stores again' : 'keep your stone and gold'}</small></button>${defenceRow(s, k, true, false).replace(/^<div class="row"[^>]*>|<\/div>$/g, '')}</div>`;
}
/** The Flowering's four acts: what is done, how far along, and the way into the next act when one waits. */
function worksBlock(s: State, k: Kingdom): string {
  const wk = k.works ?? []; if (!flowering(k) && !wk.length) return '';
  const pw = pendingWork(k), done = k.techs.includes('the_flowering'), f = done ? 1 : flowerFrac(s, k);
  const list = `<span class="wk${f > 0 ? ' on' : ''}">${wk.length || f >= WORKS[0].at ? '✓' : 'Now'} Act 1 · The first lectures</span>` + WORKS.map((w, i) => `<span class="wk${wk[i] !== undefined ? ' on' : ''}">${wk[i] >= 0 ? '✓' : wk[i] === -1 ? 'Waiting:' : `At ${Math.round(w.at * 100)}%:`} Act ${i + 2} · ${esc(w.name)}${wk[i] >= 0 ? ` · ${esc(w.opts[wk[i]].hint)}` : ''}</span>`).join('');
  const choose = pw >= 0 && !done ? `<div class="upg" id="act-gate"><b>Open act ${pw + 2}: ${esc(WORKS[pw].name)}.</b> ${esc(WORKS[pw].desc)} Choose one way. The work waits until you do; other studies may be taken up.<div class="row" style="align-items:stretch;margin-top:4px">${WORKS[pw].opts.map((o, i) => { const c = workCost(s, pw, i), why = workWhy(s, k, pw, i); return `<button class="btn${why ? '' : ' go'} wide" style="flex-direction:column;gap:0;min-height:56px" data-a="work:${pw},${i}" id="work-${i}" ${why ? 'disabled' : ''}>${esc(o.label)}${c ? costHtml(k, c) : ''}<small>${esc(o.hint + (o.need ? `. Needs ${o.need.text}` : ''))}${why ? `<br><i>${esc(why)}</i>` : ''}</small></button>`; }).join('')}</div></div>` : '';
  return `${choose}<div class="works"><span><b>The Flowering</b>${done ? ' · complete' : ` · ${Math.floor(f * 100)}% studied`}</span>${list}</div>`;
}

/** Why a kind of company cannot be raised yet and the one next step (a study, an age, a barracks), or null when it can. */
interface UnitPath { text: string; btn: string; tab: 'learn' | 'build'; sel: string }
function unitPath(s: State, k: Kingdom, t: UType): UnitPath | null {
  const d = U[t];
  if (d.tech && !has(k, d.tech)) {
    let id = d.tech; const need = (x: string): string | null => { const r = TECH[x].req?.find(q => !has(k, q)); return r ? need(r) ?? r : null; }; const pre = need(id); if (pre) id = pre;
    const T = TECH[id], eraNeed = Math.max(T.era, TECH[d.tech].era), chain = id !== d.tech ? `${T.name}, then ${TECH[d.tech].name}` : T.name;
    if (eraNeed > k.era) { const adv = Object.keys(TECH).find(x => TECH[x].advance && TECH[x].era === k.era && !has(k, x)); return { text: `${d.name}: study ${chain} (${ERA_NAMES[eraNeed]}). Advance an age first.`, btn: 'Open Learn', tab: 'learn', sel: adv ? '#tech-' + adv : '#nav-learn' }; }
    return { text: `${d.name}: study ${chain} (${T.cost} learning).`, btn: 'Open Learn', tab: 'learn', sel: '#tech-' + id };
  }
  if (d.barracks && countOf(s, 0, 'barracks', true) === 0) return { text: `${d.name}: build a barracks (timber and stone).`, btn: 'Build barracks', tab: 'build', sel: '#card-barracks' };
  return null;
}
function goUnitPath(w: UnitPath) { goWhere({ tab: w.tab, sel: w.sel }, w.text); }
const ORDER_TEXT: Record<string, string> = { hold: 'Holding ground', scout: 'Scouting', raid: 'Raiding', assault: 'Assaulting a keep', recall: 'Marching home' };
function armySheet(s: State, k: Kingdom): string {
  const mine = companiesOf(s, 0), roster = armyRoster(s, 0), cap = k.rates.capCompanies; const selAll = wholeArmy(s,mine.length); const sel = mine.some(c => app.sel.includes(c.id));
  let paths = UNIT_ORDER.map(t => ({ t, w: unitPath(s, k, t) })).filter(x => x.w) as { t: UType; w: UnitPath }[];
  { const bar = paths.filter(x => x.w.tab === 'build'); if (bar.length > 1) paths = [...paths.filter(x => x.w.tab !== 'build'), { t: bar[0].t, w: { ...bar[0].w, text: `${bar.map(x => U[x.t].name).join(', ')}: build a barracks (timber and stone).` } }]; } /* one row for the barracks, not one per unit */
  const train = UNIT_ORDER.map(t => { const d = U[t], un = unlockedU(k, t), c = costOfU(k, t); const needB = d.barracks && countOf(s, 0, 'barracks', true) === 0; const lock = !un || needB;
    return `<button class="card${lock ? ' lock' : ''}${!lock && !canAfford(k, c) ? ' poor' : ''}" data-a="train:${t}" id="train-${t}" ${lock ? 'aria-disabled="true"' : ''}><img class="sp" src="${img(t)}" alt=""><b>${unitName(s,t)}</b>${lock ? (un ? '<small>Needs a barracks</small>' : `<small>Needs ${TECH[d.tech!].name}</small>`) : costHtml(k, c)}</button>`; }).join('');
  const why = paths.length ? `<div class="unitwhy" id="unitwhy">${paths.map(({ t, w }) => `<button class="uw" id="why-${t}" data-a="unitgo:${t}"><span>${esc(w.text)}</span><b id="go-${t}">${w.btn} ›</b></button>`).join('')}</div>` : '';
  const q = musterReport(s,k,!!app.speed);
  const sts = ['', ' · defensive', ' · holding fire'];
  const rows = mine.map(c => `<button class="item${app.sel.includes(c.id) ? ' sel' : ''}" data-a="selc:${c.id}" id="co-${c.id}"><img class="ic" src="${img(c.type)}" alt=""><span class="t"><b>${U[c.type].name}</b>${readinessLabel(c,s)}${ORDER_NOW[c.order.kind] ?? ''}${sts[c.stance ?? 0]}${s.time - c.fight < 2 ? ' · <b style="display:inline;color:#b3312a">fighting</b>' : ''}<div class="bar ${c.hp / c.maxHp > 0.5 ? 'g' : 'r'}"><u style="width:${c.hp / c.maxHp * 100}%"></u></div></span></button>`).join('');
  const {html:duty,priority:provision}=fieldDuty(s,selected(s));
  const aboard = (provision?'':duty)+(s.ships??[]).filter(v=>!v.owner&&v.passenger).map(vesselRow).join('');
  const oathHint=!sel&&!s.multiplayer&&!s.daily&&!s.decree&&s.tut<0&&mine.some(c=>(c.xp??0)<200)&&!roster.some(c=>c.honors?.oath);
  const orders = mine.length ? `<p class="note army-tip">${oathHint?'Choose a company to swear an oath. Two deeds earn Veteran. ':''}${sel ? 'Tap ground to march, a foe to attack or a building to guard.' : 'Select troops, then tap the map to give orders.'}</p>` : aboard || q ? '' : '<p class="note" style="margin-top:0">You have no soldiers. Spearmen can be raised without a barracks.</p>';
  // what the army costs to keep, said plainly (soldiers are paid whether they fight or not)
  let uf = 0, ug = 0; for (const c of roster) { uf += U[c.type].food; ug += U[c.type].gold; }
  const ai = armyInfo(s, k);
  const blocked = ai.full ? `All ${ai.cap} places reserved. ${ai.fix}`
    : k.pop < 5 ? `${q?'Next company':'Recruitment'} needs 5 people. You have ${k.pop}.${k.rates.popCap<5?' Build a cottage.':s.time<k.plagueUntil?' Await the end of the plague.':k.loyalty<25?' Raise loyalty to 25.':k.res.food<=15?' Store more than 15 food.':` Keep food above 15. Settlers arrive about every ${k.loyalty>70?4:6}s.`}` : '';
  const capBox = `<div class="capbox${ai.full ? ' full' : ''}" id="capbox">${q}${blocked ? `<span class="why">${esc(blocked)}</span>` : `<span class="ok">${ai.free} ${ai.free === 1 ? 'place' : 'places'} free. <span class="capacity-fix">${ai.fix}</span></span>`}</div>`;
  const capacity = `<p class="note"><b>Company limit ${ai.cap}</b> · ${ai.sum}. Companies in training reserve a place.</p>`;
  const upkeep = (roster.length ? `<p class="note" style="margin:0 0 4px">Your army costs <b>${(ug * 60).toFixed(1)} gold</b> and <b>${(uf * 60).toFixed(1)} food</b> a minute, paid whether it fights or not.</p>` : '');
  // the armoury: realm-wide upgrades bought with gold, iron, timber or stone
  const arms = ARMS_ORDER.map(id => { const d = ARMS[id], t = armsTier(k, id), c = armsCost(k, id), why = armsWhy(k, id); const pips = d.tiers.map((_, i) => i < t ? '●' : '○').join('');
    return `<button class="item${why && why !== 'Not enough resources' ? ' lock' : ''}" data-a="arms:${id}" id="arms-${id}" ${why ? 'disabled' : ''}><span class="t"><b>${d.name} <span class="pips">${pips}</span></b>${d.desc} ${t ? `Now +${Math.round(d.per * t * 100)}%${id === 'mail' ? ' less harm' : ''}.` : `+${Math.round(d.per * 100)}% a tier.`}${why && why !== 'Not enough resources' ? `<br><i>${esc(why)}</i>` : ''}</span>${c ? costHtml(k, c) : ''}</button>`; }).join('');
  const idle = idleCos(s).length;
  const allButton = mine.length ? `<button data-a="selc:-1" id="selall-sheet" class="${selAll ? 'on' : ''}">${selAll ? 'Deselect all' : `Select all ${mine.length+Number(canLeadArmy(s,0))}`}</button>` : '';
  const idleButton = idle ? `<button data-a="nextidle" id="army-nextidle" aria-keyshortcuts="I" title="Find the next idle company (I)">${idle === 1 ? 'Find idle company' : `Next idle · ${idle}`}${isFine() ? ' (I)' : ''}</button>` : '';
  const leaderButton=sel&&canLeadArmy(s,0)?`<button id="army-leader" data-a="commander-toggle" aria-pressed="${generalMap.army===s}" class="${generalMap.army===s?'on':''}">${generalMap.army===s?'− General':'+ General'}</button>`:'';
  const previous=!sel&&selectionTools.recall(s)?'<button id="army-previous" data-a="sel-previous" aria-label="Restore previous selection">Previous</button>':'';
  const selection = allButton || idleButton || previous ? `<div class="tabs">${allButton}${leaderButton}${previous}${idleButton}</div>` : '';
  const info = '<button data-a="general" id="general-open" aria-keyshortcuts="J" title="Command your general (J)">General</button><button class="fleet-open" id="fleet-open" data-a="tab:fleet">Fleet</button><button class="army-info" data-a="armyinfo" aria-controls="sheet"><span>Details ↓</span><span>Train ↑</span></button>';
  return head(`Army ${ai.raised + ai.training}/${cap}`, 'ui_army', info, true) + (provision?duty:'') + `${capBox}<div class="cards fit" id="traincards">${train}</div>${houseRow(s,k)}${selection}<button data-a="tab:banners" id="army-banners"><img src="${img('banner_0')}" alt="">Banners · Groups &amp; formations</button>${aboard}${why}${upkeep}` + (s.war[0].some(v => v) ? defenceRow(s, k, true, true) : '') /* at war the levy and sellswords are here too, not only in the keep */ + orders + `<div class="list">${rows}</div>${s.multiplayer ? '' : `<button class="sw-link" data-a="steward:forge">Smithy · ${k.smithy?.kits ?? 0} kits ready ›</button>`}<label class="f">Armoury <span class="note">· for the whole army, one tier per age</span></label><div class="list">${arms}</div>${capacity}<p class="note">Braced spearmen counter knights. Knights beat archers. Archers beat spears. Trebuchets break walls and are helpless alone. Tap <b>More</b> to choose a stance. <b>Brace</b> stops spearmen on dry ground. After ${FORMATION.brace}s they resist charges if cohesion is at least ${FORMATION.braceMin}. Keep allies within ${FORMATION.support} tiles to restore cohesion. Moving interrupts an attack in progress.</p>`;
}

function learnSheet(s: State, k: Kingdom): string {
  const av = availableTechs(k); const lr = researchRate(s, k);
  const unpaid = k.researching && TECH[k.researching].era === 3 && k.res.gold <= 0;
  const drag = warSlowed(s, k) ? ` Raids slow research by ${Math.round(WAR_DRAG * 100)}%.` : '';
  const pay = unpaid ? ' Without gold, Renaissance scholars work at half speed.' : '';
  const duration = (id: string) => {
    const rate = researchRate(s, k, id);
    const remaining = techCost(s, id) - (id === k.researching ? k.rprog : (k.kept?.[id] ?? 0) + (k.spare ?? 0));
    return rate > 0 ? fmtTime(Math.ceil(Math.max(0, remaining) / rate)) : '—';
  };
  const item = (id: string, state: string) => {
    const t = TECH[id], cur = k.researching === id, cost = techCost(s, id), kept = cur ? 0 : k.kept?.[id] ?? 0;
    const local = practicalStudy(s, k, id);
    const speed = Math.round(PRACTICE_BONUS * 100) + '% faster';
    const hint = !local ? '' : local.active
      ? `<br><strong style="color:#17543f">Now ${speed}</strong> from ${local.source}.`
      : `<br><i>${speed} with ${local.source}.</i>`;
    return `<button class="item ${cur ? 'sel' : ''} ${state}" data-a="tech:${id}" id="tech-${id}" ${state ? 'aria-disabled="true"' : ''}><img class="ic" src="${img('tech_' + id)}" alt=""><span class="t"><b>${t.name}${t.advance ? ' ⟫' : ''}</b>${t.desc}${hint}${state === 'lock' ? `<br><i>${lockWhy(k, id)}</i>` : ''}${t.final && !k.techs.includes(id) ? (() => { const lf = D.leagueForecast(s); return lf ? `<br><i style="color:#b3312a;font-weight:700">⚠ ${esc(lf)}</i>` : ''; })() : ''}${kept ? `<br><i>Set aside at ${Math.floor(kept / cost * 100)}%: nothing is lost.</i>` : ''}${cur || kept ? `<div class="bar"><u style="width:${(cur ? k.rprog : kept) / cost * 100}%"></u></div>` : ''}</span>${state ? '' : `<span style="text-align:right;font:600 12px system-ui"><img src="${img('ico_learning')}" width="16" height="16" alt=""> ${cost}<br>${duration(id)}</span>`}</button>`; };
  const locked = Object.keys(TECH).filter(id => !k.techs.includes(id) && !av.includes(id) && TECH[id].era <= k.era + 0 && !(TECH[id].excl && k.techs.includes(TECH[id].excl!)));
  const sorted = av.slice().sort((a, b) => (k.researching === a ? -1 : 0) - (k.researching === b ? -1 : 0) || (TECH[a].advance ? 1 : 0) - (TECH[b].advance ? 1 : 0));
  // the queue: up to three studies after the current one; a study whose prerequisite is being learnt or queued may be queued too
  const q = k.rq ?? []; const coming = new Set([...(k.researching ? [k.researching] : []), ...q]);
  const canQ = (id: string) => !!k.researching && id !== k.researching && !TECH[id].advance && !(TECH[id].excl && coming.has(TECH[id].excl!)) && (av.includes(id) || (!!TECH[id].req && TECH[id].req!.every(r => k.techs.includes(r) || coming.has(r))));
  const row = (id: string, state: string) => { const i = q.indexOf(id); const qb = i >= 0 || canQ(id) ? `<button class="qbtn${i >= 0 ? ' on' : ''}" data-a="rq:${id}" id="rq-${id}" aria-label="${i >= 0 ? 'Unqueue' : 'Queue'} ${esc(TECH[id].name)}" aria-pressed="${i >= 0}">${i >= 0 ? `#${i + 1}<small>queued</small>` : `+<small>queue</small>`}</button>` : ''; return qb ? `<div class="orow">${item(id, state)}${qb}</div>` : item(id, state); };
  const qLine = q.length ? `<p class="note" style="margin:0 0 6px">${q.map((id, i) => `${i + 1}. ${TECH[id].name} (${duration(id)})`).join(' · ')}<br>Tap a queue number to remove that study.</p>` : k.researching ? `<p class="note" style="margin:0 0 6px">Tap <b>+ queue</b> to plan up to ${RQ_MAX} more studies.</p>` : '';
  const work=M.districtWork(s);
  const service=work ? `<p class="note">${work.site} · ${work.seconds}/${work.goal}s ${work.ready?'in service':'· construction needed'}. Cut remaining research by 20%.</p>` : '';
  const field=M.fieldStudy(s);
  const offer=field && field.target>field.found ? `<p class="note">${field.hint} ${field.found}/${field.target} charted.</p>
    <button class="item" id="buy-maps" data-a="buymaps" ${k.res.gold<20?'disabled':''}><span class="t"><b>Buy maps · 20 gold</b>Skip scouting and save ${field.percent}% of the time left.</span></button>` : '';
  const expedition = (field || q.length) && s.tut < 0 && generals(s)[0].hp > 0 ?
    '<button class="item" id="study-expedition" data-a="study-explore"><span class="t"><b>Scout while you study</b>Select your general and tap Explore. Companies can also Scout under More.</span><span aria-hidden="true">›</span></button>' : '';
  const auto = k.autoStudy && k.autoStudy === k.researching ? `<p class="note" style="margin:0 0 6px;color:#7a4a00">Your scholars chose ${TECH[k.autoStudy].name} themselves while you were busy. Pick another freely: nothing is lost.</p>` : '';
  return head('Learn', 'ui_learn', `<small class="study-era">${ERA_NAMES[k.era]}</small>`, true) + worksBlock(s, k) + `<p class="note">${(lr * 60).toFixed(1)} learning per minute.${drag}${pay} ${auto ? '' : k.researching ? 'Switching keeps your progress.' : av.length ? 'Some studies rule out others.' : 'No studies available.'}</p>${auto}${offer}${expedition}${service}${qLine}<div class="list">${sorted.map(id => row(id, '')).join('')}${locked.map(id => row(id, 'lock')).join('')}</div><p class="note" style="margin-top:8px">Mastered: ${k.techs.map(t => TECH[t].name).join(', ') || 'nothing yet'}.</p>`;
}
/** An honest comparison of two armies: what each would do to the other's actual mix (counters, studies, edicts, armoury), in the field and at each keep. */
function armyCompare(s: State, o: Kingdom): string {
  const mine = companiesOf(s, 0), theirs = companiesOf(s, o.id); if (!mine.length && !theirs.length) return 'No armies on either side.';
  const w = (f: number) => f > 0.62 ? 'you are far stronger' : f > 0.56 ? 'you are stronger' : f > 0.52 ? 'you have the edge' : f >= 0.48 ? 'even' : f >= 0.44 ? 'they have the edge' : f >= 0.38 ? 'they are stronger' : 'they are far stronger';
  const field = weigh(s, mine, theirs).share;
  const comparison = `Field armies (${mine.length} v ${theirs.length}) · ${w(field)}.`;
  if (!mine.length) return comparison + ' Train a company before marching.';
  // The keep is a separate objective. Use the same calculation as the order
  // preview, without its speculative reinforcement plan, before a war or bribe.
  const odds = assaultOdds(s,mine,o.id,{}).ratio;
  const verdict = odds >= 1.5 ? 'likely to win' : odds >= .85 ? 'close fight' : 'likely to fail';
  const advice = odds >= 1.5 ? '' : mine.some(c=>c.type==='siege')
    ? ' Bring escorts or draw out defenders.' : ' Raid outposts or train trebuchets first.';
  return `${comparison} Keep assault with all companies · ${verdict} (${odds.toFixed(1)} / 1.5).${advice}`;
}
function lockWhy(k: Kingdom, id: string) { const t = TECH[id]; if (t.advance) { const n = k.techs.filter(x => TECH[x].era === k.era && !TECH[x].advance).length; return `Master ${ADVANCE_NEEDS - n} more ${ADVANCE_NEEDS - n === 1 ? 'study' : 'studies'} of this age first.`; } if (t.req) return 'Needs ' + t.req.filter(r => !k.techs.includes(r)).map(r => TECH[r].name).join(', ') + '.'; return ''; }

/** Round 13: the running commission and the road's charter (gold into something permanent), in the Realm sheet and the gold breakdown. */
function charterRow(s: State, k: Kingdom): string {
  const id = k.road ? 'charter_' + (k.road === 'cathedral' ? 'cathedral' : k.road === 'learning' ? 'learning' : 'conquest') : ''; const d = CIVIC[id]; if (!d) return '';
  const why = civicWhy(s, k, id), n = k.civic?.[id] ?? 0, c = civicCost(s, k, id);
  return `<button class="item${why ? '' : ' go'}" data-a="civic:${id}" id="charter-buy" style="min-height:48px;margin:4px 0" ${why && why !== 'Not enough resources.' ? 'disabled' : ''}><span class="t"><b>${d.name} (${n}/${d.max}) · ${n >= d.max ? 'done' : (c.gold ?? 0) + ' gold'}</b>${esc(d.desc[0].toUpperCase() + d.desc.slice(1))}.${why && why !== 'Not enough resources.' ? ` ${esc(why)}` : ''}</span></button>`;
}
function commissionBlock(s: State, k: Kingdom): string {
  const q = M.questCard(s), ch = k.era >= 1 ? charterRow(s, k) : ''; if (!q && !ch) return '';
  return `<label class="f" style="margin-top:0">Commissions and charters</label>${q ? `<div class="item" id="quest-card"><span class="t"><b>${esc(q.title)} · ${esc(q.txt)}</b>${esc(q.text)} Reward: ${esc(q.rw)}.</span>${q.give ? `<button class="btn${q.ok ? ' go' : ''}" data-a="questgive" id="questgive">Send</button>` : ''}</div>` : ''}${ch}`;
}
/** What you have sworn and what favours you hold. */
function oathBlock(s: State, k: Kingdom): string {
  const hand: string[] = [];
  if (k.freeSpec) hand.push(`${k.freeSpec} free specialisation${k.freeSpec > 1 ? 's' : ''}: specialise any building at no cost.`);
  for (const [t, n] of Object.entries(k.freeB ?? {})) if (n) hand.push(`Free ${B[t as BType].name.toLowerCase()} to place.`);
  if ((k.rushUntil ?? 0) > s.time) hand.push(`Royal favour for ${fmtTime(k.rushUntil! - s.time)}: masons +30%, learning +25%, training +30%.`);
  const sworn = boonList(k).map(b => `<div class="item"><img class="ic" src="${img(b.art)}" alt=""><span class="t"><b>${b.name}</b>${b.desc}</span></div>`).join('');
  return sworn || hand.length ? `<div id="oaths"><label class="f" style="margin-top:0">Oaths and favours</label>${sworn}${hand.map(h => `<p class="note" style="margin:2px 0">${esc(h)}</p>`).join('')}</div>` : '';
}
function realmSheet(s: State, k: Kingdom): string {
  const comm = commissionBlock(s, k) + oathBlock(s, k);
  const taxes = [['Light','tax_low'],['Fair','tax_mid'],['Heavy','tax_high']].map(([label,ic],i)=>{
    const t=taxTerms(k,i);
    const delta=t.loyalty===0?'No change':(t.loyalty>0?'+':'−')+Math.abs(t.loyalty)+' loyalty';
    return `<button data-a="tax:${i}" class="${k.tax===i?'on':''}" aria-pressed="${k.tax===i}"><img src="${img(ic)}" alt="">${label}
      <small>${(t.income*60).toFixed(1)} gold/min</small><small>${delta}</small></button>`;
  }).join('');
  const vb = (o: Kingdom) => { const v = victoryInfo(s, o); const b = (ic: string, f: number, cls: string) => `<div class="row" style="gap:4px"><img src="${img(ic)}" width="18" height="18" alt=""><div class="bar ${cls} grow" style="margin:0"><u style="width:${f * 100}%"></u></div></div>`; return b('vic_conquest', v.conquest, 'r') + b('vic_cathedral', v.cathedral, 'y') + b('vic_learning', v.learning, ''); };
  const btn = (act: string, icon: string, label: string, cls = '', id = '') => `<button class="btn wide${cls ? ' ' + cls : ''}" data-a="${act}"${id ? ` id="${id}"` : ''}>${icon ? `<img src="${img(icon)}" width="24" height="24" alt="">` : ''}${label}</button>`;
  // each rival: how they feel about you and why, what they are doing, what they are really after (once met), and what you can do
  const courts = s.kingdoms.filter(o => o.id !== 0);
  const scouting = courts.some(o => o.alive && !D.met(s, o.id)) ? '<p class="note">Send scouts to find new courts and open talks.</p>' : '';
  const rivals = courts.map(o => { if (!o.alive) return `<div class="item done"><img class="portrait" src="${img('ruler_' + rulerIdx(o))}" alt="" style="filter:grayscale(1)"><span class="t"><b>${o.name}</b>Their keep has fallen.</span></div>`;
    const war = s.war[0][o.id], pact = s.pact[0][o.id], known = D.met(s, o.id); const cmp = armyCompare(s, o); const m = D.mood(s, o), wary = !!o.ai.wary && o.ai.wary.k === 0;
    const sworn = o.vassalOf === 0, lordOf = o.vassalOf !== undefined ? s.kingdoms[o.vassalOf] : undefined;
    const pill = sworn ? 'SWORN' : lordOf ? 'VASSAL' : war ? 'WAR' : wary ? 'ARMING' : pact ? 'PACT' : s.time < s.truce[0][o.id] ? 'TRUCE' : 'PEACE';
    // what matters first (mood, aim, what they are doing), then what you can do, then the detail
    const info = known ? `<span class="rl"><b class="mood ${m.cls}">${m.label} ${m.v > 0 ? '+' : m.v < 0 ? '−' : ''}${Math.abs(m.v)}</b> · aim: ${esc(D.aimName(o))}</span><span class="rl"><i>Now:</i> ${esc(D.intent(s, o))}</span>`
      : `<span class="rl">${esc(D.intent(s, o))}</span>`;
    const oath = sworn ? `<span class="rl" id="vassal-${o.id}">Pays you ${Math.round(vassalGold(o) * 60)} gold a minute and a fifth of its goods. Counts toward your conquest.</span>${o.revoltAt !== undefined ? `<span class="rl"><b class="mood bad">Restless: rises in ${Math.max(0, Math.ceil(o.revoltAt - s.time))}s unless your army grows.</b></span>` : ''}`
      : lordOf ? `<span class="rl">Sworn to ${esc(lordOf.name)}.</span>` : '';
    const r = rulerOf(o), traitLine = r ? known ? `<span class="rl"><b class="mood">${r.trait}</b> · ${r.desc} ${r.counter}</span>` : '<span class="rl">Scout this court to learn how its ruler fights.</span>' : '';
    const more = known ? `<span class="rl why">${D.moodWhy(s, o).map(esc).join(' · ')}</span><span class="rl">${ERA_NAMES[o.era]}.${sworn ? '' : ' ' + cmp}</span>` : `<span class="rl">${PERSONALITY_BLURB[o.personality]}</span>`;
    let acts = ''; const offWhy: string[] = []; const needG = (what: string, p: number) => { if (k.res.gold < p) offWhy.push(`${what}: you need ${Math.ceil(p - k.res.gold)} more gold.`); };
    if (war) { const why = peaceVerdict(s, o, k); const p = peacePrice(s, k, o); needG('Buy peace', p);
      acts = btn('peace:' + o.id, 'ui_peace', why ? 'Offer peace?' : 'Offer peace', '', 'peace-' + o.id) + btn('buypeace:' + o.id, '', `Buy peace · ${p} gold`, k.res.gold < p ? 'off' : '', 'buypeace-' + o.id); }
    else if (wary) { const p = leaguePrice(s, [o], k); if (!racing(s,o)) needG('Pay them to stand down', p); acts = racing(s, o) ? `<span class="note" style="flex:1">No price will keep ${esc(o.name)} home: it is close to its own ${projectOf(s, o)}, and your gold would only help it finish.</span>` : btn('buyout:' + o.id, '', `Pay them to stand down · ${p} gold`, k.res.gold < p ? 'off' : '', 'buyout-' + o.id); }
    else if (sworn) acts = isArmed('war:' + o.id) ? `<button class="btn wide" data-a="disarm">Keep the oath</button><button class="btn war wide" data-a="war:${o.id}" id="waryes-${o.id}">Yes, break the oath and declare war</button>` : btn('war:' + o.id, 'ui_war', 'Declare war', 'war');
    else if (known) { const t = pactTerms(s, k, o);
      acts = isArmed('war:' + o.id) ? `<button class="btn wide" data-a="disarm">Stay at peace</button><button class="btn war wide" data-a="war:${o.id}" id="waryes-${o.id}">Yes, declare war${s.time < s.truce[0][o.id] ? ' (breaks the truce)' : ''}</button>`
        : btn('war:' + o.id, 'ui_war', 'Declare war', 'war') + (pact ? '' : btn('pact:' + o.id, 'ui_pact', t.ok ? `Trade pact · ${t.price} gold` : 'Trade pact?', '', 'pact-' + o.id)); }
    // gold that buys something: goodwill, or a setback to their great work
    let acts2 = '';
    if (known && !war) { const gp = giftPrice(s, k, o); needG('Gifts', gp); acts2 += btn('gift:' + o.id, '', `Send gifts · ${gp} gold`, k.res.gold < gp ? 'off' : '', 'gift-' + o.id); }
    if (known && (s.buildings.some(b => b.owner === o.id && b.type === 'cathedral') || o.researching === 'the_flowering' || stallTarget(s, o))) { const sp = stallPrice(s, k, o), sw = stallWhy(s, k, o); if (sw) offWhy.push(`Saboteurs: ${sw}`); acts2 += btn('stall:' + o.id, '', `Pay saboteurs · ${sp} gold`, sw ? 'off' : '', 'stall-' + o.id); }
    if (war) { const bp = bribePrice(s, k, o), bw = bribeWhy(s, k, o); if (bw) offWhy.push(`Bribe: ${bw}`); acts2 += btn('bribe:' + o.id, '', `Bribe the garrison · ${bp} gold`, bw ? 'off' : '', 'bribe-' + o.id); } // round 7: the Sword road's gold sink
    if (acts2) acts += `</div><div class="row" style="flex:1 1 100%">${acts2}`;
    return `<div class="item rival" style="flex-wrap:wrap" id="rival-${o.id}"><img class="portrait" src="${img('ruler_' + rulerIdx(o) + (war ? '_war' : pact ? '_pact' : ''))}" alt=""${known ? '' : ' style="filter:grayscale(.7)"'}><span class="t"><b>${o.ruler} of ${o.name} <span class="pill ${war || wary ? 'war' : pact || sworn ? 'pact' : 'peace'}">${pill}</span></b>${oath}${sworn ? '' : info}${traitLine}</span>${acts ? `<div class="row" style="flex:1 1 100%">${acts}</div>` : ''}${offWhy.length ? `<span class="note" id="offwhy-${o.id}" style="flex:1 1 100%;margin:2px 0 0">Greyed: ${offWhy.map(esc).join(' ')}</span>` : ''}<span class="t" style="flex:1 1 100%">${more}</span><div style="flex:1 1 100%">${vb(o)}</div></div>`; }).join('');
  const rank = s.kingdoms.filter(o => o.alive).sort((a, b) => prestige(s, b) - prestige(s, a)).map((o, i) => `${i + 1}. ${o.human ? 'You' : o.name} (${prestige(s, o)})`).join(' · ');
  const wait = Math.ceil(k.edictAt - s.time);
  const edicts = Object.keys(EDICTS).map(id => `<button class="item${k.edict === id ? ' sel' : ''}" data-a="edict:${id}" id="ed-${id}"><img class="ic" src="${img('ed_' + id)}" alt=""><span class="t"><b>${EDICTS[id].name}${k.edict === id ? ' · in force' : ''}</b>${EDICTS[id].desc}</span></button>`).join('');
  const lf = D.leagueForecast(s);
  const ls = s.difficulty > 0 && s.time > 360 && !s.kingdoms.some(o => o.alive && o.ai.wary && o.ai.wary.k === 0) ? D.leagueStatus(s) : '';
  const finds = s.sites?.filter(v => s.explored[v.y*s.w+v.x]).length ?? 0;
  const atlas = `<button class="item" data-a="atlas" id="realm-atlas" style="margin-bottom:8px"><img class="ic" src="${img('ui_realm')}" alt=""><span class="t"><b>Survey the map${isFine() ? ' (G)' : ''}</b>${finds ? finds + (finds === 1 ? ' discovery' : ' discoveries') + ' · View rewards' : 'Explore to find sites and rewards.'}</span><span aria-hidden="true">›</span></button>`;
  const steward = s.multiplayer ? '' : `<button class="item" data-a="steward:jobs" id="realm-steward" style="margin-bottom:8px"><img class="ic" src="${img('ui_realm')}" alt=""><span class="t"><b>Steward</b>Workers · Building plan · Smithy · Trends</span><span aria-hidden="true">›</span></button>`;
  return head('Realm', 'ui_realm', '', true) + atlas + steward + embassyCard(s) + comm + `<label class="f"${comm ? '' : ' style="margin-top:0"'}>Rival courts</label>${scouting}${lf ? `<p class="league${s.kingdoms.some(o => o.alive && o.ai.wary && o.ai.wary.k === 0) ? ' hot' : ''}" id="league">${esc(lf)}</p>` : ''}${ls ? `<p class="note" id="league-status" style="margin:0 0 6px">${esc(ls)}</p>` : ''}<div class="list">${rivals}</div>
    <label class="f">Your roads to victory</label><div class="item"><img class="ic" src="${img('banner_0')}" alt=""><span class="t">${vb(k)}<span class="note">Sword: rival keeps taken or sworn to you. Spire: cathedral stages. Book: the learning toward The Flowering.</span></span></div>
    <label class="f">Royal edict ${wait > 0 ? `<span class="note">· next change in ${wait}s</span>` : '<span class="note">· one at a time</span>'}</label><div class="list">${edicts}</div><label class="f">Taxes</label><div class="seg tax-rates">${taxes}</div><p class="note">Base income at current population and loyalty. The loyalty bonus or penalty changes the target your people move toward.</p>
    <p class="note" style="margin-top:8px">If no one wins by the ${paceName(s.limit)} reign's limit, ${s.limit / 60}:00, prestige decides. ${rank}</p>`;
}

// ---- the three-minute tutorial: learn by doing ----
// Each step says what to do NEXT from wherever the player actually is, and lights the one control to tap.
type Hint = [text: string, glow: string];
interface Step { text: string | ((s: State, k: Kingdom) => Hint); glow?: string; done?: (s: State, k: Kingdom) => boolean; mood?: string; }
const listOpen = (t: Tab) => app.tab === t && !app.place && !app.order && !app.breakdown && !app.selB;
function buildStep(type: BType, why: string, where: string) {
  return (): Hint => { const n = B[type].name, p = app.place;
    if (p && p.type === type) return p.x >= 0 ? [`The best plot is chosen. Tap <b>Build ${n} here</b>, or pick another tile.`, '#confirm'] : [where, ''];
    if (p) return [`That is a different building. Tap <b>Back</b>, then choose <b>${n}</b>.`, '#pback'];
    if (listOpen('build')) return [`${why} Choose <b>${n}</b>.`, '#card-' + type];
    return [`${why} Tap <b>Build</b>, then choose <b>${n}</b>.`, '#nav-build']; };
}
const theScout = (s: State) => s.companies.find(c => c.tut);
const engagedOn = (s: State, id: number) => companiesOf(s,0).find(c=>c.tgt===id || (c.order.kind==='attack' && c.order.id===id));
/** The scout and your men, both on stage for the first two lessons. */
function stageFight(s: State) {
  let b = theScout(s);
  if (!tutB) { b = spawnTutorialBandit(s) ?? undefined; tutB = true; if (b) { spawnTutorialGuard(s, b); app.ui++; } }
  return b;
}
// Seven short lessons: choose your men, send them in, win, feed the town, cut timber, study, collect.
const STEPS: Step[] = [
  { text: s => { if (!stageFight(s)) return ['', '']; return ['Bandits at the border! <b>Tap your spearmen</b> in the blue ring.', '']; },
    mood: 'advisor_happy', done: s => selected(s).length > 0 || tutB && !theScout(s) },
  { text: s => { const b = stageFight(s);
      if (app.ask) return ['That is a neighbour at peace. Tap <b>Stay at peace</b>.', '#ask-no'];
      if (b) ping(Math.floor(b.x), Math.floor(b.y), 1.2);
      if (app.tab || app.selB || app.breakdown || app.place) return ['Close this panel with the <b>×</b> so you can see your men.', '#sheet h2 .x'];
      if (!selected(s).length) return ['Tap your spearmen in the blue ring again.', ''];
      return ['Now tap the <b>bandit in the red ring</b> to attack.', ''];
    }, done: s => tutB && (!theScout(s) || !!engagedOn(s, theScout(s)!.id)) },
  { text: s => { const b = theScout(s); const c = b && engagedOn(s, b.id);
      if (b && !c) return !selected(s).length ? ['Tap your spearmen to select them.', ''] : ['Tap the <b>bandit</b> to attack him.', ''];
      if (!c || !b) return ['', ''];
      if (!app.speed) return ['<span class="drill">Game paused.<button id="tut-resume" data-a="speed:t" class="btn go">Resume</button></span>', '#tut-resume'];
      if (!(s.time-c.fight<2.5 && (c.hp<c.maxHp || b.hp<b.maxHp))) return ['<b>Attack ordered.</b> Your men are closing in.', ''];
      if (walled(s,c)) return ['<b>Shields locked.</b> Blows do less than half damage.', ''];
      if (c.type==='militia' && !abilityWhy(s,c) && app.sel.length===1 && app.sel[0]===c.id && !app.tab)
        return ['<b>Fighting!</b> Tap <b>Wall</b> to take less damage.', '#cmd-ability'];
      return ['<b>Fighting!</b> Watch the health bars.', ''];
    }, done: s => tutB && !theScout(s) },
  { text: buildStep('farm', 'Won! Now feed your town.', 'Tap a green tile. Higher numbers give more food.'), done: s => countOf(s, 0, 'farm') > 0 },
  { text: buildStep('lumber', 'Now timber.', 'Tap a tile beside trees.'), done: s => countOf(s, 0, 'lumber') > 0 },
  { text: () => listOpen('learn') ? ['Choose your first study. Any of them will serve.', '#sheet .item:not([disabled])'] : ['Studies make you stronger. Open <b>Learn</b>.', '#nav-learn'], done: (_s, k) => !!k.researching || k.techs.length > 0 },
  { text: 'Your realm is under way. Scouts found a cart: take one.', mood: 'advisor_happy' },
];
const TUT_FIGHT_END = 3; // the first lesson after the fight
let glowing: Element[] = [];
let tutSeen = -2, tutFold = false, stagedAt = ''; let selKey = ''; let tutB = false; // the tutorial's scout and your men have been placed; the view they were framed for
/** Keep both sides of the first fight in the open part of the map, at any screen size. */
function frameFight(s: State) {
  const b = theScout(s), c = companiesOf(s, 0)[0]; if (!b || !c || view.pending) return;
  const key = [innerWidth, innerHeight, active()].join(); if (key === stagedAt) return; stagedAt = key;
  const f = freeWindow(), mx = (b.x + c.x) / 2, my = (b.y + c.y) / 2;
  for (let i = 0; i < 4; i++) {
    anchor(mx, my, f.w / 2, (f.top + f.bottom) / 2); clampCam();
    if ([b, c].every(u => { const [x, y] = project(u.x, u.y); return x > 40 && x < f.w - 40 && y > f.top + 40 && y < f.bottom - 30; })) break;
    app.cam.z = Math.max(.6, app.cam.z * .86);
  }
}
function tutorial(s: State, k: Kingdom) {
  const el = $('tut'); for (const g of glowing) g.classList.remove('pulse'); glowing = [];
  if (s.tut < 0 || s.tut >= STEPS.length || s.over) { if (s.tut >= STEPS.length) s.tut = -1; el.className = 'parch'; last.tut = ''; return; }
  let st = STEPS[s.tut]; while (st.done && st.done(s, k)) { s.tut++; sfx.done(); if (s.tut >= STEPS.length) { s.tut = -1; el.className = 'parch'; return; } st = STEPS[s.tut]; }
  const [text, glow] = typeof st.text === 'function' ? st.text(s, k) : [st.text, st.glow ?? ''];
  // with a sheet or the placement bar open the card shrinks to a strip, so it never hides what it is talking about
  if (s.tut !== tutSeen) {
    tutFold = false;
    if (tutSeen >= 0 && s.tut === TUT_FIGHT_END) { setSel([]); app.order = null; centreTile(k.hx, k.hy); }
    if (s.tut === STEPS.length - 1) closeSheet();
    tutSeen = s.tut;
  }
  const fin = s.tut === STEPS.length - 1;
  el.inert = $('screen').classList.contains('on');
  el.className = 'parch on' + (!fin && (s.tut > 0 || app.tab || app.selB || app.breakdown || app.place || app.order || app.sel.length) ? ' mini' : '') + (tutFold ? ' fold' : '');
  const step = s.tut + 1;
  set('tut', `<button class="tpic" data-a="tuttoggle" aria-label="${tutFold ? 'Show the steward' : 'Hide the steward'}, step ${step} of ${STEPS.length}"><img src="${img(st.mood ?? 'advisor')}" alt=""><span class="lesson-progress" aria-hidden="true">${step}/${STEPS.length}</span></button><div class="t"><span class="who">Steward · ${step} of ${STEPS.length}</span><span class="lesson">${text}</span><div class="row">${fin ? '<button class="btn go" data-a="tutnext">+15 stone</button><button class="btn" data-a="tuttimber">+20 timber</button>' : '<button class="skip" data-a="tutskip">Skip tutorial</button>'}</div></div>`);
  if (s.tut < 2) frameFight(s);
  if (glow) for (const sel of glow.split(',')) { const g = document.querySelector(sel); if (g) { g.classList.add('pulse'); glowing.push(g); } }
  tutPlace(el, glow);
}
/** Round 15: on a phone the steward sits under the top bar, unless that would cover the control it points at (then it rides just above the bottom row); never both. */
function tutPlace(el: HTMLElement, glow: string) {
  el.classList.remove('lo'); if (!matchMedia('(max-width:599px)').matches || !glow || el.classList.contains('fold')) return;
  const tg = glow.split(',').map(x => document.querySelector(x)).filter(Boolean) as HTMLElement[]; if (!tg.length) return;
  const hit = (r: DOMRect) => tg.some(g => { const q = g.getBoundingClientRect(); return q.width > 0 && q.bottom > r.top && q.top < r.bottom && q.right > r.left && q.left < r.right; });
  if (!hit(el.getBoundingClientRect())) return; el.classList.add('lo'); if (hit(el.getBoundingClientRect())) el.classList.remove('lo');
}
