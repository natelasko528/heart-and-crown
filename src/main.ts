import { bindBoxTouch, isToolTap } from './box-touch';
import { selectionTools, soloArmy } from './solo-selection';
import { embassy, campaignResult, chapterIntro } from './embassy';
import { HOUSES, nextChapter, nextRealm, type House } from './sim/dominion';
import { liveMap } from './minimap';
import { setSoloSnow } from './sim/snow';
import { pollPad, suspendPad } from './pad-state';
import { mapPad, type MapHooks } from './pad-map';
import { openPadSettings, closePadSettings, padSettingsOpen, updatePadSettings } from './pad-settings';
import { generalAtPointer, enemyAtTile } from './rival';
import { hitGeneral } from './general-markers';
import { clearHeroInput, leaveGeneral, updateHero, heroPad, heroFrame } from './hero';
import { firstPerson, generalMap } from './hero-view';
import { generalName, generals, commandOrder } from './sim/generals';
import { initMobile, rotateCompass, dismissTools } from './mobile';
import { battleAudio } from './world/battle-audio';
import { setBattleTime } from './world/time';
import { view, active, fail3D, paintTitle, orbit, setAngles, homeZoom, dragAngles, prepare3D, pick, pan, project, zoom as zoomAt } from './world/view';
import { atlasHtml } from './atlas';
import { sagaPage } from './saga';
import { sagaAct, sagaView } from './sim/saga';
import { openCouncilLetter, openCouncilPost } from './saga-council';
import { discoveredSites } from './sim/sites';
import './court.css';
import './mobile.css';
import './command.css';
import './panels.css';
import './artwork.css';
import './pocket.css';
import { archiveHtml, crownsHtml, recent, resultFor, beaten, setupFor, setupHtml, titleHtml, remember, escapeText, applySetup, keepChoice, type Setup } from './court';
import { challengeHtml, recordTime, replayFor, pickRace, sameSetup, type Replay } from './challenge';
import { replaceContents, coverHud, keyboardButton } from './focus';
import { app, img, inputHtml } from './app';
import { newGame, step, State, canPlace, prestige, fmtTime, companiesOf, hostile, seesTile, firstSide } from './sim/sim';
import './sim/ai';
import { CONTENT, DT, ERA_NAMES } from './sim/data';
import { canResume, isNewer, looksLikeSave } from './sim/checkpoint';
import { failed, onProblem, passed, stalled, unsound } from './problem-card';
import { checkpointLock, CheckpointChanged } from './checkpoint-lock';
import { initRender, isVisible, draw, screenToTile, centerOn, clampCam, resetVisuals, viewSize, renderDebug, fitKnown } from './render';
import { bootProgress, bootTitleUp, bootReady, whenReady, preloadArt, bootAlive, bootSlow, bootFailed } from './boot';
import { decidingRaid, interruptTap, soloBoxAllowed, applySoloArmy, selectionOnly, protectedTap, rivalTap, freeWindow, bannerKey, campAtPointer, campTap, commandGeneral, fieldTarget, selectGeneral, centreTile, followCutter, followScout, initUI, resumeSpeed, refresh, resetUI, closeSheet, openTab, say, warnTarget, mapTap, noteMapTap, boxSelect, selectArmy, hoverAt, isWide, cardNow, keepArrow } from './ui';
import { sfx, music, audioAway, buildingAudio } from './audio';
import './sim/missions';
import { briefingHtml, missionPageHtml, endReportHtml, missionGo, goWhere, setMissionPage, roadAsk } from './missionui';
import { chooseOpening, chooseRoad, skipObjective, Road } from './sim/missions';
import { registerServiceWorker, initLifecycle, haptic, resetZoomOnMap } from './platform';
import { frameMeter } from './field-preferences';
import { loadSettings, saveSettings, changeSky, deleteAllData, resetPreferences, settingsHtml, aboutHtml, privacyHtml, KEYS } from './settings';
import { trialReminder, beginReign, carryTrial, chooseTrial, annalsHtml, dailyHtml, annalsEndHtml, beginContest, bannerColor, setBanner, annals, shareLine } from './annals';
import './annals.css';
import { dayKey, dailyRealm, weeklyDecree } from './daily';
import { slotKeys, readSlot, latestSlot, timestamp, realmsHtml, confirmSlotHtml, type Slot, type Save } from './save-slots';

