// This book has no clock or random draws. A pledge's mechanics may branch on
// completed choices, never on a treaty, officer or score that can change mid-act.
import type { SagaContext, SagaOption, SagaScene } from './saga';

export const SAGA_TITLE = 'The Drowned Bell';
export const SAGA_INTRO = 'Six winters after the abbey sank, its bell rings twice. A woman in a red hood stands at your gate with a page from the burial roll. Halfway down is her own name.';
export const SAGA_ACTS = 8;

const KIT = 'Kit, the ferryman’s daughter';
const ALYS = 'Chancellor Alys';
const ANSELM = 'Brother Anselm';
const OREN = 'Oren, the ferryman';

// The investigation starts in a different place depending on who was trusted
// with the first night's evidence. A missed pledge leaves its own route.
function firstLead(c: SagaContext): SagaOption {
  switch (c.choices[0]) {
    case 'ride':
      return {
        id: 'towpath', label: 'Follow the rope', detail: 'Walk the old towpath with Kit. See where the red strands lead.',
        goal: 'explore', target: 24, reward: { timber: 20, gold: 5 }, trust: 1,
        success: 'The towpath ends at a clerk’s hut. Red cord binds his toll books. A corner of the missing page still clings to the thread.',
      };
    case 'hire':
      return {
        id: 'payroll', label: 'Set a trap for the clerk', detail: 'Open another worksite. Let the masons mark their own pay slips.',
        goal: 'build', target: 1, reward: { stone: 25 }, trust: 1,
        success: 'Paid twice for the same shift, a mason brings you both slips. One charges her wages to the dead. It bears a toll stamp.',
      };
    case 'supper':
      return {
        id: 'table', label: 'Hear the families', detail: 'Give the witnesses rooms of their own, beyond the clerk’s ear.',
        goal: 'homes', target: 2, reward: { loyalty: 2, timber: 12 }, trust: 1,
        success: 'One of the guests lays out the toll receipts she kept in her shoes. Every winter since her burial she has paid in full.',
      };
    default:
      return {
        id: 'sanctuary', label: 'Offer sanctuary', detail: 'Give Kit a door she can bolt. Ask what happened at the ferry.',
        goal: 'homes', target: 1, reward: { loyalty: 2 }, trust: 1,
        success: 'Kit slips a toll receipt under the door. A dead woman paid for passage last week.',
      };
  }
}

function foreignLedger(c: SagaContext): string {
  switch (c.bond) {
    case 'fallen': return `The court of ${c.ally} has fallen. Its last toll clerk fled with the duplicate.`;
    case 'war': return `We are at war with ${c.ally}. The toll book lies across the lines.`;
    case 'broken': return `Our pact with ${c.ally} lies in pieces. Their clerk still has the toll book.`;
    case 'unknown': return 'The ferrymen sent a duplicate to the far court. We have yet to meet its ruler.';
    case 'neutral': return `${c.ruler} will show us the other toll book if we open our roads to ${c.ally}.`;
    case 'ally': return c.breaches
      ? `The road to ${c.ally} is open again. This time, ask for a copy we can keep.`
      : `Our traders in ${c.ally} have found a second toll book. ${c.ruler} will let us read it.`;
  }
}

function courtSeal(c: SagaContext): string {
  if (c.ally === 'Wolfmark') return 'A wolf tooth pins the copy to a strip of hide.';
  if (c.ally === 'Port Aurel') return 'The copy comes wrapped in a sailcloth customs bag.';
  if (c.ally === 'Staghold') return 'The copy comes in a case of carved antler.';
  return 'The clerk sends a copy under seal.';
}

