import type { Analysis } from './season-data';

export function compareSeason(year: number, data: Analysis) {
  const { races, tables, drivers, colors, wins, teams, comparison } = data;
  const points = { ...tables.points_progression_drivers, ...comparison.otherDriverPoints };
  const { constructors, teamPoints, teamPodiums, sprintScores } = comparison;
  const standings = Object.keys(points).sort((a,b) => points[b].at(-1)! - points[a].at(-1)!);
  const champion = standings[0];
  const count = races.length;
  const gpMax = year <= 2024 ? 26 : 25;
  const sprintMax = year === 2021 ? 3 : 8;
  const possible = count * gpMax + data.sprints * sprintMax - (year === 2021 ? 13.5 : 0);
  const gaps: number[] = [];
  const leaders: string[] = [];
  let comeback = 0;
  let clinch = '';
  let remaining = 0;
  let contenders: string[] = [];
  let available = count * gpMax + data.sprints * sprintMax;
  // Use scheduled full points for future events. Only the realised season maximum
  // adjusts for Spa. No title in the supported seasons required countback.
  function check(scores: Record<string,number>, i: number, sprint: boolean) {
    if (clinch) return;
    const second = Math.max(...standings.filter(n=>n!==champion).map(n=>scores[n]));
    if (scores[champion] - second > available) {
      clinch = races[i] + (sprint ? ' Sprint' : '');
      remaining = count-i-(sprint ? 0 : 1);
    }
  }
  for (let i=0; i<count; i++) {
    const before = (n:string) => points[n][i-1] ?? 0;
    if (i===count-1) {
      const first = Math.max(...standings.map(before));
      contenders = standings.filter(n=>first-before(n)<=available);
    }
    const sprint = sprintScores[i+1];
    if (sprint) {
      available -= sprintMax;
      check(Object.fromEntries(standings.map(n=>[n,before(n)+(sprint[n] ?? 0)])), i, true);
    }
    available -= gpMax;
    const scores = Object.fromEntries(standings.map(n=>[n,points[n][i]]));
    const [first,second] = [...standings].sort((a,b)=>scores[b]-scores[a]);
    gaps.push(scores[first]-scores[second]);
    leaders.push(scores[first]===scores[second] ? first+' = '+second : first+' / '+second);
    comeback = Math.max(comeback,scores[first]-scores[champion]);
    check(scores,i,false);
  }
  const total = points[champion].at(-1)!;
  const metrics = {
    podiums:tables.podium_finishes, wins,
    points:Object.fromEntries(standings.map(name=>[name,points[name].at(-1)!])),
    top10:tables.point_finishes, dnfs:tables.dnfs, fastest:tables.fastest_laps,
  };
  return { year, races, count, champion, drivers, colors, standings, metrics,
    constructors, teamPoints, teamPodiums, teamWins:teams, teamSeries:tables.points_progression_constructors,
    points, gaps, leaders, comeback, clinch, remaining, contenders, close:gaps.filter(v=>v<=10).length,
    values:[count,data.sprints,total,gaps.at(-1)!,total/possible,data.changes,Object.keys(wins).length,
      Object.keys(teams).length,Object.keys(metrics.podiums).length] };
}
export type Season = ReturnType<typeof compareSeason>;
export type Metric = keyof Season['metrics'];