const $ = (id: string) => document.getElementById(id)!;
let online:ReturnType<typeof import('./online').openOnline>|undefined;
let joining=false;
function multiplayer(code=''){
  if(online||joining||app.s)return;
  joining=true;
  whenReady(async()=>{
    try {
      const {openOnline}=await import('./online');
      if(app.s||!screen.querySelector('.court,.setup'))return;
      hide();coverHud(true);held.clear();closeSheet();resetUI();
      online=openOnline(()=>{
        if(location.pathname==='/multiplayer')history.replaceState(null,'','/'+location.search);
        online=undefined;resetUI();resetVisuals();title();
      },code);
    } catch(error) {
      console.error(error);
      saveNote='Could not load multiplayer. Refresh the game and try again.';
      title();
    } finally {joining=false}
  });
}
const screen = $('screen'); let endShown = false;
const { hasViewPreference } = loadSettings();
const requestedView = new URLSearchParams(location.search).get('view');
const automaticView = !hasViewPreference && requestedView!=='2d' && requestedView!=='3d';
if (requestedView==='2d'||requestedView==='3d') app.settings.three=requestedView==='3d';
const SPEED = 'hc_speed';
let saveNote = '', saveError = '';
// Keep the exact bytes shown to the player for comparison at commit time.
let slots: Slot[] = [];
let lastSequence=0;
let selected: Slot | undefined;
const CONFLICT = 'The save changed in another window. This game cannot overwrite it.';
const UNAVAILABLE = 'Could not save on this device. Check your storage space and browser permissions.';
function failure(message: string) {
  if (saveError !== message) { say(message, 'bad'); app.ui++; }
  saveError = message;
  return false;
}
const { observe: observeSave, write: withSaveLock } = checkpointLock(slotKeys);
// Browsers can discard queued Web Lock callbacks during reload or tab close.
// Stage a per-document exit snapshot synchronously. Replay only against the
// exact checkpoint this tab opened, under the same lock as a normal save.
const EXIT_PREFIX = 'hc_exit_';
const exitKey = EXIT_PREFIX + crypto.getRandomValues(new Uint32Array(4)).join('-');
let pendingExit: string | null = null;
let finishing: Promise<boolean> | undefined;
function clearExit(payload: string | null) {
  // If storage was denied before a copy was staged, discarding needs no storage access.
  if (payload === null || payload !== pendingExit) return;
  localStorage.removeItem(exitKey);
  pendingExit = null;
}
function snapshot(s: State) {
  const [w, h] = viewSize(), [x, y] = screenToTile(w / 2, h / 2);
  const speed = app.speed || (speedAway > 0 ? speedAway : resumeSpeed());
  const savedAt=Date.now();
  const sequence=Math.max(savedAt,lastSequence+1);
  lastSequence=sequence;
  const resume = { savedAt, sequence, x, y, z: app.cam.z, yaw:view.target, tilt:view.tilt, paused: !app.speed && speedAway < 0, speed };
  return JSON.stringify({ ...s, content: CONTENT, resume });
}
// Called inside the shared write lock. An already-open tab may have an older
// clock or a stale idea of which sibling slot was saved most recently.
function sequenceSnapshot(raw: string) {
  const value: Save = JSON.parse(raw);
  if (!value.resume) return raw;
  let prior = 0;
  for (const key of slotKeys) {
    const entry=localStorage.getItem(key);
    if (entry) try { prior=Math.max(prior,timestamp(JSON.parse(entry))); } catch { /* unreadable sibling */ }
  }
  if (timestamp(value) > prior) return raw;
  value.resume.sequence=prior+1;
  lastSequence=Math.max(lastSequence,value.resume.sequence);
  return JSON.stringify(value);
}
async function recoverExit() {
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith(EXIT_PREFIX));
    for (const key of keys) {
      const pending = localStorage.getItem(key);
      if (pending === null) continue;
      let data, later = false;
      try { data = JSON.parse(pending); } catch { data = null; }
      // Original journals predate slots and belong only to slot 1.
      const {base, next, finished, slot = KEYS.save} = data ?? {};
      if (slotKeys.includes(slot) && typeof next === 'string') {
        await withSaveLock(slot, () => {
          if (localStorage.getItem(key) !== pending || localStorage.getItem(slot) !== base) return;
          try {
            const s = JSON.parse(next);
            if (isNewer(s)) { later = true; return; } // a newer build's journal waits for that build
            if (s?.v !== 1 || !looksLikeSave(s)) return;
            if (!s.over && canResume(s)) {
              if (base!==null && data.replacing!==true) {
                const old=JSON.parse(base);
                if (s.seed!==old.seed || s.tick<old.tick || s.time<old.time || s.w!==old.w || s.h!==old.h) return;
              }
              // Recovery replays an earlier write. Keep its original position
              // relative to sibling slots saved after this tab was closed.
              localStorage.setItem(slot,next);
            }
            else if (finished === true && s.over && typeof base === 'string') {
              // Retire only the completed match whose checkpoint we read.
              const old = JSON.parse(base);
              if (old?.v === 1 && old.seed === s.seed && old.tick <= s.tick &&
                  s.over.time === s.time && Number.isSafeInteger(s.over.winner) && s.kingdoms[s.over.winner]) {
                localStorage.removeItem(slot);
              }
            }
          } catch (e) {
            if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e;
          }
        });
      }
      if (!later && localStorage.getItem(key) === pending) localStorage.removeItem(key);
    }
  } catch { saveNote = 'Could not recover your last session. Check device storage and reload to try again.'; }
}
async function save(exiting = false, departure?: symbol) {
  const s = app.s;
  if (!s || s.multiplayer || unsound()) return true;
  if (!selected) return false;
  const target = selected, slot = target.key;
  // A replacement only owns the old checkpoint after the first write
  // succeeds. A failed new reign must never retire its predecessor.
  if(s.over && target.replacing)return true;
  let staged: string | null = null;
  try {
    let next = s.over ? null : snapshot(s);
    if (exiting && next !== target.raw && localStorage.getItem(slot) === target.raw) {
      try {
        // The page may close before the lock is granted. Stamp the journal
        // against any writes already visible from other tabs.
        if (next !== null) next=sequenceSnapshot(next);
        const payload = JSON.stringify(next === null
          ? {slot, base:target.raw, next:snapshot(s), finished:true}
          : {slot, base:target.raw, next, replacing:target.replacing});
        localStorage.setItem(exitKey, payload);
        pendingExit = staged = payload;
      } catch { /* A normal update may still fit when no room remains for a second copy. */ }
    }
    const saved = await withSaveLock(slot, () => {
      // The lock callback is synchronous. Free the temporary copy now so it
      // cannot take up the space needed to grow an existing save.
      clearExit(staged);
      if (target !== selected || (app.s !== s && !(next === null && !app.s))) return false;
      if (departure && departure !== leaving) return false;
      if (next !== null && s.over) return false;
      const current = localStorage.getItem(slot);
      if (current !== target.raw && !(staged && current === next)) return failure(CONFLICT);
      if (next === null) localStorage.removeItem(slot);
      else {
        if(current!==next)next=sequenceSnapshot(next);
        localStorage.setItem(slot,next);
      }
      return true;
    });
    if (saved) {
      target.raw = next;target.replacing=false;
      if (next && slot === KEYS.save) {
        try { localStorage.setItem(SPEED, String(app.speed || resumeSpeed())); } catch { /* legacy setting */ }
      }
      if (saveError && next) say('Realm saved.', 'good');
      saveError = '';
    }
    return saved;
  } catch (e) { return failure(e instanceof CheckpointChanged ? CONFLICT : UNAVAILABLE); }
  finally {
    // The journal is only for callbacks that never ran. Once a live tab knows
    // the outcome, its own retry or discard must remain authoritative.
    if (staged !== null) {
      try { clearExit(staged); }
      catch { /* Check again before allowing an explicit discard. */ }
    }
  }
}
let leaving: symbol | undefined;
async function saveAndLeave() {
  if (leaving || !app.s) return;
  const departure = leaving = Symbol();
  const realm = app.s;
  closeSheet();
  // Pause play while another window holds the lock. Back cancels just this
  // departure, even if the player immediately chooses Save and leave again.
  show(`<h1 role="status">Saving your realm…</h1>
    <div class="stack"><button class="btn" data-s="save-back">Keep playing</button></div>`, 'screen_chronicle');
  const saved = await save(false, departure);
  if (departure !== leaving) return;
  leaving = undefined;
  if (app.s !== realm) return;
  if (saved) { title(); return; }
  show(`<h1>Realm unsaved</h1><div class="panel parch" role="alert"><p>${saveError}</p>
    <p>Leaving now discards your unsaved progress.</p></div>
    <div class="stack"><button class="btn go" data-s="save-back">Keep playing</button>
    ${saveError === CONFLICT ? '' : '<button class="btn" data-s="save-retry">Try saving again</button>'}
    <button class="btn" data-s="save-discard">Leave without saving</button></div>`, 'screen_chronicle');
}
function savedSpeed(speed?: number) {
  if (speed === 1 || speed === 2 || speed === 3) return speed;
  try { const v = Number(localStorage.getItem(SPEED)); return v === 2 || v === 3 ? v : 1; }
  catch { return 1; }
}
const SAVE_GONE = 'Your saved realm could not be read. It may be damaged or from another version of the game.';
let failedProbe: string | null = null;
function setAside(slot: Slot) {
  const {key, raw} = slot;
  if (raw === null) return;
  const backupKey = key + '_unreadable';
  void withSaveLock(key, () => {
    if (!slots.includes(slot) || localStorage.getItem(key) !== raw) return;
    const backup = localStorage.getItem(backupKey);
    if (backup !== null && backup !== raw) return;
    if (backup === null) localStorage.setItem(backupKey, raw);
    if (localStorage.getItem(backupKey) !== raw || localStorage.getItem(key) !== raw) return;
    localStorage.removeItem(key);
    return true;
  }).then(moved => {
    if (!moved || !slots.includes(slot)) return;
    slot.raw = null;
    if (screen.querySelector('.court')) {
      saveNote = SAVE_GONE + ' A recovery copy was set aside.';
      title();
    }
  }).catch(() => { /* A failed copy leaves the original in its slot. */ });
}
function readSlots() {
  selected = undefined;
  observeSave();
  try {
    slots = slotKeys.map((key, i) => readSlot(key, i, failedProbe));
    const newest=latestSlot(slots)?.state;
    if(newest)lastSequence=Math.max(lastSequence,timestamp(newest));
  }
  catch { slots = []; saveNote = UNAVAILABLE; }
}
let realmScroll = 0;
function returnToSlots() {
  realmList();
  screen.scrollTop = realmScroll;
}
function realmList(notice = '') {
  readSlots();
  if (!slots.length) { title(); return; }
  show(realmsHtml(slots, false, notice), 'screen_chronicle');
}
function resumeRealm(id: number, latest = false) {
  const listed = slots.find(slot => slot.id === id);
  readSlots();
  const current = slots.find(slot => slot.id === id);
  if (!current?.state || current.raw !== listed?.raw || (latest && id !== latestSlot(slots)?.id)) {
    if (slots.length) saveNote = 'The save changed in another window. Review the updated list before continuing.';
    title(); return;
  }
  selected = current;
  const state = current.state;
  whenReady(() => { if (selected === current) continueSave(state); });
}
async function eraseRealm(el: HTMLElement) {
  const slot = selected;
  if (!slot || slot.raw === null) return;
  el.setAttribute('disabled', '');
  el.textContent = 'Waiting…';
  try {
    const deleted = await withSaveLock(slot.key, () => {
      if (!screen.contains(el)) return false;
      if (localStorage.getItem(slot.key) !== slot.raw) throw new CheckpointChanged();
      localStorage.removeItem(slot.key);
      return true;
    });
    if (deleted && screen.contains(el)) realmList('Slot ' + slot.id + ' deleted.');
  } catch (e) {
    if (screen.contains(el)) realmList(e instanceof CheckpointChanged
      ? 'The save changed in another window. Nothing was deleted.' : 'Could not delete this save. Check your storage permissions.');
  }
}
/** Continue only after a trial run on a copy. Never let a damaged save strand the title screen. */
function continueSave(sv: Save) {
  try {
    if (!canResume(sv)) throw new Error('Invalid game state');
    start(sv, true);
  } catch {
    app.s = null;
    failedProbe = selected?.raw ?? null;
    title();
  }
}
function show(html: string, bg: string) {
  touchBox.cancel();
  app.boxNext=selectionTools.generalTools=selectionTools.protect=false;
  dismissTools();
  coverHud(true);
  screen.style.backgroundImage = `url(${img(bg)})`;
  replaceContents(screen, inputHtml(`<div class="shade">${html}</div>`));
  screen.classList.add('on');
  screen.scrollTop = 0;
  if (!screen.contains(document.activeElement)) screen.focus({ preventScroll: true });
  requestAnimationFrame(scrollCue);
}
/** Show the scroll hint only on pages with more content below the viewport. */
function scrollCue() {
  const sh = screen.querySelector('.shade');
  if (!sh || sh.querySelector('#scrollcue') || !screen.classList.contains('on') || screen.scrollHeight <= screen.clientHeight + 6) return;
  const setup = sh.querySelector('.setup h1');
  const settings = sh.querySelector('.prefs-head');
  const mission = sh.querySelector('.briefing-actions,.mbar:has([data-s="mis-close"])');
  if (setup || settings || mission) {
    const more = document.createElement('button');
    more.id = 'scrollcue';
    more.textContent = 'More ↓';
    more.addEventListener('click', () => {
      screen.scrollBy({top: Math.max(90, screen.clientHeight - (settings?.clientHeight ?? mission?.clientHeight ?? 50) - 50)});
    });
    if (mission) {
      more.setAttribute('aria-label','Scroll down for more');
      mission.insertBefore(more,mission.lastElementChild);
    } else if (setup) setup.append(more);
    else settings!.querySelector('h1')!.after(more);
  } else {
    sh.insertAdjacentHTML('beforeend', '<div class="scrollcue" id="scrollcue" aria-hidden="true"><span>▾ More below</span></div>');
  }
  cueUpdate();
}
function cueUpdate() { const c = document.getElementById('scrollcue'); if (c) c.classList.toggle('off', screen.scrollTop + screen.clientHeight >= screen.scrollHeight - 12); }
screen.addEventListener('scroll', cueUpdate, { passive: true });
new ResizeObserver(() => {
  if (screen.classList.contains('on')) { scrollCue(); cueUpdate(); }
}).observe(screen);
function hide() { coverHud(false); screen.classList.remove('on'); screen.innerHTML = ''; }
// ---- missions: the briefing before the map appears, and the mission page (both pause the realm while they are open) ----
let pending: State | null = null; // a new realm waiting behind its briefing
let negotiation:ReturnType<typeof embassy>|undefined;
function visitEmbassy(){
  if(!app.s||app.s.over||app.s.multiplayer||screen.classList.contains('on'))return;
  negotiation=embassy(app.s);
  show(negotiation(),'screen_chronicle');
}
function briefing(s: State, fresh: boolean) { show(chapterIntro(s)+briefingHtml(s, fresh), 'screen_newgame'); }
let pageCard = '';
function missionPage() { const s = app.s; if (!s) return; pageCard = cardNow(); const y = screen.classList.contains('on') ? screen.scrollTop : 0; show(missionPageHtml(s), 'screen_chronicle'); screen.scrollTop = y; }
function story(page?: string, error='') {
  const s = app.s;
  if (!s || s.over || firstPerson(s) || document.querySelector('dialog[open]')) return;
  show(sagaPage(s,page,error), 'saga_bell');
}
function atlas() {
  const s = app.s;
  if (!s || s.over || screen.classList.contains('on')) return;
  show(atlasHtml(s), 'screen_chronicle');
  $('survey').addEventListener('click', e => {
    const svg = document.querySelector<SVGSVGElement>('#survey')!;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    locate(Math.floor(point.x), Math.floor(point.y));
  });
}
function locate(x: number, y: number) {
  const s = app.s;
  if (!s || !Number.isFinite(x + y)) return;
  if (app.tab === 'realm') closeSheet();
  backToRealm();
  centreTile(Math.min(s.w - 1, Math.max(0, x)), Math.min(s.h - 1, Math.max(0, y)));
  app.flags.moved++;
}
function backToRealm() { leaving = undefined; hide(); app.ui++; refresh(); }
setMissionPage(missionPage);
function start(s: Save, continued = false) {
  const snapshot = continued ? s.resume : undefined;
  setAngles(snapshot?.yaw,snapshot?.tilt);
  delete s.resume;
  // Input is session-only. A mid-march autosave reopens on the map
  // with the general and the escort holding their saved positions.
  if(continued && s.generals?.[0]?.guards.length)commandOrder(s,0,'hold');
  setSoloSnow(s,app.settings.weather);
  app.s = s; endShown = false; saveError = ''; saveT = acc = 0;
  app.speed = continued ? savedSpeed(snapshot?.speed) : 1;
  closeSheet(); resetVisuals(); resetUI();
  if (snapshot?.paused === true) app.speed = 0;
  app.flags = { moved: 0, breakdown: false, realm: false };
  frameRealm(s,snapshot);
  if (app.settings.three && view.pending) {
    // Play can begin on the flat map while the 3D scene loads. Its tighter
    // zoom limits must not overwrite a saved close-up or pull a player back
    // after they have already started moving around the map.
    const {x,y,z}=app.cam;
    window.addEventListener('hc-camera',()=>{
      if (active() && app.s===s && Math.hypot(app.cam.x-x,app.cam.y-y,app.cam.z-z)<.001) frameRealm(s,snapshot);
    },{once:true});
  }
  hide();
  if(s.standardTrial&&!continued)say(trialReminder(s.standardTrial),'good');
  refresh(); music.setState(musicState(s));
}
function frameRealm(s:State,snapshot?:Save['resume']) {
  if (snapshot && [snapshot.x, snapshot.y, snapshot.z].every(Number.isFinite) && snapshot.z >= 0.34 && snapshot.z <= 5) {
    app.cam.z = snapshot.z;
    centerOn(snapshot.x - 0.5, snapshot.y - 0.5, 0.5);
  } else {
    app.cam.z = innerWidth < 500 ? 1.15 : isWide() && innerWidth >= 1280 ? 1.05 : 0.95;
    if (innerWidth >= 600) app.cam.z = Math.max(1, Math.min(1.9, 1.4 * fitKnown(s, innerWidth - (innerWidth >= 900 ? 390 : 0), innerHeight - 110)));
    if(active())app.cam.z=homeZoom();
    const k = s.kingdoms[0]; centerOn(k.hx, k.hy,active()?.55:.42);
  }
}
// The Daily Realm or the weekly decree being raised, instead of the setup screen's choices.
let contest: { setup: Setup; day?: string } | undefined;
function prepareRealm() {
  const o = contest?.setup ?? opts;
  pending = newGame({ house:o.house, chapter:o.chapter, layout:o.layout, decree:o.decree, pace: o.pace, seed: o.seed, size: o.size, difficulty: o.difficulty, tutorial: o.tutorial });
  beginReign(pending);
  pending.kingdoms[0].color = bannerColor();
  if (!contest) carryTrial(pending);
  if (contest?.day) pending.daily = { key: contest.day, first: !annals().daily[contest.day]?.started };
  if (!contest && replay?.picked && sameSetup(opts, replay.source)) pending.challenge = replay.picked;
  chooseOpening(pending, pending.challenge?.kind === 'road' || pending.challenge?.kind === 'time' ? pending.challenge.road ?? 'hearth' : 'hearth');
  if (quick) launch(); else briefing(pending, true);
}
/** Start the waiting realm in the chosen slot. */
function launch(saga = false) {
  const g = pending, target = selected; pending = null;
  if (g) whenReady(() => {
    if (!target || target !== selected) return;
    try {
      if (localStorage.getItem(target.key) !== target.raw) {
        saveNote = 'The selected slot changed in another window. Start a new realm to choose an available slot.';
        title(); return;
      }
    } catch { /* Play is still possible without storage. */ }
    beginContest(g); start(g); sfx.horn(); save();
    if (saga) story();
    try { localStorage.setItem(KEYS.tutorial, '1'); } catch { /* private browsing */ }
  });
  else backToRealm();
}
function confirmNewRealm() {
  readSlots();
  const empty = slots.find(slot => slot.raw === null);
  if (!empty && slots.length) {
    show(realmsHtml(slots, true), 'screen_newgame');
    return;
  }
  // Storage denial still permits play. A later retry may only create a save
  // if slot 1 is empty and its revision still matches.
  selected = empty ?? {id: 1, key: KEYS.save, raw: null};
  prepareRealm();
}

