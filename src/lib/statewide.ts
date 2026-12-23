import districtsJson from '@/data/districts.json';
import { BIG3_KEYS, type Big3Key } from '@/lib/big3';
import { costGapStudents, costGapTotals } from '@/lib/cost-gaps';
import { YEARS, yearData, type District } from '@/lib/data';
import { isCharter, isCompact } from '@/lib/entity';
import { RESERVE_BENCHMARK_PCT, fundBalanceChange } from '@/lib/reserves';
import { programGap, rankedByGap, type ProgramGap } from '@/lib/topic-stats';

/**
 * The whole state as one profile: every figure the District Explorer shows for
 * a district, added up across all of them.
 *
 * Nothing here is a new source. Each number is a sum or a count over data the
 * district profiles already show, so the statewide profile and the district
 * profiles cannot disagree about what a figure means.
 *
 * "All of them" is every entity that files with OSPI - school districts,
 * charter schools and tribal compact schools - the same set the explorer's
 * statewide tiles and history.json's own statewide totals count.
 */

export type DemoKey = Exclude<keyof District['demo'], 'suppressed'>;

const DEMO_KEYS: DemoKey[] = [
  'lowIncome',
  'ell',
  'sped',
  'highlyCapable',
  'homeless',
  'migrant',
];

export type StatewideYear = {
  year: string;
  /** Every reporting entity: districts, charters and tribal compact schools. */
  entities: number;
  districts: number;
  charters: number;
  compacts: number;
  /** October headcount. */
  enrollment: number;
  /** Annual-average funding FTE. */
  fundingEnrollment: number;
  rev: District['rev'];
  exp: number;
  surplus: number;
  /** Entities whose spending exceeded their revenue. */
  deficits: number;
  /** Year-end fund balances added together, over the entities that report one. */
  fundBalance: number;
  /**
   * How far those balances moved since last year, over the entities with both
   * years on record. Null in the first year of the data.
   */
  fundBalanceChange: number | null;
  /** Combined fund balance as a % of the same entities' combined spending. */
  reserveRatio: number | null;
  /** Entities whose own reserve ratio is under the State Auditor's 60 days. */
  belowBenchmark: number;
  /** Entities with a reserve ratio on record - the denominator for the above. */
  withReserveRatio: number;
  /** Each student group as a % of enrolled students. */
  demoShare: Record<DemoKey, number>;
};

export function statewideYear(year: string): StatewideYear {
  const { schoolYear, statewide: s, districts: ds } = yearData(year);

  let charters = 0;
  let compacts = 0;
  let deficits = 0;
  let fundBalance = 0;
  let spendingBehindBalances = 0;
  let change = 0;
  let changes = 0;
  let belowBenchmark = 0;
  let withReserveRatio = 0;
  const demo = Object.fromEntries(DEMO_KEYS.map((k) => [k, 0])) as Record<DemoKey, number>;

  for (const d of ds) {
    if (isCharter(d)) charters += 1;
    else if (isCompact(d)) compacts += 1;
    if (d.surplus < 0) deficits += 1;
    if (d.fundBalance != null) {
      fundBalance += d.fundBalance;
      spendingBehindBalances += d.exp;
    }
    const moved = fundBalanceChange(d);
    if (moved != null) {
      change += moved;
      changes += 1;
    }
    if (d.reserveRatio != null) {
      withReserveRatio += 1;
      if (d.reserveRatio < RESERVE_BENCHMARK_PCT) belowBenchmark += 1;
    }
    for (const k of DEMO_KEYS) demo[k] += d.demo[k];
  }

  return {
    year: schoolYear,
    entities: ds.length,
    districts: ds.length - charters - compacts,
    charters,
    compacts,
    enrollment: s.enrollment,
    fundingEnrollment: s.fundingEnrollment,
    rev: {
      local: s.revenues.local,
      state: s.revenues.state,
      federal: s.revenues.federal,
      other: s.revenues.other,
      total: s.revenues.total,
    },
    exp: s.expenditures,
    surplus: s.surplus,
    deficits,
    fundBalance,
    fundBalanceChange: changes > 0 ? change : null,
    reserveRatio:
      spendingBehindBalances > 0 ? (100 * fundBalance) / spendingBehindBalances : null,
    belowBenchmark,
    withReserveRatio,
    demoShare: Object.fromEntries(
      DEMO_KEYS.map((k) => [k, s.enrollment > 0 ? (100 * demo[k]) / s.enrollment : 0])
    ) as Record<DemoKey, number>,
  };
}

/** Every year on the site, oldest first, for the trend charts. */
export function statewideYears(): StatewideYear[] {
  return YEARS.map(statewideYear);
}

export type StatewideBig3 = {
  programs: Record<Big3Key, ProgramGap>;
  /**
   * The three programs' gaps added together, statewide cost minus statewide
   * funding. A district whose funding covered a program offsets one where it
   * fell short - the figure AESD's state summary and the December 2026
   * complaint quote.
   */
  net: number;
  /**
   * Only the shortfalls, district by district and program by program - the
   * rule each district's own Big 3 card follows. Larger than `net`, because
   * one district's surplus does not pay another's bill.
   */
  shortfallsOnly: number;
  /** Entities short in at least one of the three. */
  entitiesShort: number;
  entities: number;
  /** The students AESD divides by, summed (funding FTE where it has none). */
  students: number;
  /** `net` per student. */
  perStudent: number;
};

export function statewideBig3(): StatewideBig3 {
  const programs = {
    sped: programGap('sped'),
    transportation: programGap('transportation'),
    msoc: programGap('msoc'),
  };
  const net = BIG3_KEYS.reduce((sum, key) => sum + programs[key].gap, 0);

  let shortfallsOnly = 0;
  const short = new Set<string>();
  for (const key of BIG3_KEYS) {
    // Every entity's own gap for the program; the ranking order is not used.
    for (const row of rankedByGap(key, { limit: Infinity })) {
      if (row.gap > 0) {
        shortfallsOnly += row.gap;
        short.add(row.code);
      }
    }
  }

  let students = 0;
  for (const d of districtsJson.districts) {
    students += costGapStudents(d.code, d.fundingEnrollment || d.enrollment || 0);
  }

  return {
    programs,
    net,
    shortfallsOnly,
    entitiesShort: short.size,
    entities: programs.sped.districtsCompared,
    students,
    perStudent: students > 0 ? net / students : 0,
  };
}

/**
 * The costs on the last How It Works card, statewide. Never a total: utilities
 * and insurance are already inside MSOC.
 */
export function statewideCosts() {
  return {
    sped: programGap('sped'),
    msoc: programGap('msoc'),
    utilitiesInsurance: costGapTotals('utilitiesInsurance'),
    substitutes: costGapTotals('substitutes'),
    transportation: programGap('transportation'),
  };
}
