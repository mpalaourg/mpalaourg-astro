import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driverChampions, constructorChampions } from '../src/data/f1Champions.ts';
import { driverSeasonStats, constructorSeasonStats } from '../src/data/f1ChampionStats.ts';

test('champions have a single record for every season since each championship began', () => {
  for (const [entries, stats, start] of [
    [driverChampions, driverSeasonStats, 1950],
    [constructorChampions, constructorSeasonStats, 1958],
  ]) {
    const years = Array.from({ length: driverChampions[0].year - start + 1 }, (_, i) => start + i);
    assert.deepEqual(Object.keys(stats).map(Number), years);
    assert.deepEqual(entries.map(row => row.year), years.reverse());
  }
  for (const { year, name } of driverChampions) {
    const stats = driverSeasonStats[year];
    assert.equal(stats.name, name);
    assert.ok(stats.wins <= stats.podiums);
  }
});

test('same-surname drivers do not share results', () => {
  assert.deepEqual(driverSeasonStats[2001], {
    name: 'Michael Schumacher', wins: 9, podiums: 14, poles: 11, dnfs: 2, points: 123,
  });
  assert.equal(driverSeasonStats[2002].podiums, 17);
  assert.equal(driverSeasonStats[1962].podiums, 6);
});

test('constructor totals use the official score and include results from non-scoring drivers', () => {
  const vanwall = constructorSeasonStats[1958];
  assert.equal(vanwall.total.points, 48);
  assert.equal(vanwall.drivers.reduce((sum, driver) => sum + driver.points, 0), 68);
  for (const { drivers, total } of Object.values(constructorSeasonStats)) {
    for (const field of ['wins', 'podiums', 'poles', 'dnfs']) {
      assert.equal(total[field], drivers.reduce((sum, driver) => sum + driver[field], 0));
    }
  }
});
