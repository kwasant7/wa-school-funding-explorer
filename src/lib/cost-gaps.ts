import costGapsJson from '@/data/cost-gaps.json';
import districtsJson from '@/data/districts.json';
import { big3For } from '@/lib/big3';
import { districtPath } from '@/lib/district-slug';
import { fmtInt, fmtMoney, fmtMoneyFull } from '@/lib/format';
import type { ProgramGap, RankedDistrict } from '@/lib/topic-stats';

/**
 * Three cost-versus-funding measures outside the Big 3, for one school year
 * and every reporting entity: utilities and insurance against the utilities
 * part of the MSOC rate, substitute pay against the formula's substitute days,
 * and the special education safety net. Built by scripts/build-cost-gaps.py
 * from OSPI's F-196 files, the apportionment workbook and the Safety Net
 * Application Summary; the definitions, and the checks against the December
 * 2026 complaint's figures, are in that script's docstring and DATA_SOURCES.md.
 *
 * Like big3.ts they follow the definitions of AESD's dashboard and are
 * computed from OSPI's files. They live apart from it because they are not
 * part of the Big 3 total: utilities and insurance already sit inside MSOC.
 */

export type CostGapMeasure = 'utilitiesInsurance' | 'substitutes';
export type CostGapPair = { spent: number; funded: number };

export type SafetyNetRecord = {
  /** High Need Individual applications: students, then dollars. */
  hniRequested: number;
  hniAwarded: number;
  hniRequestAmount: number;
  hniAwardAmount: number;
  /** Community Impact applications, dollars only. */
  ciRequestAmount: number;
  ciAwardAmount: number;
};

export type CostGapRecord = {
  utilitiesInsurance: CostGapPair;
  substitutes: CostGapPair;
  safetyNet: SafetyNetRecord;
};

export type CostGapFormula = {
  /** The utilities part of the regular per-student MSOC rate. */
  utilitiesPerStudent: number;
  substituteDays: number;
  substituteRatePerDay: number;
};

export const COST_GAPS_YEAR: string = costGapsJson.schoolYear;
/**
 * The safety net's year, which can trail COST_GAPS_YEAR: OSPI posts each
 * year's Safety Net Application Summary months after the year ends.
 */
export const SAFETY_NET_YEAR: string = costGapsJson.safetyNetYear ?? COST_GAPS_YEAR;
export const COST_GAPS_FORMULA: CostGapFormula = costGapsJson.formula;
export const COST_GAPS_SAFETY_NET_URL: string = costGapsJson.safetyNetUrl;

const RECORDS = costGapsJson.districts as Record<string, CostGapRecord>;

export function costGapsFor(code: string): CostGapRecord | null {
  return RECORDS[code] ?? null;
}

/** An entity with nothing on either side has no data for the measure, not a zero gap. */
export function hasMeasure(pair: CostGapPair): boolean {
  return pair.spent !== 0 || pair.funded !== 0;
}

/** Whether the district filed any safety-net application that year. */
export function appliedToSafetyNet(sn: SafetyNetRecord): boolean {
  return sn.hniRequested > 0 || sn.ciRequestAmount > 0;
}

/**
 * One sentence on the district's safety-net year. Three cases, because a zero
 * has two meanings here - "applied and got nothing" and "never applied" - and
 * the page must not let a reader confuse them. Shared by the district page
 * and the explorer so the two never word the same year differently.
 *
 * Each sentence is one template literal, and each phrase that changes with a
 * number ("1 high-cost student" / "240 high-cost students") is a whole phrase
 * of its own: the language switcher translates a template as a pattern, and
 * a word like "were" pasted in on its own would stay English.
 */
export function safetyNetSentence(name: string, year: string, sn: SafetyNetRecord): string {
  if (sn.hniRequested > 0) {
    const requested =
      sn.hniRequested === 1 ? '1 high-cost student' : `${fmtInt(sn.hniRequested)} high-cost students`;
    const approved =
      sn.hniAwarded === 1 ? '1 was approved' : `${fmtInt(sn.hniAwarded)} were approved`;
    // "$5.7M of the $5.7M requested" is what rounding does to a near-full
    // award, so an exact match is said in words and a near match in full.
    const award =
      sn.hniAwardAmount === sn.hniRequestAmount
        ? `the full ${fmtMoney(sn.hniRequestAmount)} requested`
        : fmtMoney(sn.hniAwardAmount) === fmtMoney(sn.hniRequestAmount)
          ? `${fmtMoneyFull(sn.hniAwardAmount)} of the ${fmtMoneyFull(sn.hniRequestAmount)} requested`
          : `${fmtMoney(sn.hniAwardAmount)} of the ${fmtMoney(sn.hniRequestAmount)} requested`;
    const base = `In ${year} ${name} asked OSPI's special education safety net for help with ${requested}; ${approved}, for ${award}.`;
    return sn.ciAwardAmount > 0
      ? `${base} It also received ${fmtMoney(sn.ciAwardAmount)} in community-impact safety-net funding.`
      : base;
  }
  if (sn.ciRequestAmount > 0) {
    return `In ${year} ${name} applied to OSPI's special education safety net for community-impact funding only, and received ${fmtMoney(sn.ciAwardAmount)} of the ${fmtMoney(sn.ciRequestAmount)} requested.`;
  }
  return `${name} did not apply to OSPI's special education safety net in ${year}, the fund a district can turn to when one student's services cost far more than the formula provides.`;
}

