# Hearth & Crown · Banners playtest

**Scope** · Three independent rounds of ten single-category reviews. Each category has ten checks. A convincing outcome earns one point, a mixed result half a point, and a missing or failed check zero. The lowest category sets the result. The target is nine with no unresolved blocker. The [sprint plan](SPRINT.md) gives the individual checks, the human study protocol and the separate platform decisions.

Reviewers used isolated game copies, fresh browser profiles, simulation probes and scripted scenarios. Captures use Chromium with emulated touch or mouse, software WebGL for 3D, and synthetic gamepads. Some journeys accelerate the simulation or stage a situation to make it reproducible. Agent reactions to play are a design signal. They cannot establish human enjoyment, sales, device performance or retention.

| Review | First | Second | Third | Evidence and remaining work |
| --- | ---: | ---: | ---: | --- |
| Fun and pacing | 9.5 | 8.5 | 9 | On Valley 7752 an early scout advanced the next chapter. An unexpected tournament delivered 60 gold before the loyalty deadline. The Masonry wait was about 33 game seconds. Try a second opening with human players. |
| Strategy and replayability | 9.5 | 9.5 | 9.5 | Three openings finished their first three chapters in 607, 462 and 253 game seconds. A timely intervention reversed a loss. Full campaign balance needs more matches. |
| Economy and construction | 9 | 9.5 | 9.5 | Local and Frontier quarry sites traded 20 stone up front for higher ongoing output. Warn before demolition costs an unfinished founding perk. |
| Tactical combat | 9.5 | 9.5 | 9 | All eight companies crossed the narrow ford and arrived in distinct slots, with a 12.8-second spread. A parry saved the full 100 HP. Rear attacks rely on compass feedback. |
| Maps and naval logistics | 9 | 9.5 | 9.5 | 636 Classic maps and 512 Straits maps passed connectivity checks. Reselecting barge 32 kept company 23 aboard through a bad landing. On 1739 the automatic five-step trip could earn less per minute than the shorter manual suggestion. |
| Opponent AI and fairness | 9 | 9.5 | 9.5 | All three difficulties honored opening protection. A merchant needs to see a market to offer a pact. A warlord can still target an undiscovered capital. Add a scouting requirement to long-range campaign planning. |
| Onboarding and feedback | 10 | 9.5 | 10 | Fourteen guided steps passed on a 390 × 844 touch viewport. A blocked farm tap gave a reason, the next legal site worked, and reload restored the objective. |
| Controls and save reliability | 10 | 10 | 10 | Fresh touch, mouse, synthetic Xbox and PlayStation controls, interrupted saves and two-tab races were exercised. Hardware and genuine archived saves still need separate checks. |
| Visual clarity | 8.5 | 9 | 9 | The 320-pixel Build tray fits three cards, though small cost icons can be hard to distinguish. Landscape Build leaves 139 pixels of map height on an 844 × 390 viewport. |
| Sound and atmosphere | 10 | 10 | 10 | Web Audio levels rose from clear to rain to storm. A 34-second musical transition had no silent gap. The tests measured signals before speaker output. |
| **Lowest** | **8.5** | **8.5** | **9** | All ten final categories reached nine or higher. No blocking defect reported. |

## What changed after play

- **Camp response.** On the earlier build, a direct general order could move onto the tent while camp health stayed at 420. A camp can now be a persistent attack target. A visible raid can lead back to its discovered camp. Hired raiders have no home marker. The first credited camp unlocks Courage or Discipline. Test the general, army, first-person strike and bounty with [the browser case](../scripts/camp-e2e.mjs).
- **Command space.** In a staged 844 × 390 encounter the two-row command deck and first-use hint left 143 pixels of map height. A single row now fits the primary orders at landscape widths of 700 pixels and up. The Banners sheet uses dark text on parchment and larger screens have larger income labels.
- **Transport.** In the baseline Straits recording, the barge received a landing order near 14 seconds. A passenger appeared ashore around 22 seconds without prominent feedback. Reselecting a moving ship could clear its landing. The [transport test](../scripts/transport-e2e.mjs) now includes reselection and verifies the original company ashore. Equally fast, equally profitable trade suggestions favor routes clear of visible hostile forts. Hidden defenses and future attacks remain a risk.
- **Pacing.** A guided opening reached 5/5 at about 1:10 and waited until 1:35 for the reward. The game now credits the chapter immediately on its mission tick and saves the receipt. Guard the Hearth requires a completed watchtower. The last tutorial choice offers 15 stone for defenses or 20 timber for troops. All three roads have visible names in the standings. The site preview removes the starred study benefit when a selected plot lacks it.
- **Saved formations.** Wolf, Stag and Hawk support repeated orders and automatic recruit assignment. A banner selects only its living companies on land. The [simulation checks](../scripts/banners-check.ts) cover group footprints, obstacles, a recruit joining while a passenger is at sea and checkpoint validation. The [field guide](FIELD-GUIDE.md) lists the touch and keyboard controls.

## Verification

The 22 web test groups in `package.json` ran in parallel batches on the same production bundle. The root and independent test copies used identical built assets. Run `npm test` to repeat the groups sequentially. The formation tests verify final positions. Troops take individual routes and may arrive at different times. A software renderer is unsuitable for certifying native frame rate.

## Decision boundaries

The web build can be tested separately from store distribution. The [desktop prototype](DESKTOP-STORE.md) and [mobile shells](STORE.md) still require native compilation where applicable, signing, hardware and storefront checks. The user’s earlier Xbox test is useful background. It is not a fresh physical controller run for this revision.
