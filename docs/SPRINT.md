# Hearth & Crown · One-week RTS sprint

**December 16–22, 2026** · Web candidate and platform testing

**Can a player find the first threat, choose who answers it, see the result and use that advantage on the next move?**

Trace one company from its first order through a camp, reinforcements and a river crossing. Restore the same company from a checkpoint. Use a second opening to test what changes when the player skips the camp.

December 22 is a decision point. Evaluate web, human evidence and each native platform separately. Hold a release when a core action fails, data is at risk or required evidence is missing.

[RTS gap study](RTS-GAP-STUDY.md) · [Independent review](RTS-REVIEW.md) · [Test harness](../QA.md) · [Mobile release](STORE.md) · [Desktop release](DESKTOP-STORE.md) · [Controller guide](GAMEPAD-REFERENCES.md)

## Seven-day plan

| Review date | Focus | Work | Handoff |
| --- | --- | --- | --- |
| Wed, Dec 16 | Reproduce the first missed order | W01 · W02 | Record the build, open two fresh profiles and repeat the wait and pan cases. Request players, hardware and signing access early. |
| Thu, Dec 17 | Follow a camp from discovery to credit | W03 · W04 | Compare scout, guard and camp outcomes. Save before contact and after the reward. Keep a replayable failure for each broken branch. |
| Fri, Dec 18 | Test the choices after a win | W05 · W06 · W07 | Assign recruits, compare two Rally choices and test trade routes through fog. Check that every action changes only its intended target. |
| Sat, Dec 19 | Interrupt play on a small screen | W08 · W09 · W10 | Land during a discovery, rotate the phone and reload a paused order. Resolve any loss, duplicate cost or blocked control before wider testing. |
| Sun, Dec 20 | Compare the alternatives | W11 · W12 · W13 | Replay the map on another road, follow a rival warning to its outcome and listen through a storm. Freeze the candidate for independent checks. |
| Mon, Dec 21 | Observe people and devices | W14 · W15 · W16 | Run fresh reviews, player sessions and hardware checks on the recorded revision. Keep each type of evidence separate. Reproduce blockers. |
| Tue, Dec 22 | Decide what can ship | W17 | Rerun affected cases and the suite on the final candidate. Record a decision for web and for each store, with outstanding work and retest conditions. |

## Work and acceptance

P0 protects the web candidate and release process. P1 covers decisions, playtests and platform readiness. P2 covers polish. Escalate any core failure to P0. Carry lower-priority items only with a recorded risk and retest trigger.

Owner roles are suggested responsibilities. Enter names only after someone accepts the work. Dates are review targets. The workbook starts without sign-offs.

Open means evidence is pending. In progress means work or testing has started. Blocked requires a reason and next action. Use Verified only after the expected result is observed and linked to the tested build. Reopen affected rows after a revision change.

Use **Hearth-Sprint.xlsx** to enter assignments and evidence. The work IDs below match the workbook. The checks and gates start open. A proposed fix or an existing test is a starting point for verification.

