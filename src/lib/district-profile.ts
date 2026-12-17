import { districtSeries, yearData, ANALYSIS_YEAR, LATEST, YEARS, type District } from '@/lib/data';
import { aleContractsMaterial, metricsFor, percentileOf, type Metrics } from '@/lib/diagnosis';
import { fmtMoney, fmtMoneyFull, fmtInt } from '@/lib/format';
import { groupCount, groupShare, withheldByOspi } from '@/lib/privacy';
import { fundBalanceChange } from '@/lib/reserves';
import { big3For, big3Gap } from '@/lib/big3';
import {
  COST_GAPS_YEAR,
  SAFETY_NET_YEAR,
  appliedToSafetyNet,
  costGapStudents,
  costGapsFor,
  hasMeasure,
  type CostGapPair,
  type SafetyNetRecord,
} from '@/lib/cost-gaps';

/**
 * Everything a static district page renders, assembled once per district at
 * build time.
 *
 * This lives apart from the page component for two reasons: the same numbers
 * feed both the visible page and its `<meta>` description (generateMetadata
 * runs in a separate pass, so the page body cannot hand them over), and the
 * derivations are worth testing without rendering React.
 *
 * Every figure here comes from data already on the site - districts.json,
 * allocation.json, spending.json, levy.json and history.json - reshaped, never
 * recomputed with different assumptions. Where a district has no row in one of
 * the optional datasets, the corresponding section is omitted rather than
 * filled with a zero, which would read as "this district spends nothing on
 * transportation" instead of "we don't have that figure".
 *
 * The page spans two vintages. Revenue, spending, students and demographics
 * are the newest year in history.json (LATEST). The Big 3 gaps, levies and
 * everything else joined from districts.json are ANALYSIS_YEAR, which trails
 * it until the state's final allocation figures and AESD's actuals for the
 * newest year are out. Each carries its own year label on the profile.
 */

/** Sorted per-pupil revenue across all districts in a year, for the percentile rank. */
const perPupilSorted = new Map<string, number[]>();
function perPupilSortedFor(year: string): number[] {
  let sorted = perPupilSorted.get(year);
  if (!sorted) {
    sorted = yearData(year).districts.map((d) => d.perPupil).sort((a, b) => a - b);
    perPupilSorted.set(year, sorted);
  }
  return sorted;
}

export type GapRow = {
  key: 'sped' | 'msoc' | 'transportation';
  label: string;
  /**
   * All funding that arrives for this program. On AESD's Big 3 definition
   * (`aesd: true`) this is every revenue line - state, federal IDEA, Medicaid,
   * and payments from other districts. On the state-only fallback it is the
   * state allocation plus other program revenue.
   */
  funding: number;
  /** What the program costs. AESD scope (state + federal) or, on the fallback, F-196 state-program actuals. */
  cost: number;
  /** cost − funding. Positive means the district covered the difference from its own money. */
  gap: number;
  gapPerPupil: number;
  /** True when these are AESD's Big 3 figures; false on the state-only fallback (districts AESD omits). */
  aesd: boolean;
};

/** A fixed-rate formula line outside the Big 3, compared the same way. */
export type ExtraGapRow = {
  key: 'utilities' | 'substitutes';
  label: string;
  funding: number;
  cost: number;
  /** cost − funding. Positive means the district paid the difference itself. */
  gap: number;
  gapPerPupil: number;
};

/**
 * The "Beyond the Big 3" block: utilities and insurance (a closer look inside
 * the MSOC line, not an addition to it), substitute pay, and the special
 * education safety net. cost-gaps.json covers one school year, so the block
 * carries its own label rather than the profile's.
 */
export type BeyondBig3 = {
  schoolYear: string;
  /** The safety net's year, which can trail schoolYear. */
  safetyNetYear: string;
  rows: ExtraGapRow[];
  safetyNet: SafetyNetRecord;
  /** False when the district filed no safety-net application at all. */
  applied: boolean;
};

export type TrendRow = {
  year: string;
  perPupil: number | null;
  total: number | null;
  enrollment: number | null;
};

