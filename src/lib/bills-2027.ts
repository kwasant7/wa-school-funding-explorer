/**
 * The figures behind the "2027 Bills" tab: what five bills filed before the
 * 2027 session would change in a year, for the whole state and for one
 * district.
 *
 * src/data/bills-2027.json holds the parts; scripts/build-bills-2027.py works
 * them out and explains every step. This file adds the parts up into the one
 * amount per bill the page shows. The words are in src/components/Bills2027.tsx.
 */
import data from '@/data/bills-2027.json';
import { fmtMoney } from '@/lib/format';

/** SB 5131 for one district, in 2027 dollars. */
export type LevyParts = {
  /** The levy voters approved. */
  approved: number;
  limitNow: number;
  /** 30% of `base`, less `maxAid`, plus `shift`. */
  limitBill: number;
  levyNow: number;
  levyBill: number;
  leaNow: number;
  leaBill: number;
  /** The state money the bill's limit is 30% of. */
  base: number;
  /** The most state levy aid the bill could pay; 0 where it pays none. */
  maxAid: number;
  /** Levy room moved for high school students another district teaches:
      plus where the district pays for them, minus where it teaches them. */
  shift: number;
  /** The tax rate a levy worth 18% of `base` would need, per $1,000. */
  rate: number;
  /** Today's dollars-per-student cap where that is the lower limit; 0 where
      $2.50 per $1,000 of property value is. */
  perStudent: number;
};

/** SB 5116 for one district. */
export type RateParts = {
  /** 2025-26 students the per-student amount is paid on (FTE). */
  students: number;
  /** The raise per student times `students`. */
  msoc: number;
  /** What special education, a share of the same amount, gains with it. */
  sped: number;
};

type Parts = {
  sb5131?: { levyNow: number; levyBill: number; leaNow: number; leaBill: number };
  sb5116?: { msoc: number; sped: number; stillOver: number };
  sb5146?: { rate: number; averaging: number; reimbursement: number };
  sb5107?: { excess: number };
  hb1114?: { deducted: number };
};
export type BillId = keyof Parts;

export const BILL_IDS: BillId[] = ['sb5131', 'sb5116', 'sb5146', 'sb5107', 'hb1114'];

const DISTRICTS = data.districts as Record<string, Parts>;
const STATEWIDE: Parts = data.statewide;

export const BILL_RATES = data.rates;
/** Department of Revenue county ratios used for SB 5131. */
export const BILLS_RATIO_URL = data.ratioUrl;
/** Statewide average "18 percent levy rate" under SB 5131, dollars per $1,000. */
export const AVERAGE_LEVY_RATE = data.averageLevyRate;
/** SB 5116: 2025-26 costs its higher rate would still leave uncovered. */
export const STILL_OVER = data.statewide.sb5116.stillOver;

/** Yearly change against today's law, split by who pays. Losses are negative. */
export type Change = { state: number; local: number };

function changeIn(parts: Parts, id: BillId): Change | null {
  switch (id) {
    case 'sb5131': {
      const b = parts.sb5131;
      return b ? { state: b.leaBill - b.leaNow, local: b.levyBill - b.levyNow } : null;
    }
    case 'sb5116': {
      const b = parts.sb5116;
      return b ? { state: b.msoc + b.sped, local: 0 } : null;
    }
    case 'sb5146': {
      const b = parts.sb5146;
      return b ? { state: b.rate + b.averaging + b.reimbursement, local: 0 } : null;
    }
    case 'sb5107':
      return parts.sb5107 ? { state: parts.sb5107.excess, local: 0 } : null;
    case 'hb1114':
      return parts.hb1114 ? { state: parts.hb1114.deducted, local: 0 } : null;
  }
}

export function statewideChange(id: BillId): Change {
  return changeIn(STATEWIDE, id)!;
}

/**
 * Why SB 5131 changes a district's levy, or does not:
 *   none   voters have not approved a levy
 *   under  what voters approved fits under both limits: no change
 *   all    the limit goes up enough to collect everything voters approved
 *   part   the limit goes up, but still stops short of what voters approved
 *   less   the bill's limit is below what the district collects today
 */
export type LevyOutcome = 'none' | 'under' | 'all' | 'part' | 'less';