| ID | Due | Priority | Owner role | Status | Acceptance check |
| --- | --- | --- | --- | --- | --- |
| W01 | Dec 16 | P0 | Release QA | Open | **Freeze a reproducible start**<br>Record candidate revision, build digest, browser and test setup. Reproduce the baseline wait and pan cases on f7c04ab. Store baseline and candidate captures separately. |
| W02 | Dec 16 | P1 | Research | Open | **Prepare sessions and devices**<br>Request eight first-time players, suitable hardware and platform access. Record available slots and gaps. Keep the player brief neutral and the candidate identity hidden. |
| W03 | Dec 17 | P0 | Tutorial design | Open | **Prove the first command**<br>On seed 1739, compare one tap, waiting and panning away at 1× and 3×. Capture the accepted target before damage. An automatic defence gets accurate feedback and the player can find the next action. |
| W04 | Dec 17 | P0 | Combat | In progress | **Fix camp targeting and credit**<br>Find the discovered camp on each layout. Try the general, an army, Hold and a rival clear. Defeating a guard leaves the camp target active. Solo and shared clears pay the right share once, including any eligible bounty. |
| W05 | Dec 18 | P0 | Army controls | In progress | **Keep Banners and recruits together**<br>Save and recall three groups. Compare Ranks, Line, Column and Wedge on open ground and at a crossing. Toggle automatic assignment, set and clear a rally point, then reload. Each recruit joins once. Passengers stay aboard and casualties stay out. |
| W06 | Dec 18 | P1 | Combat | In progress | **Earn general training**<br>The first credited camp unlocks Rally training. Test Courage and Discipline on the same nearby allies. Compare morale and cohesion against an untrained save. Check cooldown, distant units, officer changes and reload. |
| W07 | Dec 18 | P0 | Naval systems | In progress | **Show trade route risk**<br>Compare equal fares across both legs. A visible hostile fort favors a clear alternative. Flag unavoidable exposure. Hidden, inactive or friendly forts leave the preview unchanged. The quote agrees with delivered cargo. |
| W08 | Dec 19 | P1 | Fleet interface | In progress | **Preserve naval notices**<br>Board, reject an invalid shore, retarget and land during a discovery. The same company appears ashore once and can take orders. The first delivery notice matches the credited cargo. |
| W09 | Dec 19 | P0 | Interface QA | In progress | **Keep phone orders readable**<br>Inspect both views across the screen matrix. One Resume control remains available while paused. Text, costs, target markers and confirmations stay legible and reachable after rotation, zoom and redraw. |
| W10 | Dec 19 | P0 | Save systems | Open | **Recover interrupted play**<br>Save mid-order with a Banner, passenger and Rally choice. Resume from an older save too. Exercise rapid taps, remapping, denial, corruption, stale tabs and canceled deletion. Preserve the latest valid state and issue each order once. |
| W11 | Dec 20 | P1 | Game design | Open | **Compare roads and spending**<br>Run Sword and Spire on seed 1739 and sample Book. Clear or skip the camp, switch roads, compare a guild price with the keep and try one resource short. Check deductions, recovery, story consequences and replay records. |
| W12 | Dec 20 | P1 | Simulation QA | Open | **Trace a rival response**<br>Across Squire, Knight and King, log one warning through its outcome and compare defended and undefended runs. Separate bonuses from information access. Confirm fog, treaties and alternate victories using unmodified matches too. |
| W13 | Dec 20 | P2 | Audio QA | Open | **Check a command in a storm**<br>Record a day and night transition through rain and storm. An accepted order has one cue. Pause, mute and resume preserve settings and equivalent text. Save level traces and separate listening notes. |
| W14 | Dec 21 | P1 | Research | Open | **Observe the second choice**<br>Run the eight-session protocol. Report unaided orders, explanations, assistance, voluntary exits, extra play and fresh starts by build. Write down one reason for each decision. Leave missing sessions open. |
| W15 | Dec 21 | P1 | Platform QA | Open | **Exercise actual hardware**<br>Run packaging checks and the device matrix. Record build, OS, input, renderer, offline launch, an interruption, an update and any loss. Record unavailable hardware or credentials against the affected platform. |
| W16 | Dec 21 | P0 | Independent QA | Open | **Review one candidate**<br>Give each reviewer a clean copy and one category. Keep previous findings private until reports arrive. Collect ten reports against the same build, with evidence for each check, failures and omissions. |
| W17 | Dec 22 | P0 | Release lead | Open | **Record the release decisions**<br>Run the full regression suite on the final revision. Link gate decisions, isolated failures and retests. Record the web commit and production checks if published. Give each unverified platform a next action. |

## Verification checklist

For each result, record the task or check ID, build, tester, date, seed and setup, device or emulation, actions, expected and observed behavior, and a stable link to the capture or log. Include an evidence ID on the corresponding row. Use separate records for failures and retests.

Start with Valley seed 1739, Small, Short, Knight. Run the tutorial first. Use fresh profiles for repeat attempts. Label each prepared scenario, clock change and simulation shortcut. Reviewers receive only their task and clean build before submitting independent reports.