// The Council decides at the table or by letter. Each reply comes back in
// the following scene, even if the Crown later takes a solo turn. The last
// set of replies appears in the epilogue beside the Council’s longer legacy.
const councilBriefs: Record<string, [order: string, echo: string][]> = {
  witness: [
    ['Send a ferryman old enough to remember Kit before the flood.', 'The council’s witness recognises Kit.'],
    ['Bring a ferryman who can tell a toll stamp from a forgery.', 'Your witness can read the toll mark.'],
    ['Seat a ferryman beside the chancellor. He will swear to every word.', 'Your witness stays to hear the confession.'],
    ['Ask the witness to yield his place to the child Alys saved.', 'The witness gives Kit the floor.'],
    ['Send a ferryman with the search party. He knows how to open a shackle.', 'The council’s witness cuts a man loose.'],
    ['Have a ferryman record the bidders before Silas can hide their names.', 'The witness names the bidders aloud.'],
    ['Sit a ferryman with the families. Let him speak for the missing.', 'The witness sits beside the families.'],
    ['Ask a witness to copy the verdict for the people on the far bank.', 'The last witness copies the verdict.'],
  ],
  envoy: [
    ['Ask the far court what proof it would accept that Kit is alive.', 'A private letter asks for proof.'],
    ['Write in private. Find the clerk who kept the second toll book.', 'Your envoy has found a second clerk.'],
    ['Ask for an impression of the collector’s seal in blue wax.', 'Your envoy sends back a scrap of blue wax.'],
    ['Put a correspondent among the bidders. Learn when the sale begins.', 'Your envoy warns that the first bids are in.'],
    ['Warn the far bank to let any boat bearing the abbey bell through.', 'A letter reaches the ferry before you.'],
    ['Find the original price of the debt in the records across the water.', 'A private letter tells you the price.'],
    ['Offer the far court a quill at the hearing, whatever the verdict.', 'Your envoy lays out two quills.'],
    ['Send the verdict upriver. Ask for a reply by the next boat.', 'A runner takes word upriver.'],
  ],
  stores: [
    ['Send oak for a roof where the old books can dry out.', 'The ferrywrights lend you a dry room.'],
    ['Put the ferrywrights to work on the landing below the toll house.', 'The old landing has new boards.'],
    ['Have the ferrywrights hang shutters before word reaches the square.', 'Fresh oak shutters keep out the crowd.'],
    ['Brace the landing. Kit means to address the riverfolk there.', 'The landing creaks under Kit’s feet.'],
    ['Give the ferrywrights oak for a jetty stout enough for a bell boat.', 'A boat noses up to your new jetty.'],
    ['Order a bench long enough to seat a delegate from every house.', 'The ferrywrights make a bench for twelve.'],
    ['Order a new oar for Kit. The old one has a split down the handle.', 'Kit has brought the new oar to court.'],
    ['Send seasoned oak for a landing that can survive the next flood.', 'Oak piles go in below the flood line.'],
  ],
};
// Public turns start at one. The internal scene counter starts at zero.
export function sagaAid(act: number, id: string): string | undefined {
  return councilBriefs[id]?.[act - 1]?.[0];
}

function councilTrace(c: SagaContext): string {
  const previous = c.act - 1;
  const line = councilBriefs[c.decisions[previous]]?.[previous]?.[1];
  return line ? line + ' ' : '';
}

function search(c: SagaContext): SagaOption {
  switch (c.choices[2]) {
    case 'treaty':
      return {
        id: 'pilot', label: 'Put a pilot aboard', detail: 'Lend Kit the deck of a ship. She can read the marks on the buoys.',
        goal: 'fleet', target: 1, reward: { gold: 12, timber: 15 }, trust: 1,
        success: 'Kit steers by sound. Behind the reeds floats a ferry with the cracked bell hanging from its mast.',
      };
    case 'broker':
      return {
        id: 'manifest', label: 'Trace the cargo', detail: 'Trade at market until the ferrymen name the boat hauling bronze.',
        goal: 'trade', target: 2, reward: { gold: 12 }, trust: 1,
        success: 'The market scales tell the story. Half a ton of abbey bronze aboard one little ferry, day after day.',
      };
    default:
      return {
        id: 'reeds', label: 'Take the high bank', detail: 'Scout the bends in the river. Kit will watch for a flash of bronze.',
        goal: 'explore', target: 32, reward: { timber: 20, food: 15 }, trust: 1,
        success: 'A small ferry drifts out of the reeds. The mouth of the abbey bell catches the light.',
      };
  }
}

