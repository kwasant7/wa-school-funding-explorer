import historyJson from '@/data/history.json';

export type District = {
  code: string;
  name: string;
  county: string;
  esd: string;
  enrollment: number;
  fundingEnrollment: number;
  fundingFte: {
    elementary: number;
    k3: number;
    grades46: number;
    middle: number;
    high: number;
    runningStart: number;
    openDoors: number;
    transitionalK: number;
    nonStandard: number;
  };
  demo: {
    lowIncome: number;
    ell: number;
    sped: number;
    homeless: number;
    migrant: number;
    highlyCapable: number;
    /** Groups OSPI withheld under its ">95%" rule; their count reads 0 but is not. */
    suppressed: string[];
  };
  rev: {
    local: number;
    state: number;
    federal: number;
    other: number;
    total: number;
  };
  /** Total general fund expenditures */
  exp: number;
  /**
   * Revenues − expenditures, on fiscal.wa.gov's general-fund definitions. Not
   * the change in fund balance: transfers to other funds and prior-year
   * adjustments are outside both totals. See fundBalanceChange().
   */
  surplus: number;
  /** Ending total fund balance (savings carried forward); null if unavailable */
  fundBalance: number | null;
  /** Last year's ending fund balance; null for the first year or if unavailable */
  priorFundBalance: number | null;
  /** Fund balance as a % of expenditures (reserve ratio); null if unavailable */
  reserveRatio: number | null;
  perPupil: number;
};

export type Statewide = {
  districts: number;
  enrollment: number;
  fundingEnrollment: number;
  revenues: {
    enrollment?: number;
    fundingEnrollment?: number;
    local: number;
    state: number;
    federal: number;
    other: number;
    total: number;
    expenditures?: number;
  };
  expenditures: number;
  surplus: number;
  avgPerPupil: number;
  medianPerPupil: number;
  minPerPupil: number;
  maxPerPupil: number;
};

export type YearData = {
  schoolYear: string;
  statewide: Statewide;
  districts: District[];
};

const byYear = historyJson.byYear as unknown as Record<string, YearData>;

/*
  Re-exported from lib/years so callers that need both the year list and the
  data can keep importing from one place, while callers that need only the list
  can import lib/years directly and avoid pulling history.json into their chunk.
*/
export { YEARS, LATEST, ANALYSIS_YEAR } from '@/lib/years';
import { LATEST as LATEST_YEAR, YEARS as YEAR_LABELS } from '@/lib/years';

export function yearData(year: string): YearData {
  return byYear[year] ?? byYear[LATEST_YEAR];
}

/** A district's value in each year (null where it has no data that year). */
// Charter / compact classification lives in lib/entity; re-exported here for
// the callers that already import it from lib/data.
export { isCharter } from '@/lib/entity';
import { isSchoolDistrict } from '@/lib/entity';

/**
 * School districts proper in a year - charters and tribal compact schools
 * excluded. statewide.districts counts every reporting entity - 315 rather
 * than 293 in 2024-25. Washington has 295 districts: Star (11054) and Shaw
 * Island (28010) file F-196 reports, but data.wa.gov's enrollment data has no
 * district row for Star and reports Shaw Island as 0 students, so
 * fetch-data.mjs (which starts from enrollment) leaves both out.
 */
export function districtCount(year: string): number {
  return yearData(year).districts.filter(isSchoolDistrict).length;
}

/**
 * The newest year, no later than `year`, in which any entity has a year-end
 * fund balance on record. OSPI posts F-196 revenue and spending months before
 * fiscal.wa.gov posts the balances, so the newest year can have none at all;
 * a reserve figure shown for it comes from this year instead, and says so.
 */
export function balanceYear(year: string): string {
  for (let i = YEAR_LABELS.indexOf(year); i >= 0; i -= 1) {
    const label = YEAR_LABELS[i];
    if (byYear[label]?.districts.some((d) => d.fundBalance != null)) return label;
  }
  return year;
}

export function districtSeries<T>(
  code: string,
  pick: (d: District) => T
): { label: string; value: T | null }[] {
  return YEAR_LABELS.map((label) => {
    const d = byYear[label]?.districts.find((x) => x.code === code);
    return { label, value: d ? pick(d) : null };
  });
}

export function statewideSeries<T>(
  pick: (s: Statewide) => T
): { label: string; value: T }[] {
  /*
    Optional-chained like districtSeries above. YEARS and byYear are produced by
    separate steps of fetch-data.mjs, so a year label with no matching entry is
    possible; unguarded this threw and, with no error boundary, blanked the page.
  */
  return YEAR_LABELS.filter((label) => byYear[label]).map((label) => ({
    label,
    value: pick(byYear[label].statewide),
  }));
}
