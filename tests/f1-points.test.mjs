import { test } from 'node:test';
import assert from 'node:assert/strict';
import { racePoints, grandPrixPoints, sprintPoints } from '../src/utils/f1/points.ts';

test('Grand Prix scoring changes at each quarter of the scheduled distance', () => {
  for (const [laps, expected] of [
    [1, []], [2, [6,4,3,2,1]], [14, [6,4,3,2,1]],
    [15, [13,10,8,6,5,4,3,2,1]], [29, [13,10,8,6,5,4,3,2,1]],
    [30, [19,14,12,10,8,6,4,3,2,1]], [44, [19,14,12,10,8,6,4,3,2,1]],
    [45, grandPrixPoints], [60, grandPrixPoints],
  ]) assert.deepEqual(racePoints(laps, 60, true), expected);
  assert.equal(racePoints(42, 57, true)[0], 19);
  assert.equal(racePoints(43, 57, true)[0], 25);
});

test('Sprint threshold and two consecutive racing laps are both required', () => {
  assert.deepEqual(racePoints(9, 20, true, true), []);
  assert.deepEqual(racePoints(10, 20, true, true), sprintPoints);
  assert.deepEqual(racePoints(10, 21, true, true), []);
  for (const sprint of [true, false]) assert.deepEqual(racePoints(20, 20, false, sprint), []);
  assert.equal(sprintPoints[0] + sprintPoints[1] + grandPrixPoints[0] + grandPrixPoints[1], 58);
});
