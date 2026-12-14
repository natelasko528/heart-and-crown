# Hearth & Crown · 13 December 2026

The current [ten-part RTS review](RTS-REVIEW.md) covers fun, strategic play and the reliability of the game. The results below document an earlier review.

**Recommendation — continue closed playtesting.** The web build is playable. Public launch still needs real player sessions, hardware profiling, native checks and store preparation.

## Six rounds of playtesting

Each round had three fresh agents, separate game copies and isolated Chromium sessions. The visual reviewer inspected screenshots without source access. The interaction reviewer played through the tutorial, fleet orders and replay using browser input. The save reviewer tested failures and read the persistence code. Reviewers did not see previous scores or the target. The lowest score determined the round result. Passing required complete evidence, at least 9/10 in each category and no unresolved blockers.

| Round | Web build | Visual UX | Interaction | Save integrity | Lowest |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | `81e0c36ea317` | 8 | 7 | 6 | 6 |
| 2 | `946f32a3f047` | 9 | 9 | 7 | 7 |
| 3 | `976c0e684103` | 9 | 9 | 7 | 7 |
| 4 | `f1cd9511359b` | 9 | 9 | 8 | 8 |
| 5 | `cc939b7df281` | 9 | 9 | 6 | 6 |
| 6 | `2887bc6dbb80` | 9 | 9 | 6 | 6 |

