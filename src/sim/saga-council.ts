// A courier carries one turn. All prose, effects and artwork come from the
// recipient's local game. The link has no save, game token, seed or player text.
import { STYLES } from './data';
import { councilActions, councilScene, sagaView, type SagaContext, type SagaView } from './saga';
import { SAGA_ACTS, sagaScene, sagaEnding } from './saga-story';
import type { State } from './sim';

const options = ['witness', 'envoy', 'stores'];
const bonds = ['unknown', 'neutral', 'ally', 'broken', 'war', 'fallen'];
const clue: Record<number, string> = { 3: 'lanterns', 5: 'names', 7: 'watch' };
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const seals = /^[A-HJ-NP-Z2-9]{48}$/;
const prefix = '#council=1.';

// A checksum catches truncation and mismatched editions. The one-use random
// codes below authorize the permitted choices. Anyone with the link can reply.
function check(text: string) {
  let n = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 0x01000193);
  return (n >>> 0).toString(16).padStart(8, '0');
}

function brief(fields: string) {
  const [act, pledge, bond, court, trust, breaches, last, found] = fields.split('.');
  if (!/^[1-9]\d?$/.test(act) || +act > SAGA_ACTS || !/^[\w-]{1,48}$/.test(pledge) ||
    !bonds.includes(bond) || !/^\d$/.test(court) || !STYLES[+court] ||
    !/^[0-3]$/.test(last) || !/^[01]$/.test(found) ||
    !/^-?\d{1,3}$/.test(trust) || !/^\d{1,4}$/.test(breaches)) return;
  const ally = +court ? STYLES[+court].name : 'the river court';
  const scene = councilScene(+act, pledge, bond, ally);
  if (!scene) return;
  const actions = councilActions(bond, +act).filter(a => options.includes(a.id));
  // Restore the consequences visible in THIS act. A returning ally hears
  // what became of the timber, witness or envoy they sent last time.
  const decisions: string[] = [];
  if (+last && +act > 1) decisions[+act - 2] = options[+last - 1];
  const { body: passage, speaker, art } = sagaScene({
    act: +act - 1, choices: [], decisions, side: +found ? [clue[+act]] : [],
    ally, ruler: STYLES[+court].ruler, bond: bond as SagaContext['bond'], breaches: +breaches,
    trust: +trust, road: '', general: 'the general', realm: 'the realm', cooperative: true,
  });
  const edition = check(JSON.stringify([fields, scene, passage, actions]));
  return { act: +act, ally, bond, trust: +trust, breaches: +breaches, ...scene, passage, speaker, art, actions, edition };
}

function turn(s: State, v: SagaView) {
  if (!s.saga?.pledge || s.over || v.phase !== 'council' || v.role !== 'council' || !v.cooperative) return;
  const court = Math.max(0, STYLES.findIndex(k => k.name === v.ally));
  const last = options.indexOf(s.saga.decisions[v.act - 2]) + 1;
  const found = Number(s.saga.side.includes(clue[v.act]));
  const fields = [v.act, s.saga.pledge.id, v.bond, court, v.trust, v.breaches, last, found].join('.');
  const b = brief(fields);
  if (!b) return;
  const key = check(v.token + '.' + b.edition);
  const current = s.saga.challenge;
  const codes = current?.startsWith(key + '_') ? current.slice(9) : '';
  return { key, fields, edition: b.edition, codes: seals.test(codes) ? codes : '' };
}

// Called only when the host opens the invitation. Renewing revokes the whole
// bundle. Saving the bundle preserves outstanding invitations over a reload.
export function inviteCouncil(s: State, renew = false) {
  const t = turn(s, sagaView(s));
  if (!t || !s.saga) return;
  let codes = t.codes;
  const replaced = !!s.saga.challenge && (!codes || renew);
  if (!codes || renew) {
    codes = Array.from(crypto.getRandomValues(new Uint8Array(48)), n => alphabet[n & 31]).join('');
    s.saga.challenge = t.key + '_' + codes;
  }
  const data = prefix + t.fields + '.' + codes;
  return { hash: data + '.' + check(data + t.edition), replaced };
}