**Display matrix**

In 2D and 3D inspect 320 × 568 and 390 × 844 portrait, 568 × 320 and 844 × 390 landscape, 768 × 1024 and 1024 × 768 tablet, and 1366 × 768 desktop. Rotate during placement. Check the map, populated Army and Fleet panels, warning, payment and reward. Inspect at native size without source access.

| Review | Work | Minimum evidence |
| --- | --- | --- |
| 01 · Fun and pacing | W03 · W14 | Play two openings at normal speed. Record the first free decision, idle intervals and the choice after a payoff. Use player observations for enjoyment. |
| 02 · Strategy and replayability | W11 | Compare two roads on the same seed, then change the coastline. Preserve replay records and show one decision that changed the outcome. |
| 03 · Economy and construction | W04 · W11 | Reconcile quoted and actual costs, hoard shares, active and expired bounties, and a paid investment. Isolate background income. |
| 04 · Tactical combat | W04 · W05 · W06 | Record the camp target, the guard, the order and the result in map and first-person play. Compare a formation, training choice and cancellation. |
| 05 · Maps and naval logistics | W07 · W08 | On both layouts, compare a safe and exposed trade run, then board, reject a shore, retarget and land during a discovery. |
| 06 · Opponent AI and fairness | W12 | Compare natural matches across three difficulties and several seeds. Isolate hidden information in a separate controlled case. |
| 07 · Onboarding and feedback | W03 · W04 | Run touch onboarding on a fresh profile. Wait, pan and resume. Contrast an unseen camp, a known camp and a hired raid. |
| 08 · Controls and save reliability | W05 · W10 | Use touch, keyboard, mouse and a simulated controller. Restore a mid-order checkpoint and reproduce denial, stale writes and canceled deletion. |
| 09 · Visual clarity | W09 | Inspect actual screenshots without source access. Cover both renderers, orientation changes, dense panels and a target near the map edge. |
| 10 · Sound and atmosphere | W13 | Record a transition in both views. Compare level traces with listening on headphones and a phone speaker. Keep subjective observations separate. |

<details>
<summary>01 · Fun and pacing</summary>

- [ ] **01.01 · A compelling opening hook** — Ask the player what they want to defend before giving help.
- [ ] **01.02 · Interesting agency within the first minute** — Time the first self-directed action during the opening minute.
- [ ] **01.03 · An early tradeoff with consequences** — Compare the next available action after buying a farm or recruiting.
- [ ] **01.04 · Good rhythm of action and payoff** — Record elapsed time from the first order to visible feedback and reward.
- [ ] **01.05 · Opportunity to initiate events beyond following prompts** — Log a choice the player made without a mission prompt.
- [ ] **01.06 · Purposeful activity between construction milestones** — Time a build and record any scouting, study or positioning done while waiting.
- [ ] **01.07 · An emergent surprise or turning point** — Record the unexpected event and the move it changed.
- [ ] **01.08 · Personal investment or story stakes** — Ask which company, character or settlement the player wanted to protect.
- [ ] **01.09 · A motivating next goal after a payoff** — Follow a camp reward to the next voluntary order or decision to stop.
- [ ] **01.10 · Reason to replay the opening differently** — Offer a fresh start and record the actual choice and reason.

</details>

<details>
<summary>02 · Strategy and replayability</summary>

- [ ] **02.01 · Distinct opening plans** — Compare the first three objectives and purchases on Sword, Spire and Book.
- [ ] **02.02 · Material tradeoffs within a plan** — Show what the first expensive choice prevents until stores recover.
- [ ] **02.03 · Changes of plan in response to rivals** — React to a rival warning and capture the revised plan and its cost.
- [ ] **02.04 · A meaningful geography-dependent choice** — Compare the same opening on Valley and Straits. Identify a changed placement or route.
- [ ] **02.05 · Consequential research** — Compare a study with a matched run that spends the time elsewhere.
- [ ] **02.06 · Viable alternative victory routes** — Record actual victory conditions reached on different roads and any stalled attempts.
- [ ] **02.07 · Diplomacy shaping a plan** — Compare a pact with refusal from the same state and follow the consequence.
- [ ] **02.08 · Durable narrative branches with consequences** — Choose different Drowned Bell branches and verify their later effects after reload.
- [ ] **02.09 · Multiple ways to solve a blocked objective** — Resolve one shortage by trading and again by building a producer.
- [ ] **02.10 · Tangible motivation for another run** — Return from the Hall to the same seed and check the new goal and prior record.

