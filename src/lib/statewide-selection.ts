import { yearData, type District } from '@/lib/data';
import { STATEWIDE_CODE, STATEWIDE_NAME } from '@/lib/selected-district';

/**
 * The whole state as a choice in the How It Works picker. It is every
 * reporting entity added together in the shape of one district record, so the
 * sections below the picker read it the same way. The wording is the
 * components' job: where a sentence names a district, they check `isStatewide`
 * and say something else, or leave out what only fits one district.
 *
 * Kept apart from lib/statewide, whose roll-ups pull in cost files this does
 * not need.
 */
export const isStatewide = (district: { code: string } | null | undefined): boolean =>
  district?.code === STATEWIDE_CODE;

function addUp<T extends Record<string, number>>(rows: T[]): T {
  const sum = { ...rows[0] };
  for (const row of rows.slice(1)) {
    for (const key of Object.keys(sum) as (keyof T)[]) {
      sum[key] = (sum[key] + row[key]) as T[keyof T];
    }
  }
  return sum;
}

export function statewideRecord(year: string): District {
  const { statewide: s, districts } = yearData(year);
  const { suppressed: _, ...demo } = districts[0].demo;
  const demoKeys = Object.keys(demo) as (keyof typeof demo)[];
  return {
    code: STATEWIDE_CODE,
    name: STATEWIDE_NAME,
    county: '',
    esd: '',
    enrollment: s.enrollment,
    fundingEnrollment: s.fundingEnrollment,
    fundingFte: addUp(districts.map((d) => d.fundingFte)),
    demo: {
      ...addUp(
        districts.map((d) => Object.fromEntries(demoKeys.map((k) => [k, d.demo[k]])) as typeof demo)
      ),
      suppressed: [],
    },
    rev: {
      local: s.revenues.local,
      state: s.revenues.state,
      federal: s.revenues.federal,
      other: s.revenues.other,
      total: s.revenues.total,
    },
    exp: s.expenditures,
    surplus: s.surplus,
    fundBalance: null,
    priorFundBalance: null,
    reserveRatio: null,
    perPupil: s.avgPerPupil,
  };
}

/** One year's record for a district code or for the whole state; null if it has none. */
export function selectionRecord(code: string, year: string): District | null {
  if (code === STATEWIDE_CODE) return statewideRecord(year);
  return yearData(year).districts.find((d) => d.code === code) ?? null;
}
