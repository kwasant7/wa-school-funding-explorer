/**
 * Washington's two limits on local enrichment levies (RCW 84.52.0531), as
 * plain functions so the simulator card and the tests share one formula.
 *
 * A district collects the SMALLEST of three amounts:
 *   1. what its voters approved,
 *   2. the per-student limit = enrollment x per-student cap,
 *   3. the tax-rate limit    = assessed value / 1,000 x rate cap ($2.50 today).
 *
 * Enrollment is the prior school year's annual average FTE, as the statute
 * says (RCW 84.52.0531(2)(c), (d)). Every input is OSPI's own, from its 2027
 * levy projection workbook via levy.json. Nothing here is rounded: the page
 * rounds only when it prints a number.
 */
import levyData from '@/data/levy.json';

const LAW = levyData.assumptions;

/** One district's levy inputs (a levy.json record has these fields). */
export type LevyInputs = {
  /** Assessed property value, dollars. */
  av: number;
  /** Prior-year annual average FTE students. */
  enrollment: number;
  /** Levy amount voters approved for the collection year. */
  levy: number;
};

/** The two limits a policy sets. */
export type LevyPolicy = {
  /** Dollars per student. */
  perPupilCap: number;
  /** Dollars per $1,000 of assessed value. */
  rateCap: number;
};

/** The three amounts that can hold a levy back. */
export type LevyConstraint = 'approved' | 'perPupil' | 'rate';

/** The collection year these limits apply to (calendar year). */
export const LEVY_COLLECTION_YEAR = levyData.calendarYear;

/** Per-student cap for districts under 40,000 students, this collection year. */
export const STANDARD_PER_PUPIL_CAP = LAW.maxLevyPerPupil;

/** Per-student cap for districts of 40,000+ students (only Seattle). */
export const LARGE_PER_PUPIL_CAP = LAW.maxLevyPerPupilLarge;

/** The tax-rate cap: $2.50 per $1,000. Fixed in statute, not inflated. */
export const RATE_CAP = LAW.maxLevyRate;

/** From 2031 one cap applies to every district (RCW 84.52.0531(2)(c)(ii)). */
export const PER_PUPIL_CAP_2031 = 5_035;

/** The rate slider's far end and step: $2.50 (today) to $4.00, by $0.05. */
export const RATE_CAP_MAX = 4;
export const RATE_CAP_STEP = 0.05;

const LARGE_DISTRICTS = new Set<string>(LAW.largeDistrictCodes);

/** The per-student cap a district lives under today. */
export function currentPerPupilCap(code: string): number {
  return LARGE_DISTRICTS.has(code) ? LARGE_PER_PUPIL_CAP : STANDARD_PER_PUPIL_CAP;
}

/** Current law for one district. */
export function currentLaw(code: string): LevyPolicy {
  return { perPupilCap: currentPerPupilCap(code), rateCap: RATE_CAP };
}

/** Each limit under one policy, and what the district can collect. */
export function levyLimits(district: LevyInputs, policy: LevyPolicy) {
  const approved = district.levy;
  const perPupilLimit = district.enrollment * policy.perPupilCap;
  const rateLimit = (district.av / 1000) * policy.rateCap;
  // The most the law lets it levy, whatever voters approved.
  const legalLimit = Math.min(perPupilLimit, rateLimit);
  const collectible = Math.min(approved, legalLimit);
  // Every amount equal to the smallest is binding - ties are possible.
  // Within half a dollar counts as equal.
  const amounts: [LevyConstraint, number][] = [
    ['approved', approved],
    ['perPupil', perPupilLimit],
    ['rate', rateLimit],
  ];
  const binding = amounts
    .filter(([, amount]) => amount - collectible < 0.5)
    .map(([name]) => name);
  return {
    approved,
    perPupilLimit,
    rateLimit,
    legalLimit,
    collectible,
    /** Approved by voters but over a limit, so it cannot be collected. */
    uncollectible: Math.max(0, approved - collectible),
    binding,
  };
}

/**
 * Today versus a proposed policy, for one district.
 *
 * A proposal never LOWERS a district's own limit: Seattle keeps its higher
 * per-student cap until the proposal passes it.
 */
export function levyScenario(
  district: LevyInputs,
  today: LevyPolicy,
  proposed: LevyPolicy
) {
  const now = levyLimits(district, today);
  const next = levyLimits(district, {
    perPupilCap: Math.max(proposed.perPupilCap, today.perPupilCap),
    rateCap: Math.max(proposed.rateCap, today.rateCap),
  });
  return {
    now,
    next,
    /** More of the voter-approved levy the district could collect. */
    additional: next.collectible - now.collectible,
    /**
     * New legal room ABOVE what voters approved. This is not money: it only
     * becomes money if voters approve a bigger levy.
     */
    needsVote: Math.max(0, next.legalLimit - Math.max(district.levy, now.legalLimit)),
    /** Share of the approved levy that is collectible (null with no levy). */
    shareCollectible: district.levy > 0 ? next.collectible / district.levy : null,
  };
}