**Round six scored 6/10 and missed the 9/10 target.** It tested [the build that shipped after round five](https://github.com/natelasko528/heart-and-crown/commit/937c55f3ad2f8bb77f29eeffd206397994bf692c). The two earlier failure cases passed. Additional tests exposed two more ways to lose a save. Targeted retests of the repairs are separate from the blind scores.

### Round six findings

- **Visual UX, 9/10.** All eight requested screens fit at 320×568, 390×844 and 1280×800. The reviewer checked scroll endpoints and all five Build pages. After review, the phone Fleet panel exposed 32 more pixels of the river at 320×568. Army cards gained more room between costs.
- **Interaction, 9/10.** Two 390×844 journeys covered all 14 tutorial steps, invalid order recovery, trade, paused save and reload, report, history and replay. Four canceled demolition prompts left the harbor intact. Two quick taps queued one cutter at a cost of 45 timber and 20 gold. One demolition prompt took 548 ms to appear. Repeats took 46–92 ms.
- **Save integrity, 6/10.** The reviewer reproduced deletion after cancellation while the browser was waiting for another tab. A second test replaced the first map site in a recovery copy with a null value. The trial simulation stopped at three ticks. The fourth tick crashed after the recovery copy had already replaced the good save.

### Repair checks for build `0b93a9300e10`

- Cancel, Back and closing Settings invalidate the original deletion request. Opening another prompt does not revive the previous request. The save and the active game survived the delay.
- Recovery validates map objects and exercises a full simulation second on a copy, including less frequent updates. Tests injected damaged sites, camps, projects and combat records. The original save stayed byte-for-byte identical and playable. Nine campaigns reached chapter five while testing restoration at regular intervals.
- Reloading while Save and leave was pending previously returned tick 7 instead of tick 20. The game now stages that checkpoint on page exit. The reload test recovered tick 20.
- In a separate two-tab stress test, 7 of 40 deliberately simultaneous pairs initially reported two successful saves. The browser could delay updates between tabs even when their callbacks were serialized. The game now compares a shared revision in an IndexedDB transaction. With the repair, all 70 pairs had one successful writer, a conflict warning for the other tab and the winning checkpoint on disk. Half ran with Web Locks disabled. These deliberately forced races cannot establish how often players encounter a conflict.

### Changes in rounds one through five

1. The opening briefing gained room for its controls. Menu and Build gained navigation cues. A repeat tap could buy instant construction for 40 gold after building a harbor. The same two taps now pay for one harbor and leave the gold intact. Concurrent saves check their starting checkpoint under a shared lock.
2. A slower repeat tap could reach the demolition prompt. New harbor actions now ignore rapid repeat taps. Choosing a valid patrol, trade or building target clears the old warning. Closing or reloading between autosaves can recover a pending checkpoint. A tab with an old save cannot erase a newer one.
3. Temporary recovery data could restore a turn the player had explicitly discarded. It is now cleared on failed writes and discard. Long desktop panels gained navigation cues.
4. Players can leave without saving when the browser denies storage and there is no pending recovery copy. A page count tracks the phone Build cards. The empty Fleet panel no longer suggests scrolling through blank space. This version introduced an empty IndexedDB store for browsers without Web Locks. Round six added the shared revision.
5. A delayed exit returned a player to the title with tick 7 saved after play had resumed to tick 23. The exit now pauses the game, and returning to play cancels the pending departure. The retest advanced from tick 11 to 17 and then persisted tick 17. A second test injected a broken recovery record with a null camp. The game now checks a recovery candidate on a copy before replacing the last good save. The original checkpoint remained identical and playable.

### Coverage and limits

The fifth visual review covered 34 screens including scroll endpoints across 320×568, 390×844 and 1280×800. The interaction review completed the 14-step tutorial, invalid order recovery, trade, a paused save and reload, end report and replay. Canceling harbor placement spent nothing. Retrying cost only 50 timber and 15 stone. Sampled controls responded in 13–243 ms and entering the valley took 1.3 seconds in that session.

On the 320-pixel phone, the Build arrows reached all 15 cards across five pages and returned to the starting page. Additional checks included 44 phone layouts, 48 camera angles, 468 generated maps with 1,716 starts and nine campaigns reaching chapter five. The 3D river journey used software WebGL and checked the rendered harbor, cutter and barge, a save during trade and the payout on return. See the [QA harness](../QA.md) for the repeatable checks and the [field guide](FIELD-GUIDE.md) for player instructions.

Browser tests used emulated devices and accelerated long simulation waits. The storage failures were deliberately induced. These checks do not measure how often a failure occurs in everyday play. Physical devices, abrupt OS termination and human play sessions remain open.

## Woodlands, highlands and fleets

The previous Vercel checks for the [3D game](https://heart-and-crown.vercel.app/?view=3d) and [2D game](https://heart-and-crown.vercel.app/?view=2d) used build `81e0c36ea317`. The [field guide](FIELD-GUIDE.md) explains terrain speeds, visibility, harbor placement, patrols and trade. Existing realms keep their maps. For a repeatable river start, use a small map with seed 1739 and place a harbor two tiles south of the keep.

- **Production checks** included 31 byte-for-byte file comparisons and an offline launch from the live service worker, with 366 cached files including all six shipyard assets. At 390 × 844 in Chromium, the public site completed a harbor build, both launches, patrol and trade orders, a save during a voyage, reload and a single payout on return in each view. The 3D check also read back the rendered harbor, cutter and barge.
- **Visibility and motion** checks covered 48 camera angles, changes in elevation, moving formations, ships and hidden units. In a dense scene all 83 trees and 13 rocks stayed in place. An unseen hostile formation produced the same frame as an empty tile. Both views passed pause, resume, damage and reduced-motion checks.
- **Map generation** passed the extended check on 6,444 maps with 23,628 starting claims. Each had starting resources, a harbor site and connections between keeps over land and between harbors by river. Each player's opening view allowed a trade route. In a separate marching test, 72 routes reached their destinations without stepping onto deep water.
- **Regression checks** included nine simulated campaigns, terrain, combat, navigation, art assets, 44 phone layouts, old saves and recovery from malformed saves. Browser journeys completed the 14-step tutorial, survey, edict, save, reload, report, history and replay. They accelerated the simulation after reloading. The final phone styling enlarged the ship portrait target and kept warnings clear of the keep marker.

These checks used Chromium with emulated touch screens and software WebGL. Physical iOS and Android tests, hardware profiling and human balance sessions remain open.

## Mobile combat update

The earlier mobile combat release used build `1ef2fb14ab0a`. The [field guide](FIELD-GUIDE.md) covers the controls and formation rules. The production index, service worker, manifest, scripts, styles, privacy page, model bundle, texture maps and thirteen sprite sheets matched the local files in 25 byte comparisons. Chromium cached 360 requests and started a new 2D game offline from the live site.

### Phone measurements

We sampled the screen on a 10-pixel grid in a 320 × 568 Chromium touch viewport, checking which points hit the map canvas. Each pair shows a scripted tutorial state in the previous release and in the revised interface. This measures map input area, which depends on the current cards, events and screen size.

| State | Previous | Revised |
| --- | ---: | ---: |
| Welcome | 47% | 61% |
| Build | 22% | 38% |
| Army | 16% | 38% |
| Selected company | 32% | 52% |
| More orders | 22% | 39% |

### Tests for this update

- The 2D layout run covered eleven states at each of four widths, from 320 to 430 pixels. It checked the Army details and training controls, the building pager, the command panels and the menu. All seven buttons in the expanded camera bar fit a 320-pixel-wide 3D viewport with 44-pixel targets.
- The final build completed the 14-step tutorial, survey, edict, save, reload, report, history and replay at 320 × 568 in 3D, 390 × 844 in 2D and 1366 × 768 with WebGL disabled. Separate 390 × 844 and 1366 × 768 3D runs passed before the last small-screen contrast and tutorial terrain changes. The browser journeys accelerate the simulation after reloading.
- The staged battle tests used identical initial units. Both views produced matching paused frames across samples, dealt damage after resuming and responded to reduced motion. The graphics recovery test switched views twice and resumed in 2D after simulated WebGL loss.
- Nine seeded automated campaign runs reached the fifth chapter. Focused combat tests covered cancellation, evasion, army support, charges, terrain, fortified targets, saves during preparation and sound triggers. The older v1 save loaded and the suite checked recovery from failed writes and five damaged or incompatible saves.

The browser tests used Chromium and software WebGL. Check real-device touch, sound, frame rates and battery consumption on iOS and Android before a wider release. The following sections preserve the earlier playtest history.

## Earlier playtest evidence

| Check | Finding |
| --- | --- |
| Chromium journeys | 390×844 touch and 1366×768 mouse/keyboard. Both completed the 14-step tutorial, explored the map, changed an edict, saved and resumed. Tests accelerated the remaining game time, then used the UI for the report, rematch and Hall of Reigns. |
| Layout | Five UI states across eight touch and five desktop configurations. All 65 passed the targeted clipping, reachability and selected button-size assertions. This is a sample of the interface. |
| Other browsers | Playwright Firefox 162 and WebKit 27.2 passed setup, map survey, farm selection, quit, reload and continue. Chromium also passed at 320×568. These were shorter checks on Linux. |
| Integrity | Offline relaunch, query-string launch, old v1 save, five damaged or incompatible saves, failed writes, confirmation, tab conflicts, erasure, backgrounding, pause, camera and speed were exercised. Local storage checks cannot make simultaneous browser writes atomic. |
| Simulation | Nine complete seeded campaigns with AI as the player across size, pace, difficulty and victory roads. The agent answered 180 cards and performed 67 serialization round trips. The runner can skip eligible stalled goals. Fixtures also cover defeat, prestige, chapter credit and close finishes. |
| Balance | Thirty AI matches on Knight averaged 34.6 minutes. Conquest won 9, the Great Cathedral 10 and The Flowering 11. Each route met the roadmap's minimum of four wins. This sample cannot establish human difficulty. |
| Audio | Score validation returned no errors. All 73 MP3 files had a positive duration. These checks do not establish the quality of the mix. |

## Performance and open work

A synthetic battle started with 140 buildings and 27 companies. Chromium ran headless with the GPU disabled, a 390×844 viewport at 2× density and fourfold CPU throttling. Four consecutive three-second windows measured 24, 42, 44 and 37 FPS. The first misses the 30 FPS goal. CPU profiling also showed variability. The overview now starts with a lower map resolution in dense towns. HUD text stays at device resolution. Test cold loads, panning, long matches and thermal behaviour on target devices before release.

Run the checks in [QA.md](../QA.md). Verify native iOS and Android builds, device audio and haptics, screen readers, app switching, safe areas and long-term saves. Recruit new and experienced players to test tutorial clarity and full campaigns without acceleration. Complete [the store checklist](STORE.md), including owner identity, signing and listings. Vite reports a large entry chunk and three CSS image references resolved at runtime. The assets are present and versioned in the tested build.

## 3D web playtest · 13 December 2026

The previous 3D web build was `27016785619e`. Production checks started a new game in both views. The index, service worker, manifest, privacy page, scripts, style sheet, Blender export, material maps and all thirteen variant sheets matched the local build byte for byte. No production save was modified.

The added 3D Chromium journeys run with software WebGL at 390 × 844 and 1366 × 768. They cover camera input, rotated construction, troop selection, the 14-step tutorial, the survey, an edict, a saved camera, the end-of-reign report, history and replay. After resuming, the harness accelerates simulation time. The camera regression also compares the shared projection against Three.js matrices. Forcing context loss after a 3D → 2D → 3D switch preserved the paused realm and allowed the game to continue in 2D.

The material sheets measure 1254 × 1254 pixels each. The art validator checks for 1,092 unique frames and silhouettes across 91 map families. A shared kit of 88 Blender meshes supplies the pieces. Some arrangements change only a detail such as a flag, wing or yard. The black standard is reserved for the live 3D scene. Original portraits and interface art remain in use.

These checks support a web playtest. The hardware frame rate, long-session stability on physical phones, detailed animation at maximum zoom, and native distribution remain open items. See [the 3D roadmap](3D-ROADMAP.md).
