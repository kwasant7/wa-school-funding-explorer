import source from '@/data/enrollment-prices.json';
import { yearData } from '@/lib/data';

/**
 * The figures behind /fewer-students-higher-prices.
 *
 * enrollment-prices.json holds only what the site had no copy of: the state's
 * enrollment forecast, births, statewide kindergarten counts and the CPI.
 * State funding per student is worked out from the same file as the rest of
 * the site, so it cannot disagree with the other pages.
 */
export const ENROLLMENT = source.enrollment;
export const KINDERGARTEN = source.kindergarten;
export const BIRTHS_URL = source.births.url;
export const CPI = source.cpi;
export const CPI_LATEST = source.cpiLatest;

const last = <T,>(list: readonly T[]): T => list[list.length - 1];
/** Each value as a share of the first, with the first at 100. */
export const indexed = (values: readonly number[]) => values.map((v) => (v / values[0]) * 100);

/**
 * Births that match a kindergarten class. A class entering in September Y was
 * born between September Y-6 and August Y-5, so it takes two thirds of the
 * births of calendar year Y-5 and one third of Y-6's. An estimate: births are
 * published by calendar year here, not by month.
 */
export function birthsForClass(schoolYear: string): number {
  const fall = Number(schoolYear.slice(0, 4));
  const byYear = source.births.byYear as Record<string, number>;
  return Math.round((2 * byYear[fall - 5] + byYear[fall - 6]) / 3);
}
export const BIRTHS = KINDERGARTEN.years.map(birthsForClass);

/** State general-fund revenue per funding FTE, in the dollars of each year. */
export const STATE_PER_STUDENT = CPI.years.map((year) => {
  const s = yearData(year).statewide;
  return s.revenues.state / s.fundingEnrollment;
});

/** What each year's state funding per student buys, against 2019-20 (0 = the same). */
export const BUYING_POWER = STATE_PER_STUDENT.map(
  (v, i) => v / STATE_PER_STUDENT[0] / (CPI.index[i] / CPI.index[0]) - 1
);

export const HEADLINES = {
  /** Students the state expects to lose after the last actual year. */
  expectedLoss:
    ENROLLMENT.fte[ENROLLMENT.years.indexOf(ENROLLMENT.lastActual)] - last(ENROLLMENT.fte),
  kindergartenDrop: 1 - last(KINDERGARTEN.students) / KINDERGARTEN.students[0],
  birthsDrop: 1 - last(BIRTHS) / BIRTHS[0],
  cpiRise: last(CPI.index) / CPI.index[0] - 1,
  buyingPowerLoss: -last(BUYING_POWER),
};
