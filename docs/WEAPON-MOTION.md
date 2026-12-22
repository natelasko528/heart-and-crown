# First-person weapon animation

These are original poses for the general's existing equipment. Each reference below is a public gameplay video on the publisher's Steam page. Times are approximate and refer to the named video.

| Footage reviewed | Motion to look for | Application in Hearth & Crown |
| --- | --- | --- |
| [Mordhau](https://store.steampowered.com/app/629760/) · Official Trailer, 0:40–0:44 and 0:59–1:03 | The blade travels across the sight line and recovers from the side where the exchange ended. | The exit guard leads into the next sword cut. A parry turns the blade back. |
| [Chivalry 2](https://store.steampowered.com/app/1824220/) · Launch Trailer, 0:27–0:29 | The heavy weapon loads well away from the center, then accelerates quickly. | The axe lifts beside the shoulder, lands on its cutting edge and drops lower after a miss. |
| [Warhammer Vermintide 2](https://store.steampowered.com/app/552500/) · Gameplay Trailer, 0:29–0:32 and 1:04–1:05 | The hands change roles as the long handle drives forward or the ranged weapon is brought to bear. | The forward hand guides the spear shaft. The crossbow hand changes from winding to feeding the bolt to supporting the stock. |
| [Mount & Blade II Bannerlord](https://store.steampowered.com/app/261550/) · E3 2016 Siege Gameplay Extended, 1:43–1:53 | A distinct lift, hold and lowering of the bow between shots. | The bow arm stays up while the fingers open and the string springs forward. |
| [Kingdom Come Deliverance II](https://store.steampowered.com/app/1771300/) · Gameplay Teaser, 1:05–1:06 | The support hand moves over the crossbow mechanism. | The bolt settles between the rails before the hand returns under the stock. |

## Attack variations

Use the existing attack button. Hold it to keep swinging a melee weapon. For each shot, hold until the label reads **Release**, then let go. Movement, damage, cooldowns and projectile travel use the same combat rules for every variation of a given attack.

| Weapon | Sequence |
| --- | --- |
| Sword and shield | Forehand, rising cut, straight thrust, descending backhand. The third beat of a connected combo inserts an overhead finisher. |
| War spear | Hip jab, high thrust, low lunge |
| Battle axe | Overhead chop, cross-body hew, rising hook |
| Longbow | Upright draw, low canted draw, high draw |
| Crossbow | Level reload, low cradle, shoulder reload |

Each weapon keeps its place when you swap within a direct-control session. A miss advances a melee sequence. Canceling a shot, getting interrupted during a draw or trying to attack while recovering leaves the next variation available. Re-entering direct control starts a fresh sequence. In a room every player reconstructs the same sequence from accepted orders, even after reconnecting.

## Review a change

Use the match clock for the hands, camera and the shot. Damage, reach and recovery belong to the simulation. Keep the aim steady during contact and leave the target visible above a loaded shaft. Check the moving grip, blade edge, projectile and target together.

- Run `npm run build`, `npm run test:motion` and `npm run test:combat`. The render test projects the actual model onto the target through four aspect ratios. It checks both rendering paths and the handoff to the world projectile.
- Run `node_modules/.bin/tsx scripts/room-armory-check.ts` to check that the four seats keep independent sequences through canceled draws and reconnects.
- Check all three longbow stances at full draw. The grip should stay to the right of the centre mark, with the shaft pointing up from the lower right toward the mark. The field of view eases to 1.4× as the player draws, holds through release and returns to 1×. Cancel halfway through a draw and check that the view eases back. With Steady camera on, the sight stays at 1×. The crossbow keeps its level sight below the mark.
- Run `VIEW=3d DPR=1 node scripts/qa.mjs scripts/action-e2e.mjs` for timed defence, counters, chained attacks and pause.
- Run `VIEW=2d HERO_GL=1 DPR=1 node scripts/qa.mjs scripts/armory-play.mjs` for all five weapons and touch release. Add `RECORD=1` and set `OUT` to an empty directory for a 20 fps frame sequence.
- Run `VIEW=2d node scripts/qa.mjs scripts/hero-audio.mjs` to compare the timing of the spear and axe sounds using the Web Audio output.
- Check a held shot, early release, enemy interruption, hit, miss, blocked cut and a rapid weapon swap. Repeat in portrait and landscape. Full speed exposes awkward cadence. Single frames expose detached hands, clipped forearms and a doubled projectile.
