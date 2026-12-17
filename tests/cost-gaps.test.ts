/**
 * Tests for the cost-gaps data (utilities and insurance, substitute pay, the
 * special education safety net) and the surfaces that read it: the topic-page
 * helpers, the district page's "Beyond the Big 3" block, and the assistant's
 * district context.
 *
 * The figures asserted below are the ones scripts/build-cost-gaps.py checked
 * against AESD's dashboard and the December 2026 complaint, so a regenerated file that drifts from
 * them is caught here rather than on a district page.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  COST_GAPS_FORMULA,
  COST_GAPS_SAFETY_NET_URL,
  COST_GAPS_YEAR,
  costGapTotals,
  costGapsFor,
  rankedByCostGap,
  rankedBySafetyNet,
  SAFETY_NET_YEAR,
  safetyNetSentence,
  safetyNetTotals,
  substituteDayEquivalent,
  substituteNewMoney,
} from '@/lib/cost-gaps';
import { simulatorControl } from '@/lib/simulator-config';
import { districtContext } from '@/lib/assistant/context';
import { districtProfile } from '@/lib/district-profile';
import { DISTRICT_REFS } from '@/lib/district-slug';
import { yearData } from '@/lib/data';
import { ANALYSIS_YEAR, LATEST } from '@/lib/years';
import districtsJson from '@/data/districts.json';
import costGapsPriorJson from '@/data/cost-gaps-2024-25.json';

const TACOMA = '27010';

describe('cost-gaps data', () => {
  it('describes the year the site joins its cost comparisons on', () => {
    assert.equal(COST_GAPS_YEAR, ANALYSIS_YEAR);
    assert.equal(districtsJson.schoolYear, ANALYSIS_YEAR);
  });

  it('has a row for every entity on the site', () => {
    for (const d of districtsJson.districts) {
      assert.ok(costGapsFor(d.code), `${d.name} has no cost-gaps row`);
    }
  });

  it('returns null for an unknown code rather than throwing', () => {
    assert.equal(costGapsFor('99999'), null);
  });

  it('keeps the 2025-26 figures and the 2024-25 safety net checked against the complaint', () => {
    // Utilities and substitutes, 2025-26. The 2024-25 file, below, keeps the
    // figures that matched the complaint.
    const tacoma = costGapsFor(TACOMA)!;
    assert.equal(Math.round(tacoma.utilitiesInsurance.spent / 1e4), 1823);
    assert.equal(Math.round(tacoma.utilitiesInsurance.funded / 1e4), 1229);
    assert.equal(Math.round(tacoma.substitutes.spent / 1e4), 515);
    assert.equal(Math.round(tacoma.substitutes.funded / 1e4), 77);
    // The safety net is still 2024-25, as the complaint counts it.
    assert.equal(SAFETY_NET_YEAR, '2024-25');
    assert.equal(tacoma.safetyNet.hniRequested, 180);
    assert.equal(costGapsFor('17414')!.safetyNet.hniRequested, 317);
    assert.equal(costGapsFor('39007')!.safetyNet.hniRequested, 78);
  });

  it('keeps the 2024-25 figures the District Explorer shows for that year', () => {
    // The ones checked against AESD's dashboard and the complaint ($M):
    // Tacoma utilities 16.07 / 11.93, substitutes 4.70 / 0.81.
    assert.equal(costGapsPriorJson.schoolYear, '2024-25');
    const prior = costGapsPriorJson.districts as Record<
      string,
      { utilitiesInsurance: { spent: number; funded: number }; substitutes: { spent: number; funded: number } }
    >;
    const tacoma = prior[TACOMA];
    assert.equal(Math.round(tacoma.utilitiesInsurance.spent / 1e4), 1607);
    assert.equal(Math.round(tacoma.utilitiesInsurance.funded / 1e4), 1193);
    assert.equal(Math.round(tacoma.substitutes.spent / 1e4), 470);
    assert.equal(Math.round(tacoma.substitutes.funded / 1e4), 81);
    assert.equal(costGapsPriorJson.formula.utilitiesPerStudent, 438.43);
    // One row for each of that year's entities.
    const codes = yearData('2024-25').districts.map((d) => d.code).sort();
    assert.deepEqual(Object.keys(prior).sort(), codes);
  });

  it('carries the workbook constants the funded figures rest on', () => {
    assert.equal(COST_GAPS_FORMULA.substituteDays, 4);
    assert.ok(COST_GAPS_FORMULA.substituteRatePerDay > 100);
    assert.ok(COST_GAPS_FORMULA.utilitiesPerStudent > 0);
    assert.match(COST_GAPS_SAFETY_NET_URL, /^https:\/\/ospi\.k12\.wa\.us\//);
  });

  it('gives a non-applicant zeros, not a missing block', () => {
    const totals = safetyNetTotals();
    assert.ok(totals.applicants < totals.entities, 'every entity applied?');
    const nonApplicant = districtsJson.districts.find(
      (d) => costGapsFor(d.code)!.safetyNet.hniRequested === 0
    )!;
    const sn = costGapsFor(nonApplicant.code)!.safetyNet;
    assert.equal(sn.hniAwarded, 0);
    assert.equal(sn.hniAwardAmount, 0);
  });
});

describe('cost-gap statewide totals and rankings', () => {
  for (const measure of ['utilitiesInsurance', 'substitutes'] as const) {
    it(`${measure}: gap is spent minus funding and counts stay consistent`, () => {
      const t = costGapTotals(measure);
      assert.equal(t.gap, t.spent - t.allocated);
      assert.ok(t.districtsAbove <= t.districtsCompared);
      assert.ok(t.districtsCompared <= districtsJson.districts.length);
      assert.ok(t.spent > t.allocated, 'statewide spending runs above the allowance');
    });
  }

  it('ranks by per-student gap, largest first', () => {
    const ranked = rankedByCostGap('utilitiesInsurance');
    assert.equal(ranked.length, 8);
    for (let i = 1; i < ranked.length; i++) {
      assert.ok(ranked[i - 1].gapPerPupil >= ranked[i].gapPerPupil);
    }
  });

  it('keeps only large districts when minFte is set', () => {
    for (const r of rankedByCostGap('substitutes', { minFte: 10_000 })) {
      assert.ok(r.fte >= 10_000, `${r.name} has ${r.fte} FTE`);
    }
  });

  it('sums the safety net and ranks applicants by students', () => {
    const totals = safetyNetTotals();
    assert.ok(totals.hniAwarded <= totals.hniRequested);
    assert.ok(totals.hniAwardAmount <= totals.hniRequestAmount);
    const top = rankedBySafetyNet({ limit: 3 });
    assert.equal(top.length, 3);
    assert.ok(top[0].hniRequested >= top[1].hniRequested);
    assert.ok(top.every((r) => r.hniRequested > 0));
  });
});

describe('beyond the Big 3 on the district page', () => {
  it('reports each difference as cost minus funding', () => {
    for (const ref of DISTRICT_REFS) {
      const block = districtProfile(ref.code)!.beyondBig3;
      if (!block) continue;
      for (const row of block.rows) {
        assert.equal(row.gap, row.cost - row.funding, `${ref.name} ${row.key}`);
      }
    }
  });

  it('divides by the same student count as the Big 3 rows', () => {
    const p = districtProfile(TACOMA)!;
    const big3 = p.gaps[0];
    const extra = p.beyondBig3!.rows[0];
    const big3Students = big3.gap / big3.gapPerPupil;
    const extraStudents = extra.gap / extra.gapPerPupil;
    assert.ok(Math.abs(big3Students - extraStudents) < 0.5);
  });

  it('labels the block with the cost-gaps year', () => {
    assert.equal(districtProfile(TACOMA)!.beyondBig3!.schoolYear, COST_GAPS_YEAR);
    assert.equal(districtProfile(TACOMA)!.beyondBig3!.applied, true);
  });
});

describe('assistant district context', () => {
  it('serialises under the Worker’s 4,000-character cap for every district', () => {
    // Every entity in the newest year, which is not the set with a static
    // page: schools open and close between the two.
    for (const d of yearData(LATEST).districts) {
      const context = districtContext(d.code, LATEST);
      assert.ok(context, `no context for ${d.name}`);
      const size = JSON.stringify(context).length;
      assert.ok(size <= 4_000, `${d.name} context is ${size} characters`);
    }
  });

  it('carries the cost gaps with their own school year', () => {
    const context = districtContext(TACOMA, LATEST)!;
    assert.equal(context.costGaps?.schoolYear, COST_GAPS_YEAR);
    assert.equal(context.costGaps?.safetyNet.studentsRequested, 180);
    assert.equal(context.costGaps?.substitutes.funded, costGapsFor(TACOMA)!.substitutes.funded);
  });
});

describe('substitute lever helpers', () => {
  const tacoma = costGapsFor(TACOMA)!.substitutes;

  it('expresses temporary pay as days per funded position', () => {
    // 4 days x $5,145,812 / $773,450: about 27 days against the 4 funded.
    const days = substituteDayEquivalent(tacoma)!;
    assert.equal(Math.round(days), 27);
    assert.equal(substituteDayEquivalent({ spent: 100, funded: 0 }), null);
    assert.equal(substituteDayEquivalent({ spent: 0, funded: 100 }), null);
  });

  it('scales the allowance with the days, adding nothing at current law', () => {
    const today = COST_GAPS_FORMULA.substituteDays;
    assert.equal(substituteNewMoney(tacoma, today), 0);
    assert.equal(substituteNewMoney(tacoma, today * 2), tacoma.funded);
    assert.equal(substituteNewMoney({ spent: 1, funded: 0 }, 40), 0);
  });

  it('keeps the statewide day-equivalent inside the slider', () => {
    const totals = costGapTotals('substitutes');
    const statewide = (COST_GAPS_FORMULA.substituteDays * totals.spent) / totals.allocated;
    const control = simulatorControl('substituteDays')!;
    assert.equal(control.baseline, COST_GAPS_FORMULA.substituteDays);
    assert.equal(control.min, control.baseline);
    assert.ok(statewide > control.baseline && statewide < control.max, `${statewide} days`);
  });
});

describe('safety-net sentence', () => {
  const base = {
    hniRequested: 0,
    hniAwarded: 0,
    hniRequestAmount: 0,
    hniAwardAmount: 0,
    ciRequestAmount: 0,
    ciAwardAmount: 0,
  };

  it('says a near-full award in full dollars rather than "$5.7M of $5.7M"', () => {
    const s = safetyNetSentence('Tacoma School District', '2024-25', costGapsFor(TACOMA)!.safetyNet);
    assert.match(s, /180 high-cost students; 180 were approved/);
    assert.match(s, /\$5,670,765 of the \$5,749,294 requested/);
  });

  it('says an exact award in words', () => {
    const s = safetyNetSentence('X', '2024-25', {
      ...base,
      hniRequested: 1,
      hniAwarded: 1,
      hniRequestAmount: 120_000,
      hniAwardAmount: 120_000,
    });
    // fmtMoney writes six figures as "$120K"; the point is "the full ... requested".
    assert.match(s, /1 high-cost student; 1 was approved, for the full \$120K requested\./);
  });

  it('separates community-impact-only applicants from non-applicants', () => {
    const ci = safetyNetSentence('X', '2024-25', { ...base, ciRequestAmount: 50_000, ciAwardAmount: 40_000 });
    assert.match(ci, /community-impact funding only/);
    const none = safetyNetSentence('X', '2024-25', base);
    assert.match(none, /did not apply/);
  });
});
