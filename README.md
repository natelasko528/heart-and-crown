# Hearth & Crown

In this medieval strategy game for phones, tablets and desktops, build a town where layout matters, study through four ages, and outbuild, outthink or outfight rival courts.

```
npm install
npm run dev        # play locally
npm run build      # web assets in dist/, deploy with api/room.js on Vercel
npm run balance    # AI-vs-AI balance run: npm run balance -- 30 1
OPENAI_API_KEY=... npm run art   # regenerate missing art from art/manifest.json
```
The installed web game caches its files for offline play. See the [mobile checklist](docs/STORE.md) for the Capacitor shells and the [desktop guide](docs/DESKTOP-STORE.md) for the Windows and Mac packaging project. Native builds still need testing and store review. See the [playtest results](docs/SPRINT-RESULTS.md) and [sprint plan](docs/SPRINT.md) for evidence, remaining work and acceptance checks.

See DESIGN.md for the rules and numbers.

## Playing and testing

[Keep up to four independent solo realms](docs/FIELD-GUIDE.md#keeping-your-progress) or [play Versus or Co-op vs AI with 2–4 human players](docs/FIELD-GUIDE.md#private-multiplayer). Multiplayer requires HTTPS or localhost. Run `npm run build && npm run test:online` with Chromium to check simulation, transport and independent browser profiles. Local Vite serves the room endpoint in one process. Production uses the Vercel Functions runtime cache in a single function region. Deploy the function with the client. A static export alone supports offline solo play.

In private matches, **Realms** handles alliances, aid, caravan routes and map signals. Human allies share scouting. Tap **Squads** on the map or press **G** to save up to three named squads for the match. Press **Shift + 1–3** to save a selection or **1–3** to select a squad. Give each squad its own guard post or patrol. **Fleet** opens shipbuilding and transport. **General → First person** puts you in the field. Timed quests are races in Versus and shared objectives in Co-op.

After building, run `node scripts/room-play.mjs visual` or `COOP=1 node scripts/room-play.mjs visual` for a Chromium touch walkthrough with screenshots. Run `node scripts/realm-size-check.mjs` for a four-player match against four AI kingdoms. Use disposable test profiles and keep invitation screenshots private. Multiplayer is for trusted players. Clients simulate hidden movement and hosts receive all player commands.

In solo play, open **Army → Banners** to [save a group, set its formation and assign recruits](docs/FIELD-GUIDE.md#banners-and-reinforcements). A camp victory unlocks a choice of Rally bonuses in **Army → General**. Read about the [design references and playtest questions](docs/RTS-GAP-STUDY.md#four-ideas-in-the-field).

Choose **Valley** for the original river maps or **Straits** for an inland sea with a crossing between each pair of neighboring kingdoms. Each starting claim on Straits includes two adjacent harbor sites. Existing saves keep their terrain. The Hall of Reigns keeps separate records for the two layouts, even on the same seed.

Open **Army → Fleet** to build a waterfront harbor, launch cutters and trade or transport a company by barge. The [fleet guide](docs/FIELD-GUIDE.md#your-first-fleet) covers routes, cargo and landings.

Read the [field guide](docs/FIELD-GUIDE.md) for camera controls, formations, combat timing and reduced motion. Tap **More** for tactical orders or the portrait for morale and cohesion.

Tap or drag the upper-right **minimap** to move the camera during solo or multiplayer battles. Expand it with the diagonal arrows or press **N**. Pick a spot and choose **View**, **Send general**, **Send army**, or the order for your current selection. The match keeps running at its current speed.

Open **Realm → Survey the map** (G) to pause and jump to a general, company, ship, harbor, keep or discovered site. Select **Send general** beside a discovery to march there. Visit a village to negotiate, collect supplies at a cache or claim a shrine. An abbey finishes your current study or pays 90 gold if you have none in progress.
Use **Menu → Recent news** to revisit messages. A finished game goes into **Hall of Reigns**
on the title screen. Replay opens setup with that map and its original rules.

## The Drowned Bell

Six winters after the abbey sank, a woman appears at your gate holding her own death certificate. Someone has kept collecting tolls from the dead. Kit knows the ferryman’s call. The abbey register has a page missing. Another court has the only other copy.

Open **The Drowned Bell** in the briefing, from the mission page, or from **Menu**. Press **K** on the map. The realm pauses while the folio is open. Leave through **Map** to complete your pledge, then come back to report. Check the optional objective before reporting back. There are eight acts, three possible clues and six verdicts. The journal records what happened. Your diplomatic relationship and the families’ trust can change the outcome.

To try a short solo errand, choose **Follow the sound** in Act 1. **Show destination** points to surveyed ground. **Send general** gives the order. You can also lead your general five tiles from the keep in first person. Report back to collect 10 gold and follow the clue into Act 2.

Choose **Play solo** or **Share the story**. The Crown runs the realm and chooses a pledge. The Council chooses how to help each act. You can pass the device or use **Invite a distant ally**. Send your ally the private link, enter their one-use reply and confirm the choice. Anyone with that turn’s link can propose an answer. Renewing it revokes the previous codes. The host can return to solo or send a read-only ending. There is one RTS simulation on the host. The co-player takes story turns, with no live synchronized armies.

The role, court, trust, discoveries and pending commitments persist with the reign. Story play is optional. A normal victory or defeat can close the reign before the investigation finishes.

See [art direction](docs/ART-DIRECTION.md) for the visual references, asset inventory and screen-size checks.

Use Node 24 and a recent Chrome or Chromium. Run `npm ci` then `npm test` for the build,
campaign, combat, terrain and navy tests, three browser journeys and save/offline checks. Set `CHROME_PATH` if
the executable is outside the usual locations. See [QA.md](QA.md) for longer runs.

## Lead your army in first person

Each kingdom starts with a named general outside its keep. The general travels separately from the companies and takes no training slot. Tap your general, the name, the winged crown or the ring to select them on the map. Tap land to move, tap a visible enemy to pursue, or choose Attack and tap a destination. Explore scouts until contact. Hold stops the order. The portrait centers the map. Orders issued while paused wait for Resume. Choose **Manage**, **Army → General** or press **J** for the full command panel. Order the general to hold, follow your field army or return home. **Rally** restores morale and cohesion to friendly companies within four tiles for ten seconds. It is available every 45 seconds.

Use **Manage → Officers** to rename, hire or fire a general. A free acting captain takes over after dismissal. A new appointment keeps the existing position, health, orders and cooldowns. Paid hires commit for 30 game seconds. Officers recover morale and cohesion for nearby friendly companies. The dashed circle shows their range, green rings mark affected companies and the panel shows the rates.

Choose **First person** on the command bar or **Take control** in the panel to enter the same match at 1×. A 2D map opens the 3D view temporarily. Direct control needs WebGL 2. On devices without it you can still give orders on the map.

| Action | Keyboard or mouse | Touch |
| --- | --- | --- |
| Walk or strafe | W A S D | Left stick |
| Look around | Drag the scene or use the arrows | Drag the scene |
| Call or release up to three free companies | G | Escort or Release |
| Rally nearby companies | R | Rally |
| Strike a nearby enemy in front of you | Space or click | Strike or tap the view |
| Raise your shield | F or right click | Shield |
| Pause or resume | P | Pause button |
| Return to the strategy map | Escape or J | Map |

Open **Army → General → Armory** or tap your equipped weapon in first person. Sword and shield, spear, axe, longbow and crossbow are all available immediately. Each has three upgrades costing 12, 24 and 40 gold. Each rank adds 10% of base damage. The crown keeps its weapons and upgrades when you change officers or reload a solo save. The armory pauses solo play. Online, the match keeps running and the host confirms purchases.

| First-person action | Keyboard or mouse | Touch |
| --- | --- | --- |
| Armory and camera comfort | B | Tap the weapon by the health bar |
| Next weapon or direct selection | E or 1–5 | Choose a weapon and tap Equip |
| Sprint | Hold C while moving | Push past the movement stick’s edge |
| Draw a bow or wind a crossbow | Hold Space or the attack button | Hold Draw or Wind |
| Fire | Release when loaded | Lift your finger when loaded |
| Cancel a shot | F | Guard |

Tap the scene once to start loading and again to fire. A shot released too soon cancels. Ammunition replenishes automatically. Friendly units and solid buildings stop shots. A hard hit interrupts loading. Use **Steady camera** in the armory to reduce walking motion and camera roll.

With the sword, hold Strike or Space to chain landed hits into a three-part attack. A single tap commits one strike. The small bar beneath the enemy’s health fills during an incoming attack. Raise your shield as it fills to reduce frontal damage. A timed block stops the first hit and gives your next strike a 35% bonus for 1.35 seconds. Watch for **Counter**. Leaving reach or turning before contact can turn a hit into a miss.

The arrow points home and the number beside Keep shows distance in tiles. Blue dots show nearby allies and red diamonds show visible enemies. Cross buildings, woods, hills and fords like infantry. Deep water and foreign walls block movement. Generals can claim caches, shrines and abbeys. The match continues while you lead. Returning to the map leaves your general and escort holding position. A defeated general recovers at the keep after 24 game seconds. Saving preserves your general’s position, health and recovery time. Resuming starts on the strategy map.

## Play with a controller

Pair an Xbox or PlayStation controller with the device, open the game, then press and release a face button. Visit **Settings → Controller** to change bindings for either mode, adjust each stick or check the connection. The [controller guide](docs/GAMEPAD-REFERENCES.md) has the button layouts and platform notes.

On the map, move the pointer with the left stick, pan with the right and use A or Cross to select or issue an order. Press View or Share to open your general’s panel. In first person, move with the left stick, look with the right, hold RT or R2 to attack, and press LT or L2 to guard. B or Circle returns to the map.

## Valley camera and artwork

Open `?view=3d` or `?view=2d` to pick the starting view. Switch during a game under **Menu → Settings → 3D valley**. Both views share the same realm. A missing or lost WebGL 2 context switches play to 2D.

Drag to pan. Use **Q / E** to rotate, **V** to change elevation, **+ / −** or the wheel to zoom and **0** to restore the opening camera. Middle drag or Alt + left drag turns and tilts freely. On touchscreens, pinch and twist together. Tap the compass on phones to open the camera controls. **H** centres the keep with your current angles, and **I** finds the next idle company.

The playable 3D scene uses an orthographic camera, instanced Blender meshes, sunlight and painted occlusion. The 2D view loads matching WebP sheets on demand. The build includes all exported assets. Regeneration requires Blender 4.3 and Chromium with WebGL 2.

```sh
npm run models -- -- /tmp/Hearth-and-Crown.blend
npm run sprites
node scripts/bake-companies.mjs
node scripts/bake-marshals.mjs
npm run art:thumbnails
ART_OUT=/tmp/hearth-art npm run test:art
node scripts/shipyard.mjs --check
```

See [the release tasks](docs/3D-ROADMAP.md) for the asset counts and device tests.