function hearing(c: SagaContext): SagaOption {
  // A court that received the original evidence can sit in judgement.
  // Otherwise it needs assurances before it will hear a case.
  if (c.choices[2] === 'treaty') return {
    id: 'truce', label: 'Reconvene the two courts', detail: 'Keep the road quiet long enough for both clerks to testify.',
    goal: 'peace', target: 45, reward: { goodwill: 6, loyalty: 1 }, trust: 1,
    success: 'For the first time in six years the toll books lie side by side. Both clerks swear the same oath.',
  };
  if (c.choices[2] === 'broker') return {
    id: 'envoys', label: 'Make amends abroad', detail: 'Win back the confidence of the court whose clerk you bought.',
    goal: 'gift', target: 8, reward: { goodwill: 5, stone: 15 }, trust: 1,
    success: 'The clerk admits taking the grain. A second clerk brings the unaltered copy to the hearing.',
  };
  return {
    id: 'parley', label: 'Invite a foreign judge', detail: 'Find the court across the water and call its clerk to testify.',
    goal: 'contact', target: 1, reward: { goodwill: 5, gold: 6 }, trust: 1,
    success: 'A foreign clerk reads the toll accounts into evidence. Even Silas takes off his hat.',
  };
}

function judgement(c: SagaContext): SagaOption {
  const hearing = c.choices[6];
  if (hearing === 'truce' || hearing === 'envoys' || hearing === 'parley') return {
    id: 'compact', label: 'Share the crossing', detail: 'Give both courts a toll share. In return, both must defend the village charter.',
    goal: 'pact', target: 1, reward: { goodwill: 7, gold: 10 }, trust: 1,
    success: 'Two seals set in the same wax. Kit waits until it cools before she lets either clerk lift a hand.',
  };
  if (hearing === 'bailiff') return {
    id: 'customs', label: 'Keep a royal ferry', detail: 'Set soldiers over the tolls. The families keep their homes as tenants.',
    goal: 'companies', target: 3, reward: { iron: 12, gold: 10 }, trust: -1,
    success: 'The toll box has three locks. A captain pockets the keys. Kit pockets the old ferry token.',
  };
  return {
    id: 'chapter', label: 'Vest the lands in the abbey', detail: 'Give the brothers the ferry rent. The families keep their fields for life.',
    goal: 'bells', target: 2, reward: { stone: 20, loyalty: 2 }, trust: 1,
    success: 'Brother Anselm presses the charter between two boards. He asks Kit to keep the second copy.',
  };
}

function beforeVerdict(c: SagaContext): string {
  if (c.bond === 'fallen') return `With ${c.ally} fallen, its last clerk claims the right to speak for the dead.`;
  if (c.bond === 'war') return `The banner of ${c.ally} is an enemy banner now. Even the ferrymen have taken sides.`;
  if (c.bond === 'broken') return `Silas has the cheek to ask what a seal is worth after the breach with ${c.ally}.`;
  if (c.bond === 'ally') return c.breaches
    ? `${c.ruler} offers a fresh seal, but asks Kit to hold both copies this time.`
    : `${c.ruler} offers a second seal if the ferry stays open to both banks.`;
  return 'Silas shuts his purse. For once the auctioneer is waiting for us.';
}