export type DemographicRow = {
  label: string;
  count: number;
  /**
   * False when the count is a blank read as 0: no students with disabilities
   * reported although the state paid a special-education allocation (the
   * Report Card leaves small counts out). Paschal Sherman, Benge.
   */
  reported: boolean;
  districtRate: number;
  statewideRate: number;
  /** The count and share as displayed, after OSPI's small-group rules. */
  countText: string;
  rateText: string;
};

export type DistrictProfile = {
  code: string;
  name: string;
  county: string;
  esd: string;
  /**
   * The year of the headline figures - revenue, spending, students and
   * demographics. LATEST, or ANALYSIS_YEAR for an entity with no newer row
   * (one that closed, or whose enrollment OSPI now withholds).
   */
  schoolYear: string;
  /** The year of the Big 3 gaps and the other figures joined from districts.json. */
  analysisYear: string;
  metrics: Metrics;
  fundingFte: number;
  headcount: number;
  revenue: { local: number; state: number; federal: number; other: number; total: number };
  perPupil: number;
  /** 0-100: share of districts with per-student revenue at or below this one. */
  perPupilPercentile: number;
  statewideMedianPerPupil: number;
  expenditures: number;
  surplus: number;
  /**
   * The year `fundBalance` and `reserveRatio` describe. It trails schoolYear
   * while the newest year's ending balances are unpublished.
   */
  balanceYear: string;
  fundBalance: number | null;
  reserveRatio: number | null;
  /** How the balance moved during balanceYear; null with no prior balance. */
  fundBalanceChange: number | null;
  /** Revenue minus spending, and spending, in balanceYear. */
  balanceYearSurplus: number;
  balanceYearExpenditures: number;
  /** % change in funded enrollment from the first year on the site to schoolYear. */
  enrollmentChange: number | null;
  gaps: GapRow[];
  /** Sum of the positive gaps: locally covered dollars above the formula. */
  coveredLocally: number;
  /** MSOC funding above MSOC cost (0 when short); see Big3Totals.msocAhead. */
  msocAhead: number;
  /** Null when cost-gaps.json has nothing to show for this entity. */
  beyondBig3: BeyondBig3 | null;
  demographics: DemographicRow[];
  levy: Metrics['levy'];
  capBlocked: number;
  leaShare: number;
  trend: TrendRow[];
  /** Years, oldest first, in which this district reported data at all. */
  firstYearWithData: string | null;
};

function demographics(record: District, year: string, m: Metrics): DemographicRow[] {
  const d = record.demo;
  const head = record.enrollment || 1;
  const state = yearData(year);
  const swHead = state.statewide.enrollment || 1;
  const sw = state.districts.reduce(
    (acc, x) => {
      acc.lowIncome += x.demo.lowIncome;
      acc.ell += x.demo.ell;
      acc.sped += x.demo.sped;
      acc.highlyCapable += x.demo.highlyCapable;
      acc.homeless += x.demo.homeless;
      acc.migrant += x.demo.migrant;
      return acc;
    },
    { lowIncome: 0, ell: 0, sped: 0, highlyCapable: 0, homeless: 0, migrant: 0 }
  );

  const rows: [string, number, number, boolean][] = [
    ['Low income', d.lowIncome, sw.lowIncome, withheldByOspi(d, 'lowIncome')],
    ['English learners', d.ell, sw.ell, false],
    ['Students with disabilities', d.sped, sw.sped, false],
    ['Highly capable', d.highlyCapable, sw.highlyCapable, false],
    ['Experiencing homelessness', d.homeless, sw.homeless, false],
    ['Migrant', d.migrant, sw.migrant, false],
  ];

  return rows.map(([label, count, swCount, hidden]) => ({
    label,
    count,
    reported: !(label === 'Students with disabilities' && count === 0 && (m.alloc?.specialEd ?? 0) > 0),
    districtRate: (100 * count) / head,
    statewideRate: (100 * swCount) / swHead,
    countText: groupCount(count, head, hidden),
    rateText: groupShare(count, head, 1, hidden),
  }));
}

