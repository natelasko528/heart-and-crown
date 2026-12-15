import { app, img } from './app';
import { isNative } from './platform';
import { councilReply, inviteCouncil, readCouncilLetter, councilEpilogue, readCouncilEpilogue } from './sim/saga-council';
import { SAGA_TITLE, SAGA_ACTS } from './sim/saga-story';
import type { SagaAction } from './sim/saga';
import type { State } from './sim/sim';
import './saga-council.css';

export function councilPost(s: State) {
  if (s.saga?.choices.length === SAGA_ACTS) {
    if (!s.saga.decisions.some(Boolean)) return '';
    return '<button class="saga-choice" data-s="saga-send"><b>Share the ending</b><span>Let your ally read what became of the families.</span></button>';
  }
  const invited = s.saga?.challenge;
  return `<button class="saga-choice" data-s="saga-send">
    <b>${invited ? 'Read your ally’s reply' : 'Invite a distant ally'}</b>
    <span>Copy a private link and enter their reply code here.</span>
  </button>`;
}

function effects(a: SagaAction) {
  return a.detail + (a.reward ? ' ' + a.reward.replace(/ /g, '\u00a0') : '');
}

function letter(title: string, caption: string, body: string, art = 'saga_council') {
  const d = document.createElement('dialog');
  d.id = 'saga-letter';
  d.setAttribute('aria-labelledby', 'letter-heading');
  d.innerHTML = `<header><img alt="" src="${img(art)}">
    <div><small></small><h2 id="letter-heading"></h2></div>
    <button autofocus aria-label="Close letter" class="letter-close">×</button>
    </header><div class="letter-body">${body}</div>`;
  d.querySelector('small')!.textContent = caption;
  d.querySelector('h2')!.textContent = title;
  d.querySelector('button')!.onclick = () => d.close();
  d.onkeydown = e => e.stopPropagation();
  const guestHash = !app.s && location.hash.startsWith('#council=') ? location.hash : '';
  d.onclose = () => {
    d.remove();
    if (guestHash && guestHash === location.hash) {
      try { history.replaceState(history.state, '', location.pathname + location.search); }
      catch { /* Embedded views may not allow changes to their address. */ }
    }
  };
  document.body.append(d);
  d.showModal();
  return d;
}

function copyBox(label: string) {
  return `<div class="letter-copy">
    <input aria-label="${label}" readonly spellcheck="false" autocomplete="off">
    <button class="letter-primary">Copy ${label}</button>
  </div><p class="letter-status" role="status"></p>`;
}

function setupCopy(d: HTMLDialogElement) {
  const box = d.querySelector<HTMLInputElement>('.letter-copy input')!;
  const status = d.querySelector<HTMLElement>('.letter-status')!;
  box.onclick = () => box.select();
  d.querySelector<HTMLButtonElement>('.letter-copy button')!.onclick = async () => {
    const value = box.value;
    try {
      await navigator.clipboard.writeText(value);
      if (box.value === value) status.textContent = 'Copied. Send it privately to the other player.';
    } catch {
      box.focus();
      box.select();
      status.textContent = 'Use Copy on the selected text.';
    }
  };
  return (text: string) => { box.value = text; status.textContent = ''; };
}

// The host stays on their paused story page. Importing a code previews a known
// local option. Only a separate, deliberate press can bind the two players.
export function openCouncilPost(s: State, save: () => Promise<boolean>) {
  if (app.s !== s || document.getElementById('saga-letter')) return;
  const home = isNative() ? 'https://heart-and-crown.vercel.app/' : location.origin + location.pathname;
  const ending = councilEpilogue(s);
  if (ending) {
    const end = readCouncilEpilogue(ending);
    if (!end) {
      letter('This ending belongs to an older edition', SAGA_TITLE, '<p>The full ending is still in your journal.</p>');
      return;
    }
    const d = letter(end.title, 'The last letter', `
      <p>Anyone with this link can read your shared ending. Your map and save stay here.</p>${copyBox('link')}`, end.art);
    setupCopy(d)(home + ending);
    return;
  }
  const invitation = inviteCouncil(s);
  if (!invitation) return;
  const d = letter('A letter to your ally', SAGA_TITLE, `
    <h3>Send this turn</h3>
    <p>Anyone with this link can read the chapter, see the alliance and reply this turn. Your map and save stay here.</p>
    ${copyBox('link')}
    <div class="letter-renew"><button>Replace link</button><span>This revokes earlier replies.</span></div>
    <p class="letter-saved" role="status"></p>
    <hr>
    <label for="letter-input">Your ally’s reply</label>
    <p>Paste their code here. Send a new link if your alliance changes.</p>
    <input id="letter-input" type="text" placeholder="Reply code" maxlength="64"
      spellcheck="false" autocapitalize="characters" autocomplete="off" autocorrect="off">
    <p class="letter-preview" role="status"></p>
    <button class="letter-primary letter-bind" disabled>Accept reply</button>`);
  const copy = setupCopy(d);
  const input = d.querySelector<HTMLInputElement>('#letter-input')!;
  const confirm = d.querySelector<HTMLButtonElement>('.letter-bind')!;
  const preview = d.querySelector<HTMLElement>('.letter-preview')!;
  const saved = d.querySelector<HTMLElement>('.letter-saved')!;
  const update = () => {
    const reply = app.s === s && councilReply(s, input.value);
    confirm.disabled = !reply;
    preview.textContent = reply ? reply.action.label + ' · ' + effects(reply.action) :
      input.value ? 'That code does not match this letter. Check the full reply or send a fresh link.' : '';
    return reply;
  };
  input.oninput = update;
  confirm.onclick = () => {
    const reply = update();
    if (!reply) return;
    const local = Array.from(document.querySelectorAll<HTMLButtonElement>('#screen.on button[data-s="saga-act"]'))
      .find(b => !b.disabled && b.dataset.id === reply.action.id && b.dataset.token === reply.token);
    if (!local) {
      preview.textContent = 'The turn has changed. Reopen the story to see the current choice.';
      return;
    }
    d.close();
    local.click();
  };
  const show = (invite: typeof invitation) => {
    input.value = '';
    update();
    copy(home + invite.hash);
    saved.textContent = invite.replaced ? 'New link ready to send.' : '';
    const challenge = s.saga?.challenge;
    void save().then(ok => {
      if (!ok && challenge === s.saga?.challenge) saved.textContent = 'Could not save. Keep this tab open to receive the reply.';
    });
  };
  d.querySelector<HTMLButtonElement>('.letter-renew button')!.onclick = () => {
    const next = app.s === s && inviteCouncil(s, true);
    if (next) show(next);
  };
  show(invitation);
}

