// Synthetic load test only. Play the simulation to a busy fight, then measure
// a fully revealed, zoomed-out valley. Three-second windows include startup.
import 'tsx/esm';
const { newGame, step } = await import('../src/sim/sim.ts');
await import('../src/sim/ai.ts');
await import('../src/sim/missions.ts');

export const waitUntil = 'load';
const s = newGame({ size: 'large', pace: 'standard', difficulty: 1, tutorial: false, headless: true, seed: 1049 });
for (let i = 0; i < 7000 && !s.over; i++) step(s);
s.explored.fill(1);
export default async ({page, evalJs, fps, shot, tapSel}) => {
  console.log('Fixture', s.tick, 'buildings', s.buildings.length, 'companies', s.companies.length);
  await evalJs(state => {
    const k = state.kingdoms[0];
    const resume = {z:0.54, x:k.hx + 0.5, y:k.hy + 0.5, paused:false, speed:1};
    localStorage.setItem('hc_save_v1', JSON.stringify({...state, resume}));
  }, s);
  await page.reload({waitUntil:'load'});
  await page.waitForSelector('[data-s="continue"]');
  await tapSel('[data-s="continue"]');
  await page.waitForFunction(() => !!window.__hc?.app.s);
  for (let i = 0; i < 4; i++) {
    const rate = await fps(3000);
    console.log('Window', i + 1, 'fps', rate, await evalJs(() => ({
      tick:window.__hc.app.s.tick, scale:window.__hc.render.scale, chunks:window.__hc.render.chunks
    })));
  }
  await shot('battle');
};