</details>

<details>
<summary>03 · Economy and construction</summary>

- [ ] **03.01 · Understandable resource flow** — Match a resource breakdown to the stock change over a timed interval.
- [ ] **03.02 · Predictable construction costs** — Record the quoted and deducted price of the first and second site.
- [ ] **03.03 · Site-specific yields** — Compare preview yield and completed output at two sites with the same staffing.
- [ ] **03.04 · Correct placement and rejection** — Try a blocked tile, then a valid plot. Check the number of resulting buildings.
- [ ] **03.05 · Meaningful tradeoff or opportunity cost** — Compare keeping supplies for reinforcements with spending them on a work.
- [ ] **03.06 · Handling a shortage** — Start one resource short and verify the remedy and unchanged balance after refusal.
- [ ] **03.07 · Queue and delivery accuracy** — Trace two queued purchases and one delivery by ID and time. Reconcile each payment once.
- [ ] **03.08 · Capacity and stockpile feedback** — Fill a store and compare the displayed cap with actual retained goods.
- [ ] **03.09 · Recovery from a poor choice** — Cancel a bad placement, then recover from a destroyed site at the stated price.
- [ ] **03.10 · Late economy or investment viability** — Compare a guild bill with the keep, pay or decline, then check the shared cap after reload.

</details>

<details>
<summary>04 · Tactical combat</summary>

- [ ] **04.01 · Target acquisition and orders** — Select a visible camp and confirm its target ID before contact. Repeat on the guard.
- [ ] **04.02 · Formations hold or move as ordered** — Compare Ranks, Line, Column and Wedge. Check valid destinations on a narrow crossing.
- [ ] **04.03 · Counterplay and unit roles** — Replay the same engagement with a different unit mix and explain the result.
- [ ] **04.04 · Useful general leadership** — Compare ordinary Rally, Courage and Discipline for allies inside and outside the radius.
- [ ] **04.05 · Control transitions** — Move between the map and first person. Hold must cancel the pending field order.
- [ ] **04.06 · Telegraphs and opportunity to react** — Record the warning frame, response time and consequence of an early or late reaction.
- [ ] **04.07 · Responsive strike and defence** — Try a timely defence and a late input. Match each to visible feedback.
- [ ] **04.08 · Convincing impact and recovery** — Inspect contact and recovery frames. Each accepted strike resolves at most once.
- [ ] **04.09 · Terrain or positioning matters** — Compare the same approach on open ground and across a blocked river.
- [ ] **04.10 · Legible resolution and aftermath** — Match the battle report and remaining companies to losses, loot and camp credit.

</details>

<details>
<summary>05 · Maps and naval logistics</summary>

- [ ] **05.01 · Map scale and layout variety** — Compare Small and Grand on both layouts. Preserve seed and starting position.
- [ ] **05.02 · Connected water worth exploring** — Trace a continuous charted route from harbor to a newly revealed stop.
- [ ] **05.03 · Fair access from spawns** — Check each starting claim for resources, a possible harbor and access to rivals.
- [ ] **05.04 · Distinct terrain costs** — Time equal-length journeys over two terrain types and record path choices.
- [ ] **05.05 · Discovery payoff** — Find a new site, take the reward and revisit it to check for duplicate payment.
- [ ] **05.06 · Harbor siting and eligibility** — Attempt an invalid harbor and then a legal one. Compare the quoted and paid cost.
- [ ] **05.07 · Vessel differentiation** — Use a cutter for scouting and a barge for transport or trade. Verify available orders.
- [ ] **05.08 · Troop transport and landing** — Board, reload and land during a discovery. Match the passenger ID to the troops ashore.
- [ ] **05.09 · Route risks and trade economy** — Compare both route legs, equal fares and unavoidable risk. Verify the first delivery notice.
- [ ] **05.10 · Invalid order recovery** — Reject a blocked shore, then retarget. The old warning clears and cargo remains intact.