// A guest reads a single turn without starting, opening or writing a realm.
export function openCouncilLetter() {
  if (!location.hash.startsWith('#council=') || document.getElementById('saga-letter')) return;
  const end = readCouncilEpilogue(location.hash);
  if (end) {
    const d = letter(end.title, SAGA_TITLE + ' · Epilogue', '', end.art);
    const body = d.querySelector('.letter-body')!;
    for (const text of end.body.split('\n')) {
      const p = document.createElement('p');
      p.className = 'letter-brief';
      p.textContent = text;
      body.append(p);
    }
    return;
  }
  const note = readCouncilLetter(location.hash);
  if (!note) {
    letter('This letter is unreadable', SAGA_TITLE, '<p>Ask for the full link again. Both players need the same edition of the story.</p>');
    return;
  }
  const d = letter(note.heading, 'Act ' + note.act + ' · ' + SAGA_TITLE, `
    <h3 class="letter-speaker"></h3><p class="letter-brief"></p>
    <p class="letter-bond"></p>
    <h3>You hold the council seat</h3>
    <p class="letter-request"></p>
    <div class="letter-options"></div>
    <div class="letter-answer" hidden>
      <h3></h3><p></p><p>Send this code to the Crown to confirm your pledge.</p>${copyBox('reply')}
      <button class="letter-back">Review the options</button>
    </div>`, note.art);
  d.querySelector('.letter-speaker')!.textContent = note.speaker;
  d.querySelector('.letter-brief')!.textContent = note.passage;
  d.querySelector('.letter-request')!.textContent = note.body;
  const bond = { unknown: 'No contact', neutral: 'At peace', ally: 'Allied', broken: 'Oath broken', war: 'At war', fallen: 'Fallen' };
  d.querySelector('.letter-bond')!.textContent =
    note.ally + ' · ' + bond[note.bond as keyof typeof bond] + ' · Trust ' + note.trust +
    (note.breaches ? ' · Broken pacts ' + note.breaches : '');
  const opts = d.querySelector<HTMLElement>('.letter-options')!;
  const answer = d.querySelector<HTMLElement>('.letter-answer')!;
  const copy = setupCopy(d);
  for (const action of note.actions) {
    const button = document.createElement('button');
    button.disabled = !action.code;
    button.innerHTML = '<b></b><span></span>';
    button.querySelector('b')!.textContent = action.label;
    button.querySelector('span')!.textContent = action.disabled || effects(action);
    button.onclick = () => {
      opts.hidden = true;
      answer.hidden = false;
      answer.querySelector('h3')!.textContent = action.label;
      answer.querySelector('p')!.textContent = effects(action);
      copy(action.code);
      answer.querySelector('button')!.focus();
      answer.scrollIntoView({ block: 'nearest' });
      answer.querySelector<HTMLButtonElement>('.letter-back')!.onclick = () => {
        answer.hidden = true;
        opts.hidden = false;
        button.focus();
      };
    };
    opts.append(button);
  }
}

// Reopening a new invitation in the same title tab navigates only the fragment.
window.addEventListener('hashchange', () => {
  if (app.s || !location.hash.startsWith('#council=')) return;
  const previous = document.querySelector<HTMLDialogElement>('#saga-letter');
  previous?.close();
  previous?.remove();
  openCouncilLetter();
});