function gaps(m: Metrics): GapRow[] {
  // The Big 3 gaps follow AESD's Big 3 dashboard (waschoolfunding.org) - the
  // same definition OSPI, JLARC and the "Big 3" legislation use: a program's
  // full cost (state plus federal) minus every revenue line that funds it
  // (state, federal IDEA, Medicaid, payments from other districts), divided by
  // AESD's own K-12-plus-ALE student count. Every surface on the site - this
  // page, the explorer, the brief and the PDF - now quotes those figures.
  const aesd = big3For(m.code);
  if (aesd && aesd.students > 0) {
    const row = (
      key: GapRow['key'],
      label: string,
      p: { revenue: number; cost: number }
    ): GapRow => {
      const gap = big3Gap(p);
      return {
        key,
        label,
        funding: p.revenue,
        cost: p.cost,
        gap,
        gapPerPupil: gap / aesd.students,
        aesd: true,
      };
    };
    return [
      row('sped', 'Special education', aesd.sped),
      row('msoc', 'Materials, supplies & operating costs (MSOC)', aesd.msoc),
      row('transportation', 'Student transportation', aesd.transportation),
    ];
  }

  // Fallback for the handful of entities AESD does not publish (some charters
  // and tribal compact schools): the site's own state-program figures. Both
  // sides of every comparison have to exist, or the "gap" is just one number
  // minus nothing - which is how a missing dataset turns into a headline
  // claiming the state funds zero percent of a program.
  if (!m.alloc || !m.spend) return [];
  return [
    {
      key: 'sped' as const,
      label: 'Special education',
      funding: m.alloc.specialEd + m.spend.spedOtherRevenue,
      cost: m.spend.sped,
      gap: m.spedGap,
      gapPerPupil: m.spedGapPerPupil,
      aesd: false,
    },
    {
      key: 'msoc' as const,
      label: 'Materials, supplies & operating costs (MSOC)',
      funding: m.alloc.msocBig3,
      cost: m.spend.msocBig3,
      gap: m.msocGap,
      gapPerPupil: m.msocGapPerPupil,
      aesd: false,
    },
    {
      key: 'transportation' as const,
      label: 'Student transportation',
      funding: m.alloc.transportation + m.spend.transportationOtherRevenue,
      cost: m.spend.transportation,
      gap: m.transGap,
      gapPerPupil: m.transGapPerPupil,
      aesd: false,
    },
  ];
}

function beyondBig3(m: Metrics): BeyondBig3 | null {
  const r = costGapsFor(m.code);
  if (!r) return null;

  // Same divisor as the Big 3 rows, so the two tables' per-student columns
  // can be read against each other.
  const students = costGapStudents(m.code, m.fte);
  const row = (key: ExtraGapRow['key'], label: string, pair: CostGapPair): ExtraGapRow => {
    const gap = pair.spent - pair.funded;
    return {
      key,
      label,
      funding: pair.funded,
      cost: pair.spent,
      gap,
      gapPerPupil: students > 0 ? gap / students : 0,
    };
  };

  const rows: ExtraGapRow[] = [];
  if (hasMeasure(r.utilitiesInsurance)) {
    rows.push(row('utilities', 'Utilities & insurance (part of MSOC)', r.utilitiesInsurance));
  }
  if (hasMeasure(r.substitutes)) {
    rows.push(row('substitutes', 'Substitute & other temporary staff pay', r.substitutes));
  }
  const applied = appliedToSafetyNet(r.safetyNet);

  // Nothing on either side and no application: the block would only say zero.
  if (rows.length === 0 && !applied) return null;
  return { schoolYear: COST_GAPS_YEAR, safetyNetYear: SAFETY_NET_YEAR, rows, safetyNet: r.safetyNet, applied };
}

function trend(code: string): TrendRow[] {
  const perPupil = districtSeries(code, (d) => d.perPupil);
  const total = districtSeries(code, (d) => d.rev.total);
  const enrollment = districtSeries(code, (d) => d.fundingEnrollment);
  return YEARS.map((year, i) => ({
    year,
    perPupil: perPupil[i]?.value ?? null,
    total: total[i]?.value ?? null,
    enrollment: enrollment[i]?.value ?? null,
  }));
}