/**
 * A district's temporary staff pay in the formula's own unit: the
 * substitute days per funded position that would have cost what it actually
 * spent. The allowance is days x rate x positions, so the positions cancel
 * and the figure is simply days x spent / funded. Null where either side is
 * missing, since neither a zero nor an infinity is a comparison.
 */
export function substituteDayEquivalent(pair: CostGapPair): number | null {
  if (pair.funded <= 0 || pair.spent <= 0) return null;
  return (COST_GAPS_FORMULA.substituteDays * pair.spent) / pair.funded;
}

/**
 * What funding `days` substitute days per position, instead of today's
 * allowance, would add for one district. The allowance is linear in days, so
 * it is the district's own allowance scaled by the change - no assumed
 * position count, the same approach the special education lever takes.
 */
export function substituteNewMoney(pair: CostGapPair, days: number): number {
  if (pair.funded <= 0) return 0;
  return pair.funded * (days / COST_GAPS_FORMULA.substituteDays - 1);
}

/**
 * Students to divide by: AESD's count where it publishes one, otherwise
 * funding FTE - the rule topic-stats and the district page's Big 3 table
 * already follow, so a per-student figure here sits beside theirs on equal
 * terms.
 */
export function costGapStudents(code: string, fte: number): number {
  const aesd = big3For(code);
  return aesd && aesd.students > 0 ? aesd.students : fte;
}

/** Statewide funding, cost and gap for one measure, shaped like topic-stats' programGap. */
export function costGapTotals(measure: CostGapMeasure): ProgramGap {
  let allocated = 0;
  let spent = 0;
  let districtsAbove = 0;
  let districtsCompared = 0;

  for (const d of districtsJson.districts) {
    const pair = RECORDS[d.code]?.[measure];
    if (!pair || !hasMeasure(pair)) continue;
    districtsCompared += 1;
    allocated += pair.funded;
    spent += pair.spent;
    if (pair.spent > pair.funded) districtsAbove += 1;
  }

  return { allocated, spent, gap: spent - allocated, districtsAbove, districtsCompared };
}

/**
 * Districts ranked by per-student gap for one measure. `minFte` separates the
 * large districts out, as rankedByGap does, because the extremes of the full
 * list are tiny districts where one invoice moves the per-student figure.
 */
export function rankedByCostGap(
  measure: CostGapMeasure,
  { limit = 8, minFte = 0 }: { limit?: number; minFte?: number } = {}
): RankedDistrict[] {
  const rows: RankedDistrict[] = [];

  for (const d of districtsJson.districts) {
    const pair = RECORDS[d.code]?.[measure];
    if (!pair || !hasMeasure(pair)) continue;
    const fte = d.fundingEnrollment || d.enrollment || 0;
    if (fte < minFte) continue;
    const divisor = costGapStudents(d.code, fte);
    const gap = pair.spent - pair.funded;
    rows.push({
      code: d.code,
      name: d.name,
      href: districtPath(d.code),
      fte,
      students: divisor,
      gap,
      gapPerPupil: divisor > 0 ? gap / divisor : 0,
    });
  }

  return rows.sort((x, y) => y.gapPerPupil - x.gapPerPupil).slice(0, limit);
}

export type SafetyNetTotals = SafetyNetRecord & {
  /** Entities that filed at least one application. */
  applicants: number;
  /** Entities on the site the file covers. */
  entities: number;
};

export function safetyNetTotals(): SafetyNetTotals {
  const sum: SafetyNetTotals = {
    applicants: 0,
    entities: 0,
    hniRequested: 0,
    hniAwarded: 0,
    hniRequestAmount: 0,
    hniAwardAmount: 0,
    ciRequestAmount: 0,
    ciAwardAmount: 0,
  };
  for (const d of districtsJson.districts) {
    const sn = RECORDS[d.code]?.safetyNet;
    if (!sn) continue;
    sum.entities += 1;
    if (!appliedToSafetyNet(sn)) continue;
    sum.applicants += 1;
    sum.hniRequested += sn.hniRequested;
    sum.hniAwarded += sn.hniAwarded;
    sum.hniRequestAmount += sn.hniRequestAmount;
    sum.hniAwardAmount += sn.hniAwardAmount;
    sum.ciRequestAmount += sn.ciRequestAmount;
    sum.ciAwardAmount += sn.ciAwardAmount;
  }
  return sum;
}

export type SafetyNetRanked = {
  code: string;
  name: string;
  href: string;
  hniRequested: number;
  hniAwarded: number;
  hniAwardAmount: number;
};

/** Districts that applied for the most high-need students, most first. */
export function rankedBySafetyNet({ limit = 8 }: { limit?: number } = {}): SafetyNetRanked[] {
  const rows: SafetyNetRanked[] = [];
  for (const d of districtsJson.districts) {
    const sn = RECORDS[d.code]?.safetyNet;
    if (!sn || sn.hniRequested === 0) continue;
    rows.push({
      code: d.code,
      name: d.name,
      href: districtPath(d.code),
      hniRequested: sn.hniRequested,
      hniAwarded: sn.hniAwarded,
      hniAwardAmount: sn.hniAwardAmount,
    });
  }
  return rows
    .sort((x, y) => y.hniRequested - x.hniRequested || y.hniAwardAmount - x.hniAwardAmount)
    .slice(0, limit);
}
