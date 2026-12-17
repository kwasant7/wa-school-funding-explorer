/**
 * The "Big 3" - special education, transportation and MSOC - for one district,
 * computed from OSPI's files on the definitions of AESD's Big 3 dashboard (see
 * scripts/build-big3.py for the definitions and how closely the two agree).
 *
 * One place does the arithmetic so the brief, its PDF and anything else that
 * quotes these gaps cannot drift apart: a gap is what a program costs minus the
 * funding that arrives for it, and a district's total counts only the programs
 * that fall short.
 */
import big3Json from '@/data/big3.json';

export type Big3Program = { revenue: number; cost: number };
export type Big3Key = 'sped' | 'transportation' | 'msoc';
export type Big3Record = Record<Big3Key, Big3Program> & {
  /** K-12 basic plus alternative learning students, without Running Start. */
  students: number;
  /** A district with no high school whose MSOC cost is not the dashboard's; see build-big3.py. */
  msocCostDiffers?: boolean;
};

export const BIG3_YEAR: string = big3Json.schoolYear;
/**
 * False for a year AESD has not published, whose figures follow the
 * dashboard's definitions but could not be checked against it.
 */
export const BIG3_CHECKED: boolean = big3Json.checkedAgainstDashboard !== false;
/** AESD's public Big 3 dashboard, whose definitions these figures follow. */
export const BIG3_DASHBOARD_URL =
  'https://app.powerbi.com/view?r=eyJrIjoiMzNiMGJlMjUtMTcwNC00YWMwLTg0ODktYTU5Zjg3NGJmOWJmIiwidCI6ImE5ZWIyNzExLTg0M2YtNDhjMC04M2NkLWM0M2FjNjAwOTgzMSJ9';
const BIG3 = big3Json.districts as Record<string, Big3Record>;

export const BIG3_KEYS: readonly Big3Key[] = ['sped', 'transportation', 'msoc'];

/** The district's Big 3 figures, or null where AESD's dashboard has no line for it. */
export function big3For(code: string): Big3Record | null {
  return BIG3[code] ?? null;
}

/** What the program costs beyond its funding; negative when funding covers it. */
export function big3Gap(program: Big3Program): number {
  return program.cost - program.revenue;
}

export type Big3Totals = {
  gaps: Record<Big3Key, number>;
  /** Only the programs that fall short, added together. */
  total: number;
  /**
   * How far MSOC funding ran ahead of MSOC cost (0 when it fell short).
   * `total` follows AESD and counts shortfalls only, but MSOC money is part
   * of general apportionment and not tied to its line, so a surplus there
   * really is available for the other two - and a sentence quoting `total`
   * without it overstates the gap (Shelton's $1.1M shortfall against a $1.2M
   * MSOC surplus). Special education and transportation surpluses are not
   * netted: that money stays with its program (and special education's
   * "funding" includes federal IDEA and Medicaid).
   */
  msocAhead: number;
  /** `total` divided by AESD's student count, as its per-pupil amounts are. */
  perStudent: number;
};

export function big3Totals(record: Big3Record): Big3Totals {
  const gaps = {
    sped: big3Gap(record.sped),
    transportation: big3Gap(record.transportation),
    msoc: big3Gap(record.msoc),
  };
  const total = BIG3_KEYS.reduce((sum, key) => sum + Math.max(0, gaps[key]), 0);
  return {
    gaps,
    total,
    msocAhead: Math.max(0, -gaps.msoc),
    perStudent: record.students > 0 ? total / record.students : 0,
  };
}
