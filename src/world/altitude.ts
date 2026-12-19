import { T } from '../sim/data';
import type { MapData } from './ground';

export function altitude(land:MapData,x:number,z:number) {
  const i=Math.floor(x)+land.w*Math.floor(z);
  if(!land.explored[i])return 0;
  switch(land.terrain[i]) {
    case T.FORD: case T.WATER:return -.072;
    case T.HILL:return .119;
    default:return 0;
  }
}