function replyCode(id: string, codes: string) {
  const index = options.indexOf(id) * 16;
  const code = codes.slice(index, index + 16).match(/.{4}/g)!;
  return ('HC-' + id[0] + '-' + code.join('-')).toUpperCase();
}

export function readCouncilLetter(hash: string) {
  if (!hash.startsWith(prefix) || hash.length > 160) return;
  const fields = hash.slice(prefix.length).split('.');
  if (fields.length !== 10 || !seals.test(fields[8])) return;
  const b = brief(fields.slice(0, 8).join('.'));
  if (!b || fields[9] !== check(hash.slice(0, -9) + b.edition)) return;
  return { ...b, actions: b.actions.map(a => ({ ...a, code: a.disabled ? '' : replyCode(a.id, fields[8]) })) };
}

// Preview only. The host confirms via the ordinary local action, which checks
// the token and revokes the bundle on success. Never accept free-form orders.
export function councilReply(s: State, input: string) {
  if (input.length > 64 || !/^[A-Za-z2-9\s-]+$/.test(input)) return;
  const view = sagaView(s), t = turn(s, view);
  if (!t?.codes) return;
  const normalize = (str: string) => str.replace(/[\s-]/g, '').toUpperCase();
  const action = view.actions.find(a => options.includes(a.id) && !a.disabled &&
    normalize(replyCode(a.id, t.codes)) === normalize(input));
  if (action) return { action, token: view.token };
}

// The last reply would otherwise be the ally's last contact. A closing letter
// captures the published outcome only, including the council's shared legacy.
// It has no reply capability and cannot open or advance either player's game.
const closing = '#council=end1.';
const openings = ['vigil','supper','ride','hire'];
const verdicts = ['charter','compact','chapter','customs','crown','vigil'];
const summary = (data: string, title: string, body: string) => data+'.'+check(data+title+body);

export function councilEpilogue(s: State) {
  const g = s.saga;
  if (!g || g.choices.length !== SAGA_ACTS || !g.decisions.some(Boolean)) return;
  const v = sagaView(s);
  const court = STYLES.findIndex(k => k.name === v.ally);
  const flags = [openings.indexOf(g.choices[0]),g.choices[3]==='exile',g.choices[5]==='levy',g.side.length===3,!!v.breaches];
  const replies = g.decisions.map(id => options.indexOf(id)+1).join('');
  const data = closing+[court,v.bond,v.trust,flags.map(Number).join(''),replies,g.choices[7]].join('.');
  return summary(data, v.heading, v.body);
}

export function readCouncilEpilogue(hash: string) {
  if (!hash.startsWith(closing) || hash.length > 108) return;
  const parts = hash.slice(closing.length).split('.');
  const [court, bond, trust, flags, replies, verdict] = parts;
  if (parts.length!==7 || !/^[1-9]$/.test(court) || !STYLES[+court] || !bonds.includes(bond) ||
    !/^-?\d{1,3}$/.test(trust) || !/^[0-3][01]{4}$/.test(flags) || !/^[0-3]{8}$/.test(replies) ||
    !verdicts.includes(verdict)) return;
  const decisions = Array.from(replies, id => options[+id-1] ?? '');
  if (!decisions.some(Boolean)) return;
  // Other branches are private. Only the four choices recalled in the text
  // of the epilogue cross the wire.
  const choices = Array<string>(SAGA_ACTS).fill('');
  choices[0] = openings[+flags[0]];
  if (+flags[1]) choices[3] = 'exile';
  if (+flags[2]) choices[5] = 'levy';
  choices[7] = verdict;
  const end = sagaEnding({
    act:SAGA_ACTS, choices, decisions, side:flags[3]==='1'?Object.values(clue):[],
    ally:STYLES[+court].name, ruler:STYLES[+court].ruler, bond:bond as SagaContext['bond'],
    breaches:+flags[4], trust:+trust, road:'', general:'', realm:'', cooperative:true,
  });
  if (summary(hash.slice(0,-9),end.title,end.body) === hash) return end;
}