</details>

<details>
<summary>06 · Opponent AI and fairness</summary>

- [ ] **06.01 · Opening protection and fairness** — Compare the time of first pressure with the starting protection on each difficulty.
- [ ] **06.02 · Knowledge constrained by scouting** — Change only unseen guards or a fort and compare the available information.
- [ ] **06.03 · Credible economy** — Trace one rival purchase to available resources and any difficulty bonus.
- [ ] **06.04 · Rival personalities vary** — Compare two rival personalities on similar starts and record their first commitments.
- [ ] **06.05 · Gradated difficulty pressure** — Log first warning, first contact and response window on each difficulty.
- [ ] **06.06 · Adaptive response to threat** — Alter the player threat from the same checkpoint and compare the rival reaction.
- [ ] **06.07 · War follow-through** — Follow a declared war to an attack, retreat or settlement with a recorded cause.
- [ ] **06.08 · Credible defense** — Compare the response to a defended and an unguarded settlement.
- [ ] **06.09 · Treaties and diplomacy honored** — Observe a pact or truce through its stated end and check both parties.
- [ ] **06.10 · Competitive alternate win paths** — Record competing road progress and final outcomes on unmodified seeds.

</details>

<details>
<summary>07 · Onboarding and feedback</summary>

- [ ] **07.01 · Setup and choices explained** — Ask a newcomer to identify the selected map, pace and goal before starting.
- [ ] **07.02 · Findable next action** — Pan the scout offscreen and observe how the player recovers the target.
- [ ] **07.03 · Guided first build** — Complete the first placement on touch and confirm the intended site and cost.
- [ ] **07.04 · Army or research onboarding** — Find training or research unaided and identify when it completes.
- [ ] **07.05 · Visible immediate response to input** — Record the first frame of accepted order feedback after a single input.
- [ ] **07.06 · Reason and remedy for unavailable action** — Attempt a locked action, follow the explanation and try again.
- [ ] **07.07 · Useful context after interruption** — Interrupt the lesson and reload. Confirm the target, pause state and next step.
- [ ] **07.08 · Timely threat and opportunity guidance** — Open a raid warning. Check the correct camp or hired raid with and without troops.
- [ ] **07.09 · Clear route to story or quests** — Find the optional story objective and distinguish company, guard and camp credit.
- [ ] **07.10 · Understandable victory goals and progress** — Read chapter and victory progress before and after skipping the optional camp.

</details>

<details>
<summary>08 · Controls and save reliability</summary>

- [ ] **08.01 · One-press touch input** — Tap a Banner once during redraw. Verify one selection and one order.
- [ ] **08.02 · Mouse or keyboard parity** — Repeat the same action by mouse and keyboard. Compare selected company IDs.
- [ ] **08.03 · Reliable selection and cancellation** — Recall a saved group, cancel an order and verify earlier assignments.
- [ ] **08.04 · Rapid repeated actions** — Double-tap recruitment or placement during redraw and check the intended charge.
- [ ] **08.05 · Remapping and controller handling** — Remap input, reconnect and verify bindings after restart. Log physical testing separately.
- [ ] **08.06 · Pause or mode changes** — Pause, choose a formation, change view and resume. Verify order timing.
- [ ] **08.07 · Accurate save and resume** — Compare saved Banner membership, recruit assignment, rally point, passenger and training on reload.
- [ ] **08.08 · Recovery from interruption** — Interrupt a pending departure and resume. Verify the most recent accepted checkpoint.
- [ ] **08.09 · Failure or stale checkpoint safety** — Use isolated profiles to test denial, malformed recovery and two competing writers.
- [ ] **08.10 · Destructive action protection** — Cancel deletion, leave Settings and revisit after a delay. Confirm the save survives.

