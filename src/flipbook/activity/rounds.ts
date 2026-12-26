import type { Artifact, Run, StaleReason } from '../../types';
import { NOW, cardsOf, firstCard, questionsOf, type Card } from '../flip/cards.ts';
import { itemPlace, placeOf, type Place } from '../shell/address.ts';
import { settledRounds, waitingRounds } from '../shell/places.ts';
import { tokenNews } from '../../tokenWords.ts';

export function topCards(run: Run, artifact: Artifact | undefined, most = 3): Card[] {
  const cards = cardsOf(run, artifact).filter((c) => c.id !== NOW && !c.away);
  const first = firstCard(cards, run);
  return [...cards.filter((c) => c.id === first), ...cards.filter((c) => c.id !== first)].slice(0, most);
}

export function earlierPlace(run: Run, artifact: Artifact | undefined, runs: Run[]): Place {
  const alone = run.variants.length + (run.aside ?? 0) === 1;
  const stillIt = artifact?.hasCode && artifact.spec.approvedFrom?.run === run.id;
  const busy = waitingRounds(runs).some((r) => r.kind === run.kind && r.name === run.name);
  return (run.kind !== 'tokens' && alone && stillIt && !busy && itemPlace(run.kind, run.name)) || placeOf('activity', { round: run.id });
}

export function recentDesigns(artifacts: Artifact[], runs: Run[], most = 6): Artifact[] {
  const approved = settledRounds(runs, Infinity).flatMap((r) => artifacts.find((a) => a.hasCode && a.kind === r.kind && a.name === r.name) ?? []);
  return [...new Set(approved)].slice(0, most);
}

export const buildsPicks = (run: Run, runs: Run[]) => run.picks.some((p) => questionsOf(runs.find((r) => r.id === p.runId)).length > 0);

export function drawingLine(run: Run, runs: Run[], quiet: boolean): string {
  if (quiet) return 'Your agent went quiet';
  return buildsPicks(run, runs) ? 'Your agent is building your picks' : 'Your agent is drawing';
}

export function secondLooks(artifacts: Artifact[], runs: Run[]): Artifact[] {
  const waiting = waitingRounds(runs);
  return artifacts.filter((a) => a.stale.length > 0 && !waiting.some((r) => r.kind === a.kind && r.name === a.name)).sort((a, b) => a.name.localeCompare(b.name));
}

export function whyLook(stale: StaleReason[]): string {
  const of = (type: string) => new Set(stale.filter((r) => r.type === type).map((r) => r.id)).size;
  const news = tokenNews(stale);
  if (news.length === 1 && new Set(stale.map((r) => r.type)).size === 1) return news[0].line;
  const tokens = news.length;
  const said = [tokens && (tokens === 1 ? news[0].line.replace(/ (changed|was|has).*$/, '').toLowerCase() : `${tokens} ${news.every((n) => n.color) ? 'colors' : 'tokens'}`), of('shell') && 'its app shell', of('app') && 'your app’s own code'].filter(Boolean);
  if (!said.length) return 'Something it uses changed';
  const list = said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : String(said[0]);
  return `${list[0].toUpperCase()}${list.slice(1)} changed`;
}
