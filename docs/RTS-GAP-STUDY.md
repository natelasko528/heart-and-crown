# Hearth & Crown • One week of RTS improvements

**Start with the first bandit.** The steward asks for an attack, yet the lesson can congratulate a player who never gave that order. The next bandit objective can overlook a camp the player has already discovered. Fixing those two moments would let a player learn a command, see what it did and choose when to use it again.

This study covers the [ten review tasks](RTS-REVIEW.md) on the baseline commit `f7c04ab`. The proposed changes and human tests below are unscored. Rerun the cases on the release candidate.

## Where the lesson breaks

Browser checks used a frozen local build, Chromium with emulated viewports at device scale 1, Valley seed **1739**, Small, Short, difficulty 1, tutorial on. I followed the [browser journey](../scripts/e2e.mjs) through the first march, with extra captures and observations of game state. The game ran at its own 3× setting during combat. No simulation skips were used in these browser runs.

| Check | Observed result |
| --- | --- |
| Tap the target in 2D | At 320 × 568 by touch and 1366 × 768 by mouse, targeting the projected centre of the scout issued an attack. Both runs completed all 14 lessons. At phone size, a gold objective ring and green move marker overlapped the red ring named by the steward. The script knew the target coordinates. |
| Wait instead of tapping | On the 320 × 568 phone, march to tile (3, 3) and give no further input. The scout spawned on that tile. The order changed from move to hold. Lesson 11 advanced to “Well struck” in about **2 seconds** of real time, from game time 27.2 to 32.8 seconds. |
| Lose sight of the scout | Pause before that march and drag left about 176 CSS pixels. The scout moved from screen x = 114 to x = −62. The steward still said to tap the red ring, with no way to recenter it in the prompt. The clock stayed paused. |

The 320 × 568 3D run used SwiftShader. The first run measured a 42.24-pixel compass against the 44-pixel check. Waiting 1.2 seconds after closing the camera controls cleared that check. On the retry, the scout was gone by the time the script read the target after taking screenshots, and the script stopped at lesson 12. The extra captures affect timing. This run does not establish physical phone performance.

**Why it happens**

[Scout placement](../src/sim/sim.ts) favours a distance from the rally area. The keep can fire within 3.3 tiles. On this start the scout was 2.83 tiles from the keep. The [steward](../src/ui.ts) checks whether the scout is gone. The [existing test](../scripts/e2e.mjs) accepts an absent target or an attack order. Neither check proves that the player issued the command.

To isolate the keep, I generated seeds 1–100 on each layout with the settings above. For each fresh state, I called `spawnTutorialBandit` immediately, added no troops or buildings and ran up to 50 calls to `step`. **10 of 100 Valley scouts and 8 of 100 Straits scouts** began inside keep range. All 18 disappeared at 6.4 game seconds. The others survived the 10-second check. This deliberately skips town construction and measures a placement risk. Actual player frequency is unknown.

### Three different bandit goals

| Player intent | What the baseline measures | What the player should see |
| --- | --- | --- |
| Learn the attack command | The tutorial scout disappears. | “Tap the marked scout.” Then “Attack ordered” or, when another defender wins first, “Your defenders stopped the scout.” |
| Finish the optional Chapter 2 objective | The player's credited camp count rises above its chapter baseline. The realm dealing the most damage gets credit. Loot is shared by damage. | “Burn a camp · optional.” Explain shared credit in the result. A guard, a ruin and an active bounty have different conditions. |
| Fulfil a Drowned Bell battle pledge | The pledge counts defeated companies, including outlaw companies defeated while pledged. | “Defeat a company. Bandits count.” Keep story credit separate from camp damage. |

The rules live in [missions](../src/sim/missions.ts), [combat and rewards](../src/sim/sim.ts) and [story progress](../src/sim/saga.ts). The suggested wording is illustrative.

**Camp fixture**

On fresh Small, Short, difficulty 1 games with tutorial off, I set `missionState(s).ch = 1`, marked only the second-nearest camp explored and read `objectiveStep(s, 'fight')`. The [survey](../src/atlas.ts) lists explored camps. In both fixtures the objective still claimed the bandits were hidden. The helper chooses the closest camp before checking exploration.

| Seed 1739 | Home | Hidden nearer camp | Discovered camp the help should show |
| --- | --- | --- | --- |
| Valley | (5, 5) | (14, 2) | (14, 10) |
| Straits | (10, 4) | (17, 8) | (25, 4) |

