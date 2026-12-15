# Hearth & Crown playtest plan

Each review starts with ten unscored tasks. Use the same game build for all ten. Keep any previous results outside the test copy. A fresh independent reviewer owns each row and reports a score out of ten, a concrete example, the most important weakness, evidence, and anything they could not check.

| Task | What to find out | Minimum evidence |
| --- | --- | --- |
| 01 · Fun and pacing | Does the player want another turn or another match? Where do curiosity, pressure, downtime and recovery arise? | Play two starts in the browser. Make an unscripted choice and follow the result. Describe a memorable moment and a reason to stop. Separate real time from time skips. |
| 02 · Strategy and replayability | Do different openings, commitments, pivots and goals change how you win? | Compare at least two openings, inspect a pivot and its price, then replay a map for another goal. Check that earned records survive. |
| 03 · Economy and construction | Can a player predict and afford the consequences of building, trading and rebuilding? | Compare quoted and actual costs and income. Vary workers, positions or technologies. Exercise a shortage and recovery. |
| 04 · Tactical combat | Do orders, counters, formations and terrain create understandable opportunities to outplay an opponent? | Try a counter and change position or timing. Trace an order, a loss and recovery. Check the account of the fight. |
| 05 · Maps and naval logistics | Can all starts reach useful resources and find meaningful land and water routes? | Compare seeded maps. Scout, trade, load, move and land a company. Attempt an invalid destination and recover. |
| 06 · Opponent AI and fairness | Do rivals present credible threats, signal danger in time and leave room for counterplay? | Compare all difficulties with full match logs, inspect a warning through its outcome, and check a diplomatic or military response. Separate AI stand-ins from humans. |
| 07 · Onboarding and feedback | Can a newcomer follow the first loop, learn from mistakes and understand the outcome? | Follow the tutorial on touch, try a locked or invalid action, check an objective against real progress and read the ending. Record any help needed. |
| 08 · Controls and save reliability | Can a player act once, cancel, retry and trust their saved game? | Check single activations under redraw, gestures, pause and resume. Exercise interrupted writes, denial, recovery and conflicting tabs. |
| 09 · Visual clarity | Does the player see the choice and affected map area on small and large screens? | Inspect screenshots of setup, objectives, placement, unit and fleet controls, rewards and a route on phone and tablet. Include at least 320 × 568 and 1024 × 768. Inspect without source access. |
| 10 · Sound and atmosphere | Can players read the scene and hear changes in weather or danger without distraction? | Compare daylight, night, rain and storms in 2D and 3D. Check sound levels, variation and transitions, mute, pause and reduced motion. Distinguish rendered audio from listening tests. |

## How to run a review

1. Build once. Make clean copies with the same assets and simulation. Assign independent reviewers in parallel or in batches with fresh browser profiles, ports and output folders. Share the task, controls and evidence requirements. Keep the scores, target, fixes, previous findings and round number private until scores are in.
2. Record the map seed, rules, view, device or emulation and any fixture changes. Keep reproducible screenshots, input logs or simulation results. A scripted success alone cannot measure enjoyment. Use a separate human playtest for retention and real hardware for performance claims.
3. Use the lowest score. All ten tasks must score at least 9 in the same review, with all essential evidence present and no outstanding confirmed blockers. Never average away a weakness or carry a score from an older build. Reproduce disagreements and test repairs. Start the next review with ten fresh scores.
4. Run the regression suite and verify the same commit in both production views. Record a failure or missing coverage explicitly.

## Reproducible checks

Run `npm test` after installing dependencies. The tests cover simulation, build, UI, storage, camera, weather and sound. To inspect a phone pass after building, use a separate output directory per check.

```sh
PORT=48001 VW=320 VH=568 DPR=1 VIEW=2d OUT=/tmp/hc-phone node scripts/qa.mjs scripts/strategy-e2e.mjs
PORT=48002 VW=1024 VH=768 DPR=1 VIEW=2d OUT=/tmp/hc-tablet node scripts/qa.mjs scripts/strategy-e2e.mjs
PORT=48003 VW=390 VH=844 DPR=1 VIEW=3d OUT=/tmp/hc-storm node scripts/qa.mjs scripts/storm-e2e.mjs
for d in 0 1 2
do
  DIFFICULTY=$d node_modules/.bin/tsx scripts/campaign-check.ts --full
done
```

Campaign runs use computer-controlled seats and accelerated time. Nine examples can reveal a decisive imbalance or stuck campaign. They cannot estimate player win rates.

### General and direct control

Run the following in separate output directories. The keep check uses the stick or W to cross its full footprint. The movement check accelerates company training, then uses live inputs. The fallback check runs without WebGL.

```sh
node_modules/.bin/tsx scripts/generals-check.ts
node_modules/.bin/tsx scripts/general-orders-check.ts
node_modules/.bin/tsx scripts/officers-check.ts
PORT=48009 VIEW=3d VW=1280 VH=830 DPR=1 OUT=/tmp/hc-direct node scripts/qa.mjs scripts/general-tap.mjs
PORT=48010 VIEW=2d VW=390 VH=844 DPR=1 OUT=/tmp/hc-leadership node scripts/qa.mjs scripts/leadership-e2e.mjs
PORT=48004 VIEW=2d VW=390 VH=844 DPR=1 HERO_GL=1 ROTATE=1 OUT=/tmp/hc-lead node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48008 VIEW=2d VW=390 VH=844 DPR=1 HERO_GL=1 ROTATE=1 RESTORE=1 OUT=/tmp/hc-resume-lead node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48005 VIEW=3d VW=1280 VH=720 INPUT=mouse DPR=1 OUT=/tmp/hc-general node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48006 VIEW=2d VW=320 VH=568 DPR=1 OUT=/tmp/hc-orders node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48007 VIEW=3d WALL=1 VW=430 VH=860 DPR=1 OUT=/tmp/hc-wall node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48011 VIEW=3d DUEL=1 VW=390 VH=844 DPR=1 OUT=/tmp/hc-duel node scripts/qa.mjs scripts/hero-e2e.mjs
PORT=48012 VIEW=2d VW=390 VH=844 DPR=1 OUT=/tmp/hc-expedition node scripts/qa.mjs scripts/expedition-e2e.mjs
```

Confirm the expected renderer and map camera after leaving. Check movement and turning simultaneously on a real phone, and check the frame pacing during a storm before making device performance claims.