export function sagaScene(c: SagaContext): SagaScene {
  const trace = councilTrace(c);
  switch (c.act) {
    case 0: return {
      title: 'The woman on the roll', speaker: KIT, art: 'saga_kit',
      body: '“See that little cross by my name? Drowned, aged thirteen. They put one by every name in twelve households.” Kit holds the wet parchment to the fire. “Now they’re selling our farms as empty land. Shall I fetch you the rest of the dead?”',
      choices: [
        {
          id: 'supper', label: 'Set twelve places', detail: 'Feed a delegate from every house. Take their word in public.',
          goal: 'donate', target: 28, reward: { timber: 20 }, trust: 1,
          success: 'Kit fills a thirteenth bowl. “For my father, Oren. In case he comes home.” A skin forms on the broth.',
        },
        {
          id: 'ride', label: 'Follow the sound', detail: `Send ${c.general} out to learn who rang a bell under water.`,
          goal: 'travel', target: 5, reward: { gold: 10 },
          success: 'A strand of red bell rope hangs in a willow, well above the old flood line. Somebody has been hauling on it.',
        },
        {
          id: 'hire', label: 'Make them earn shelter', detail: 'Put the families on the payroll. Someone will have to record their names.',
          goal: 'build', target: 1, reward: { stone: 20, gold: 8 }, trust: -1,
          success: 'A mason signs for her wages. Your clerk tries to buy the slip back before the ink dries.',
        },
      ],
    };
    case 1: return {
      title: 'The missing leaf', speaker: ANSELM, art: 'saga_leaf',
      body: trace + '“That’s my hand on the death roll. I copied it from the king’s register.” The monk opens the book flat. A leaf has been cut out. “My cousin Silas holds the auction. If he catches me here I’ll lose more than my place at his table.”',
      choices: [
        firstLead(c),
        {
          id: 'psalter', label: 'Give Anselm a desk', detail: 'Let the brothers search the bindings for scraps of the original page.',
          goal: 'bells', target: 1, reward: { gold: 10, stone: 10 },
          success: 'Anselm prises a strip of vellum out of the spine. It is the margin of a list of ferry tolls.',
        },
        {
          id: 'silence', label: 'Buy a private audience', detail: 'Pay the clerk in grain. Keep the families outside while he talks.',
          goal: 'donate', target: 32, reward: { gold: 12, timber: 10 }, trust: -1,
          success: 'The clerk chews a grain to test its quality. “If they drowned, who’s been paying the ferry toll?”',
        },
      ],
    };
    case 2: return {
      title: 'A book on either bank', speaker: ALYS, art: 'saga_council',
      body: trace + (c.side.includes('lanterns') ? 'Kit found a brass token in the mud. It bears thirteen notches. ' : '') +
        '“A stamped receipt can save the farms. ' + foreignLedger(c) + '”',
      choices: [
        {
          id: 'courier', label: 'Find the retired collector', detail: `Send ${c.general} beyond the farms. The old man still has his stamp.`,
          goal: 'travel', target: 8, reward: { stone: 15, food: 20 },
          success: 'The collector stamps a heel of bread to show you the mark. Kit recognises the chancellor’s device.',
        },
        {
          id: 'treaty', label: 'Open the books together', detail: 'Use a trade pact to secure a sworn copy and a seat at the hearing.',
          goal: 'pact', target: 1, reward: { goodwill: 5, gold: 8 }, trust: 1,
          success: courtSeal(c) + ' There, beside the missing names, hangs the seal of Chancellor Alys.',
        },
        {
          id: 'broker', label: 'Buy the clerk’s copy', detail: 'Offer grain for a stolen impression. His court may demand amends.',
          goal: 'donate', target: 42, reward: { gold: 12, iron: 6 }, trust: -1,
          success: 'The clerk slips a lump of wax into Kit’s palm. The chancellor’s ring fits it exactly.',
        },
      ],
    };
    case 3: return {
      title: 'The night of the flood', speaker: ALYS, art: 'saga_bell',
      body: trace + (c.trust < 0 ? 'Alys speaks only when Kit bars the door. ' : 'Alys takes off her ring. ') +
        '“The old king wanted a child from each house to hold the sluice ropes against the flood. Oren asked me to kill them on paper until he could find replacements. Would you have sent them down there?”',
      choices: [
        {
          id: 'law', label: 'Challenge the levy', detail: 'Set the scholars to work on a defence for Alys and the twelve.',
          goal: 'study', target: 1, reward: { gold: 10, loyalty: 1 }, trust: 1,
          success: 'In the oldest copy of the law, a hand has added four words. “Or a paid substitute.”',
        },
        {
          id: 'guard', label: 'Stand guard for Alys', detail: 'Bring a company home to keep Silas’s men away from the hearing.',
          goal: 'guard', target: 1, reward: { iron: 10, food: 15 },
          success: 'A bailiff stops outside your line. He carries twelve orders for seizure, all signed by Silas.',
        },
        {
          id: 'exile', label: 'Strip Alys of her seal', detail: 'Feed the crowd outside the hall while the chancellor slips away.',
          goal: 'donate', target: 36, reward: { loyalty: 2, gold: 8 }, trust: -1,
          success: 'Kit watches Alys leave by the kitchen door. “You’ve let Silas pick the first person to pay.”',
        },
      ],
    };
    case 4: return {
      title: 'Two short, one long', speaker: KIT, art: 'saga_signal',
      body: trace + (c.side.includes('names') ? 'A tiny oar is carved below every name on the lintels. ' : '') +
        '“Listen.” Two short strokes. A pause. Then one long enough to shake the shutters. “That’s the call my father taught me. It means come and take the oars. He’s out there.”',
      choices: [
        search(c),
        {
          id: 'signal', label: 'Answer from the ridge', detail: `Send ${c.general} to sound the ferryman’s call on a horn.`,
          goal: 'travel', target: 9, reward: { timber: 20 },
          success: 'The horn sounds twice, then once. An old ferry turns towards you. Its mast bears the cracked abbey bell.',
        },
        {
          id: 'pursuit', label: 'Clear the roads by force', detail: 'Win a skirmish to give the search party cover. Kit wants to go quietly.',
          goal: 'battle', target: 1, reward: { gold: 12, iron: 8 }, trust: -1,
          success: 'Under cover of the fighting, Kit finds a ferry among the reeds. The abbey bell hangs from its mast.',
        },
      ],
    };
    case 5: return {
      title: 'The price of a name', speaker: OREN, art: 'saga_oren',
      body: trace + 'Oren steps off the ferry, wrists raw from iron. “I borrowed from Silas to hire twelve men for the ropes. He kept me at his oars to pay it back. Now he means to sell the farms and collect twice.”',
      choices: [
        {
          id: 'bread', label: 'Redeem the debt', detail: 'Pay in grain. Let Oren tear the bond down the middle himself.',
          goal: 'donate', target: 68, reward: { loyalty: 2, timber: 10 }, trust: 1,
          success: 'Oren folds the torn halves into little boats. He and Kit race them to the bend.',
        },
        c.choices[3] === 'law' ? {
          id: 'inquest', label: 'Read the law in public', detail: 'Gather enough public support to force Silas to show his accounts.',
          goal: 'loyalty', target: 62, reward: { gold: 10, loyalty: 1 }, trust: 1,
          success: 'Silas opens the accounts. Six years of ferry tolls have paid off every penny. The crowd asks for interest.',
        } : {
          id: 'auction', label: 'Bid for the bond', detail: 'Use the market to buy up Silas’s debts before he can sell the land.',
          goal: 'trade', target: 2, reward: { gold: 12, stone: 10 },
          success: 'Silas opens the auction. The first lot turns out to be his own unpaid bills. He signs Oren’s release.',
        },
        {
          id: 'levy', label: 'Collect the old levy', detail: 'Muster troops against the debt. The families must serve the crown.',
          goal: 'companies', target: 2, reward: { food: 25, iron: 10 }, trust: -1,
          success: 'Oren walks free. Kit watches a line of young people take his place on the muster roll.',
        },
      ],
    };
    case 6: return {
      title: 'The empty chair', speaker: ANSELM, art: 'saga_chair',
      body: trace + (c.side.includes('watch') ? 'A witness crosses the ford with a split tally stick. ' : '') +
        '“Silas claims the farms still belong to the dead.” Anselm places a chair at the head of the table. “Who will hear the case for bringing them back to life?”',
      choices: [
        {
          id: 'jury', label: 'Seat a jury of neighbours', detail: 'Bring in two crews of working people. Let them judge the claim.',
          goal: 'build', target: 2, reward: { stone: 20, timber: 10 },
          success: 'The forewoman asks Silas how many funerals he attended. The auctioneer folds his papers.',
        },
        hearing(c),
        {
          id: 'bailiff', label: 'Impose a royal verdict', detail: 'Bring the garrison to court. Keep the right to take over the ferry.',
          goal: 'guard', target: 2, reward: { iron: 12, gold: 8 }, trust: -1,
          success: 'The captains declare the families alive by order of the crown. A soldier takes down the auction sign.',
        },
      ],
    };
    default: return {
      title: 'The thirteenth stroke', speaker: KIT, art: 'saga_stroke',
      body: trace + beforeVerdict(c) + ' Kit lays the register on the table. “Write us back in. And this time, put down who gets to keep the land when the water comes again.”',
      choices: [
        {
          id: 'charter', label: 'Give the riverfolk their land', detail: 'Endow an independent ferry. Each household gets a vote and a deed.',
          goal: 'donate', target: 72, reward: { loyalty: 2, timber: 15 }, trust: 1,
          success: 'Twelve hands take turns with one quill. Kit draws a little ferry under the last name.',
        },
        judgement(c),
        {
          id: 'crown', label: 'Claim the floodplain', detail: 'Build on crown land. Let each family stay as long as it pays rent.',
          goal: 'build', target: 1, reward: { gold: 14, stone: 15 }, trust: -1,
          success: 'Your clerk measures each field with the red bell rope. Kit makes him measure twice.',
        },
      ],
    };
  }
}