</details>

<details>
<summary>09 · Visual clarity</summary>

- [ ] **09.01 · Readable text and contrast** — Inspect stock labels, costs and warnings at native size in daylight and rain.
- [ ] **09.02 · Icon recognition and sizing** — Identify the selected unit and control icons without relying on color alone.
- [ ] **09.03 · Layout alignment** — Inspect rows and navigation after rotation, resizing and higher display scaling.
- [ ] **09.04 · Clear visual priorities** — Check that a warning leaves its target and next action visible.
- [ ] **09.05 · Useful map area and terrain legibility** — Reach a river bend and a legal build tile with the panel open.
- [ ] **09.06 · Units and selections distinguishable** — Tell the selected Banner, its destination and a hostile company apart at two zoom levels.
- [ ] **09.07 · Small phone portrait** — At 320 × 568 and 390 × 844, confirm text, one Resume and reachable Build controls.
- [ ] **09.08 · Short landscape** — At 568 × 320 and 844 × 390, rotate during placement and confirm the intended tile.
- [ ] **09.09 · Tablet or desktop** — Inspect 768 × 1024, 1024 × 768 and 1366 × 768. Reach the final action in each panel.
- [ ] **09.10 · Dense menus and artwork fit** — Populate Army and Fleet. Inspect clipped portraits, costs, risk notices and scroll endpoints.

</details>

<details>
<summary>10 · Sound and atmosphere</summary>

- [ ] **10.01 · Music audibility and continuity** — Record audible music across setup, a match and a view change.
- [ ] **10.02 · Adaptive musical cues without chatter** — Trigger danger twice and listen for abrupt restarts or repeated cues.
- [ ] **10.03 · Spatial weather atmosphere** — Compare wind, rain and shore ambience while moving away from water.
- [ ] **10.04 · Nonrepetitive weather or environment** — Listen across several weather cycles and note any conspicuous repeating loop.
- [ ] **10.05 · Day/night coherence** — Match the scene and ambient mix at dusk and after nightfall.
- [ ] **10.06 · Combat cues** — Count audible acknowledgments for one accepted order, a canceled order and a redraw.
- [ ] **10.07 · Event or story identity** — Play a story event and identify its cue against ordinary gameplay.
- [ ] **10.08 · Response to game state changes** — Pause during a storm, switch views and resume. Record overlap or missing audio.
- [ ] **10.09 · Mix clarity and dynamics** — Measure signal levels and listen for obscured orders or distortion on two outputs.
- [ ] **10.10 · Settings and mute reliability** — Mute, reload and unmute. Check saved levels, silence and equivalent text cues.

</details>

## Human playtest

| Step | Protocol |
| --- | --- |
| Recruit | Plan eight first-time Hearth & Crown players. Within each RTS experience group, randomly allocate two to baseline f7c04ab and two to the frozen candidate. Use anonymous participant codes. |
| Set up | Use fresh profiles and comparable phones. Start Valley, seed 1739, Small, Short, Knight, tutorial on, the same view and 1× speed. Allow ten minutes, including the option to stop early. |
| Read aloud | “Build a town you would want to defend. Stop whenever you like.” Avoid pointing or naming the target. Record any help and when it was given. |
| Observe | Record the first intended action and its result, deliberate scout targeting before damage, time to recover, idle intervals and an unprompted choice. Keep wall time separate from game time. |
| Ask | “What happened to the scout?” “What would you change next time?” Offer exit, five more minutes or a fresh start on Straits with equal effort. Record the actual action and the reason. |
| Interpret | The study proposes a signal of at least three of four candidate players targeting the scout unaided and explaining the result. Report exits, continued play and fresh starts by build. Keep refusals, missing sessions and assistance visible. Repeat if the cue still confuses players. |

## Hardware checklist

For each installed build, launch offline, open the policy, play both views and save. Background briefly and for ten seconds, force-stop after a checkpoint, restore and update in place. Test canceled and confirmed deletion on disposable data. Play one unaccelerated campaign and log frame pacing, heat, battery, memory and audio issues where measurable.