// The field score follows the local ruler, including in a recorded match.
function musicState(s: State, seat = 0) {
  const k = s.kingdoms[seat], troops = companiesOf(s, seat), ships = s.ships?.filter(v => v.owner === seat && v.hp > 0) ?? [];
  // Zero is also the initial fight timestamp of a company that has never fought.
  const recent = (t?: number) => !!t && t <= s.time && s.time - t < 2;
  const nearKeep = (unit: { owner: number; hp: number; x: number; y: number }) =>
    unit.hp > 0 && hostile(s, seat, unit.owner) && Math.hypot(unit.x - k.hx, unit.y - k.hy) < 7 &&
    seesTile(s, seat, Math.floor(unit.x), Math.floor(unit.y));
  const danger = k.alive && (troops.some(c => recent(c.fight)) ||
    ships.some(v => recent(v.shot) || recent(v.hurtAt)) || recent(k.alarm?.t) ||
    s.companies.some(nearKeep) || !!s.ships?.some(nearKeep));
  return {
    screen: 'game' as const, era: k.era, war: !s.multiplayer && s.war[seat].some(Boolean), danger,
    calamity: s.time < k.famineUntil || s.time < k.plagueUntil || k.loyalty < 25 || k.starving,
    sailing: ships.some(v => v.order.kind !== 'hold' || !!v.passenger),
    exploring: troops.some(c => c.order.kind === 'scout'),
    prosperous: k.pop >= 14 && k.loyalty >= 65 && k.rates.net.food >= 0,
    studying: !!k.researching,
  };
}

