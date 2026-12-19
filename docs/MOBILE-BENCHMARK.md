# Hearth & Crown on phones

## Closest matches for direct army control

Which popular games let a player change a march after troops have left town? I looked for medieval, fantasy or historical kingdoms with building, heroes or commanders and evidence that an army can take a new destination in the field. Here are the highest US free Strategy entries I could verify on December 18, 2026.

| Store | Game | Evidence for redirection |
| --- | --- | --- |
| iPhone, #56 in [Apple’s Strategy feed](https://itunes.apple.com/us/rss/topfreeapplications/limit=100/genre=7017/json) | [Rise of Kingdoms](https://apps.apple.com/us/app/rise-of-kingdoms/id1354260888) | The listing says “New orders can be issued to troops at any time” and describes turning an attack into a rendezvous with allies. |
| Google Play, #36 in [AppBrain’s Strategy chart](https://www.appbrain.com/stats/google-play-rankings/top_free/strategy/us) | [Viking Rise](https://play.google.com/store/apps/details?id=com.igg.android.vikingriseglobal&hl=en_US&gl=US) | [IGG](https://vr.igg.com/) describes real-time orders. A [2023 walkthrough](https://www.levelwinner.com/viking-rise-beginners-guide-tips-tricks-strategies/) shows deployed squads and describes changing their destination before contact. Orders are more limited during fighting. |

The [dated chart comparison](mobile-chart-snapshot.csv) records the rank, store link and reason for each decision. I checked plausible matches against descriptions and guides. Apple's first 25 positions matched its iPhone chart page. Rank 56 comes from the longer feed. Absence of documentation leaves a higher-ranked title unconfirmed. For example, Lords Mobile describes formations and Total Battle describes [reinforcement recall](https://scorewarrior.theymes.com/hc/en/total-battle/articles/how-do-i-recall-reinforcements-200). Neither establishes a new destination mid-march. Google Play’s [Age of Spirits](https://play.google.com/store/apps/details?id=leyi.ageofspirits&hl=en_US&gl=US) at #34 describes marching on the world map. Whether players can redirect an army in transit remains an open question. The screenshots do not establish the gestures used by either selected game.

## Broader strategy chart leaders

These are positions in the US free Strategy charts on the same day. They change over time and cannot tell us active players, retention or the best interface. Neither store publishes a separate chart for medieval strategy games with direct army control. I counted base construction, research and real-time combat for the broad comparison, then looked more closely at medieval kingdoms and troop orders.