// A guest gets a public option ID and act only, never the host's history.
// Try one representative prior choice per distinct fork. A letter naming an
// option from a different act must still be rejected.
const routes: Partial<Record<number, [number, string[]]>> = {
  1: [0, ['ride', 'hire', 'supper']],
  4: [2, ['treaty', 'broker']],
  5: [3, ['law']],
  6: [2, ['treaty', 'broker']],
  7: [6, ['truce', 'bailiff']],
};

export function sagaGuestOption(c: SagaContext, id: string): SagaOption | undefined {
  if (!Number.isInteger(c.act) || c.act < 0 || c.act >= SAGA_ACTS) return;
  const scene = (choices: string[]) => sagaScene({ ...c, choices }).choices.find(o => o.id === id);
  const direct = scene([]);
  const fork = routes[c.act];
  if (direct || !fork) return direct;
  const [prior, branches] = fork;
  for (const branch of branches) {
    const earlier: string[] = [];
    earlier[prior] = branch;
    const found = scene(earlier);
    if (found) return found;
  }
}

function councilLegacy(c: SagaContext): string {
  const count = (id: string) => c.decisions.filter(d => d === id).length;
  const voices = count('witness'), letters = count('envoy'), oak = count('stores');
  if (!voices && !letters && !oak) return '';
  if (Math.min(voices, letters, oak) >= 2) return 'The council leaves a hearing room on the new pier. Once a month a boat brings a witness from the other bank.';
  if (letters > voices && letters >= oak) return c.bond === 'war' || c.bond === 'fallen'
    ? 'The council’s couriers now carry letters between families cut off by the war.'
    : 'The council’s letters become a weekly post. Kit carries the first bag herself.';
  if (oak > voices) return 'On the new landing the ferrywrights carve a second crown for the council that sent the oak.';
  return 'The council’s witnesses make a second register. The families choose who keeps it.';
}

