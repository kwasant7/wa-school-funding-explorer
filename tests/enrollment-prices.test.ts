/**
 * The figures behind the four charts at the end of How It Works. Their titles state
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
  districtFigures,
  ENROLLMENT,
  HEADLINES,
  indexedFrom2019,
  KINDERGARTEN,
  STATE_PER_STUDENT,
} from '@/lib/enrollment-prices';
import kindergartenByDistrict from '@/data/kindergarten-districts.json';
import big3Json from '@/data/big3.json';
import { BIG3_KEYS, big3Sources, type Big3Sources } from '@/lib/big3';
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
    const charts = readFileSync('src/components/EnrollmentPriceCharts.tsx', 'utf8');
    assert.ok(charts.includes(`in the year to ${CPI_LATEST.month}.`));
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

  it('splits Big 3 funding by who paid it, adding up to the whole', () => {
    for (const [code, record] of Object.entries(big3Json.districts)) {
      for (const key of BIG3_KEYS) {
        const { state, federal, other } = big3Sources(record[key]);
        assert.ok(state >= 0 && federal >= 0 && other > -0.01, `${code} ${key}`);
      }
      assert.equal(big3Sources(record.msoc).state, record.msoc.revenue);
    }
    const { sped, transportation } = statewideBig3().programs;
    const inMillions = ({ state, federal, other }: Big3Sources) =>
      [state, federal, other].map((n) => Math.round(n / 1e6));
    assert.deepEqual(inMillions(sped.sources), [2882, 265, 24]);
    assert.deepEqual(inMillions(transportation.sources), [800, 0, 8]);
    for (const { allocated, sources } of [sped, transportation]) {
      const sum = sources.state + sources.federal + sources.other;
      assert.ok(Math.abs(sum - allocated) < 1);
    }
  });

  it('has district kindergarten counts that add up to the statewide ones', () => {
    assert.deepEqual(kindergartenByDistrict.years, KINDERGARTEN.years);
    const districts = Object.values(kindergartenByDistrict.districts) as (number | null)[][];
    KINDERGARTEN.students.forEach((statewide, i) => {
      const total = districts.reduce((sum, counts) => sum + (counts[i] ?? 0), 0);
      assert.ok(Math.abs(total / statewide - 1) < 0.002, `${KINDERGARTEN.years[i]}: ${total}`);
    });
  });

  it('reads one district and leaves out what it cannot compare', () => {
    const seattle = districtFigures('17001');
    assert.deepEqual([seattle.kindergarten[0], seattle.kindergarten[6]], [4669, 3751]);
    assert.equal(indexedFrom2019(seattle.enrollment)?.[6]?.toFixed(1), '91.3');
    assert.equal(indexedFrom2019([null, 20, 30]), null);
    assert.equal(indexedFrom2019([9, 20, 30]), null);
    assert.deepEqual(indexedFrom2019([10, null, 15]), [100, null, 150]);
  });
});