export function districtProfile(code: string): DistrictProfile | null {
  const m = metricsFor(code);
  if (!m) return null;

  const find = (year: string) => yearData(year).districts.find((d) => d.code === code);
  // The same row districts.json holds, typed as the history's District.
  const analysis = find(ANALYSIS_YEAR);
  if (!analysis) return null;
  const latest = find(LATEST);
  const head = latest ?? analysis;
  const schoolYear = latest ? LATEST : ANALYSIS_YEAR;
  // Year-end balances are published later than revenue: fall back a year
  // rather than print "Not reported" over a balance that is on record.
  const balance = head.fundBalance != null ? head : analysis;
  const balanceYear = balance === head ? schoolYear : ANALYSIS_YEAR;

  const rows = trend(code);
  const withData = rows.filter((r) => r.total != null);
  const gapRows = gaps(m);
  const baseFte = rows[0]?.enrollment ?? 0;

  return {
    code: m.code,
    name: m.name,
    county: m.record.county,
    esd: m.record.esd,
    schoolYear,
    analysisYear: ANALYSIS_YEAR,
    metrics: m,
    fundingFte: head.fundingEnrollment,
    headcount: head.enrollment,
    revenue: head.rev,
    perPupil: head.perPupil,
    perPupilPercentile: percentileOf(perPupilSortedFor(schoolYear), head.perPupil),
    statewideMedianPerPupil: yearData(schoolYear).statewide.medianPerPupil,
    expenditures: head.exp,
    surplus: head.surplus,
    balanceYear,
    fundBalance: balance.fundBalance,
    reserveRatio: balance.reserveRatio,
    fundBalanceChange: fundBalanceChange(balance),
    balanceYearSurplus: balance.surplus,
    balanceYearExpenditures: balance.exp,
    enrollmentChange:
      baseFte > 0 ? (100 * (head.fundingEnrollment - baseFte)) / baseFte : null,
    gaps: gapRows,
    coveredLocally: gapRows.reduce((sum, g) => sum + Math.max(0, g.gap), 0),
    msocAhead: Math.max(0, -(gapRows.find((g) => g.key === 'msoc')?.gap ?? 0)),
    beyondBig3: beyondBig3(m),
    demographics: demographics(head, schoolYear, m),
    levy: m.levy,
    capBlocked: m.capBlocked,
    leaShare: m.leaShare,
    trend: rows,
    firstYearWithData: withData[0]?.year ?? null,
  };
}

/**
 * The `<meta name="description">` for a district page.
 *
 * Built from the district's own numbers so all 315 differ in substance rather
 * than in a swapped proper noun, and capped near Google's display limit so the
 * useful half is not the half that gets truncated. Reads as a sentence a
 * person would write, not a keyword list.
 */
export function districtMetaDescription(p: DistrictProfile): string {
  const parts = [
    `${p.name} received ${fmtMoney(p.revenue.total)} in ${p.schoolYear} general-fund revenue`,
    `${fmtMoneyFull(p.perPupil)} per student for ${fmtInt(Math.round(p.fundingFte))} funded students`,
  ];
  if (p.coveredLocally > 0) {
    // The gaps are a year behind the revenue while analysisYear trails, so
    // they name their year - in the room "program" took, to stay under the
    // length search engines show.
    const shortfalls =
      p.analysisYear === p.schoolYear
        ? 'Big 3 program shortfalls'
        : `${p.analysisYear} Big 3 shortfalls`;
    parts.push(
      `with ${fmtMoney(p.coveredLocally)} of ${shortfalls} covered from other general-fund money` +
        (aleContractsMaterial(p.metrics)
          ? ` (incl. ${fmtMoney(p.metrics.spend?.msocBig3AleContracts ?? 0)} of online teaching contracts)`
          : '')
    );
  }
  return `${parts.join(', ')}. State, local levy and federal breakdown from official OSPI data.`;
}

/** The 12 largest districts by funded enrollment, for internal links. */
export function largestDistricts(limit = 12) {
  return [...yearData(LATEST).districts]
    .sort((a, b) => b.fundingEnrollment - a.fundingEnrollment)
    .slice(0, limit)
    .map((d) => ({ code: d.code, name: d.name }));
}