| ID | Hardware | Platform | Check |
| --- | --- | --- | --- |
| D01 | iPhone | iOS | Rotate through both views. Test safe areas, simultaneous turn and movement, haptics and a storm on the phone speaker. |
| D02 | iPad | iPadOS | Rotate and resize during Build and Banners. Confirm map reachability, controller recovery and saved selection. |
| D03 | Android phone | Android + WebView | Try gesture navigation, Back, haptics and screen lock. Log thermal behavior and any lost audio on resume. |
| D04 | Android tablet | Android + WebView | Resize during a fleet order, retarget after a rejected shore and resume after backgrounding. |
| D05 | Windows x64 | Windows + MSIX | Check installed save location, high DPI, fullscreen, sleep, second launch, shortcut behavior and an in-place upgrade. |
| D06 | Apple silicon | macOS + sandbox | Inspect helper entitlements and save location. Check sleep, relaunch and the native arm64 slice. |
| D07 | Intel Mac | macOS + sandbox | Verify the x64 slice, display scaling, keyboard controls, audio recovery and save retention across updates. |
| D08 | Xbox controller | Windows + macOS | Try USB and Bluetooth. Verify stick and trigger input, remapping after restart, disconnect during movement and neutral reconnect. |
| D09 | PlayStation controller | Windows + macOS | Repeat USB and Bluetooth checks on both platforms. Log the exact model and transport for each run. |

## Reproduce a check

Use the commands below from the repository root. Run the focused checks during development and the complete suite on the frozen build. For each live browser job use an isolated output directory and available port. Report failures in test tooling separately from confirmed game failures.

| ID | Check | Command | What to retain |
| --- | --- | --- | --- |
| R01 | Baseline and candidate | `npm ci && npm run build` | Use Node 24 in separate clean checkouts. Record the commit and digest of each build. Use a fresh browser profile, unused port and separate output directory for each run. |
| R02 | First order and camp | `npm run test:camps && npm run test:combat` | Use Valley seed 1739, Small, Short, Knight. At the first march try tile (3, 3), wait and pan. Log the target before damage. Compare the tutorial with the staged camp checks. |
| R03 | Camp discovery | `npm run test:scout` | In a separate controlled Chapter 2 case, reveal only the farther camp at Valley (14, 10) or Straits (25, 4). Try no troops, a selection, an embarked company and a hired raid. The scout test covers camera follow. Check the camp cases manually. |
| R04 | Banners and training | `./node_modules/.bin/tsx scripts/general-camp-check.ts` | Also use Army to save three groups. Set a shape and recruitment target, train and reload, then move and clear the rally point. Record IDs before and after boarding. Test the general’s Rally separately. |
| R05 | Safe trade and boarding | `./node_modules/.bin/tsx scripts/trade-safety-check.ts && npm run test:navy && npm run test:transport` | Run the controlled equal-fare case and a natural voyage. Compare outbound and return legs, discovery and landing notices, and account balances. |
| R06 | Roads and economy | `npm run test:strategy && npm run test:strategy-ui && npm run test:story` | Use two fresh starts and one resumed checkpoint. Record actual prices, refusal, separate story credit and replay outcomes. |
| R07 | AI and terrain | `npm run test:terrain && npm run test:campaign` | Repeat the full simulation below on each difficulty. Record seeds, warnings, decisions, completion and any stalled match. |
| R08 | Campaign sample | `DIFFICULTY=0 ./node_modules/.bin/tsx scripts/campaign-check.ts --full` | Repeat with DIFFICULTY=1 and DIFFICULTY=2. Label computer-controlled players and accelerated time. |
| R09 | Input and saves | `npm run test:first-tap && npm run test:controller && npm run test:storage` | Compare touch, mouse, keyboard and simulated controller inputs. Use an isolated profile for storage damage. Repeat reconnection on hardware. |
| R10 | Views and sound | `npm run test:viewport && npm run test:audio && npm run test:storm` | Inspect full-size images and listen to rendered audio. Keep measured audio and listening notes separate. |
| R11 | Browser example | `VIEW=3d VW=844 VH=390 DPR=1 PORT=48211 OUT=/tmp/hc-camp-3d node scripts/qa.mjs scripts/camp-e2e.mjs` | Repeat in 2D at 320 × 568 with a new port and output directory. Label seeded fixtures, software rendering and any time skips. |
| R12 | Mobile packaging | `node scripts/mobile-preflight.mjs --smoke` | Record payload digest and offline browser output. Native compilation, signing and tests on installed devices remain separate. |
| R13 | Desktop packaging | `npm --prefix desktop ci && npm --prefix desktop test` | On a graphical desktop, run npm --prefix desktop run smoke and npm --prefix desktop run smoke -- 3d. Record the renderer and tested package. |
| R14 | Final regression | `npm test` | Run from the game root on the release revision. Preserve failed commands and retest logs. Confirm the same web release on GitHub and Vercel. |