// Room modes begin at war. Use visible threats and seat-local combat signals
// instead of scoring the opening, lobby and every quiet minute as a battle.
let roomMusicState: State | null = null, roomMusicSeat = -1, roomMusicWinner: number | undefined, roomMusicAt = 0;
function updateRoomMusic(s: State | null, seat: number, t: number) {
  const winner = s?.over?.winner;
  const changed = s !== roomMusicState || seat !== roomMusicSeat || winner !== roomMusicWinner;
  if (!changed && (!s || winner !== undefined || t < roomMusicAt + 1000)) return;
  roomMusicState = s; roomMusicSeat = seat; roomMusicWinner = winner; roomMusicAt = t;
  if (!s) { music.setState({ screen: 'title' }); return; }
  if (winner === undefined) { music.setState(musicState(s, seat)); return; }
  const won = s.coop || s.teams
    ? firstSide(s, s.kingdoms[winner]) === firstSide(s, s.kingdoms[seat])
    : winner === seat;
  music.setState({ screen: 'end', won });
}
function title() {
  // Reading the previous save here would reset the lock revision while the
  // final clear is queued and offer Continue for an already completed reign.
  app.s = null;
  music.setState({ screen: 'title' });
  if (!finishing) {
    readSlots();
    for (const slot of slots) {
      if (slot.issue === 'damaged') {
        saveNote ||= SAVE_GONE + ' The original stays on this device until you replace or delete it.';
        setAside(slot);
      } else if (slot.issue === 'newer') {
        saveNote ||= 'Update the game to continue this reign. It was saved by a newer version and is still on this device.';
      }
    }
  }
  const listed = finishing ? [] : slots;
  const sv = latestSlot(listed)?.state ?? null;
  show(titleHtml(sv, saveNote, savedSpeed(sv?.resume?.speed), listed.filter(s => s.raw !== null).length), 'screen_title');
  saveNote = '';
}
// The title may sit idle in one tab while a different slot becomes the
// newest in another. Never replace an open confirmation or active game.
function refreshIdleTitle() {
  if (app.s || selected || online || joining || finishing || !screen.querySelector('#multiplayer')) return;
  try {
    if (slotKeys.some((key,i) => localStorage.getItem(key) !== slots[i]?.raw)) {
      const scroll = screen.scrollTop;
      title();
      screen.scrollTop = scroll;
    }
  } catch { /* Explicit resume still checks for storage failure. */ }
}
window.addEventListener('storage', e => { if (!e.key || slotKeys.includes(e.key)) refreshIdleTitle(); });
window.addEventListener('focus', refreshIdleTitle);
const newSeed = () => Math.floor(Math.random() * 99999) + 1;
const opts: Setup = { pace: 'standard', difficulty: 1, size: 'small', seed: newSeed(), tutorial: true };
applySetup(opts);
let replay: Replay | undefined, setupMore = false;
let quick = false; // "Play now": straight to the map, with no setup page and no briefing
function newScreen() {
  music.setState({ screen: 'title' });
  const y = screen.querySelector('.setup') ? screen.scrollTop : 0;
  if (replay && !sameSetup(opts, replay.source)) replay = undefined;
  show(setupHtml(opts, replay, setupMore), 'screen_newgame');
  screen.scrollTop = y;
}
let historyList: ReturnType<typeof recent> = [];
// ---- settings, about, privacy: full-screen pages over the title or the realm (the realm waits while they are open) ----
let pageFrom: 'title' | 'game' = 'title', delAsk = 0, setNote = '';
let eraseSnapshot: (string | null)[] = [];
function settingsPage(keepScroll = false) { const y = keepScroll ? screen.scrollTop : 0; show(settingsHtml({ confirming: delAsk > 0, inGame: !!app.s, note: setNote }), app.s ? 'screen_chronicle' : 'screen_title'); screen.scrollTop = y; }
function aboutPage() { show(aboutHtml(!!app.s), app.s ? 'screen_chronicle' : 'screen_title'); }
function privacyPage() { screen.style.backgroundImage = 'none'; screen.innerHTML = privacyHtml(); screen.classList.add('on'); screen.scrollTop = 0; }
function openSettings() { pageFrom = app.s ? 'game' : 'title'; delAsk = 0; setNote = ''; settingsPage(); }
function openAbout() { pageFrom = app.s ? 'game' : 'title'; aboutPage(); }
function leavePage() { if (pageFrom === 'game' && app.s) backToRealm(); else title(); }
function endScreen(s: State) {
  const o = s.over!, won = o.winner === 0, k = s.kingdoms[0];
  const bg = !won ? 'screen_defeat' : o.type === 'conquest' ? 'screen_conquest' : o.type === 'learning' ? 'screen_learning' : o.type === 'prestige' ? 'screen_prestige' : 'screen_victory';
  const recorded = remember(s);
  const line = (e: { t: number; text: string; kind: string }) => `<div class="${e.kind.replace(/[^a-z-]/gi, '')}"><b>${fmtTime(e.t)}</b><span>${e.text.replace(/</g, '&lt;')}</span></div>`;
  show(`<h1>${won ? 'Victory' : 'Defeat'}<small>${escapeText(o.why)}</small></h1>
    <div class="panel parch">${campaignResult(s)}${challengeHtml(s)}${annalsEndHtml(s)}${crownsHtml(resultFor(s),recent())}${endReportHtml(s)}<label class="f">Your reign in numbers</label><p style="margin:0 0 6px">${recordTime(o.time)} played · ${ERA_NAMES[k.era]} · ${Math.round(s.explored.filter(Boolean).length * 100 / (s.w * s.h))}% explored</p>
    <div class="kv"><span>People</span><b>${k.pop}</b></div><div class="kv"><span>Buildings raised / lost</span><b>${k.stats.built} / ${k.stats.lost}</b></div><div class="kv"><span>Upgrades completed</span><b>${k.stats.ups ?? 0}</b></div><div class="kv"><span>Studies mastered</span><b>${k.techs.length}</b></div><div class="kv"><span>Enemy buildings razed</span><b>${k.stats.razed}</b></div><div class="kv"><span>Companies slain / lost</span><b>${k.stats.kills} / ${k.stats.losses}</b></div><div class="kv tot"><span>Prestige</span><b>${prestige(s, k)}</b></div>
    <label class="f">The chronicle of your reign</label><div class="timeline">${s.log.map(line).join('')}</div></div>
    <div class="stack pin">
      <div class="record-note">${recorded ? 'Recorded in the Hall of Reigns' : 'Could not save the result on this device'}</div>
      <div class="row"><button class="btn go grow" data-s="rematch">Replay map #${Number(s.seed)}</button><button class="btn grow" data-s="again">New map</button><button class="btn" data-s="title">Title</button></div>
    </div>`, bg);
  (won ? sfx.fanfare : sfx.dirge)(); music.setState({ screen: 'end', won });
  finishing = save(true);
  void finishing.then(ok => {
    finishing = undefined;
    if (!app.s && screen.querySelector('.court')) {
      if (!ok) saveNote = saveError;
      title();
    }
  });
}
screen.addEventListener('change', ev => {
  if (ev.target instanceof HTMLSelectElement) changeSky(ev.target);
});
screen.addEventListener('input', ev => {
  if (!replay || !(ev.target instanceof HTMLInputElement) || ev.target.id !== 'seed') return;
  const panel = screen.querySelector<HTMLElement>('.replay-pick');
  if (panel) panel.hidden = Number(ev.target.value) !== replay.source.seed;
});
screen.addEventListener('click', async ev => {
  const el = (ev.target as HTMLElement).closest('[data-s]') as HTMLElement | null; if (!el) return; const [a, arg] = el.dataset.s!.split(':'); sfx.tap();
  const readSeed = () => { const i = document.getElementById('seed') as HTMLInputElement | null; if (i) opts.seed = Math.max(1, Math.min(999999, parseInt(i.value.replace(/\D/g, '')) || 1)); };
  if (a === 'continue') resumeRealm(latestSlot(slots)?.id ?? 0, true);
  else if (a === 'realms') realmList();
  else if (a === 'realm-cancel') returnToSlots();
  else if (a === 'realm-resume') resumeRealm(+arg);
  else if (a === 'realm-delete' || a === 'realm-replace') {
    const slot = slots.find(s => s.id === +arg && s.raw !== null);
    if (!slot) return;
    realmScroll = screen.scrollTop;
    selected = slot;
    show(confirmSlotHtml(slot, a === 'realm-replace'), 'screen_chronicle');
    // The destructive action can appear under the finger that opened it.
    const confirm=screen.querySelector<HTMLButtonElement>('[data-s="realm-erase"],[data-s="replace-yes"]')!;
    confirm.disabled=true;
    window.setTimeout(()=>{confirm.disabled=false},420);
  }
  else if (a === 'realm-erase') await eraseRealm(el);
  else if(a==='continue-chapter'&&!app.s){
    const record=historyList[Number(arg)];
    if(!record)return;
    const next=nextChapter({...record,won:beaten(record)},el.dataset.s!.split(':')[2]);
    if(!next)return;
    const {size,difficulty,pace}=record;
    Object.assign(opts,{size,difficulty,pace},next);
    replay=undefined;contest=undefined;opts.decree=undefined;quick=false;
    confirmNewRealm();
  }
  else if(a==='passage'&&app.s?.over){
    const next=nextRealm(app.s,arg);
    if(!next)return;
    if(finishing)await finishing;
    if(!el.isConnected||!app.s)return;
    Object.assign(opts,setupFor(app.s),next);
    app.s=null;replay=undefined;contest=undefined;quick=false;
    confirmNewRealm();
  }
  else if (a === 'daily') { contest = undefined; show(dailyHtml(), 'screen_chronicle'); }
  else if (a === 'annals') show(annalsHtml(), 'screen_chronicle');
  else if (a === 'retry-annals' && app.s?.over) {
    const panel=screen.querySelector('#annals-end');
    if(panel)panel.outerHTML=annalsEndHtml(app.s);
  }
  else if (a === 'trial') {
    const y=screen.scrollTop;
    if(!chooseTrial(arg)){el.textContent='Could not save. Check device storage.';return;}
    show(annalsHtml(),'screen_chronicle');screen.scrollTop=y;
  }
  else if (a === 'banner') { setBanner(arg); const y = screen.scrollTop; show(annalsHtml(), 'screen_chronicle'); screen.scrollTop = y; }
  else if (a === 'share-daily') {
    const line = shareLine(annals(), el.dataset.s!.slice(a.length + 1));
    try { await navigator.clipboard.writeText(line); el.textContent = 'Copied'; } catch { el.textContent = 'Select the line above to copy it'; }
  }
  else if (a === 'contest') {
    const day = dayKey();
    contest = arg === 'daily' ? { setup: dailyRealm(day), day } : { setup: weeklyDecree(day).setup };
    replay = undefined; quick = false; app.s = null;
    if (finishing) await finishing;
    confirmNewRealm();
  }
  else if (a === 'new' || a === 'again') { contest = undefined; replay = undefined; opts.decree = undefined; quick = setupMore = false; applySetup(opts); opts.seed = newSeed(); app.s = null; if (a === 'again') opts.tutorial = false; newScreen(); }
  else if (a === 'playnow') {
    if (finishing) { await finishing; if (!el.isConnected) return; }
    contest = undefined; opts.decree = undefined; replay = undefined; quick = true; applySetup(opts); opts.seed = newSeed(); app.s = null;
    confirmNewRealm();
  }
  else if (a === 'more') setupMore = !setupMore;
  else if (a === 'online') multiplayer();
  else if (a === 'history') { historyList = recent(); show(archiveHtml(historyList), 'screen_chronicle'); }
  else if (a === 'rematch' || a === 'replay' || a === 'crown' || a === 'hunt') {
    const r = a!=='replay' && app.s?.over ? resultFor(app.s) : historyList[a==='replay'?+arg:0];
    if (!r) return;
    replay = replayFor(r, recent());
    if(a==='hunt') {
      replay.picked=replay.goals.find(g=>g.kind==='road' && g.road===arg);
      if(!replay.picked)return;
    }
    if(a==='crown'&&!pickRace(replay,arg))return;
    contest=undefined; opts.decree=r.decree; opts.house=r.house; opts.chapter=r.chapter; opts.seed = r.seed; opts.layout = r.layout ?? 'classic'; opts.size = r.size; opts.difficulty = r.difficulty;
    opts.pace = r.pace; opts.tutorial = r.tutorial;
    app.s = null; quick = false; setupMore = true; newScreen();
  }
  else if(a==='race' && replay) {
    if(pickRace(replay,arg))newScreen();
  }
  else if (a === 'goal' && replay && replay.goals[+arg]) {
    const goal = replay.goals[+arg];
    replay.picked = replay.picked === goal || goal.kind==='time' && replay.picked?.kind==='time' ? undefined : goal;
    newScreen();
  }
  else if (a === 'title' || a === 'history-close') title();
  else if (a === 'sound') { app.settings.sound = !app.settings.sound; saveSettings(); title(); }
  else if (a === 'view') { app.settings.three=!app.settings.three; saveSettings(); void prepare3D(); title(); }
  else if (a === 'settings') openSettings();
  else if (a === 'set') { const st = app.settings; if (arg==='three') { const [w,h]=viewSize(), [x,y]=screenToTile(w/2,h/2); st.three=!st.three; void prepare3D(); centerOn(x-.5,y-.5,.5); } else if (arg === 'sound') st.sound = !st.sound; else if (arg === 'haptics') { st.haptics = st.haptics === false; if (st.haptics) haptic(30); } else if (arg === 'clarity') st.clarity = !st.clarity; else if (arg === 'shake') st.shake = st.shake === false; saveSettings(); settingsPage(true); }
  else if (a === 'vol') { const [, which, v] = el.dataset.s!.split(':'); if (which === 'music') app.settings.music = +v; else { app.settings.sfxVol = +v; sfx.done(); } saveSettings(); settingsPage(true); }
  else if (a === 'del-ask') {
    try { eraseSnapshot = slotKeys.map(k => localStorage.getItem(k)); }
    catch { setNote = UNAVAILABLE; settingsPage(); return; }
    if (eraseSnapshot.some((raw, i) => raw !== slots[i]?.raw)) {
      delAsk = 0;
      setNote = 'Your save changed in another window. Nothing was deleted. Return to the title to review the saved realm.';
      settingsPage(); return;
    }
    delAsk = performance.now(); setNote = ''; settingsPage(true);
  }
  else if (a === 'del-no') { delAsk = 0; settingsPage(true); }
  else if (a === 'del-yes' && delAsk > 0 && performance.now() - delAsk > 300) {
    const inGame = !!app.s, expected = eraseSnapshot;
    // Only this confirmation can authorize its queued erase. Cancel, Back
    // and navigation all remove the original button, even on re-opening.
    el.setAttribute('disabled', '');
    el.textContent = 'Waiting…';
    const backup=new Map<string,string>();
    const result = await withSaveLock(null, () => {
      if (!screen.contains(el)) return 'cancelled';
      if (expected.some((raw, i) => localStorage.getItem(slotKeys[i]) !== raw)) return 'changed';
      for(const key of Object.keys(localStorage))if(key.startsWith('hc_'))backup.set(key,localStorage.getItem(key)!);
      if (!deleteAllData()) throw Error('Could not clear saved data');
      return 'deleted';
    }).catch(e => e instanceof CheckpointChanged ? 'changed' : 'failed');
    if(result==='failed')for(const [key,value] of backup){
      try{if(localStorage.getItem(key)===null)localStorage.setItem(key,value)}catch{ /* Show the deletion warning below. */ }
    }
    if (result === 'deleted') { resetPreferences(); app.s = null; pending = null; readSlots(); opts.tutorial = true; }
    if (!screen.contains(el)) return;
    delAsk = 0;
    if (result !== 'deleted') {
      setNote = result === 'changed'
        ? 'Your save changed while this question was open. Nothing was deleted. Review the new save before trying again.'
        : 'Some saved data could not be deleted. Check your browser permissions and try again.';
      settingsPage(); return;
    }
    void prepare3D();
    setNote = inGame ? 'All saved data has been deleted, including the realm you were playing.' : 'All saved data has been deleted from this device.';
    pageFrom = 'title'; settingsPage();
  }
  else if (a === 'set-close' || a === 'about-close') { if (a === 'about-close' && screen.dataset.back === 'settings') { screen.dataset.back = ''; settingsPage(); } else leavePage(); }
  else if (a === 'controller') openPadSettings();
  else if (a === 'about') { if (screen.querySelector('[data-s="set-close"]')) screen.dataset.back = 'settings'; else { screen.dataset.back = ''; pageFrom = app.s ? 'game' : 'title'; } aboutPage(); }
  else if (a === 'privacy') privacyPage();
  else if (a === 'privacy-close') aboutPage();
  else if (a === 'music') { const st = app.settings as typeof app.settings & { musicWas?: number }; if (st.music > 0) { st.musicWas = st.music; st.music = 0; } else st.music = st.musicWas || 0.75; /* switching back on restores the volume chosen in the menu */ saveSettings(); title(); }
  else if(a==='journey'){
    readSeed();opts.chapter=arg==='campaign'?'oath':undefined;if(!replay)keepChoice(opts,'campaign');newScreen();
  }
  else if(a==='house'&&Object.prototype.hasOwnProperty.call(HOUSES,arg)){
    readSeed();opts.house=arg==='vale'?undefined:arg as House;if(!replay)keepChoice(opts,'house');newScreen();
  }
  else if (a === 'layout' && (arg==='classic' || arg==='straits')) { readSeed(); opts.layout=arg; if (!replay) keepChoice(opts, 'layout'); newScreen(); }
  else if (a === 'diff') { readSeed(); opts.difficulty = +arg; if (!replay) keepChoice(opts, 'difficulty'); newScreen(); } else if (a === 'size') { readSeed(); opts.size = arg as Setup['size']; if (!replay) keepChoice(opts, 'size'); newScreen(); } else if (a === 'pace') { readSeed(); opts.pace = arg as any; if (!replay) keepChoice(opts, 'pace'); newScreen(); } else if (a === 'tut') { readSeed(); opts.tutorial = arg === '1'; if (!replay) keepChoice(opts, 'tutorial'); newScreen(); }
  else if (a === 'reseed') { opts.seed = Math.floor(Math.random() * 99999) + 1; newScreen(); }
  else if (a === 'start') {
    if (finishing) {
      await finishing;
      if (!el.isConnected) return;
    }
    const input = $('seed') as HTMLInputElement;
    if (!input.checkValidity()) { setupMore = true; input.closest('details')!.open = true; }
    if (!input.reportValidity()) return;
    readSeed(); quick = false; confirmNewRealm(); }
  else if (a === 'replace-cancel') { if (contest) show(dailyHtml(), 'screen_chronicle'); else if (quick) title(); else newScreen(); }
  else if (a === 'replace-yes' && selected) { selected.replacing=true; prepareRealm(); }
  else if (a === 'save-back') backToRealm();
  else if (a === 'save-retry') saveAndLeave();
  else if (a === 'save-discard') {
    try {
      clearExit(pendingExit);
    } catch {
      const alert = screen.querySelector('[role="alert"] p');
      if (alert) alert.textContent = 'Could not clear temporary progress. Check storage permissions and try again.';
      return;
    }
    title();
  }
  else if (a === 'opening' && pending && chooseOpening(pending, arg)) {
    briefing(pending, true);
    screen.querySelector<HTMLButtonElement>(`[data-s="opening:${arg}"]`)?.focus({preventScroll:true});
  }
  else if (a === 'brief-back' && pending) { pending = null; if (contest) show(dailyHtml(), 'screen_chronicle'); else newScreen(); }
  else if (a === 'brief-go' || a === 'brief-saga') launch(a === 'brief-saga');
  else if (a === 'brief') { if (app.s) briefing(app.s, false); }
  else if(a==='embassy-close'){negotiation=undefined;backToRealm()}
  else if(a==='embassy'&&negotiation&&app.s&&!app.s.over){
    const scroll=screen.scrollTop;
    show(negotiation(arg),'screen_chronicle');
    screen.scrollTop=scroll;
    screen.querySelector<HTMLButtonElement>('[data-s="'+el.dataset.s+'"]')?.focus({preventScroll:true});
    if(arg==='sign'||arg.startsWith('envoy,'))void save();
  }
  else if (a === 'saga') story(arg);
  else if (a === 'saga-close') backToRealm();
  else if (a === 'saga-send' && app.s) openCouncilPost(app.s, save);
  else if (a === 'saga-act' && app.s) {
    const before = app.s.saga?.choices.length;
    const why = sagaAct(app.s, el.dataset.token ?? '', el.dataset.id ?? '');
    if (why) sfx.deny();
    else {
      const after = app.s.saga?.choices.length;
      if (before === undefined && after === 0) sfx.petition();
      else if (before !== after && after === 4) sfx.ferry();
      else if (before !== after && sagaView(app.s).phase === 'ending') sfx.verdict();
      else sfx.good();
      void save();
    }
    story('story', why);
  }
  else if (a === 'saga-ride' && app.s) {
    const s=app.s, v=sagaView(s);
    const q=arg==='side' ? v.side : v.task;
    if (!q?.ride || !q.tile || q.ready) { story(); return; }
    backToRealm();
    selectGeneral(s);
    if (generalMap.realm===s) {
      fieldTarget(s,...q.tile);
      const h=generals(s)[0], [x,y]=q.tile;
      if (h.field) {
        // Frame both ends of a short errand. Keep a distant destination
        // in view when the general is already far from home.
        if (Math.hypot(h.x-x-.5,h.y-y-.5)<7) centreTile((x+h.x-.5)/2,(y+h.y-.5)/2);
        else centreTile(x,y);
        if (!app.speed) say('Order given. Resume to ride out.');
      }
    }
  }
  else if (a === 'saga-go' && app.s) {
    const v = sagaView(app.s);
    const q = arg === 'side' ? v.side : v.task;
    backToRealm();
    if (arg === 'realm') goWhere({tab:'realm'}, 'Rival courts');
    else if (q) goWhere({tab:q.tab,tile:q.tile},q.hint);
    refresh();
  }
  else if (a === 'atlas-zoom' && app.s) {
    const svg = $('survey'), full = svg.getAttribute('viewBox') === svg.dataset.near;
    svg.setAttribute('viewBox', full ? `0 0 ${app.s.w} ${app.s.h}` : svg.dataset.near!);
    el.textContent = full ? 'Explored land' : 'Full valley';
  }
  else if (a === 'atlas-close') backToRealm();
  else if (a === 'dispatch' && app.s) {
    const s = app.s;
    const site = discoveredSites(s).find(v => v.id === Number(arg));
    if (!site || s.over) return;
    backToRealm();
    selectGeneral(s);
    if (generalMap.realm === s) {
      fieldTarget(s, site.x, site.y);
      centreTile(site.x, site.y);
    }
  }
  else if (a === 'locate') { const [x, y] = arg.split(',').map(Number); locate(x, y); }
  else if (a === 'mis-close') backToRealm();
  else if (a === 'mgo') { const s = app.s; if (s) { backToRealm(); missionGo(s, arg); refresh(); } }
  else if (a === 'road') { const s = app.s; const t = performance.now(); if (s) { if (roadAsk.r !== arg || t - roadAsk.at > 6000) { roadAsk.r = arg; roadAsk.at = t; missionPage(); } else if (t - roadAsk.at > 450) { roadAsk.r = ''; chooseRoad(s, arg as Road); sfx.horn(); missionPage(); screen.scrollTop = 0; } } } // two taps: the first asks
  else if (a === 'mskip') { const s = app.s; if (s) { skipObjective(s, arg); missionPage(); } }
});

