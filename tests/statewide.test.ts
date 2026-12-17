/**
 * Tests for the statewide profile's roll-ups (src/lib/statewide.ts), the
 * numbers behind `/districts?d=all`.
 *
 * Every figure there is a sum or a count over what the district profiles
 * already show, so most of these check that the sums still close. The pinned
 * 2024-25 Big 3 figures are the AESD statewide totals the December 2026
 * complaint quotes, so a regenerated 2024-25 file that drifts from them is
 * caught here.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import big3PriorJson from '@/data/big3-2024-25.json';
import { balanceYear, districtCount, yearData } from '@/lib/data';
import { RESERVE_BENCHMARK_PCT } from '@/lib/reserves';
import { statewideBig3, statewideYear, statewideYears } from '@/lib/statewide';
import { programGap } from '@/lib/topic-stats';
import { LATEST, YEARS } from '@/lib/years';

const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not within ${tolerance} of ${expected}`
  );

describe('statewide year', () => {
  it('covers every year on the site, oldest first', () => {
    assert.deepEqual(
      statewideYears().map((y) => y.year),
      YEARS
    );
  });

  for (const year of YEARS) {
    it(`${year}: totals are the districts added up`, () => {
      const s = statewideYear(year);
      const ds = yearData(year).districts;
      const sum = (pick: (d: (typeof ds)[number]) => number) =>
        ds.reduce((total, d) => total + pick(d), 0);

      assert.equal(s.entities, ds.length);
      assert.equal(s.districts + s.charters + s.compacts, s.entities);
      assert.equal(s.districts, districtCount(year));

      near(s.rev.total, sum((d) => d.rev.total), 1);
      near(s.exp, sum((d) => d.exp), 1);
      near(s.surplus, sum((d) => d.surplus), 1);
      // Every entity's total is rounded on its own, up to $2 from its four
      // rounded categories, and those differences add up across the state.
      near(s.rev.local + s.rev.state + s.rev.federal + s.rev.other, s.rev.total, 2 * ds.length);
      assert.equal(s.enrollment, sum((d) => d.enrollment));
      assert.equal(s.deficits, ds.filter((d) => d.surplus < 0).length);
    });

    it(`${year}: reserves count only entities that report a balance`, () => {
      const s = statewideYear(year);
      const reporting = yearData(year).districts.filter((d) => d.fundBalance != null);
      const balance = reporting.reduce((total, d) => total + (d.fundBalance ?? 0), 0);
      const spending = reporting.reduce((total, d) => total + d.exp, 0);

      near(s.fundBalance, balance, 1);
      if (reporting.length === 0) {
        // Balances are published after revenue: the newest year can have none.
        assert.equal(s.reserveRatio, null);
        assert.notEqual(balanceYear(year), year);
      } else {
        assert.ok(s.reserveRatio != null);
        near(s.reserveRatio, (100 * balance) / spending, 1e-9);
        assert.equal(balanceYear(year), year);
      }
      assert.ok(s.belowBenchmark <= s.withReserveRatio);
      assert.ok(s.withReserveRatio <= s.entities);
    });
  }

  it('has no change in fund balance to report in the first year', () => {
    assert.equal(statewideYear(YEARS[0]).fundBalanceChange, null);
    assert.notEqual(statewideYear(balanceYear(LATEST)).fundBalanceChange, null);
  });

  it('falls back to the last year with balances, never forward', () => {
    const year = balanceYear(LATEST);
    assert.ok(YEARS.indexOf(year) <= YEARS.indexOf(LATEST));
    assert.ok(yearData(year).districts.some((d) => d.fundBalance != null));
  });

  it('counts a district below the benchmark by its own ratio, not the state one', () => {
    const s = statewideYear(LATEST);
    const below = yearData(LATEST).districts.filter(
      (d) => d.reserveRatio != null && d.reserveRatio < RESERVE_BENCHMARK_PCT
    ).length;
    assert.equal(s.belowBenchmark, below);
  });

  it('gives each student group as a share of enrollment', () => {
    const s = statewideYear(LATEST);
    for (const share of Object.values(s.demoShare)) {
      assert.ok(share > 0 && share < 100);
    }
  });
});

describe('statewide Big 3', () => {
  const big3 = statewideBig3();

  it('nets to the three program gaps the topic pages print', () => {
    near(
      big3.net,
      programGap('sped').gap + programGap('msoc').gap + programGap('transportation').gap,
      1
    );
    assert.equal(big3.entities, programGap('sped').districtsCompared);
  });

  it('adds up more when surpluses are not allowed to offset shortfalls', () => {
    assert.ok(big3.shortfallsOnly > big3.net);
    assert.ok(big3.entitiesShort > 0 && big3.entitiesShort <= big3.entities);
  });

  it('divides by the students AESD counts', () => {
    assert.ok(big3.students > 0);
    near(big3.perStudent, big3.net / big3.students, 1e-9);
  });

  it('matches the AESD statewide gaps the December 2026 complaint cites, for 2024-25', () => {
    // Complaint paragraphs 80, 113 and 124: $531M, $199M and $62M. This site's
    // list of entities differs from AESD's by a handful of very small ones,
    // which moves each total by about $1M at most. The 2024-25 file, which
    // the District Explorer still shows, summed over that year's entities.
    const entities = new Set(yearData('2024-25').districts.map((d) => d.code));
    const gap = (key: 'sped' | 'transportation' | 'msoc') =>
      Object.entries(big3PriorJson.districts)
        .filter(([code]) => entities.has(code))
        .reduce((sum, [, r]) => sum + r[key].cost - r[key].revenue, 0);
    near(gap('sped'), 531e6, 2e6);
    near(gap('msoc'), 199e6, 2e6);
    near(gap('transportation'), 62e6, 2e6);
  });
});
