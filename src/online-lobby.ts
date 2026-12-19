import type { MatchRules } from './online-match';

export type Ballot = { vote?: MatchRules['layout']; approved?: boolean };
export const isLayout = (v: unknown): v is MatchRules['layout'] => v==='classic'||v==='straits';
export function mapBallot(votes: readonly (MatchRules['layout'] | null)[]){
  const classic=votes.filter(v=>v==='classic').length, straits=votes.filter(v=>v==='straits').length;
  const layout=classic===straits ? votes[0]! : classic>straits ? 'classic' : 'straits';
  return {classic,straits,layout};
}

export const enoughSeats=(mode: MatchRules['mode'],n:number) => mode==='teams' ? n===4 : n>=2&&n<=4;
export const canStart=(mode: MatchRules['mode'],players: Ballot[]) =>
  enoughSeats(mode,players.length+1)&&players.every(p=>p.approved===true);
export const sameRules=(a:MatchRules,b:MatchRules) =>
  a.mode===b.mode&&a.layout===b.layout&&a.minutes===b.minutes&&a.difficulty===b.difficulty;

export function validRoster(m:Record<string,unknown>,n:number,rules:MatchRules){
  return typeof m.revision==='number'&&Number.isSafeInteger(m.revision)&&m.revision>=0&&
    typeof m.seat==='number'&&Number.isInteger(m.seat)&&m.seat>=1&&m.seat<n&&
    Array.isArray(m.votes)&&m.votes.length===n&&isLayout(m.votes[0])&&
    m.votes.every(v=>v===null||isLayout(v))&&mapBallot(m.votes).layout===rules.layout&&
    validMask(m.approved,n);
}
export const validMask=(v:unknown,n:number):v is number =>
  typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<(1<<n);