// ---- pointer. Touch: one finger pans, two pinch and twist, a tap selects, a long press drags a box. Mouse: a click selects, places and orders;
//      a left or right drag pans. Middle drag or Alt+left drag orbits and tilts in 3D. A right click orders the selected companies
//      or cancels placement, Shift+drag draws a selection box, Shift+click adds to the selection, the wheel zooms at the cursor. ----
let toolDown:PointerEvent|undefined;
const cv = $('c') as HTMLCanvasElement; const ptr = new Map<number, { x: number; y: number }>(); let moved = 0, downAt = 0, rotating = false, multi = false, lastWhy = 0, lasso = false, mbtn = 0;
const tip = $('tip');
function hideTip() { tip.innerHTML = ''; app.hover = null; cv.style.cursor = ''; }
// The normal tactical field owns touch and pen from first contact through
// release. Placement tools, order prompts and the mouse retain their handlers.
const touchBox = bindBoxTouch(cv,{
  field:()=>({s:app.s!,seat:0}),
  enabled:()=>{
    const s=app.s;
    return !!s&&!s.multiplayer&&!s.over&&!firstPerson(s)&&!rotateBlocked&&!screen.classList.contains('on')&&
      !$('app').classList.contains('cardup')&&!document.querySelector('dialog[open]')&&soloBoxAllowed();
  },
  selected:()=>soloArmy(app.s!),
  immediate:()=>app.boxNext?selectionTools.mode:null,
  consume:()=>{if(app.boxNext){app.boxNext=false;app.ui++;refresh()}},
  apply:army=>{if(app.s){applySoloArmy(app.s,army);refresh()}},
  tap:(x,y,e)=>{noteMapTap(e.clientX,e.clientY);tap(x,y)},
  interrupt:interruptTap,
  start:hideTip
});
cv.addEventListener('pointerdown', e => { const mouse = e.pointerType === 'mouse'; if (mouse && e.button > 2) return; hideTip(); if (e.isPrimary) ptr.clear(); /* a lost pointerup must not turn the next touch into a pinch */ try { cv.setPointerCapture(e.pointerId); } catch { } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); lasso = false; app.lasso = null; mbtn = mouse ? e.button : 0;
  rotating = mouse && active() && (e.button===1 || e.button===0 && e.altKey);
  if (ptr.size === 1) { toolDown=e; moved = 0; downAt = performance.now(); multi = false; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (rotating) cv.style.cursor='grabbing';
    else if (mouse) { if (e.button === 0 && e.shiftKey && app.s && !app.place && !screen.classList.contains('on')) { lasso = true; app.lasso = { x0: x, y0: y, x1: x, y1: y }; } else if (e.button === 0 && app.s) cv.style.cursor = 'grab'; else if (app.s) cv.style.cursor = 'grabbing'; } // Shift+drag is the mouse's drag-box
  } else {
    multi=true;
    twist=0;
    twisting=false;
  }
});
cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // no middle-click auto-scroll
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !ptr.size) hideTip(); });
function rivalTip(s:State,owner:number){
  app.hover=null;
  const g=generals(s)[owner],enemy=hostile(s,0,owner);
  const action=enemy?(generalMap.realm===s||app.sel.length?'Attack general':'Inspect enemy general'):'At peace · Inspect general';
  return {tip:'<b>'+escapeText(generalName(s,owner))+'</b> · '+Math.ceil(g.hp)+' HP<br>'+action,cur:enemy?'crosshair':'pointer'};
}
function hover(e: PointerEvent) {
  const s = app.s; if (!s || screen.classList.contains('on')) { hideTip(); return; } const r = cv.getBoundingClientRect(), [fx, fy] = pick(e.clientX - r.left, e.clientY - r.top); const owner=app.place||app.order||app.ship||app.boxNext||app.ask||s.tut===0?undefined:
    generalAtPointer(s,e.clientX-r.left,e.clientY-r.top,0);
  const h=owner===undefined?hoverAt(s,fx,fy):rivalTip(s,owner);
  cv.style.cursor = h.cur; tip.innerHTML = inputHtml(h.tip);
  if (h.tip) { const w = tip.offsetWidth, hh = tip.offsetHeight; tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, e.clientX + 14)) + 'px'; tip.style.top = (e.clientY + 18 + hh > innerHeight ? e.clientY - hh - 10 : e.clientY + 18) + 'px'; } }
