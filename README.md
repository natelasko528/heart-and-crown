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