function farBank(c: SagaContext): string {
  switch (c.bond) {
    case 'fallen': return `Refugees from ${c.ally} are first in line for the morning boat.`;
    case 'war': return `Across the water, ${c.ally} raises a war flag. Oren hangs a white sheet over the ferry rail.`;
    case 'broken': return `The broken pact leaves the far jetty empty. Kit keeps one lamp burning for ${c.ally}.`;
    case 'ally':
      if (c.breaches) return `${c.ruler} sends a new seal. Oren keeps the pieces of the old one in plain sight.`;
      if (c.ally === 'Staghold') return `${c.ruler} erases her claim to the mudflats in front of twelve witnesses.`;
      if (c.ally === 'Wolfmark') return `${c.ruler} sends the guards who saw the last boat out. Two of them recognise their sons.`;
      return `${c.ruler} sends the original toll book home on the first boat.`;
    case 'neutral': return `A boatman from ${c.ally} leaves a copper on the rail for the next traveller.`;
    case 'unknown': return 'A stranger crosses in the morning. For the first time someone asks her name.';
  }
}

function decree(c: SagaContext) {
  switch (c.choices[7]) {
    case 'charter': return { title: 'The free crossing', art: 'saga_stroke',
      body: 'Twelve families hold twelve deeds. At their first meeting Kit stands for ferrymaster and loses by one vote. Her father laughs until she makes him show his ballot.' };
    case 'compact': return { title: 'Two seals in red wax', art: 'saga_council',
      body: 'A toll chest stands on each bank. The first dispute concerns a goat that swam halfway across. Kit rules it travelled half fare.' };
    case 'chapter': return { title: 'The book of the living', art: 'saga_leaf',
      body: 'The brothers collect the rent and mend the dykes. Anselm spends a whole afternoon teaching the youngest child on the bank how to check his sums.' };
    case 'customs': return { title: 'The royal ferry', art: 'saga_chair',
      body: 'The garrison runs the ferry by the hour. A captain finds a brass token jammed into the toll box. Nobody can open it without asking Kit for help.' };
    case 'crown': return { title: 'The rent roll', art: 'saga_council',
      body: 'Twelve names return to the register. Each has a sum beside it. Silas arrives at the keep with excellent references and applies for the post of collector.' };
    default: return { title: 'The unanswered petition', art: 'saga_bell',
      body: 'The register closes with a space where the verdict should be. Kit takes the twelve families back across the river. At dawn, another auction notice goes up.' };
  }
}

