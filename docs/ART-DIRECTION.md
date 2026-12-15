# Art direction for Hearth & Crown

Use the original first-person action medallions in `src/field-icons.webp`, the officer portraits in `src/field-officers.webp` and the close-up animated models in `src/world/valley.glb` as the quality references. The player should recognize the same general in the roster, on either map and through the visor.

## What to aim for

- Give people believable proportions and weight. Show anticipation, contact, follow-through and recovery. Let boots settle on the ground. Test a stride over the seam between two different elevations.
- Make the material legible. Light should catch chased brass edges, dark steel, wood grain and cloth differently. Use rich enamel, natural stone, subdued leather, dark pine and warm ivory lettering. Avoid cartoon contours, flat illustrated substitutes and oversized fantasy proportions.
- Preserve the character of each house through its standards, colors and silhouette. A rename changes the label. A commission changes the officer and portrait.
- For story scenes, use the lighting in `public/assets/img/saga_kit.webp` and `saga_council.webp`. Keep faces and the crucial prop readable in the wide or shallow crop. Give the reader live text over a quiet background. The image should carry the setting without spoiling the next turn.
- Give each button one clear subject. Check recognition at actual size before judging fine detail. Use simple directional marks for camera controls, aiming and warnings. Keep color-independent labels and one clear priority during a timed block.

## Inventory and decisions for this release

| Family | What changed and what to compare |
| --- | --- |
| Combat and officers | Six field medallions and four alternate portraits. Check the crest, status, health and live keyboard or controller bindings. |
| Orders, resources, navigation and progression | 84 new emblems cover the previous icon set. Additional art covers the compass, muster, settings, fleet and story letter. The launcher retains the cottage and crown composition. |
| Scenery and units | Rebuilt 91 standalone thumbnails using the same materials and geometry as the models. Repacked the 99-cell fallback with those renders and the existing effects. The main map uses varied baked sheets and animated poses. |
| Land and river | Articulated companies, porters, wildlife, officers, vessels and first-person arms. Improved foliage, soil, building relief, dock positions and shadows. The overview reduces distant geometry in dense formations. |
| Narrative | Eight original chapter plates. Each has an identifiable cast member or object connected to that act. |
| Existing images retained | The painted ruler, adviser, event, era, company card and victory illustrations already have detailed lighting and subject-specific compositions. Ground, water and structure textures continue to supply the shaders. Fire, sparks, arrows, smoke and other effects serve brief motion cues. |
| Small functional marks | Direction, pan, zoom, sky and selection marks stay simple for fast recognition. Inspect in both bright sun and low light. |

An illustration has more surface detail than a formation viewed from the sky. Preserve readable silhouettes and consistent lighting as distance changes. Compare actual gameplay captures separately from concept work.

## Responsive presentation

Use `src/artwork.css` for stock, interface and card sizing. The viewport sets the range, the component limits the area, and the control keeps its target. Use contain for icon art, and reserve the aspect ratio of story plates while they download. Respect safe areas. Do not stretch circular artwork, scale the entire page or clip labels at a card edge.

Check portrait and landscape, including 320×568, 568×320, 390×844, 844×390, 600×820, 768×1024, 1024×768, 1280×830 and 1920×1080. Check a high pixel density device as well. A viewport too short to hold the controls pauses the map behind a resize hint.

## Rebuild and review

1. Use the current kit in Blender and the Three.js renderer for map objects. Run `npm run models` to export the model and refresh its overview indices. Run `npm run sprites`, the company and marshal bake scripts, and `npm run art:thumbnails` when their source art changes. Check the river rigs with `node scripts/shipyard.mjs --check`.
2. The reviewed WebPs ship directly in the repository. The image generator reads the default quality and art styles in `art/manifest.json`. A missing local raw cache preserves the published images. Working from a new illustrated sheet, validate the row order, transparency and spacing at game size. Keep full source masters for review outside the game download.
3. After building, run `npm run test:art`, `npm run test:motion`, `npm run test:viewport`, `npm run test:hero`, `npm run test:controller` and `npm run test:story`. Use `ART_PROOFS=1` with the viewport test to save paired map and build screenshots.
4. Check a real gesture at the lower edge of the block label, an interrupted attack, a low-light scene, a packed march and a busy court. Inspect the actual game recording for contact and timing. Browser emulation can catch layout and event errors. It cannot establish wireless latency or sustained device frame rates.