I repeated the Valley fixture at 320 × 568 in 2D after skipping the tutorial and pausing. With zero companies, the hidden case opened Army while telling the player to tap troops. Revealing the nearer camp changes the hint to “Attack with all” even with zero troops. The 320-pixel view cut the hint off at “Two companie…” while the [target bar](../src/ui.ts) showed “No army” and the unseen guard count. With troops available, its action label is “Attack”. Selecting a company first makes a tap on the camp issue an order immediately. The help should describe the action the current selection actually allows.

## Lessons from shipped games

These first-party sources document design choices. Their effects on Hearth & Crown are hypotheses to test.

- [Age of Empires IV on Xbox](https://www.ageofempires.com/age-iv-on-xbox-accessibility-options/) makes tutorials available on demand and offers strong contrast and adjustable camera movement. A returning player here should be able to find the scout again without an involuntary camera jump.
- [Age of Empires II: Definitive Edition on Xbox](https://www.ageofempires.com/learn-to-play/controlling-your-empire-gathering-resources-xbox/) pairs the idle worker count with quick selection. Its [site commands](https://www.ageofempires.com/learn-to-play/match-goals-advanced-controls-xbox/) change with the target under the cursor. Our steward can use the same facts as Army and Fleet to pick one useful next action.
- [Relic and Hardlight on Company of Heroes 3](https://news.xbox.com/en-us/2023/09/07/company-of-heroes-3-console-interview/) describe tactical pause and limiting visible commands to the selected unit. Here, a paused order needs to tell the player what will happen on Play while leaving the destination visible.
- [StarCraft II 5.0.13](https://news.blizzard.com/en-us/article/24078322/starcraft-ii-5-0-13-patch-notes) pairs a situational alert with a clearer targeting line and target. [Patch 5.0.12](https://news.blizzard.com/en-us/article/24009150/starcraft-ii-5-0-12-patch-notes) standardised transport symbols on large minimaps. Give the scout and the passenger a distinctive, legible mark that survives zooming out.
- [Shiro Games on Northgard](https://store.steampowered.com/app/466560/Northgard/) links winter preparation and job assignments to four victory paths. Show how a trip for loot affects the player's chosen plan and the food left at home.
- [World’s Edge on Age of Empires Mobile](https://www.ageofempires.com/news/a-brand-new-take-on-a-strategy-classic-age-of-empires-mobile-launches-worldwide/) describes real-time control of multiple troops in changing weather and ambient shore and wind sounds. Test whether the command cue in our existing storm mix remains distinguishable on a phone speaker.

## Four ideas in the field

The examples below informed the current game. None establishes how popular a feature is among Hearth & Crown players. The [sprint](SPRINT.md) includes a separate player study.

| Reference | Hearth & Crown decision | What to watch during a match |
| --- | --- | --- |
| [Warcraft III hero progression and nearby bonuses](https://warcraft.wiki.gg/wiki/Hero_(Warcraft_III)) as described by the community wiki | A first camp victory earns a leadership choice. Courage restores more morale. Discipline restores more cohesion. A player can change the choice between Rallies. | Do players recognize when to bring an officer forward and which bonus their troops need? |
| [StarCraft manual, Grouping Units](https://ftp.blizzard.com/pub/misc/StarCraft.PDF) | Three named banners keep the same companies across selection changes and voyages. Number keys recall them. Shift saves them so browser tab shortcuts remain free. | Can a player move one group and respond to a raid with another without dropping the first order? |
| [Medieval II Total War manual, Battles and Formations](https://support.feralinteractive.com/docs/en/medieval2/latest/steam/manual/) | Ranks, Line, Column and Wedge rotate to the direction of travel. The game checks reachable destinations for each slot. | Does a shoreline change the player's choice of formation? Note where the shape breaks at obstacles. |
| [Age of Empires II, Controlling Your Empire](https://www.ageofempires.com/learn-to-play/controlling-your-empire-gathering-resources/) | Combine group actions, formation selection and reinforcement orders in the Army panel. A rally point sets the destination. A separate switch assigns recruits to a banner. | Can a player reinforce one group while keeping another at the gate, by touch alone? |

The reference for group selection and the formation manual describe keyboard and mouse play. The compact touch panel, saved passenger membership and camp reward are local choices. Record a successful order and a recovery attempt for each in the [field guide](FIELD-GUIDE.md#banners-and-reinforcements).

## One-week plan and acceptance checks

**Days 1–2** cover the scout, target marker and offscreen recovery. **Day 3** covers the camp, selection and reward text. **Day 4** covers regression tests and the first human sessions. **Day 5** covers fixes, retesting and results. Keep the existing economy, art, victory paths and save format. If time runs short, defer the extra replay and fleet labels and retain their tests.

| Review task | Proposed change | How to check it |
| --- | --- | --- |
| 01 · Fun and pacing | Pause once for the first attack prompt. Show Play after the order and allow the player to resume at any point. If the scout dies automatically, explain why and offer a retry or continue. | Repeat the wait case at 1× and 3×. Count deliberate orders, accidental completions and time spent waiting. Run the human test below. |
| 02 · Strategy and replayability | In the existing [replay goal](../src/challenge.ts), keep the chosen victory path visible when an optional camp appears. | Replay the seed for Sword and Spire. Clear the camp on one run and skip it on the other. Verify chapter progress, the road switch cost and both saved records. |
| 03 · Economy and construction | Quote the whole potential camp hoard, **80 gold and 50 food**, separately from any timed bounty. Show the player's actual share afterward. | Compare balances before and after a solo clear and a shared clear. Isolate income, try an expired bounty, then check an affordable build and a one-resource shortage. |
| 04 · Tactical combat | Prefer scout spawns outside keep range and off the current march destination. Show Wall only as advice when it is usable. | Capture the accepted attack and target ID before damage. Compare Wall at contact against holding the same position without it. Check the fight report and a crowded-start fallback. |
| 05 · Maps and naval logistics | If the only company is aboard, point to its barge and Land, as the rival-court objective already does. | On both layouts, trade, load, try an invalid shore, retarget and land. Verify the same company resumes on land and no extra training cost appears. |
| 06 · Opponent AI and fairness | Limit camp odds to visible defenders. Show “Guards unknown” when a discovered site leaves sight. Keep raid warnings tied to the threatened building. | Change only hidden guards and compare the visible text. Then reveal them. Log warning, response and outcome on all three difficulties, with and without defence. |
| 07 · Onboarding and feedback | Prefer known camps. With none known, route to Scout, Land or Train according to the roster. Put the exact on-screen verb first so it survives truncation. | Repeat both fixtures. Exercise zero troops, selected troops, deselection, a rival clearing the last camp and a ruin. Verify the bonus never blocks Chapter 2. |
| 08 · Controls and saves | Make “Find scout” change only the view. Rebuild the cue from the saved scout and active order on resume. | Pan, cancel, save, reload, recenter and tap once. Check one target, one order and preserved pause. Run storage denial, interrupted write and conflicting-tab checks. |
| 09 · Visual clarity | Put a single named marker above the scout, replace the move marker at the same point and reserve space inside the existing steward strip for recovery. | Inspect both views at 320 × 568, 568 × 320, 390 × 844, 1024 × 768 and 1366 × 768. Test marker centre and edges after rotation, zoom and redraw. Check contrast without colour or motion cues. |
| 10 · Sound and atmosphere | Use one existing confirmation cue per accepted order. Keep the text equivalent through pause and mute. | Compare daylight, night, rain and storm in both views. Count duplicate cues on redraw, test pause and mute, then listen on a phone and headphones. |

## Does anyone want another go?

Recruit eight first-time players, half familiar with RTS games. Within each experience group, randomly assign two people to the baseline and two to the candidate. Use fresh profiles and comparable phones. Start everyone on seed 1739 at normal speed with the same starting view. Say “Build a town you would want to defend. Stop whenever you like.” Allow ten minutes. Avoid naming the bandit, pointing or correcting. Log any assistance.

Record the first intended order, its result, time to recover after a mistake and any unprompted choice. Ask “What happened to the scout?” and “What would you change next time?” Offer an equally easy exit, five more minutes or a fresh start on Straits. Record what people actually choose and whether they change their plan. Ask about the moment that drew them in or made them stop.

A useful signal would be at least three of four candidate players deliberately targeting the scout unaided and explaining the result. Report voluntary second starts and continued play separately for both groups, with reasons. Eight sessions can expose confusion. Enjoyment, retention, hardware performance and listening quality remain unmeasured here. A release assessment still needs the independent evidence in the [review plan](RTS-REVIEW.md).
