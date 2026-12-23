import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, digits } from './clock.ts';

test('15:00 break runs until 15:15 even when the deadline passes during it', () => {
  const start = new Date(2026, 11, 23, 15).getTime();
  const schedule = [
    { id: 'due', title: 'Report', at: start + 600_000 },
    { id: 'break', title: 'Break finished', at: start + 900_000 },
  ];
  assert.equal(snapshot(schedule, start - 1).breakTime, '');
  assert.equal(snapshot(schedule, start).breakTime, '15:00');
  assert.equal(snapshot(schedule, start + 600_000).status, 'Time’s up');
  assert.equal(snapshot(schedule, start + 600_000).breakTime, '05:00');
  assert.equal(snapshot(schedule, start + 900_000).breakTime, '');
});

test('deadline rounds up to the last second and clamps after a suspended tab resumes', () => {
  assert.deepEqual(digits(90_061_000, 0), ['01', '01', '01', '01']);
  assert.deepEqual(digits(100, 99), ['00', '00', '00', '01']);
  assert.deepEqual(digits(100, 5000), ['00', '00', '00', '00']);
});
