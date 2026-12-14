import { bAtXY, canPlace, type State, type Kingdom } from './sim';
import { N8 } from './terrain';

// Project the territory this market will claim, without looking into the fog
// or mutating the building grid. Diagonal cottages also support the market.
export function marketNeighbors(s:State, k:Kingdom, x:number, y:number) {
  const market={x,y};
  let homes=0, plots=0;
  for (const [dx,dy] of N8) {
    const col=x+dx, row=y+dy;
    if (col<0 || row<0 || col>=s.w || row>=s.h || !s.explored[row*s.w+col]) continue;
    const b=bAtXY(s,col,row);
    if (b?.owner===k.id && b.type==='cottage') homes++;
    else if (!canPlace(s,k,'cottage',col,row,market)) plots++;
  }
  return {homes,plots};
}