## Release decisions

December 22 is a decision point. Evaluate web, human evidence and each native platform separately. Hold a release when a core action fails, data is at risk or required evidence is missing.

| ID | Decision | Owner role | Evidence required | If evidence is missing |
| --- | --- | --- | --- | --- |
| G1 | Candidate integrity | Release QA | Record a revision and build digest. Close all P0 items through W16 with fresh evidence. Any crash, lost save, duplicate spend or blocked core order holds the candidate. | Reproduce on a clean profile, fix and rerun the failed case and adjacent actions. |
| G2 | Independent review | Independent QA | Collect all ten reviews and their evidence on the frozen build. Apply the independent review policy. Require a clean full regression run and zero unresolved core blockers. | Preserve old evidence by revision. Review the repaired candidate afresh and record omissions. |
| G3 | Human playtest | Research | Report the eight planned sessions by group. Use the scout signal and voluntary next actions to choose what to change. A small sample supports design decisions only. | Keep untested claims open. If the scout remains unclear, revise the cue and repeat with fresh players. |
| G4 | Web release | Release lead | After G1 and G2, publish the tested source and assets to GitHub main under the release policy. Match Vercel to the same revision. Check both live views at phone, tablet and desktop sizes, including landscape. | Record the missing destination or failed view. Resolve it and recheck the deployed revision before announcing a release. |
| G5 | iOS and iPadOS | Mobile release | Confirm seller, ID, profiles and version. Archive in Xcode, validate and test via TestFlight on iPhone and iPad. Check the signed build, privacy, ratings and actual listing captures. | Obtain missing access and device evidence. Keep App Review and its decision separate from packaging. |
| G6 | Android | Mobile release | Build and lint with the Android SDK. Verify the signed bundle, update path, Data safety, ratings, screenshots and account-specific Play testing requirements. | If the closed-test rule applies, verify 12 continuously opted-in testers for 14 days before requesting production access. A fresh test extends beyond this sprint. |
| G7 | Windows | Desktop release | Confirm Partner Center identity, supported OS range and capability rationale. Test a trusted MSIX on Windows x64, including upgrade, controllers and offline launch. Retain certification kit results. | Keep the unsigned preview in testing until identity, installation and certification evidence exist. |
| G8 | Mac App Store | Desktop release | Build the universal app with the Mac App Store runtime. Check signed helpers, sandbox, save location, controllers and updates on Apple silicon and Intel. Validate the installer and test via TestFlight. | Obtain a Mac, profiles, identities and hardware access as needed. Record the store review outcome separately. |

After publication, check [production 2D](https://heart-and-crown.vercel.app/?view=2d) and [production 3D](https://heart-and-crown.vercel.app/?view=3d). Record the GitHub commit, deployment URL, bundle identity and both captures. List any unfinished destination explicitly.

## Beyond this week

After December 22, carry unresolved issues with a role, dependency and retest trigger. Verify seller access, signing, privacy disclosures, ratings, artwork rights, support and listing assets for each store. Track submission, review and approval separately. Use a larger follow-up study for retention or balance claims.
