/**
 * The figures behind /fewer-students-higher-prices. The page's titles state
 * conclusions in words ("fell much faster than births", "fell behind
 * inflation"), so these fail if an update to the data stops supporting them.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  BIRTHS,
  BUYING_POWER,
  CPI,
  CPI_LATEST,
  ENROLLMENT,
  HEADLINES,
  KINDERGARTEN,
  STATE_PER_STUDENT,
} from '@/lib/enrollment-prices';
import { statewideBig3 } from '@/lib/statewide';
import { YEARS } from '@/lib/years';

describe('enrollment, births and inflation', () => {
  it('has one value for every school year', () => {
    assert.equal(ENROLLMENT.fte.length, ENROLLMENT.years.length);
    assert.equal(KINDERGARTEN.students.length, KINDERGARTEN.years.length);
    assert.equal(CPI.index.length, CPI.years.length);
    assert.deepEqual(CPI.years, [...YEARS].sort());
    assert.ok(ENROLLMENT.years.includes(ENROLLMENT.lastActual));
  });

  it('matches births to the class that starts five or six years later', () => {
    assert.equal(BIRTHS[0], Math.round((2 * 88561 + 86566) / 3));
    assert.equal(BIRTHS[BIRTHS.length - 1], Math.round((2 * 83101 + 84918) / 3));
  });

  it('supports what the chart titles say', () => {
    assert.ok(HEADLINES.expectedLoss > 0);
    assert.ok(HEADLINES.kindergartenDrop > 2 * HEADLINES.birthsDrop);
    assert.ok(HEADLINES.buyingPowerLoss > 0);
    const big3 = statewideBig3();
    for (const program of Object.values(big3.programs)) assert.ok(program.gap > 0);
  });

  it('names the month of the latest inflation figure in the text', () => {
    const page = readFileSync('src/app/fewer-students-higher-prices/page.tsx', 'utf8');
    assert.ok(page.includes(`in the year to ${CPI_LATEST.month}.`));
  });

  it('rounds to the figures checked against the sources in December 2026', () => {
    assert.equal(HEADLINES.expectedLoss, 38839);
    assert.equal((HEADLINES.kindergartenDrop * 100).toFixed(0), '16');
    assert.equal((HEADLINES.birthsDrop * 100).toFixed(0), '5');
    assert.equal((HEADLINES.cpiRise * 100).toFixed(1), '32.1');
    assert.equal(Math.round(STATE_PER_STUDENT[0]), 12277);
    assert.deepEqual(
      BUYING_POWER.map((v) => (v * 100).toFixed(1)),
      ['0.0', '-1.8', '-8.1', '-8.0', '-7.3', '-3.7', '-3.6']
    );
    assert.equal(Math.round(statewideBig3().net / 1e6), 816);
  });
});