let twist=0, twisting=false;
cv.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') hover(e); return; } if (!app.s) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (lasso && app.lasso && ptr.size === 1) { const r = cv.getBoundingClientRect(); app.lasso.x1 = e.clientX - r.left; app.lasso.y1 = e.clientY - r.top; p.x = e.clientX; p.y = e.clientY; return; } // the box grows; the map stays put
  if (ptr.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    // A mouse click that drifts a few pixels is still a click.
    if (e.pointerType !== 'mouse' || moved >= 6) {
      if(rotating && active()) dragAngles(dx,dy);
      else pan(-dx,-dy);
      app.flags.moved += Math.abs(dx) + Math.abs(dy);
      if (e.pointerType === 'mouse') cv.style.cursor = 'grabbing';
    }
  } else if (ptr.size === 2) {
    const other = [...ptr.values()].find(q=>q!==p)!;
    const a=p.x-other.x, b=p.y-other.y, c=a+dx, d=b+dy;
    const oldGap=Math.hypot(a,b), gap=Math.hypot(c,d);
    // Avoid a 180-degree flip if fingers cross, and ignore slight
    // orientation drift during a straight pinch.
    if (Math.min(oldGap,gap)>14) {
      twist+=Math.atan2(a*d-b*c,a*c+b*d);
      if (Math.abs(twist)>.055) twisting=true;
      const r=cv.getBoundingClientRect();
      zoomAt(other.x+c/2-r.left,other.y+d/2-r.top,gap/oldGap,twisting?twist:0,dx/2,dy/2);
      if(twisting)twist=0;
      app.flags.moved+=30;
    } else {twist=0;twisting=false}
  }
  p.x = e.clientX; p.y = e.clientY;
  clampCam();
});
const up = (e: PointerEvent) => { const had = ptr.has(e.pointerId); ptr.delete(e.pointerId); const L = lasso ? app.lasso : null; if (L) app.boxNext = false; lasso = false; app.lasso = null; const mouse = e.pointerType === 'mouse'; if (mouse) cv.style.cursor = ''; if (!had || !app.s) return;
  if (L && Math.abs(L.x1 - L.x0) + Math.abs(L.y1 - L.y0) > 28) { noteMapTap(e.clientX, e.clientY); boxSelect(app.s, L.x0, L.y0, L.x1, L.y1); refresh(); return; } // a press that never moved is still a tap
  if (ptr.size === 0 && !multi && !rotating && moved < (mouse ? 6 : 12) && performance.now() - downAt < 4000 && isToolTap(cv,toolDown,e)) { const r = cv.getBoundingClientRect(); noteMapTap(e.clientX, e.clientY); if (mouse && mbtn === 2) rightClick(e.clientX - r.left, e.clientY - r.top); else if (!mouse || mbtn === 0) tap(e.clientX - r.left, e.clientY - r.top, mouse && (e.shiftKey || e.ctrlKey || e.metaKey)); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); lasso = false; app.lasso = null; });
