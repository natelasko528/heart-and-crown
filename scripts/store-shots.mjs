// Store and manifest screenshots, taken from the real build with the QA harness (see QA.md).
//   npx vite build --outDir /tmp/qa/shots/dist --emptyOutDir
//   DIST=/tmp/qa/shots/dist PORT=4331 VW=390 VH=844 DPR=2 OUT=/tmp/qa/shots node scripts/qa.mjs "$PWD/scripts/store-shots.mjs"
// PNGs go to OUT. With SCREENS=public/assets/screens they are also written there as WebP for the web manifest.
// Store sizes: iPhone 6.9" wants 1320x2868 (VW=440 VH=956 DPR=3); Google Play phone shots: e.g. VW=360 VH=780 DPR=3.
// To fill the realm, the AI plays your seat for a few game minutes (not a user action), then hands it back.
import sharp from 'sharp';
import path from 'node:path';
export default async (api) => {
  const { wait, shot, tapSel, evalJs } = api; const out = [];
  const take = async n => { await wait(400); out.push([n, await shot(n)]); };
  await wait(1500); await take('1-title');
  await tapSel('[data-s="new"]');
  await evalJs(() => { document.querySelector('#seed').value = '1739'; }); await tapSel('[data-s="diff:1"]'); await tapSel('[data-s="tut:0"]'); await take('2-new-realm');
  await tapSel('[data-s="start"]'); await tapSel('[data-s="brief-go"]'); await wait(2500);
  await evalJs(() => { const { app, step } = window.__hc, s = app.s, k = s.kingdoms[0]; k.human = false; for (let i = 0; i < 14 * 60 * 5 && !s.over; i++) step(s); k.human = true; window.__hc.center(k.hx, k.hy); s.event = null; s.nextEventAt = s.time + 600; });
  // notifications pile up while the AI plays; hide them so the town is visible
  await evalJs(() => { const st = document.createElement('style'); st.textContent = '#toasts{display:none!important}'; document.head.append(st); });
  await wait(6000); await evalJs(() => { window.__hc.app.s.event = null; }); await take('3-town');
  await tapSel('#nav-build'); await take('4-build');
  await tapSel('#nav-learn'); await take('5-learn');
  await tapSel('#nav-realm'); await take('6-realm');
  if (process.env.SCREENS) {
    const names = { '1-title':'title', '3-town':'town', '4-build':'build', '6-realm':'realm' };
    for (const [n, f] of out) if (names[n]) {
      await sharp(f).resize(780, 1688).webp({ quality: 84, effort: 6 })
        .toFile(path.join(process.env.SCREENS, names[n] + '.webp'));
    }
  }
};