| US chart | Highest entry matching that broad definition | Closest design references |
| --- | --- | --- |
| [iPhone](https://apps.apple.com/us/iphone/charts/7017?chart=top-free) · [Apple feed](https://itunes.apple.com/us/rss/topfreeapplications/limit=100/genre=7017/json) | [Warline](https://apps.apple.com/us/app/warline-sniper-squad/id6742809194), #2 after Chess.com. Its listing combines shooting, base upgrades and RTS combat. | [Whiteout Survival](https://apps.apple.com/us/app/whiteout-survival/id6443575749) #3 for town management, [Top Lords](https://apps.apple.com/us/app/top-lords/id6767834940) #4 for medieval kingdom management and [Total Battle](https://apps.apple.com/us/app/total-battle-war-strategy/id1274132545) #16 for medieval MMO RTS. |
| Google Play · [AppBrain](https://www.appbrain.com/stats/google-play-rankings/top_free/strategy/us) and [Appfigures](https://appfigures.com/top-apps/google-play/united-states/games/strategy) | [Warline](https://play.google.com/store/apps/details?id=com.farlightgames.warline.gp.global&hl=en_US&gl=US) #2 after [Draft Showdown](https://play.google.com/store/apps/details?id=com.QuestLab.DraftWar&hl=en_US&gl=US), which uses automatic combat. Both trackers agreed on the first five. | [Lords Mobile](https://play.google.com/store/apps/details?id=com.igg.android.lordsmobile&hl=en_US&gl=US) #3 for medieval construction, heroes, troops and research. Total Battle was #5 here. |

Warline's promotional screenshots emphasize the sniper view. They offer little evidence about issuing troop orders. Top Lords describes swiping through opponents. Whiteout's publisher describes [turn-based expedition battles](https://centurygames.helpshift.com/hc/en/64-whiteout-survival/faq/8048-combat-faq/). [Rise of Kingdoms](https://apps.apple.com/us/app/rise-of-kingdoms/id1354260888) explicitly allows changing orders during a march, which makes it especially useful for evaluating our controls.

## Design comparisons

The evidence comes from publisher descriptions, [Apple's screenshot data](https://itunes.apple.com/lookup?id=6443575749,1274132545,1354260888,6742809194&country=us) and [a 2024 Android walkthrough of Lords Mobile](https://www.bluestacks.com/blog/game-guides/lords-mobile/lords-mobile-beginners-guide-en.html). The walkthrough is an older emulator capture. Promotional screens can simplify the interface. I didn't install these games or run a comparative usability study.

| Evidence | Hearth & Crown before | Player-facing change |
| --- | --- | --- |
| Whiteout shows compact resource figures and a workforce panel close to the selected building. | Full resource names persist above the map. Browsing 15 buildings can require repeated pages. | The portrait map keeps resource names and amounts visible during orders. Build shows affordability and lets you jump directly to Village, Supply, Defense, Town or Study. Wide trays label neighboring groups. On short phones the camera fits the settlement when already centered there and restores the prior framing when the player leaves the camera alone. |
| Lords Mobile has a single prominent task near the bottom edge of town and contextual building actions. Several edge icons compete for attention. | A chapter and task stay above the map. During combat the main tabs remain under the order panel. | A progress ring marks chapter completion. Selecting a general or troops gives their orders the bottom edge. Tabs restores navigation without clearing selection. |
| Total Battle's map emphasizes troop paths through the center, with tools around the edges. The Rise of Kingdoms city image places a portrait at the upper left and tools in the lower corners. | The general could be far outside the camera. Switching from town to army occupied substantial vertical space. | A portrait by Keep finds and selects the general, shows health and counts down recovery. Orders use illustrated actions and a shorter landscape layout. Multiplayer condenses its resource strip during combat, retains the ledger and lets players fold orders. |
| The [Viking Rise march screen](https://www.levelwinner.com/wp-content/uploads/2023/09/viking-rise-combat-2-1024x576.webp) places a unit portrait on the right and chat below the main battlefield. Event timers also compete for the top edge. | Moving between economy and combat could leave full navigation and orders stacked. | In a match, collapsing the orders keeps selection, chat and the minimap accessible. The solo army retains Stop and a single tap to reveal Tabs. |

## Measurement

In Chromium touch emulation at 390 × 844, the first mixed selection left **668 CSS pixels** between the two fixed panels, up from **597** in commit `09e6be7`. This is the vertical distance between the bottom of `#top` and the top of `#bottom`, including the first-use hint as part of the bottom panel. The minimap and floating notices still cover parts of the field. The figure measures layout only.

Use seed 1739, short game, tutorial off. Pause, recruit spearmen and select the whole army with the general. The script advances the simulated training time and taps the actual controls. Set `BASELINE=1` and `DIST` to the earlier built directory to run the old interface.

```sh
npm run build
VIEW=2d DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/pocket-play.mjs
VIEW=3d DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/pocket-play.mjs
VIEW=2d DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/phone-readability.mjs
node scripts/pocket-room.mjs
```

To rebuild the comparison point from the project root, use a separate checkout and the current test script.

```sh
git worktree add --detach ../hc-mobile-baseline 09e6be74c9a23d7a61802c13da0a8f5441ad1702
(cd ../hc-mobile-baseline && npm ci && npm run build)
BASELINE=1 DIST="$PWD/../hc-mobile-baseline/dist" VIEW=2d DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/pocket-play.mjs
```

Before claiming a speed advantage, test both layouts with players on physical iPhones and Android devices. Track wrong taps, time to find an off-screen general, time to reach a locked building's prerequisite and accidental orders during camera movement.
