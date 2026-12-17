import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { driverSeasonStats } from '../src/data/f1ChampionStats.ts';

for (let year = 2020; year <= 2026; year++) {
  test(`${year} chart series match the championship archive and GP totals`, async () => {
    const data = JSON.parse(await readFile(`src/data/seasons/${year}-season.json`, 'utf8'));
    const sum = counts => Object.values(counts).reduce((a,b) => a+b, 0);
    const races = data.races.length;
    assert.equal(sum(data.wins),races);
    assert.equal(sum(data.teams),races);
    assert.equal(sum(data.tables.podium_finishes),3*races);
    for (const key of ['points_progression_drivers', 'points_progression_constructors']) {
      const svg = await readFile(`public/formula/${year}-season/${key}.svg`, 'utf8');
      const strokes = [...svg.matchAll(/<polyline [^>]*stroke="(#[a-fA-F0-9]+)"/g)].map(match=>match[1]);
      const colors = Object.keys(data.tables[key]).map(name=>data.colors[data.drivers[name] ?? name]);
      assert.deepEqual(colors,strokes);
    }
    const [winner,points] = Object.entries(data.tables.points_progression_drivers)[0];
    const record = driverSeasonStats[year];
    assert.ok(record.name.endsWith(winner));
    assert.equal(record.points,points.at(-1));
    assert.equal(record.wins,data.wins[winner]);
    assert.equal(record.podiums,data.tables.podium_finishes[winner]);
    for (const series of [data.tables.points_progression_drivers,data.tables.points_progression_constructors]) {
      for (const totals of Object.values(series)) {
        assert.equal(totals.length,races);
        assert.ok(totals.every(Number.isFinite));
      }
    }
  });
}

import { compareSeason } from '../src/utils/season-comparison.ts';
const titles = [
  ['Turkish',3,1], ['Abu Dhabi',0,2], ['Japan',4,1], ['Qatar Sprint',6,1],
  ['Las Vegas',2,1], ['Abu Dhabi',0,3], ['Mexico',4,1],
];
for (const [i, expected] of titles.entries()) {
  const year = 2020+i;
  test(year+' comparison accounts for the complete field, sprints and constructor adjustments',async()=>{
    const data=JSON.parse(await readFile('src/data/seasons/'+year+'-season.json','utf8'));
    const s=compareSeason(year,data);
    assert.deepEqual([s.clinch,s.remaining,s.contenders.length],expected);
    assert.equal(s.standings.length,Object.keys(s.drivers).length);
    assert.equal(s.gaps.at(-1),s.values[3]);
    assert.equal(Object.keys(data.comparison.sprintScores).length,data.sprints);
    assert.equal(Object.values(s.teamPodiums).reduce((a,b)=>a+b),s.count*3);
    for(const [driver,history] of Object.entries(data.tables.points_progression_drivers)) {
      assert.ok(!(driver in data.comparison.otherDriverPoints));
      assert.deepEqual(s.points[driver],history);
    }
    for(const name of s.standings){
      const pts=Object.values(s.teamPoints).reduce((n,team)=>n+(team[name]??0),0);
      assert.equal(pts,s.metrics.points[name]);
    }
    for(const team of s.constructors) {
      const sum=Object.values(s.teamPoints[team]).reduce((a,b)=>a+b);
      assert.equal(sum-(team==='Racing Point'?15:0),s.teamSeries[team].at(-1));
    }
    if(year===2021) {
      assert.equal(s.close,15);
      assert.equal(s.gaps.at(-2),0);
    }
    if(year===2022) assert.equal(s.constructors[5],'Alfa Romeo');
    if(year===2024) {
      assert.equal(s.teamPoints.Ferrari.Bearman,6);
      assert.equal(s.teamPoints.Haas.Bearman,1);
    }
    if(year===2025) assert.equal(s.comeback,34);
  });
}
