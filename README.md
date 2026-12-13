# Hearth & Crown

A medieval strategy game for phones: build a town where layout matters, study through four ages, and outbuild, outthink or outfight rival courts.

```
npm install
npm run dev        # play locally
npm run build      # static build in dist/, deploys to Vercel as is
npm run balance    # AI-vs-AI balance run: npm run balance -- 30 1
OPENAI_API_KEY=... npm run art   # regenerate missing art from art/manifest.json
```
Plays offline once loaded (service worker, `src/sw.js`), and ships to the App Store and Google Play as a Capacitor 9
app (`capacitor.config.ts`; needs Node 24+): see docs/STORE.md for the submission checklist and native build steps.
Privacy policy: `public/privacy.html`.

See DESIGN.md for the rules and numbers.

## Playing and testing

Open **Army → Fleet** to build a waterfront harbor, launch cutters and run trading barges. New maps connect the starting claims by river. Existing saves keep their terrain.

Read the [field guide](docs/FIELD-GUIDE.md) for camera controls, formations, combat timing and reduced motion. Tap **More** for tactical orders or the portrait for morale and cohesion.

Open **Realm → Survey the map** (G) to pause and jump to a company, ship, harbor, keep or discovered site.
Use **Menu → Recent news** to revisit messages. A finished game goes into **Hall of Reigns**
on the title screen. Replay opens setup with that map and its original rules.

Use Node 24 and a recent Chrome or Chromium. Run `npm ci` then `npm test` for the build,
campaign, combat, terrain and navy tests, three browser journeys and save/offline checks. Set `CHROME_PATH` if
the executable is outside the usual locations. See [QA.md](QA.md) for longer runs.

## Valley camera and artwork

Open `?view=3d` or `?view=2d` to pick the starting view. Switch during a game under **Menu → Settings → 3D valley**. Both views share the same realm. A missing or lost WebGL 2 context switches play to 2D.

Drag to pan. Use **Q / E** to rotate, **V** to change elevation, **+ / −** or the wheel to zoom and **0** to restore the opening camera. Middle drag or Alt + left drag turns and tilts freely. On touchscreens, pinch and twist together. Tap the compass on phones to open the camera controls. **H** centres the keep with your current angles, and **I** finds the next idle company.

The playable 3D scene uses an orthographic camera, instanced Blender meshes, sunlight and painted occlusion. The 2D view loads matching WebP sheets on demand. The build includes all exported assets. Regeneration requires Blender 4.3 and Chromium with WebGL 2.

```sh
npm run models -- -- /tmp/Hearth-and-Crown.blend
npm run sprites
ART_OUT=/tmp/hearth-art npm run test:art
node scripts/shipyard.mjs --check
```

See [the release tasks](docs/3D-ROADMAP.md) for the asset counts and device tests.
