# Valley release tasks

Hearth & Crown has two views of the same campaign. This checklist keeps the map, interaction and release work independently verifiable.

## Implemented in this build

- [x] Connect the Three.js camera to the existing map, economy, unit orders, objectives, and save slot.
- [x] Support rotation, tilt, cursor-centred wheel zoom, two-finger pan, pinch and twist, keep focus and a separate camera reset. Store the view with the campaign.
- [x] Keep text, selection rings, routes, construction previews, battle status and mission markers legible as the camera changes.
- [x] Give every map-art family at least ten arrangements. The 91 families each have 12 deterministic recipes. Each recipe combines elements of an 88-mesh Blender library. The count excludes portraits, UI and effects. Variations can be small, including the location of a tree or a different market canopy.
- [x] Export the same arrangements for Canvas 2D. Use the original sprite sheet during loading, retry after transient errors and free idle sheets.
- [x] Include both views in the offline cache and preserve a working 2D map on WebGL failure.
- [x] Show discovered sites in the map survey. Add an idle-company shortcut, recent news, replay and a local history of finished games.
- [x] Automate the camera, campaign, art and input checks listed in [QA.md](../QA.md).

- [x] Add a compact phone command bar, contextual camera tools, mission disclosure, and a swipeable building picker.
- [x] Share attack and recovery timing, cohesion, bracing, charge counters and impact events across both renderers.
- [x] Animate marching formations, mounts, animal motion, work sites and water. Honour pause, speed and reduced motion.

## Next playtest

The numbers below are proposed targets for the next round.

| Priority | Task | Evidence to collect |
| --- | --- | --- |
| 1 | Profile the 3D view on physical phones and laptops | Record cold launch, median and 95th-percentile frame times while turning over a large town, peak memory and thermal throttling during a 30-minute session. Aim for 30 FPS on phones and 60 on laptops. |
| 1 | Audit selection around tall buildings | Have players select a company behind a keep, place a building and give an order at each tilt on small screens. Log missed picks and accidental commands. |
| 1 | Run upgrade and recovery tests on iOS and Android | Suspend and resume a large save, interrupt an offline update, lose a graphics context, then verify the map, camera, audio and save after relaunch. |
| 2 | Refine close-up animation and materials | Review mounted turns and foot contact on slopes, improve the silhouette of tree crowns and review roof materials at maximum zoom under moving light. Check the frame budget before shipping each model set. |
| 2 | Measure tutorial and campaign difficulty with players | Record completion and drop-off for each steward step, time to the first town, victory path and reasons for losses. Compare with the automated campaign sample. |
| 2 | Review accessibility and platform distribution | Test touch and keyboard use, reduced motion, contrast and audio cues. Complete the native build and submission checks in [STORE.md](STORE.md). |
