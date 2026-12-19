import { traits } from './sim/marshal';
import {
  MIN_TERM, NAME_LIMIT, appointOfficer, officerRoster, renameOfficer,
} from './sim/officers';
import type { State } from './sim/sim';
import './officer.css';

type Officer = ReturnType<typeof officerRoster>['current'];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

function button(label: string, id: string, action: () => void) {
  const b = element('button', '', label);
  b.id = id;
  b.type = 'button';
  // A click synthesized after the previous screen closed must not sign a commission.
  let pressed = false;
  b.onpointerdown = e => { pressed = e.isPrimary && e.button === 0 };
  b.onpointercancel = () => { pressed = false };
  b.onclick = e => {
    const fresh = !e.detail || (pressed && e.detail === 1);
    pressed = false;
    e.preventDefault();
    if (fresh && b.isConnected && !b.disabled) action();
  };
  return b;
}

function profile(s:State,person: Officer) {
  const row = element('div', 'officer-profile');
  const shield = element('span', 'officer-arms hero-medal');
  shield.dataset.portrait = person.id;
  shield.setAttribute('aria-hidden', 'true');
  const bio = element('div', 'officer-bio');
  const {label, morale, cohesion, radius} = person.bonus;
  const effects = [morale && '+' + morale + ' morale', cohesion && '+' + cohesion + ' cohesion'].filter(Boolean);
  bio.append(element('strong', '', person.name), element('span', '', label));
  const record=s.generals?.[0]?.command;
  const earned:string[]=record?.deeds.filter(d=>d.id===person.id).map(d=>traits[d.trait].label)??[];
  if(record?.sword===person.id)earned.push('Castle steel');
  if(record?.retinue===person.id)earned.push('Surgical retinue');
  if(earned.length)bio.append(element('small','',earned.join(' · ')));
  row.append(shield, bio, element('div', 'officer-effect',
    radius ? effects.join(' · ') + ' · ' + radius + ' tiles' : 'Free command · No aura'));
  return row;
}

export function showRoster(s: State, card: HTMLElement, back: () => void) {
  const layer = card.closest('dialog');
  let draft: string | undefined;

  function draw(choice?: Officer, notice = '', focusId = '') {
    const {current, candidates, captain, reason} = officerRoster(s);
    const vacancy = current.id === 'captain', gold = Math.floor(s.kingdoms[0].res.gold);
    const form = element('form', '');
    form.id = 'officers';
    form.setAttribute('aria-label', 'Manage generals');
    const top = element('div', 'officer-top');
    const returnButton = button('‹ Back', 'officer-back', () => {
      if (layer) layer.scrollTop = 0;
      back();
    });
    const purse = element('strong', 'officer-gold', gold + ' gold');
    top.append(returnButton, element('h2', '', 'Officers'), purse);
    const body = element('div', 'officer-body');
    const status = element('div', 'officer-status', notice);
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    form.append(top, body);
    form.onsubmit = e => e.preventDefault();

    if (choice) {
      const fire = choice.id === 'captain';
      const question = fire ? 'Fire ' + current.name + '?' :
        vacancy ? 'Hire ' + choice.name + '?' : 'Replace ' + current.name + '?';
      const terms = fire ? 'The captain takes command for free. You can hire a general at any time.' :
        'Pay ' + choice.fee + ' gold for a minimum term of ' + MIN_TERM + ' game seconds.';
      const cancel = button('Cancel', 'officer-cancel', () =>
        draw(undefined, '', fire ? 'officer-fire' : 'officer-hire-' + choice.id));
      const commit = button(fire ? 'Fire general' : 'Hire · ' + choice.fee + ' gold', 'officer-confirm', () => {
        const error = appointOfficer(s, choice.id);
        if (!error) draft = undefined;
        draw(undefined, error || (fire ? 'General dismissed. ' : '') + choice.name + ' now commands your army.');
      });
      commit.className = fire ? 'officer-danger' : 'officer-pay';
      const heading = element('h3', '', question);
      heading.id = 'officer-question';
      cancel.setAttribute('aria-describedby', heading.id);
      const actions = element('div', 'officer-actions');
      actions.append(commit, cancel);
      body.append(heading, profile(s,choice), element('p', '', terms +
        (vacancy ? '' : ' Rehiring ' + current.name + ' costs ' + current.fee + ' gold.')),
        element('p', '', 'Position, wounds, orders and cooldowns stay the same.'), actions);
    } else {
      const active = profile(s,current);
      if (!vacancy) {
        const fire = button('Fire', 'officer-fire', () => draw(captain));
        fire.setAttribute('aria-label', 'Fire ' + current.name);
        fire.disabled = !!reason;
        active.append(fire);
      }

      const edit = element('div', 'officer-edit');
      const input = element('input', '');
      input.id = 'officer-name';
      input.setAttribute('aria-label', 'Officer name');
      input.maxLength = NAME_LIMIT;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.value = draft ?? current.name;
      input.oninput = () => { draft = input.value };
      function rename() {
        const error = renameOfficer(s, input.value);
        if (error) {
          status.textContent = error;
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        draft = undefined;
        draw(undefined, 'Officer renamed.');
      }
      form.onsubmit = e => { e.preventDefault(); rename() };
      edit.append(input, button('Rename', 'officer-rename', rename));
      body.append(element('h3', '', vacancy ? 'General’s post vacant' : 'In command'), active, edit, status);
      const shortfall = Math.min(...candidates.map(p => p.fee)) - gold;
      if (reason || shortfall > 0) body.append(element('div', 'officer-reason',
        reason || 'Earn ' + shortfall + ' more gold to afford a new general.'));

      body.append(element('h3', 'officer-list', 'Available for hire'),
        element('div', 'officer-note', 'Your nearby companies regain these amounts each second.'));
      for (const person of candidates) {
        const row = profile(s,person);
        const hire = button('Hire', 'officer-hire-' + person.id, () => draw(person));
        hire.dataset.hire = person.id;
        hire.setAttribute('aria-label', 'Hire ' + person.name + ' for ' + person.fee + ' gold');
        hire.disabled = !!reason || gold < person.fee;
        hire.className = 'officer-pay';
        hire.append(element('small', '', person.fee + ' gold'));
        row.append(hire);
        body.append(row);
      }
    }

    card.replaceChildren(form);
    if (layer) layer.scrollTop = 0;
    const focused = focusId && form.querySelector<HTMLElement>('#' + focusId);
    if (focused) focused.focus();
    else if (choice) form.querySelector<HTMLElement>('#officer-cancel')!.focus();
    else if (notice) status.focus();
    else returnButton.focus({preventScroll: true});
  }
  draw();
}