export function levyOutcome({ approved, limitNow, limitBill }: LevyParts): LevyOutcome {
  if (approved === 0) return 'none';
  if (limitBill < Math.min(approved, limitNow)) return 'less';
  if (approved <= limitNow) return 'under';
  return approved <= limitBill ? 'all' : 'part';
}

export function rateParts(code: string): RateParts | null {
  return (DISTRICTS[code]?.sb5116 as RateParts | undefined) ?? null;
}

/** SB 5146 for one district: three parts, and the steps behind them. */
export type CostParts = {
  /** The higher amount per student, special education included. */
  rate: number;
  /** What counting students as a three-year average adds or takes away. */
  averaging: number;
  /** Insurance and utility spending the state would pay back, at most:
      `spent` - `covered` - `other`, or 0 if that is negative. */
  reimbursement: number;
  /** `RateParts.students` as a three-year average. */
  averageStudents: number;
  /** The part of `averaging` that is money for grades 9-12 and career classes. */
  averagingHigh: number;
  spent: number;
  /** The bill's insurance and utilities amount times `averageStudents`. */
  covered: number;
  /** What career and technical education and small schools already bring. */
  other: number;
};

export function costParts(code: string): CostParts | null {
  return (DISTRICTS[code]?.sb5146 as CostParts | undefined) ?? null;
}

/** SB 5107 for one district, 2025-26: `excess` is the most it could ask for. */
export type BusParts = { cost: number; revenue: number; excess: number };

export function busParts(code: string): BusParts | null {
  return (DISTRICTS[code]?.sb5107 as BusParts | undefined) ?? null;
}

/** HB 1114 for one district: federal forest money in 2025-26 and 2024-25, and
    what the state took out of its 2025-26 funding for it. */
export type ForestParts = { deducted: number; received: number; receivedBefore: number };

export function forestParts(code: string): ForestParts | null {
  return (DISTRICTS[code]?.hb1114 as ForestParts | undefined) ?? null;
}

/**
 * Amounts and their total, printed in one unit so that the printed lines add
 * up. Where rounding would leave them a step short or over, the line whose
 * own rounding was furthest off takes the step, but never the last line: its
 * text can be repeated elsewhere. An amount too small for the unit is printed
 * in dollars, and a total under $1M the way the headline prints it.
 */
export function addUp(...amounts: number[]): string[] {
  const total = amounts.reduce((sum, n) => sum + n, 0);
  const largest = Math.max(...amounts.map(Math.abs), Math.abs(total));
  return addUpTo(largest >= 1e6 ? 1e4 : largest >= 1e4 ? 1e3 : 1, ...amounts);
}

/** `addUp` in a unit of choice: 1e5 prints millions with one decimal, 1e4
    with two, 1e3 thousands and 1 dollars. */
export function addUpTo(step: 1e5 | 1e4 | 1e3 | 1, ...amounts: number[]): string[] {
  const total = amounts.reduce((sum, n) => sum + n, 0);
  const units = amounts.map((n) => Math.round(n / step));
  const sum = Math.round(total / step);
  for (let off = sum - units.reduce((x, n) => x + n, 0); off !== 0; off -= Math.sign(off)) {
    const gaps = amounts.map((n, i) =>
      n === 0 || i === amounts.length - 1 ? -Infinity : (n / step - units[i]) * Math.sign(off)
    );
    units[gaps.indexOf(Math.max(...gaps))] += Math.sign(off);
  }
  const print = (unit: number, exact: number) => {
    if (unit === 0) return fmtMoney(Math.round(exact));
    const size = Math.abs(unit);
    const text =
      step >= 1e4
        ? `${((size * step) / 1e6).toFixed(step === 1e5 ? 1 : 2)}M`
        : `${size.toLocaleString('en-US')}${step === 1e3 ? 'K' : ''}`;
    return `${unit < 0 ? '\u2212' : ''}$${text}`;
  };
  return [
    ...units.map((unit, i) => print(unit, amounts[i])),
    step >= 1e4 && Math.abs(total) < 1e6 ? fmtMoney(total) : print(sum, total),
  ];
}

/** Null for charter and tribal compact schools, and where data is missing. */
export function levyParts(code: string): LevyParts | null {
  return (DISTRICTS[code]?.sb5131 as LevyParts | undefined) ?? null;
}

/** Null when the bill cannot be worked out for this district. */
export function districtChange(code: string, id: BillId): Change | null {
  return changeIn(DISTRICTS[code] ?? {}, id);
}