function lastStroke(c: SagaContext): string {
  // The three optional errands together explain the extra tally and the
  // missing leaf. Its custodians change with the village's trust in the Crown.
  if (['lanterns', 'names', 'watch'].every(s => c.side.includes(s))) {
    const keeper = c.trust >= 4 ? 'Kit hands you the rope. “Ring for them.”' : 'Kit rings once for the crew and hides the leaf from your clerk.';
    return 'The tally and token fit together to form the oar on the lintels. Kit opens the shaft of her father’s oar. Inside is the missing leaf. Every thirteenth fare pays a crew to work the sluices. ' + keeper;
  }
  if (c.trust < 0) return 'Twelve strokes for the twelve houses. Kit cuts the red rope before you can ring the thirteenth.';
  if (c.trust < 4) {
    if (c.road === 'learning') return 'Your scholars write down each of the twelve names. For the thirteenth stroke, they leave a space.';
    if (c.road === 'cathedral') return 'The masons ask Kit for the bell. She rings the thirteenth stroke and tells them to cast their own.';
    if (c.road === 'conquest') return `On the thirteenth stroke, ${c.general} raises a hand. Even the camp drums go quiet.`;
    return 'Twelve strokes for the houses. Oren rings once more for the people still on the water.';
  }
  if (c.choices[0] === 'supper') return 'Kit gives you the rope for the thirteenth stroke. At supper she fills the extra bowl again. This time Oren eats while the broth is hot.';
  if (c.choices[0] === 'ride') return 'The willow still holds a strand of red rope. Kit winds it round your wrist before you ring the thirteenth stroke.';
  if (c.choices[0] === 'hire') return 'A mason hands you her first pay slip. On the back she has written your wages for ringing the bell. One penny.';
  return 'Kit gives you the rope for the thirteenth stroke. Your hands sting all the way back to the keep.';
}

export function sagaEnding(c: SagaContext): {title: string; body: string; art: string} {
  const ending = decree(c);
  const alys = c.choices[3] === 'exile'
    ? 'Alys hears the bell from a kitchen upriver. She has found work there under her mother’s name.'
    : c.trust >= 4 ? 'Alys offers Kit her seal. Kit asks for the knife that cut the page instead.'
    : c.trust < 0 ? 'Alys leaves her ring on the table and walks out.' : 'Alys stays to put the books in order.';
  const debt = c.choices[5] === 'levy' ? 'Oren waits on the landing for the first of the conscripts to come home.' : '';
  const body = [
    ending.body,
    [alys, debt].filter(Boolean).join(' '),
    [farBank(c), councilTrace(c).trim(), councilLegacy(c)].filter(Boolean).join(' '),
    lastStroke(c),
  ].join('\n');
  return { ...ending, body };
}
