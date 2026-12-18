# Targeting, visibility and crowded battles

Previously you could see the rival marshal without having a reliable way to issue an attack against that specific character. A ground or company order could go to a tile or guard instead. The strategy controls now pick the rendered general and pass the ruler’s seat through the order, simulation and private match replay. This also works when the enemy is the host, whose seat number is zero.

[Controls and examples](FIELD-GUIDE.md#targeting-generals) · [Strategy game references](RTS-GAP-STUDY.md)

## Thirty development and test rounds

The work ran in parallel. The numbering groups each change with its check. Independent reviews followed these passes.

### Field controls

1. Made the rival’s crown, feet and body selectable. Tested all three touch locations, dismissal and reselection in both projections.
2. Added inspection, health and separate orders for the general and the army. A staged encounter with one infantry company and a general reduced the enemy from 81.36 to 17.16 HP in six simulated seconds. Also stopped the group and reissued orders.
3. Added a war confirmation for peaceful rivals. Tested mouse hover, right-click, cancellation and loss of sight during confirmation.
4. Added **Find foe** on the enlarged map. Tested tracking, disabled orders after losing sight and reacquisition before attack.
5. Reserved notification space beside the minimap. Checked the panel in portrait and tested the expanded map’s controls at 320×568, 390×844, 844×390, 1024×768 and 1280×830.

### Simulation

6. Validated the whole party before committing a pursuit. Tried duplicates, unavailable troops, foreign troops, invisible targets and seat zero.
7. Synchronized melee hits with weapon contact. Checked windup, recovery and prevention of duplicate damage.
8. Followed the moving opponent while visible. Verified search at the last known tile, truce, defeat, routing and incapacitation.
9. Applied defensive terrain, ranged evasion, path checks and formation screening. Verified pursuit can resume after the screen breaks.
10. Saved an attack mid-swing and compared the next 22 simulation ticks after restoration. Checked malformed target records.
11. Connected first-person shield timing to the strike clock. Checked parry warnings and lethal hit placement.

### Private matches

12. Raised the room protocol to version 8. Checked that mismatched clients receive a refresh message before starting a shared replay.
13. Added a host-validated command containing the target seat, selected company IDs and leader choice. Tested guest orders and synchronization.
14. Rechecked ownership, alliances and sight at execution. Confirmed that rejected orders preserve the group’s prior guard assignment.
15. Added inspection and selected-party attacks to the battle view and map. Played through host and guest roles in separate touch browser profiles.
16. Added a crest, health meter and target feedback. Both clients confirmed the guest targeting the host, the host targeting the guest and visible combat damage.

### Weather and scouting

17. Moved thick atmospheric haze toward the horizon. Compared the same paused day and mist scene in 2D and 3D.
18. Rebalanced moonlight and reduced distance fog. Compared silhouettes under night mist in both views.
19. Added a cooler shadow over explored land without fresh sight. Tested the four map sizes, unchanged-frame reuse and allied sight.
20. Added the persistent **Clearer battlefield** option. Checked the first tap, immediate effect while paused and unchanged exploration.
21. Limited foreground rain, snow and lightning in that mode. Captured storm and snowfall, then checked reduced motion and paused flashes.

### Three.js and WebGL

22. Limited ground and water triangles to the camera window. Compared 32 camera configurations and verified full terrain in first person.
23. Simplified distant foliage while keeping the crown and near-detail meshes. Compared submitted triangles at wide and close zoom.
24. Skipped unchanged GPU data. Tested instance transforms, poses, tint, buffer precision and repeated frames.
25. Added gradual resolution changes under sustained load with a 72% solo and 80% first-person linear floor. Checked recovery, isolated stalls and unchanged HUD coordinates.
26. Cached scenery candidates for stationary cameras. Verified reuse across 960 candidate checks and invalidation on movement, map change and camera mode change.

### Canvas 2D

27. Avoided redundant transforms on static sprites. Measured draw operations with a fixed built-up settlement.
28. Cached small fluttering banners. Compared clipping work and checked animation frames.
29. Prefiltered distant company poses. Compared alternating renderer runs with identical zoom, simulation time and troop positions.
30. Avoided redundant minimap visibility uploads. Repainted an unchanged survey and checked that new scouting information still appeared.

## Comparison and scope

Age of Empires II’s quick selection informed **Find foe**. StarCraft II’s targeting updates informed the distinct marker and target feedback. Company of Heroes 3’s contextual controls informed the choice between inspecting a rival from rest and issuing a direct order with a selected force. Solo orders can be planned while paused. The private match clock keeps running. The linked study includes the sources for these design decisions.

Use private games with trusted players. Each device simulates the whole map, including unseen units, so a modified client could inspect that state. The host checks whether orders are legal. This architecture does not provide server-side secrecy for competitive matchmaking.

## Reproduction

Run `npm run build`, then `npm run test:commanders`, `npm run test:combat`, and `npm run test:camera`. The browser scripts use the built game in Chromium. The solo encounter sets up the combatants in a new realm, then uses the actual controls. The room script uses two independent profiles and forces the relay transport. The weather and dense-scene scripts include their launch commands at the top of each file.

## Rendering measurements

These are synthetic, stationary scenes in software Chromium, compared with commit `17bc800`. The WebGL2 test uses the existing Three.js renderer at 844×480 with 42 added structures and 24 companies. Run the WebGL script with `DENSE_GRID=1` for this fixed layout. The 2D test runs at 1280×830 with 108 added buildings and 72 companies.

| Measure | Previous | Updated | Reduction |
| --- | ---: | ---: | ---: |
| 3D triangles at 0.65× | 1,437,836 | 1,103,614 | 23.2% |
| 3D triangles at 1.6× | 517,412 | 441,078 | 14.8% |
| Repeated 3D buffer transfers at 0.65× | 165,896 bytes | 9,480 bytes | 94.3% |
| Repeated 3D buffer transfers at 1.6× | 150,344 bytes | 9,480 bytes | 93.7% |
| Calls to 12 tracked Canvas operations at 0.49× | 2,519 | 1,703 | 32.4% |
| Summed source image area at 0.49× | 7.34 MP | 4.23 MP | 42.4% |

3D draw calls held steady at 142 and 61. A moving army changes more GPU data than an idle formation. In alternating 2D draw tests at 0.78×, two previous medians were 71.5 and 75.1 ms. The revised medians were 64.2 and 62.8 ms. At 0.49× the timings varied too widely to conclude a speedup. These measurements do not predict a frame rate on a player’s GPU. Before setting a retail performance target, profile frame times through a sustained battle and rapid camera movement on representative phones, tablets and desktops.

## Independent review follow-ups

- Matched solo and online button placement and named the attacking force. A successful direct attack now releases Guard in both modes. A wounded Guard unit reproduced the immediate retreat before the fix. The same test now confirms pursuit and preserves Guard on rejection.
- Lit uniforms and plate edges at dusk. Added an identifying title for isolated enemy generals, a pale crescent under friendly night patrols, and separate touch targets for overlapping crowns. Browser tests stop the group in melee and reissue an order through the displaced badge.
- Checked spacing in 40 four-player starting positions and with two generals on a single tile. Minimum start separation was 17.1 CSS pixels on the small map. The two overlapping generals drew 45 pixels apart with leader lines.
- Removed construction, demolition and upgrade changes from unobserved tiles in the renderers. Checked player seat changes, renewed sight, remembered structures, terrain footprints and charted keeps.
- Split transform uploads across a large idle gap, limited the split to two transfers, and checked the boundary with synthetic attributes. Exercised automatic 3D resolution scaling with the reduced motion media preference active.

## Independent scores

Each review used fresh reviewers for visual design, interaction and technical correctness. The score is the minimum across the three, with a goal of 9/10 and a limit of five reviews.

| Review | Visual | Interaction | Technical | Minimum |
| --- | ---: | ---: | ---: | ---: |
| 1 | 8 | 9 | 8 | 8 |
| 2 | 8 | 9 | 8 | 8 |
| 3 | 8 | 9 | 8 | 8 |
| 4 | 8 | 8 | 8 | 8 |
| 5 | 8 | 9 | 8 | 8 |

The fifth panel verified targeting and damage, and flagged overlapping indicators, dark uniforms, phone space and the lack of physical GPU timing. One subsequent adjustment shortened arcs and removed redundant pursuit markers at melee range. No new panel has scored that adjustment. The minimum remains below the goal. The release is suitable for continued playtesting. The next field checks should cover hardware frame times, reading tightly packed companies in night mist and input on small physical screens.