// the wheel zooms at the cursor; a trackpad pinch arrives as a wheel with Ctrl held and small steps
cv.addEventListener('wheel', e => { e.preventDefault(); if(touchBox.tracking())return; const r = cv.getBoundingClientRect(), d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY; zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-Math.max(-300, Math.min(300, d)) * (e.ctrlKey ? 0.012 : 0.0016))); clampCam(); hideTip(); }, { passive: false });
function cameraControl(action:string) {
  if(touchBox.tracking())touchBox.cancel();
  if(!active() || !app.s || screen.classList.contains('on')) return;
  hideTip();
  if (action==='reset') {
    setAngles();
    app.cam.z=homeZoom();
    const k=app.s.kingdoms[0];
    if ($('app').classList.contains('busy')) centreTile(k.hx,k.hy);
    else centerOn(k.hx,k.hy,.55);
  } else if (action==='in' || action==='out') {
    zoomAt(view.width/2,view.height/2,action==='in'?1.3:1/1.3);
    clampCam();
  } else orbit(Number(action));
}
function tap(px: number, py: number, add = false) {
  const s = app.s!;
  selectionTools.nearby=undefined;
  if(selectionOnly()){
    const [x,y]=pick(px,py);
    protectedTap(s,x,y,hitGeneral(s,px,py),add);
    app.ui++;refresh();return;
  }
  if(!add && !app.place && !app.order && !app.ship && !app.boxNext && !app.ask && s.tut!==0) {
    const owner=generalAtPointer(s,px,py,0);
    if(owner!==undefined){sfx.tap();rivalTap(s,owner);return}
    const cp=campAtPointer(s,px,py);
    if(cp && (generalMap.attack || !hitGeneral(s,px,py))) {sfx.tap();campTap(s,cp);return}
  }
  if(!add&&!app.place&&!app.order&&!app.ship&&!app.boxNext&&!app.ask&&hitGeneral(s,px,py)){
    sfx.tap();
    if(generalMap.realm!==s)selectGeneral(s,true);
    else if(!generalMap.attack){selectionTools.showNearby(s,'general');app.ui++;refresh()}
    return;
  }
  const [fx, fy] = pick(px, py); const tx = Math.floor(fx), ty = Math.floor(fy); if (tx < 0 || ty < 0 || tx >= s.w || ty >= s.h) return; sfx.tap();
  if (app.place) {
    const why = canPlace(s, s.kingdoms[0], app.place.type, tx, ty);
    if (!why) {
      app.place.x = tx; app.place.y = ty;
      lastWhy = -Infinity;
    } else {
      // An invalid second choice must never confirm the previous site.
      const changed = app.place.x >= 0;
      app.place.x = app.place.y = -1;
      if (changed || performance.now() - lastWhy > 900) {
        lastWhy = performance.now();
        warnTarget(`Can't build there: ${why.toLowerCase()}.`);
        sfx.deny();
      }
    }
    app.ui++; refresh(); return;
  }
  if(generalMap.realm===s&&!add){fieldTarget(s,tx,ty);return}
  mapTap(s, fx, fy, false, add); // selection, orders, attacks, and looking at things: see ui.ts
  app.ui++; refresh();
}
/** Right click: cancels a placement or a waiting order; with companies selected it orders them where you clicked (march, attack, guard, go home). */
function rightClick(px: number, py: number) {
  const s = app.s!; if (app.place || app.order) { app.place = null; app.order = null; app.ui++; refresh(); sfx.tap(); return; }
  if(selectionOnly()){tap(px,py);return}
  if(!app.ship&&!app.ask&&(generalMap.realm===s||app.sel.length)){
    const owner=generalAtPointer(s,px,py,0);
    if(owner!==undefined){rivalTap(s,owner);return}
  }
  const cp=(generalMap.realm===s||app.sel.length) && !app.ship && campAtPointer(s,px,py);
  if(cp && !generalMap.attack){campTap(s,cp);return}
  if(generalMap.realm===s){
    if(generalMap.attack){generalMap.attack=false;app.ui++;refresh();return}
    const [x,y]=pick(px,py);fieldTarget(s,Math.floor(x),Math.floor(y));return;
  }
  if (!app.sel.length && !app.ship) return; const [fx, fy] = pick(px, py); if (fx < 0 || fy < 0 || fx >= s.w || fy >= s.h) return; sfx.tap(); mapTap(s, fx, fy, true); app.ui++; refresh();
}
// ---- keyboard (desktop and tablets with a keyboard): Space pause, 1 2 3 speed, B build, T or Shift+A army, L learn, R realm, M menu,
//      Esc closes what is open (then the menu), arrows and W A S D pan, + and - zoom, H home, Enter confirms a placement or the steward's Go on ----
const held = new Set<string>(); const PAN: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
const press = (sel: string) => { const el = document.querySelector(sel) as HTMLElement | null; if (el && !el.hasAttribute('disabled')) el.click(); };
const typing = (t: EventTarget | null) => { const el = t as HTMLElement | null; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable); };
addEventListener('keydown', e => {
  if(online){
    if(e.key==='Escape'&&!e.repeat){online.back();e.preventDefault()}
    return;
  }
  if(touchBox.tracking()&&e.key!=='Escape'){e.preventDefault();return}
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !typing(e.target) && app.s && !screen.classList.contains('on')) { e.preventDefault(); if (!e.repeat) selectArmy(app.s); refresh(); return; } // Ctrl+A: the whole army
  if (typing(e.target)) {
    if (e.target === $('seed') && e.key === 'Enter') { e.preventDefault(); press('[data-s="start"]'); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase(), pageOn = screen.classList.contains('on');
  if (key === 'escape') { if (!e.repeat && androidBack()) e.preventDefault(); return; }
  if (key === 'g' && !e.repeat && app.s && !rotateBlocked) {
    if ($('survey')) backToRealm();
    else if (!pageOn) atlas();
    return;
  }
  if (!app.s || app.s.over || pageOn || rotateBlocked || e.defaultPrevented) return;
  if(key==='backspace'&&soloBoxAllowed()&&!firstPerson(app.s)&&!document.querySelector('dialog[open]')&&!$('app').classList.contains('cardup')){
    e.preventDefault();
    const prior=selectionTools.recall(app.s);
    if(!e.repeat&&prior){applySoloArmy(app.s,prior);refresh()}
    return;
  }
  if(/^Digit[456]$/.test(e.code) && !firstPerson(app.s) && !cardNow() && !document.querySelector('dialog[open]')){
    e.preventDefault();
    if(!e.repeat) bannerKey(app.s, Number(e.code.slice(-1))-4, e.shiftKey);
    return;
  }
  if(key==='k'){
    if(!e.repeat) story();
    e.preventDefault();return;
  }
  if(key==='j'){
    if(!e.repeat)commandGeneral(app.s);
    e.preventDefault();return;
  }
  if(active() && ['q','e','v','0'].includes(key)){
    if(!e.repeat) cameraControl(key==='q'?'-1':key==='e'?'1':key==='v'?'0':'reset');
    e.preventDefault(); return;
  }
  // A keyboard-focused button owns its activation keys. Space elsewhere still pauses.
  if (key === ' ' || key === 'enter') {
    if (keyboardButton(e.target)) {
      if (e.repeat) e.preventDefault();
      return;
    }
    if (e.target instanceof Element && e.target.matches('button,[role="button"]')) e.preventDefault();
  }
  const tabs: Record<string, string> = { b: 'build', t: 'army', l: 'learn', r: 'realm', m: 'menu' }; if (e.shiftKey && key === 'a') { if (!e.repeat) press('#nav-army'); e.preventDefault(); return; }
  if (key === ' ' || key === 'spacebar') { e.preventDefault(); if (!e.repeat) press('#clock'); }
  else if (key === '1' || key === '2' || key === '3') { if (!e.repeat) press(`[data-a="speed:${key}"]`); }
  else if (tabs[key] && !e.repeat) { press('#nav-' + tabs[key]); e.preventDefault(); }
  else if (key === 'h' && !e.repeat) press('#home');
  else if (key === 'enter' && !e.repeat && (app.place ? app.place.x >= 0 : !!document.querySelector('#tut [data-a="tutnext"]'))) { e.preventDefault(); press(app.place ? '#confirm' : '#tut [data-a="tutnext"]'); } // Enter: confirm the chosen tile, or carry on with the steward
  else if (key === '+' || key === '=' || key === '-' || key === '_') { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, key === '+' || key === '=' ? 1.15 : 1 / 1.15); clampCam(); }
  else if (PAN[key]) { e.preventDefault(); if (!e.repeat) held.add(key); }
});
addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear());
/** Held pan keys move the map in the frame loop: about 900 screen pixels a second, double with Shift. */
function keyPan(dt: number) { if (!held.size || !app.s || screen.classList.contains('on')) return; let vx = 0, vy = 0; for (const k of held) { const d = PAN[k]; if (d) { vx += d[0]; vy += d[1]; } } if (!vx && !vy) return; const v = (shiftDown ? 1800 : 900) * dt / app.cam.z; pan(vx*v*app.cam.z,vy*v*app.cam.z); app.flags.moved += Math.abs(vx * v) + Math.abs(vy * v); clampCam(); }
const padHooks:MapHooks={
  mapOpen:()=>!!app.s&&!app.s.over&&!screen.classList.contains('on')&&!document.querySelector('dialog[open]')&&!rotateBlocked,
  tap(x,y){
    if(!this.mapOpen())return;
    const bounds=cv.getBoundingClientRect();
    noteMapTap(bounds.left+x,bounds.top+y);
    tap(x,y);
  },
  box(x0,y0,x1,y1){
    if(!this.mapOpen()||!app.s)return;
    app.boxNext=false;app.lasso=null;
    boxSelect(app.s,x0,y0,x1,y1);
    refresh();
  },
  back(){androidBack()},
  pan(x,y,dt){
    if(!this.mapOpen())return;
    const speed=Math.min(875,Math.max(view.width,view.height)*.83)*dt;
    pan(x*speed,y*speed);
    app.flags.moved+=Math.hypot(x,y)*speed/app.cam.z;
    clampCam();
  },
  zoom(direction,x,y,dt){
    if(!this.mapOpen())return;
    zoomAt(x,y,Math.exp(direction*dt*1.42));clampCam();
  },
  rotate(direction){if(this.mapOpen())cameraControl(String(direction))},
  shortcut(name){
    if(!app.s||!this.mapOpen())return;
    switch(name){
      case 'general':commandGeneral(app.s);break;
      case 'overview':atlas();break;
      case 'home':press('#home');break;
      case 'pause':press('#clock');break;
      case 'build':case 'army':press('#nav-'+name);break;
    }
  },
};
let padMode='',padPresent=false;
function controllers(dt:number){
  const mode=padSettingsOpen()?'settings':app.s&&firstPerson(app.s)?'field':'map';
  if(padMode!==mode){
    if(padMode==='map')mapPad(null,0,padHooks);
    suspendPad();
    padMode=mode;
  }
  const pad=pollPad();
  if(mode==='settings')updatePadSettings(pad,dt);
  else if(mode==='field')heroPad(pad,dt);
  else if(pad||padPresent)mapPad(pad,dt,padHooks);
  padPresent=!!pad;
}
let shiftDown = false; addEventListener('keydown', e => { shiftDown = e.shiftKey; }); addEventListener('keyup', e => { shiftDown = e.shiftKey; });
void viewSize;

