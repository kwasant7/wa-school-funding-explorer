/**
 * The whole state as a choice on How It Works: its record must be the published
 * statewide totals and the sum of the districts, not a third set of figures.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { YEARS, yearData } from '@/lib/data';
import { STATEWIDE_CODE } from '@/lib/selected-district';
import { isStatewide, selectionRecord } from '@/lib/statewide-selection';

const near = (a: number, b: number, within: number) =>
  assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`);

describe('the whole state on How It Works', () => {
  it('adds up the districts in every year', () => {
    for (const year of YEARS) {
      const { districts, statewide } = yearData(year);
      const state = selectionRecord(STATEWIDE_CODE, year);
      assert.ok(state && isStatewide(state));
      assert.equal(state.rev.total, statewide.revenues.total);
      assert.equal(state.perPupil, statewide.avgPerPupil);
      const sum = (pick: (d: (typeof districts)[number]) => number) =>
        districts.reduce((total, d) => total + pick(d), 0);
      near(state.fundingEnrollment, sum((d) => d.fundingEnrollment), 1);
      near(state.fundingFte.high, sum((d) => d.fundingFte.high), 0.01);
      near(state.demo.sped, sum((d) => d.demo.sped), 0);
    }
  });

  it('still finds one district, and nothing for an unknown code', () => {
    assert.equal(selectionRecord('17001', '2025-26')?.code, '17001');
    assert.equal(selectionRecord('00000', '2025-26'), null);
  });
});