// ---- main loop: fixed-step simulation, rendering every frame ----
let lastT = 0, acc = 0, uiT = 0, saveT = 0, lastUi = -1, musT = 0;
// The rotate hint covers the entire game. Stop the clock and suspend the expensive map draw.
// Read layout on resize only, so CSS is the single source of truth for the blocked viewport.
let rotateBlocked = false;
function checkRotation() { rotateBlocked = !!document.getElementById('rotate')?.offsetHeight; }
addEventListener('resize', checkRotation);
checkRotation();
function onScreen(s: State, x: number, y: number) {
  if (!isVisible(s, Math.floor(x), Math.floor(y))) return false;
  if(firstPerson(s)){
    const h=generals(s)[app.onlineSeat];
    return Math.hypot(x-h.x,y-h.y)<5;
  }
  const [px, py] = project(x, y);
  return px >= 0 && py >= 0 && px < view.width && py < view.height;
}
function frame(t: number) { requestAnimationFrame(frame); if (stalled()) { lastT = t; return; } try { frameBody(t); passed('frame'); } catch (e) { failed('frame', e); } }
onProblem(() => {
  const s = app.s;
  app.speed = 0;
  if (!s || s.multiplayer) return false;
  try { localStorage.setItem((selected?.key ?? KEYS.save) + '_recovery', snapshot(s)); return true; }
  catch { return false; }
}, () => { if (online) location.reload(); else title(); });
/** Drawing fails on its own: the 3D view steps down to the 2D map before anything is said. The clock runs on. */
function paint(dt: number, now: number, touching?: boolean) {
  try { draw(dt, now, touching); passed('draw'); }
  catch (e) { if (active()) fail3D(e); else failed('draw', e); }
}
let soloMap:ReturnType<typeof liveMap>|undefined,mapState:State|null=null;
function updateMap(s:State|null,show:boolean){
  if(s!==mapState){
    soloMap?.destroy();soloMap=undefined;mapState=s;
  }
  if(!s)return;
  if(show&&!soloMap){
    soloMap=liveMap($('app'),s,0,{
      bounds:freeWindow,
      order:()=>selectionOnly()?'Select only':generalMap.realm===s?(generalMap.attack?'Attack':'Send general'):
        app.order?({assault:'Assault',hold:'Hold',raid:'Raid',amove:'Advance',patrol:'Patrol',rally:'Rally',volley:'Volley'})[app.order.kind]:
        app.ship?'Order ship':app.sel.length?'Order selection':'',
      canFocus:()=>!app.order&&!app.ship&&!app.ask,
      send(kind,x,y,preferredOwner){
        if(selectionOnly()){say('Map taps select only. Open the group controls to allow orders.');return}
        if(kind==='army')selectArmy(s);
        if(kind==='general')selectGeneral(s);
        const owner=!app.order&&!app.ship?(preferredOwner??enemyAtTile(s,0,x,y)):undefined;
        if(owner!==undefined){rivalTap(s,owner);return}
        if(generalMap.realm===s)fieldTarget(s,x,y);
        else if(app.sel.length||app.order||app.ship)mapTap(s,x+.5,y+.5,true,false,true);
        else return;
        app.ui++;refresh();
      }
    });
  }
  soloMap?.update(show);
}
function frameBody(t: number) {
  frameMeter(t,!!app.s&&app.settings.diagnostics==='on'&&!screen.classList.contains('on'),active()?'3D':'2D');
  if(soloMap&&(online||!app.s))updateMap(null,false);
  const dt = lastT ? Math.min(active() ? .3 : .25, (t - lastT) / 1000) : 0; lastT = t;
  if(online){
    const remainder=online.remainder();
    const s=app.s;
    if(s&&firstPerson(s))controllers(Math.min(dt,.09));
    updateRoomMusic(s,app.onlineSeat,t);
    if(s){
      setBattleTime(s,remainder);paint(dt,t/1000);
      if(!s.over&&!document.hidden&&app.settings.sound&&app.settings.sfxVol>0){
        battleAudio(s,true,onScreen,sfx);buildingAudio(s,true,onScreen);
      }
    }
    online.frame();
    return;
  }
  if(!touchBox.tracking())controllers(Math.min(dt,.09));
  if (rotateBlocked && !view.field) return; const s = app.s;
  const commander=updateHero(s,dt,screen.classList.contains('on'));
  if(commander||touchBox.tracking())held.clear();else keyPan(dt);
  if (s && !s.over && !screen.classList.contains('on')) {
    acc += dt * (app.speed && !s.multiplayer && decidingRaid() ? .25 : app.speed); let n = 0;
    try { while (acc >= DT && n++ < 12) { step(s); acc -= DT; passed('sim'); } if (n >= 12) acc = 0; }
    catch (e) { acc = 0; failed('sim', e); }
  }
  if (s) setBattleTime(s, acc);
  if (s && commander) heroFrame(s);
  if (!screen.classList.contains('on')) {
    if (s && !commander && !touchBox.tracking()) { followCutter(s); followScout(s, dt); }
    paint(dt, t / 1000, touchBox.tracking());
    rotateCompass();
    if (s) {
      const audible = !!app.speed && !s.over && !document.hidden && app.settings.sound && app.settings.sfxVol > 0;
      battleAudio(s, audible, onScreen, sfx);
      buildingAudio(s, audible, onScreen);
    }
  }
  if (s && screen.classList.contains('on') && screen.querySelector('[data-s="mis-close"]')) { const ck = cardNow(); if (ck && ck !== pageCard) backToRealm(); }   // a decision card or notice arrived behind the mission page: bring the map and the card back
  else if (!s && screen.querySelector('.court')) paintTitle(t/1000);
  updateMap(s,!!s&&!commander&&!screen.classList.contains('on')&&!app.tab&&!app.place&&!app.breakdown&&!app.selB&&
    !$('app').matches('.hudoff,.camera-open,.cardup')&&!document.querySelector('dialog[open]:not(.mm-pop)'));
  if (s) keepArrow(s, screen.classList.contains('on') || !!s.over);
  if (s) {
    uiT += dt; saveT += dt; musT += dt;
    if (uiT > 0.25 || lastUi !== app.ui) { uiT = 0; lastUi = app.ui; try { refresh(); passed('ui'); } catch (e) { failed('ui', e); } }
    if (saveT > 5) { saveT = 0; if (!s.over && !screen.querySelector('#del-yes,[data-s="save-back"]')) void save(); }
    if (musT > 1 && !s.over) { musT = 0; music.setState(musicState(s)); }
    if (s.over && !endShown) { endShown = true; setTimeout(() => { if (app.s === s) endScreen(s); }, 900); } }
}
// ---- the app in the background: save at once, pause the realm and the sound. Back within a few seconds, it carries on;
//      after longer it stays paused until the player resumes it, so no raid lands unseen.
let awayAt = 0, speedAway = -1;
initLifecycle({
  background() {
    clearHeroInput();
    // A reload can interrupt a pending departure. Stage its checkpoint too,
    // unless a failed save is already waiting for a retry or discard decision.
    if (!screen.querySelector('[data-s="save-discard"]')) void save(true);
    audioAway(true);
    awayAt = performance.now();
    if (!online && app.s && !app.s.over && app.speed > 0) { speedAway = app.speed; app.speed = 0; app.ui++; }
  },
  foreground() { audioAway(false); const s = app.s; if (!online && s && speedAway > 0 && app.speed === 0) { if (performance.now() - awayAt < 5000) app.speed = speedAway; else say('Paused while you were away. Tap Resume to carry on.', 'info'); app.ui++; } speedAway = -1; lastT = 0; },
  back: androidBack,
});
/** Android back: close whatever is open, step back through pages, open the menu on the bare map. Never leaves a realm. */
function androidBack(): boolean {
  const board=document.querySelector<HTMLDialogElement>('#march-board[open]');
  if(board){board.close();return true}
  const drawing=touchBox.tracking();
  touchBox.cancel();
  if (drawing || app.boxNext || app.lasso) {
    app.boxNext=false;
    if (app.lasso) { app.lasso=null; lasso=false; ptr.clear(); }
    app.ui++; refresh(); sfx.tap(); return true;
  }
  if(soloMap?.back())return true;
  if(online){online.back();return true}
  const letter = document.getElementById('saga-letter');
  if (letter instanceof HTMLDialogElement && letter.open) { letter.close(); return true; }
  if (screen.querySelector('[data-s="embassy-close"],[data-s="saga-close"]')) { backToRealm(); return true; }
  if(padSettingsOpen()){closePadSettings();return true}
  if(leaveGeneral()||dismissTools())return true;
  if(selectionTools.nearby){selectionTools.nearby=undefined;app.ui++;refresh();return true}
  if(selectionTools.generalTools||selectionTools.protect){
    if(selectionTools.generalTools)selectionTools.generalTools=false;
    else selectionTools.protect=false;
    app.ui++; refresh(); return true;
  }
  if(app.s && generalMap.realm===app.s){
    if(generalMap.attack)generalMap.attack=false;else generalMap.select(null);
    app.ui++;refresh();return true;
  }
  const s = app.s, on = screen.classList.contains('on'), sv = (sel: string) => !!screen.querySelector(sel);
  if (on) {
    if (sv('[data-s="privacy-close"]')) aboutPage();
    else if (sv('[data-s="about-close"]')) { if (screen.dataset.back === 'settings') { screen.dataset.back = ''; settingsPage(); } else leavePage(); }
    else if (sv('[data-s="set-close"]')) { if (delAsk) { delAsk = 0; settingsPage(true); } else leavePage(); }
    else if (sv('[data-s="history-close"]')) title();
    else if (sv('[data-s="realm-cancel"]')) returnToSlots();
    else if (sv('[data-s="mis-close"],[data-s="save-back"],[data-s="atlas-close"]')) backToRealm();
    else if (sv('[data-s="replace-cancel"]')) { if (contest) show(dailyHtml(), 'screen_chronicle'); else if (quick) title(); else newScreen(); }
    else if (sv('[data-s="brief-go"]')) { if (pending) { pending = null; if (contest) show(dailyHtml(), 'screen_chronicle'); else newScreen(); } else backToRealm(); }
    else if (sv('.annals')) title();
    else if (sv('[data-s="start"]')) title();
    else if (sv('[data-s="again"]')) title();        // the end-of-reign report: the reign is over
    else if (s) return true;
    else return false;                              // the title screen: let the app go to the background
    sfx.tap(); return true;
  }
  if (!s) return false;
  if (app.place || app.order || app.selB || app.breakdown || app.tab || app.sel.length || app.ship || app.selE || app.ask) {
    if(app.sail)app.sail='';
    else if(app.ship)app.ship=0;
    else if (app.tab && !app.place && !app.order && !app.selB && !app.breakdown) closeSheet();
    else { app.place = null; app.order = null; app.selB = 0; app.breakdown = ''; app.ask = null; if (!app.tab) { app.sel = []; app.selC = 0; app.selE = 0; } }
    app.ui++; refresh(); sfx.tap(); return true;
  }
  openTab('menu'); app.ui++; refresh(); sfx.tap(); return true;
}
// Two fingers zoom a page or panel for readers who need larger text. Everywhere else they belong to the map.
const zoomable = (el: EventTarget | null) => !!(el as Element | null)?.closest?.('#screen,#sheet');
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, e => { if (!zoomable(e.target)) e.preventDefault(); });
// phones: no long-press menu on the map, no page rubber-banding from drags that start outside a scrolling panel (iOS before 16 ignores overscroll-behavior)
document.getElementById('app')!.addEventListener('contextmenu', e => e.preventDefault()); // a right click is an order, not a browser menu
const scrolls = (el: Element | null): boolean => { for (; el && el !== document.body; el = el.parentElement) { if (el.tagName === 'INPUT') return true; const o = getComputedStyle(el); if ((/auto|scroll/.test(o.overflowY) && el.scrollHeight > el.clientHeight + 1) || (/auto|scroll/.test(o.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true; } return false; };
// A slight fingertip wobble is still a tap. Cancelling its first move on
// WebKit also cancels the native click. Only intercept a deliberate swipe.
let touchOrigin:Touch | undefined;
document.addEventListener('touchstart', e => { touchOrigin=e.touches.length===1?e.touches[0]:undefined; }, {passive:true});
document.addEventListener('touchmove', e => {
  if (!e.cancelable || (e.touches.length>1 && zoomable(e.target))) return;
  const target=e.target as Element;
  if (touchOrigin && e.touches.length===1) {
    const dx=e.touches[0].clientX-touchOrigin.clientX, dy=e.touches[0].clientY-touchOrigin.clientY;
    if (Math.hypot(dx,dy)<10 && target.closest('button,[data-a],[data-s],select,input')) return;
    if (Math.abs(dx)>Math.abs(dy)) {
      const row=target.closest('.cards,.kchips');
      if (!row || (dx>0 ? row.scrollLeft<=0 : row.scrollLeft>=row.scrollWidth-row.clientWidth-1)) e.preventDefault();
      return;
    }
  }
  if (!scrolls(target)) e.preventDefault();
}, {passive:false});
addEventListener('blur', () => {
  ptr.clear(); lasso=rotating=false; app.lasso=null; hideTip();
});
initUI({ atlas, story, embassy:visitEmbassy, quit: saveAndLeave, missions: missionPage, briefing: () => { if (app.s) briefing(app.s, false); }, settings: openSettings, about: openAbout });
// the title appears as soon as this script runs; the map art (most of the download) loads behind it
$('orbit').addEventListener('click',e=>{
  const button=(e.target as HTMLElement).closest<HTMLButtonElement>('button[data-orbit]');
  if(button) cameraControl(button.dataset.orbit!);
});
window.addEventListener('hc-camera',()=>{
  if(view.failed && screen.querySelector('.court'))title();
  if(view.failed && screen.querySelector('#set-three'))settingsPage(true);
  if(app.s) {clampCam();app.ui++;}
});
initMobile(); bootAlive();
void recoverExit().then(() => {
  void prepare3D(automaticView); title(); bootTitleUp();
  if (location.hash.startsWith('#join=')){
    const invite=location.hash.slice(6,70);
    history.replaceState(null,'',location.pathname+location.search);
    multiplayer(invite);
  }else if(location.pathname==='/multiplayer') multiplayer();
  else openCouncilLetter();
  requestAnimationFrame(frame); preloadArt(); resetZoomOnMap(screen);
});
const loadMap = () => { initRender(cv, bootProgress, bootSlow).then(bootReady, e => { console.warn('map art failed', e); bootFailed(loadMap); }); };
loadMap();
// offline play; an update that arrived last time is applied now, but only before the player has touched anything
let touched = false;
for (const event of ['pointerdown', 'keydown']) addEventListener(event, () => { touched = true; }, { capture: true, once: true });
registerServiceWorker(() => !online && !joining && !app.s && !pending && !touched);
import * as simApi from './sim/sim';
(window as any).__hc = { app, step, newGame, project, view, sim: simApi, center: centerOn, render: renderDebug, back: androidBack };
