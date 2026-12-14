'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import data from '@/data/districts.json';
import levyData from '@/data/levy.json';
import spendingData from '@/data/spending.json';
import allocationData from '@/data/allocation.json';
import DistrictCombobox from '@/components/DistrictCombobox';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull, fmtSignedMoney } from '@/lib/format';
import { groupCount, withheldByOspi } from '@/lib/privacy';
import { big3For } from '@/lib/big3';
import {
  COST_GAPS_FORMULA,
  COST_GAPS_YEAR,
  costGapTotals,
  costGapsFor,
  hasMeasure,
  substituteDayEquivalent,
  substituteNewMoney,
} from '@/lib/cost-gaps';
import {
  BASELINE_TRANSPORTATION_PER_STUDENT,
  simulatorControl,
  type SimulatorControlId,
} from '@/lib/simulator-config';
import { useAssistantDistrict, useAssistantSimulator } from '@/lib/assistant/store';
import { initialDistrictCode, writeSelectedDistrict } from '@/lib/selected-district';

/**
 * A lever's numeric envelope, read from the shared control table so the
 * assistant validates against exactly the bounds the sliders enforce.
 */
function bounds(id: SimulatorControlId) {
  const control = simulatorControl(id);
  if (!control) throw new Error(`Unknown simulator control: ${id}`);
  return {
    baseline: control.baseline,
    min: control.min,
    max: control.max,
    step: control.step,
  };
}


/** Positions on every slider, independent of the lever's own units. */
const SLIDER_STEPS = 1000;

/**
 * Maps a 0-1000 slider position onto a lever's own units. The value stays
 * continuous - quantizing it back onto a lever's display increment is what
 * made these feel notchy (the English learner slider had only 21 stops across
 * its whole range). Labels round for display; the value underneath does not.
 * Position 0 and 1000 land exactly on min and max.
 */
function valueAtPosition(position: number, min: number, max: number) {
  if (position <= 0) return min;
  if (position >= SLIDER_STEPS) return max;
  return min + (position / SLIDER_STEPS) * (max - min);
}

/**
 * Where to park a floating chart label, held a little inside both ends so it
 * cannot clip off the edge of the bar.
 */
function markerPct(value: number, scale: number) {
  return `${Math.max(8, Math.min(92, (100 * value) / scale))}%`;
}

/** Inline citation link, styled to read as emphasis rather than decoration. */
function StatuteLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-ink underline underline-offset-2 hover:text-accent"
    >
      {children}
    </a>
  );
}

const LEA = levyData.assumptions;

/*
  Levy caps and the LEA target are set per calendar year of collections, but
  readers think in school years, and "2027" next to a page that is otherwise
  about 2026-27 reads as a typo rather than a different unit. Districts budget
  a collection year into the school year that opened the previous fall, so
  CY2027 is stated as 2026-27. The assumptions list below still says "calendar
  2027" where it contrasts that period with the 2024-25 F-196 actuals - that
  bullet exists to draw exactly this distinction.
*/
function schoolYearOf(calendarYear: number): string {
  return `${calendarYear - 1}-${String(calendarYear).slice(-2)}`;
}
const LEVY_SCHOOL_YEAR = schoolYearOf(levyData.calendarYear);
type LevyDistrict = (typeof levyData.districts)[keyof typeof levyData.districts];
const LEVY_DISTRICTS = levyData.districts as Record<string, LevyDistrict>;

/** F-196 actual 2024-25 spending, per district, for the levers that have it. */
type DistrictSpending = (typeof spendingData.districts)[keyof typeof spendingData.districts];
const SPENDING = spendingData.districts as Record<string, DistrictSpending>;

/** 2024-25 state allotments, per district, for levers with a per-district split. */
type DistrictAllocation = (typeof allocationData.districts)[keyof typeof allocationData.districts];
const ALLOCATION = allocationData.districts as Record<string, DistrictAllocation>;

/**
 * This district's own state transportation allotment (revenue code 4199) per
 * enrolled student - the real "today" for the transportation lever, since the
 * formula pays on ridership and distance rather than a per-pupil rate. Same
 * denominator as the F-196 spending it is charted against.
 */
function stateTransportationPerStudent(
  code: string,
  enrollment: number
): number | null {
  const alloc = ALLOCATION[code];
  if (!alloc || enrollment <= 0) return null;
  return alloc.transportation / enrollment;
}

/**
 * This district's own MSOC funding per funding FTE (AESD's Big 3 figure, the
 * one the district page shows). The $1,614 rate is not what a district
 * actually gets - Tacoma gets about $1,520 - so using the rate as "today"
 * made real gaps look covered. Null when AESD has no figure.
 */
function msocFundingPerFte(code: string, fundingEnrollment: number): number | null {
  const aesd = big3For(code);
  return aesd && fundingEnrollment > 0 ? aesd.msoc.revenue / fundingEnrollment : null;
}

/**
 * What a district actually spent per unit on a lever's program, so the chart
 * can show the real cost next to what the state formula pays. Returns null for
 * levers with no comparable F-196 line.
 */
function actualSpendPerUnit(leverId: LeverId, record: DistrictRecord): number | null {
  const code = record.code;
  switch (leverId) {
    case 'spedMultiplier': {
      /*
        The multiplier that would fully fund actual spending, measured against
        this district's own allocation rather than a flat statewide rate. The
        allocation already equals its basic-education base times today's
        multiplier, so dividing it back out gives the base the multiplier acts
        on - no assumed dollar figure. Spending is net of the other revenue
        booked to the same programs (other districts' payments, Medicaid), the
        same net the district page's special-ed gap uses.

        This stays on the state special-education scope on purpose: the lever
        raises the state multiplier, so federal IDEA cost belongs on neither
        side. The AESD Big 3 figure quoted on the topic pages is larger because
        it folds in federal money the multiplier does not move.
      */
      const spend = SPENDING[code];
      const alloc = ALLOCATION[code];
      const netSpend = spend ? spend.sped - spend.spedOtherRevenue : 0;
      if (!spend || !alloc || alloc.specialEd <= 0 || netSpend <= 0) return null;
      return (netSpend * SPED_BASELINE_MULTIPLIER) / alloc.specialEd;
    }
    case 'msoc': {
      // AESD's Big 3 operating cost per funding FTE - the same figure the MSOC
      // topic page and the district Big 3 table now quote.
      const aesd = big3For(code);
      return aesd && record.fundingEnrollment > 0
        ? aesd.msoc.cost / record.fundingEnrollment
        : null;
    }
    case 'transportation': {
      // AESD's Big 3 transportation cost per enrolled student - the same
      // denominator as the state allotment it is charted against.
      const aesd = big3For(code);
      return aesd && record.enrollment > 0
        ? aesd.transportation.cost / record.enrollment
        : null;
    }
    case 'substituteDays': {
      // Temporary school staff pay in the formula's own unit: the
      // substitute days per funded position it would take to cover it.
      const pair = costGapsFor(code)?.substitutes;
      return pair ? substituteDayEquivalent(pair) : null;
    }
    default:
      return null;
  }
}

/**
 * Washington's Local Effort Assistance formula, exactly as OSPI computes it
 * (LevyCalc rows Q, R, V, X):
 *   capacity/pupil = AV x $1.50 / 1,000 / enrollment
 *   max LEA/pupil  = threshold - capacity/pupil
 *   payable LEA    = max LEA/pupil x enrollment x min(levy rate / $1.50, 1)
 */
function leaFor(district: LevyDistrict, threshold: number) {
  const capacityPerPupil = (district.av * LEA.leaMaxRate) / 1000 / district.enrollment;
  const maxPerPupil = Math.max(0, threshold - capacityPerPupil);
  const maxLea = maxPerPupil * district.enrollment;
  const effort = Math.min(district.levyRate / LEA.leaMaxRate, 1);
  return {
    capacityPerPupil,
    maxPerPupil,
    maxLea,
    effort,
    payable: maxLea * effort,
  };
}

/** A district's maximum enrichment levy authority: lesser of rate and per-pupil cap. */
function levyAuthority(district: LevyDistrict, rate: number, perPupil: number) {
  return Math.min((rate * district.av) / 1000, perPupil * district.enrollment);
}

const LARGE_DISTRICTS = new Set<string>(LEA.largeDistrictCodes);

/**
 * The per-pupil levy cap a district actually lives under today. RCW 84.52.0531
 * gives districts of 40,000+ FTE students a higher limit - Seattle is the only
 * one, and OSPI's own LevyCalc sheet hardcodes that same split. Using the
 * standard cap for Seattle would understate what it can legally collect by
 * about $33M, so the district-specific figure is what the cards use.
 */
function currentCapFor(code: string) {
  return LARGE_DISTRICTS.has(code)
    ? LEA.maxLevyPerPupilLarge
    : LEA.maxLevyPerPupil;
}

/**
 * What raising the per-pupil cap does for one district, split by whether the
 * money needs a new election.
 *
 * Many districts have already passed a levy larger than the modeled cap lets
 * them collect, so the first dollars a higher cap frees up are dollars voters
 * ALREADY approved. Only past that
 * point does a district have to go back to the ballot.
 */
function levyRoom(levy: LevyDistrict, newPerPupil: number, currentCap: number) {
  const approved = levy.levy;
  const nowAuthority = levyAuthority(levy, LEA.maxLevyRate, currentCap);
  // A district already above the standard cap keeps its own higher limit until
  // the slider passes it, so moving the slider never *lowers* its authority.
  const newAuthority = levyAuthority(
    levy,
    LEA.maxLevyRate,
    Math.max(newPerPupil, currentCap)
  );
  const collectedToday = Math.min(approved, nowAuthority);
  const unlocked = Math.max(0, Math.min(approved, newAuthority) - collectedToday);
  const needsVote = Math.max(0, newAuthority - Math.max(approved, nowAuthority));
  return {
    approved,
    nowAuthority,
    newAuthority,
    collectedToday,
    /** Voter-approved money the cap blocks today; no new election needed. */
    unlocked,
    /** Room beyond what voters have already said yes to. */
    needsVote,
    total: unlocked + needsVote,
    cappedBelowApproved: approved > nowAuthority,
  };
}

/** districts.json record joined with its levy/LEA inputs. */
type DistrictRecord = (typeof data.districts)[number];
export type SimDistrict = {
  record: DistrictRecord;
  levy: LevyDistrict | null;
};

/**
 * What one lever adds for one district. Returns null when the lever has no
 * meaningful district-level split (e.g. statewide transportation).
 */
function leverImpactFor(
  leverId: LeverId,
  values: Values,
  d: SimDistrict
): {
  newMoney: number;
  local?: boolean;
  /** Levy only: money voters already approved that the cap blocks today. */
  unlocked?: number;
  /** Levy only: money that would still need a new election. */
  needsVote?: number;
} | null {
  const r = d.record;
  switch (leverId) {
    case 'levyPerPupil': {
      if (!d.levy) return null;
      const room = levyRoom(
        d.levy,
        values.levyPerPupil,
        currentCapFor(r.code)
      );
      return {
        newMoney: room.total,
        local: true,
        unlocked: room.unlocked,
        needsVote: room.needsVote,
      };
    }
    case 'leaThreshold': {
      if (!d.levy) return null;
      return {
        newMoney:
          leaFor(d.levy, LEA.leaThresholdPerPupil + values.leaThreshold).payable -
          leaFor(d.levy, LEA.leaThresholdPerPupil).payable,
      };
    }
    case 'povertyBonus':
      return {
        newMoney:
          r.enrollment > 0 && r.demo.lowIncome / r.enrollment >= 0.6
            ? r.demo.lowIncome * values.povertyBonus
            : 0,
      };
    case 'ellWeight':
      return {
        newMoney:
          r.demo.ell *
          BASELINE_ELL_PER_STUDENT *
          (values.ellWeight - simulatorControl('ellWeight')!.baseline),
      };
    /*
      spedMultiplier and msoc used to subtract a literal (1.16, 1_614) instead
      of reading simulator-config.ts's own `baseline` - the file whose header
      says moving a bound there is enough, there is no second table to
      forget. There was a second table, four lines from the import: if OSPI's
      MSOC rate or the sped multiplier moves and only the config is updated,
      every district would report phantom new money on page load with every
      slider left untouched.
    */
    case 'spedMultiplier': {
      /*
        Scale this district's actual special education allocation by how far
        the multiplier moves, rather than rebuilding the allocation from a flat
        $12,000 base. The flat rate understated Bellevue's base by a quarter,
        so the card credited $40.2M for raising the multiplier to what the
        district already spends while the Big 3 card, subtracting the real
        allocation from the real spending, put the whole gap at $31.1M. Two
        numbers for one shortfall, and the bigger one came from the constant.
      */
      const alloc = ALLOCATION[r.code];
      if (!alloc || alloc.specialEd <= 0) return { newMoney: 0 };
      return {
        newMoney:
          alloc.specialEd *
          (values.spedMultiplier / SPED_BASELINE_MULTIPLIER - 1),
      };
    }
    case 'msoc':
      return {
        newMoney:
          r.fundingEnrollment * (values.msoc - simulatorControl('msoc')!.baseline),
      };
    case 'transportation':
      /*
        The slider is a top-up, not a replacement rate: it raises the statewide
        program by (slider - $708) per student on top of whatever the STARS
        formula already pays each district. Modeling it as a flat replacement
        rate instead would strip money from every district above the average -
        Seattle gets $861 - which is not the policy the slider describes, and
        the min = baseline bound could not express it anyway. The per-district
        allotment does exist (allocation.json, revenue code 4199); it is the
        chart's "today", not the add-on's base.
      */
      return {
        newMoney:
          (values.transportation - BASELINE_TRANSPORTATION_PER_STUDENT) *
          r.enrollment,
      };
    case 'substituteDays': {
      // The allowance is linear in days, so the plan scales this district's
      // own allowance - the same approach as the special education lever.
      const pair = costGapsFor(r.code)?.substitutes;
      if (!pair) return { newMoney: 0 };
      return { newMoney: substituteNewMoney(pair, values.substituteDays) };
    }
    default:
      return null;
  }
}

/*
  The English-learner rate is a flat statewide figure used to convert the
  multilingual weight between formula units and dollars, and is disclosed in
  the assumptions list below. Special education used to have a companion
  constant, a flat $12,000 of basic education per eligible student; it is gone
  because each district's real base is recoverable from its own allocation,
  and the assumed one disagreed with the rest of the site.
*/
const BASELINE_ELL_PER_STUDENT = 1_800;

/** Today's excess-cost multiplier, the figure a district's allocation embeds. */
const SPED_BASELINE_MULTIPLIER = simulatorControl('spedMultiplier')!.baseline;

/*
  Today's substitute allowance - days per funded teacher and the
  daily rate - comes from the apportionment workbook's State Constants through
  cost-gaps.json, so the card quotes the budget's figures rather than a copy.
  The statewide day-equivalent (what districts actually paid, expressed in the
  slider's own unit) is a tick on the slider, so its scale means something
  before a district is picked.
*/
const SUB_DAYS = COST_GAPS_FORMULA.substituteDays;
const SUB_RATE = COST_GAPS_FORMULA.substituteRatePerDay;
const SUB_STATEWIDE = costGapTotals('substitutes');
const SUB_STATEWIDE_DAYS =
  SUB_STATEWIDE.allocated > 0
    ? (SUB_DAYS * SUB_STATEWIDE.spent) / SUB_STATEWIDE.allocated
    : SUB_DAYS;

const LEVERS = [
  {
    id: 'levyPerPupil',
    group: 'Local levies and state match',
    icon: 'levy',
    color: '#256abf',
    label: 'Levy cap',
    sliderLabel: 'Per-student levy dollar cap',
    description:
      'The state limits how much local school tax voters can approve per student.',
    bill: (
      <>
        Most recently changed by{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=2049&Year=2025"
          target="_blank"
          rel="noopener noreferrer"
        >
          ESHB 2049 (2025)
        </a>
        , which raised the levy lid.
      </>
    ),
    note: (
      <>
        Set on a schedule by{' '}
        <StatuteLink href="https://app.leg.wa.gov/billsummary?BillNumber=2049&Year=2025">
          ESHB 2049 (2025)
        </StatuteLink>{' '}
        in{' '}
        <StatuteLink href="https://app.leg.wa.gov/rcw/default.aspx?cite=84.52.0531">
          RCW 84.52.0531
        </StatuteLink>
        , the cap will be set at{' '}
        <strong className="text-ink">
          {fmtMoneyFull(LEA.maxLevyPerPupil)} for the {LEVY_SCHOOL_YEAR} school
          year
        </strong>{' '}
        (today&apos;s slider default), then a flat{' '}
        <strong className="text-ink">$5,035 in {schoolYearOf(2031)}</strong>,
        when the statute
        drops the district-size split and the same limit applies everywhere.
        Until then districts of 40,000 or more students (only Seattle) get a
        higher cap,{' '}
        <strong className="text-ink">
          {fmtMoneyFull(LEA.maxLevyPerPupilLarge)}
        </strong>{' '}
        in {LEVY_SCHOOL_YEAR}. A higher cap is only permission to tax: the
        money arrives only if the district&apos;s voters approve a levy that
        big, and some already have.
      </>
    ),
    impactKey: null,
    ...bounds('levyPerPupil'),
    effect: (value: number) => `$${fmtInt(Math.round(value))} per student`,
    unit: 'local only',
    markers: [{ value: 5_035, label: `$5,035 · ${schoolYearOf(2031)} cap` }],
  },
  {
    id: 'leaThreshold',
    group: 'Local levies and state match',
    icon: 'lea',
    color: '#8b5cf6',
    label: 'Local Effort Assistance (LEA)',
    sliderLabel: 'LEA increase, per student',
    description:
      'The state compares a district’s property wealth with a statewide goal, then fills the gap for districts below it.',
    bill: (
      <>
        Most recently changed by{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=6260&Year=2026"
          target="_blank"
          rel="noopener noreferrer"
        >
          ESSB 6260 (2026)
        </a>
        , which changed the enrollment counted in LEA calculations.
      </>
    ),
    note: (
      <>
        Local Effort Assistance, also known as LEA for short, is the
        state&apos;s program for providing additional funding to school
        districts with lower property values that have less ability to raise
        money through local levies. Based on the total property value in each
        school district, Washington calculates how much the district could
        raise through a levy of{' '}
        <strong className="text-ink">$1.50</strong> per{' '}
        <strong className="text-ink">$1,000</strong> of assessed property
        value. Every year, the state sets a per-student funding target. In{' '}
        the {LEVY_SCHOOL_YEAR} school year, that target is{' '}
        <strong className="text-ink">
          {fmtMoneyFull(Math.round(LEA.leaThresholdPerPupil))} per student
        </strong>
        , so if a district&apos;s possible revenue at the{' '}
        <strong className="text-ink">$1.50</strong> per{' '}
        <strong className="text-ink">$1,000</strong> rate is below that, it
        qualifies for LEA. The state then helps fill that gap, with the amount
        depending on the district&apos;s actual levy tax rate. Districts taxing
        at <strong className="text-ink">$1.50</strong> per{' '}
        <strong className="text-ink">$1,000</strong> or more receive their full
        calculated LEA amount. However, districts taking in only{' '}
        <strong className="text-ink">$0.75</strong> per{' '}
        <strong className="text-ink">$1,000</strong> would get{' '}
        <strong className="text-ink">50%</strong>. The slider below raises the
        target value.
        {/*
          A destination, not a sentence. This used to be the last clause of the
          paragraph above, which meant the only route to /lea on the whole site
          was reading a five-line note to its end. /lea is deliberately not in
          the tab bar, so this card is the door.
        */}
        <Link
          href="/lea"
          className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-accent-soft bg-accent-wash px-3.5 py-2.5 text-accent no-underline hover:border-accent"
        >
          <span className="text-sm font-semibold">
            See the full LEA formula, step by step
          </span>
          <span aria-hidden className="text-lg leading-none">
            →
          </span>
        </Link>
      </>
    ),
    impactKey: 'lea',
    ...bounds('leaThreshold'),
    effect: (value: number) =>
      value === 0 ? 'No increase' : `+$${fmtInt(Math.round(value))} per student`,
    unit: 'per student',
    // The slider measures an increase, so "today" is the standing threshold.
    todayLabel: `${fmtMoneyFull(Math.round(LEA.leaThresholdPerPupil))} goal`,
    markers: [],
  },
  {
    id: 'ellWeight',
    group: 'Student needs',
    icon: 'ell',
    color: '#009978',
    label: 'English learner support',
    sliderLabel: 'Dollars per English learner',
    description: 'Language help for students learning English.',
    bill: (
      <>
        The funding framework shown here comes from{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=2261&Year=2009"
          target="_blank"
          rel="noopener noreferrer"
        >
          ESHB 2261 (2009)
        </a>
        , Washington&apos;s core prototypical-school funding law.
      </>
    ),
    note: (
      <>
        The{' '}
        <strong className="text-ink">
          Transitional Bilingual Instruction Program (TBIP)
        </strong>{' '}
        from{' '}
        <StatuteLink href="https://app.leg.wa.gov/rcw/default.aspx?cite=28A.180">
          RCW 28A.180
        </StatuteLink>{' '}
        funds language support until a student can test out. Districts with
        recent immigration and refugee resettlement carry most of this cost.
        Each student is funded at an additional{' '}
        <strong className="text-ink">
          {fmtMoneyFull(BASELINE_ELL_PER_STUDENT)}
        </strong>{' '}
        and the slider below adjusts that level.
      </>
    ),
    impactKey: 'ell',
    // step is 0.001: the control has 1,000 physical positions, so $1.80
    // increments keep it genuinely smooth rather than visibly snapping
    // between dollar amounts.
    ...bounds('ellWeight'),
    effect: (value: number) =>
      `$${fmtInt(Math.round(BASELINE_ELL_PER_STUDENT * value))} per English learner`,
    unit: 'per student',
    markers: [],
  },
  {
    id: 'spedMultiplier',
    group: 'Student needs',
    icon: 'sped',
    color: '#d15f78',
    label: 'Special education',
    sliderLabel: 'Special education funding multiplier',
    description: 'Washington funds special education as a multiplier on basic education.',
    bill: (
      <>
        Most recently changed by{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=5263&Year=2025"
          target="_blank"
          rel="noopener noreferrer"
        >
          E2SSB 5263 (2025)
        </a>
        , which increased special-education funding.
      </>
    ),
    note: (
      <>
        Special education is funded as a multiplier on top of basic education,
        under{' '}
        <StatuteLink href="https://app.leg.wa.gov/rcw/default.aspx?cite=28A.150.390">
          RCW 28A.150.390
        </StatuteLink>
        , and is considered one of the state&apos;s{' '}
        <strong className="text-ink">&ldquo;Big 3&rdquo;</strong> K-12 funding
        issues. Districts have long reported spending more than the formula
        provides.{' '}
        <StatuteLink href="https://app.leg.wa.gov/billsummary?BillNumber=5263&Year=2025">
          E2SSB 5263 (2025)
        </StatuteLink>{' '}
        raised the multiplier and removed the enrollment cap, but the gap is
        still debated. The multiplier currently sits at{' '}
        <strong className="text-ink">1.16x</strong>, meaning the state provides
        additional funding equal to{' '}
        <strong className="text-ink">1.16 times</strong> the basic education
        allocation for each eligible special education student. However, many
        districts&apos; actual special education costs exceed that amount,
        forcing them to cover the remaining costs with local funds.
      </>
    ),
    impactKey: 'sped',
    // max is 3.00x so the slider can always close the gap to what a district
    // actually spends: statewide that takes about 1.4x, and the highest-cost
    // large districts (Bellevue, Seattle) about 2.0x and 1.9x.
    ...bounds('spedMultiplier'),
    effect: (value: number) => `${value.toFixed(2)}× basic education`,
    unit: 'multiplier',
    markers: [],
  },
  {
    id: 'msoc',
    group: 'School operations',
    icon: 'msoc',
    color: '#bd7600',
    label: 'Materials, Supplies, & Operating Costs (MSOC)',
    sliderLabel: 'MSOC dollars per student',
    description: 'Curriculum, technology, utilities, and insurance.',
    bill: (
      <>
        Most recently changed by{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=5192&Year=2025"
          target="_blank"
          rel="noopener noreferrer"
        >
          ESSB 5192 (2025)
        </a>
        , which increased MSOC allocations.
      </>
    ),
    note: (
      <>
        Materials, Supplies, &amp; Operating Costs, also known as{' '}
        <strong className="text-ink">MSOC</strong>, covers many of the non-staff
        costs required to operate a school district. MSOC is considered one of
        the <strong className="text-ink">&ldquo;Big 3&rdquo;</strong>, a term
        commonly used for three major areas of K-12 funding that districts argue
        are underfunded across the state. It includes costs such as curriculum,
        technology, utilities, insurance, and more. Because MSOC is largely
        funded at a set rate per student, increasing it provides additional
        funding to districts across the state. The slider below increases the
        amount of MSOC funding provided per student. It starts at the $1,614
        statutory rate set for 2025-26 - the school year funded by this
        site&apos;s 2024-25 data; since 2026-27 the operative rate is set in
        the budget with inflation indexing, about $1,656 for 2026-27.
      </>
    ),
    impactKey: 'msoc',
    todayLabel: '$1,614 per student, the 2025-26 statutory rate',
    // max is $4,500: statewide, districts spend about $1,776 per FTE on the
    // operating costs MSOC is meant to cover; the median district runs $2,179
    // and small districts far more, because fixed costs spread over few
    // students. $4,500 clears all but the smallest 60 of 315 (only 3 of the
    // 113 districts above 2,000 students).
    ...bounds('msoc'),
    effect: (value: number) => `$${fmtInt(Math.round(value))} per student`,
    unit: 'per student',
    markers: [],
  },
  {
    id: 'transportation',
    group: 'School operations',
    icon: 'transportation',
    color: '#9a6a39',
    label: 'Student transportation',
    sliderLabel: 'Transportation dollars per student',
    description: 'Buses, drivers, fuel, and required routes.',
    bill: (
      <>
        Most recently changed by{' '}
        <a
          className="font-semibold underline underline-offset-2"
          href="https://app.leg.wa.gov/billsummary?BillNumber=5009&Year=2025"
          target="_blank"
          rel="noopener noreferrer"
        >
          ESSB 5009 (2025)
        </a>
        , which updated transportation allocations for different vehicle types.
      </>
    ),
    note: (
      <>
        Transportation is funded by a separate formula (
        <StatuteLink href="https://app.leg.wa.gov/rcw/default.aspx?cite=28A.160.192">
          RCW 28A.160.192
        </StatuteLink>
        ) based on the students a district actually carries and how far, and is
        considered one of the state&apos;s{' '}
        <strong className="text-ink">&ldquo;Big 3&rdquo;</strong> K-12 funding
        issues. What each district receives varies enormously, ranging from $0
        to over <strong className="text-ink">$9,000</strong> per student. This
        slider raises the statewide average, and every district&apos;s allotment
        rises by the same amount per student, so a district starting below the
        average stays below it. Rural districts with long routes and districts
        running required special education routes feel changes here most.{' '}
        <strong className="text-ink">
          Both figures here are per enrolled student, not per bus rider
        </strong>{' '}
        - most students never board a bus, so the cost of actually carrying one
        is far higher than these numbers suggest. Bus purchases are excluded in
        these calculations. Those run through the Transportation Vehicle Fund
        rather than the general fund.
      </>
    ),
    impactKey: 'transportation',
    ...bounds('transportation'),
    effect: (value: number) => `$${fmtInt(Math.round(value))} per student`,
    // Says "statewide average" because the chart below shows the selected
    // district's own allotment, which is usually nowhere near $708 - without
    // the qualifier the two numbers read as contradicting each other.
    todayLabel: `${fmtMoneyFull(Math.round(BASELINE_TRANSPORTATION_PER_STUDENT))} per student, statewide average`,
    unit: 'per student',
    markers: [],
  },
  {
    id: 'substituteDays',
    group: 'School operations',
    icon: 'substitute',
    color: '#0e7490',
    label: 'Substitute teachers',
    sliderLabel: 'Substitute days per funded teacher',
    description: 'Cover for sick leave, training days and long-term absences.',
    bill: (
      <>
        Set each year in the state operating budget and carried into OSPI&apos;s
        apportionment workbook: {SUB_DAYS} days per funded teacher at{' '}
        {fmtMoneyCents(SUB_RATE)} a day in {COST_GAPS_YEAR}.
      </>
    ),
    note: (
      <>
        The prototypical school model generates certificated instructional
        positions - teachers, librarians, counselors - and the budget adds{' '}
        <strong className="text-ink">{SUB_DAYS} substitute days</strong> for each
        funded teacher at a daily rate it sets, as part of the basic education
        allocation.
        Nothing ties those days to sick leave, training or the long-term
        absences a year brings: statewide, districts paid about{' '}
        <strong className="text-ink">
          {Math.round(SUB_STATEWIDE.spent / SUB_STATEWIDE.allocated)} times
        </strong>{' '}
        the allowance for substitutes and other temporary school staff in{' '}
        {COST_GAPS_YEAR}. The slider raises the number of funded days, and each
        district&apos;s cost is its own allowance scaled up.
        {/*
          Like the LEA card's door to /lea: the substitute page is not in the
          tab bar, so this card is where a visitor finds it.
        */}
        <Link
          href="/substitute-teacher-funding"
          className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-accent-soft bg-accent-wash px-3.5 py-2.5 text-accent no-underline hover:border-accent"
        >
          <span className="text-sm font-semibold">
            See the substitute comparison, district by district
          </span>
          <span aria-hidden className="text-lg leading-none">
            →
          </span>
        </Link>
      </>
    ),
    impactKey: 'substitutes',
    // max is 50 days: about 19 in 20 districts' actual temporary pay sits
    // below that in day-equivalents (median 24, statewide 28, Yakima 36), so
    // the slider can usually reach what a district really paid.
    ...bounds('substituteDays'),
    effect: (value: number) => `${Math.round(value)} days per funded teacher`,
    unit: 'per position',
    todayLabel: `${SUB_DAYS} days at ${fmtMoneyCents(SUB_RATE)}, the ${COST_GAPS_YEAR} rate`,
    markers: [
      {
        value: SUB_STATEWIDE_DAYS,
        // "Subs + temp staff": the pay line counts all temporary school staff,
        // not only substitutes, so the label says so.
        label: `${Math.round(SUB_STATEWIDE_DAYS)} days · what districts paid subs + temp staff`,
      },
    ],
  },
  {
    id: 'povertyBonus',
    group: 'Student needs',
    icon: 'poverty',
    color: '#7257c7',
    label: 'High-poverty school bonus',
    sliderLabel: 'Bonus per student in high-poverty districts',
    description:
      'Extra money for schools where most students are low-income.',
    bill: (
      <>
        This is a modeled policy proposal, not current law: Washington has no
        statewide high-poverty concentration bonus. It is modeled on{' '}
        <StatuteLink href="https://www.cde.ca.gov/fg/aa/lc/lcffoverview.asp">
          California&apos;s Local Control Funding Formula
        </StatuteLink>
        .
      </>
    ),
    note: (
      <>
        California&apos;s{' '}
        <StatuteLink href="https://www.cde.ca.gov/fg/aa/lc/lcffoverview.asp">
          Local Control Funding Formula (LCFF)
        </StatuteLink>{' '}
        provides additional concentration grant funding to districts where more
        than <strong className="text-ink">55%</strong> of students are{' '}
        <strong className="text-ink">low-income</strong>,{' '}
        <strong className="text-ink">English learners</strong>, or{' '}
        <strong className="text-ink">in foster care</strong>, recognizing that
        serving high concentrations of students with additional needs can
        require greater resources. This slider models a similar policy for
        Washington using a{' '}
        <strong className="text-ink">60%</strong> low-income threshold. It is an
        all-or-nothing cutoff where a district at or above the threshold
        receives additional funding, while a district just below it receives
        nothing.
      </>
    ),
    impactKey: 'poverty',
    ...bounds('povertyBonus'),
    effect: (value: number) =>
      value === 0
        ? 'No bonus today'
        : `+$${fmtInt(Math.round(value))} per low-income student`,
    unit: 'per student',
    todayLabel: '$0 per student',
    markers: [],
  },
] as const;

/** Small pictograms so each lever reads at a glance. */
function LeverIcon({ name }: { name: string }) {
  const p = {
    viewBox: '0 0 24 24',
    className: 'h-5 w-5',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (name === 'lowIncome')
    return (
      <svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M15 8.5c-.7-.6-1.6-.9-2.7-.9-1.6 0-2.8.8-2.8 2s1 1.8 3 2.3 3 1.2 3 2.4-1.3 2.1-3.1 2.1c-1.2 0-2.3-.4-3.1-1.1M12 5.5v13" />
      </svg>
    );
  if (name === 'poverty')
    return (
      <svg {...p}>
        <path d="m3 10 9-6 9 6M5 9v10h14V9M9 19v-5h6v5" />
      </svg>
    );
  if (name === 'ell')
    return (
      <svg {...p}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18z" />
      </svg>
    );
  if (name === 'sped')
    return (
      <svg {...p}>
        <path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z" />
      </svg>
    );
  if (name === 'lea')
    return (
      <svg {...p}>
        <path d="M4 20h16M6 20V10M12 20V6M18 20v-7" />
      </svg>
    );
  if (name === 'levy')
    return (
      <svg {...p}>
        <path d="M4 20h16M7 17h10M9 17V9h6v8M6 9h12L12 4z" />
      </svg>
    );
  if (name === 'msoc')
    return (
      <svg {...p}>
        <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v14H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <path d="M4 6.5v14M8 8h8M8 12h6" />
      </svg>
    );
  if (name === 'substitute')
    return (
      <svg {...p}>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20a6 6 0 0 1 12 0M16 4l3 3-3 3M21 7h-6M20 13l-3 3 3 3M15 16h6" />
      </svg>
    );
  return (
    <svg {...p}>
      <path d="M4 16V7a2 2 0 0 1 2-2h9v11M15 8h3.5L21 11v5h-2M4 16h2M11 16h6" />
      <circle cx="8" cy="17" r="1.6" />
      <circle cx="18" cy="17" r="1.6" />
    </svg>
  );
}

type LeverId = (typeof LEVERS)[number]['id'];
type Lever = (typeof LEVERS)[number];
type Values = Record<LeverId, number>;

/** Uppercase label + value, the stat strip along the bottom of each card. */
function CardStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'plain';
}) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
        {label}
      </p>
      <p
        className={`mt-0.5 text-lg font-bold tabular-nums ${
          tone === 'good' ? 'text-good' : ''
        }`}
      >
        {value}
      </p>
    </div>
  );
}

/**
 * The per-district picture for one lever: a solid bar for today, a lighter
 * segment for what the change adds, and (for the levy cap) a dashed marker
 * showing the ceiling the district's tax base could physically support.
 */
function LeverBar({
  lever,
  values,
  district,
}: {
  lever: Lever;
  values: Values;
  district: SimDistrict;
}) {
  const levy = district.levy;
  const name = district.record.name
    .replace(/ School District.*$/, '')
    .replace(/ Public Schools$/, '');

  // Levy cap: today's collectible levy, the room a higher cap opens, and the
  // tax-base ceiling ($2.50 per $1,000 of assessed value).
  if (lever.id === 'levyPerPupil' && levy) {
    const perStudent = (total: number) => total / levy.enrollment;
    const cap = currentCapFor(district.record.code);
    const room = levyRoom(levy, values.levyPerPupil, cap);
    const today = perStudent(room.collectedToday);
    const plan = perStudent(room.newAuthority);
    const approved = perStudent(room.approved);
    const ceiling = (levy.av * LEA.maxLevyRate) / 1000 / levy.enrollment;
    const scale = Math.max(ceiling, plan, approved);
    const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / scale))}%`;
    const unlocked = perStudent(room.unlocked);
    const needsVote = perStudent(room.needsVote);
    // Two limits hold a levy back: the per-student cap AND the $2.50 tax-rate
    // ceiling. Raising the cap only moves the first one. So the most a higher
    // cap can ever free is what fits under the rate ceiling (Tacoma: $7.5M of
    // its $14.3M blocked levy). The rest stays blocked whatever the cap.
    const rateCeiling = (levy.av * LEA.maxLevyRate) / 1000;
    const mostCapCanFree = Math.max(
      0,
      Math.min(room.approved, rateCeiling) - room.collectedToday
    );
    const blockedByRate = Math.max(
      0,
      room.approved - room.collectedToday - mostCapCanFree
    );

    return (
      <figure>
        <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-series-state" />
            Collectible under current cap
          </span>
          {room.unlocked > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-sm bg-series-local" />
              Already approved, cap-blocked
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-accent-soft" />
            Would need a new vote
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block w-3 border-t-2 border-dashed"
              style={{ borderColor: '#256abf' }}
            />
            Tax-base ceiling
          </span>
        </figcaption>
        <div className="mt-3 flex items-center gap-3">
          <div className="w-28 shrink-0 text-right">
            <p className="font-bold leading-tight" data-no-translate>{name}</p>
            <p className="text-[11px] text-ink-muted">
              Ceiling: {fmtMoneyFull(Math.round(ceiling))}
            </p>
          </div>
          <div className="relative flex-1 h-9">
            <div className="absolute inset-0 flex items-center">
              <div className="flex h-9 w-full">
                <div
                  className="h-full rounded-l bg-series-state flex items-center justify-center text-white text-sm font-semibold"
                  style={{ width: pct(today) }}
                >
                  {today / scale > 0.16 && fmtMoneyFull(Math.round(today))}
                </div>
                {unlocked > 0 && (
                  <div
                    className="h-full bg-series-local flex items-center justify-center text-white text-xs font-semibold"
                    style={{ width: pct(unlocked) }}
                  >
                    {unlocked / scale > 0.12 &&
                      `+${fmtMoneyFull(Math.round(unlocked))}`}
                  </div>
                )}
                {needsVote > 0 && (
                  <div
                    className="h-full bg-accent-soft"
                    style={{ width: pct(needsVote) }}
                  />
                )}
              </div>
            </div>
            {/* dashed tax-base ceiling marker */}
            <div
              className="absolute top-0 h-9 border-l-2 border-dashed"
              style={{ left: pct(ceiling), borderColor: '#256abf' }}
              title={`Tax-base ceiling: ${fmtMoneyFull(Math.round(ceiling))} per student`}
            />
          </div>
          <div className="w-20 shrink-0 text-lg font-bold tabular-nums">
            {fmtMoneyFull(Math.round(plan))}
          </div>
        </div>
        {room.cappedBelowApproved && (
          <p className="mt-4 text-sm text-ink-secondary">
            <span data-no-translate>{name}</span>&apos;s voters have already approved a levy of{' '}
            <strong className="text-ink">{fmtMoney(room.approved)}</strong>, but{' '}
            {/* Name the limit that actually binds: the cap, or the rate ceiling. */}
            {mostCapCanFree === 0
              ? 'the $2.50 per $1,000 tax-rate ceiling'
              : cap !== LEA.maxLevyPerPupil
                ? `the ${fmtMoneyFull(Math.round(cap))} cap it qualifies for as a district above 40,000 students`
                : `the ${fmtMoneyFull(Math.round(cap))} cap`}{' '}
            allows an estimated{' '}
            <strong className="text-ink">{fmtMoney(room.collectedToday)}</strong> in {levyData.calendarYear} collections.
            {mostCapCanFree > 0
              ? room.unlocked > 0
                ? ` Raising the cap frees ${fmtMoney(room.unlocked)} of that without another election.`
                : ` Raising the cap could free up to ${fmtMoney(mostCapCanFree)} of that without another election.`
              : ' Raising the per-student cap would not change that.'}
            {/* Both limits bind (5 districts, Tacoma among them): say how much the cap can never reach. */}
            {mostCapCanFree > 0 &&
              Math.round(blockedByRate) > 0 &&
              ` No cap change can release ${fmtMoney(blockedByRate)} of it: that part is over the $2.50 per $1,000 tax-rate ceiling.`}
          </p>
        )}
        <details className="mt-3 text-xs text-ink-secondary">
          <summary className="cursor-pointer font-semibold text-accent hover:underline">
            Where these levy figures come from
          </summary>
          <p className="mt-2 leading-relaxed">
            Source:{' '}
            <a href={levyData.sources.workbook} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-2">
              OSPI&apos;s {levyData.calendarYear} levy projection workbook ↗
            </a>
            , &ldquo;Voter Approved&rdquo; sheet, {levyData.levyYear} column (updated October 7, 2026).
            Property values and enrollment come from its &ldquo;Data&rdquo; and &ldquo;District AAFTE&rdquo; sheets.
          </p>
          <p className="mt-2 leading-relaxed">
            We estimate collectible levy as the smallest of voter approval,
            assessed value × $2.50 ÷ 1,000, and enrollment × the per-student cap.
            The green segment is the portion of already-approved money your
            higher cap would unlock; amounts are divided by enrollment for this chart.
            These are modeled {levyData.calendarYear} collections, not actual receipts.
          </p>
        </details>
      </figure>
    );
  }

  // LEA: a district's property wealth at the standard $1.50 rate compared
  // with the statewide goal. The chart intentionally shows the wealth test,
  // not the levy voters actually approved.
  if (lever.id === 'leaThreshold' && levy) {
    const baselineGoal = LEA.leaThresholdPerPupil;
    const goal = baselineGoal + values.leaThreshold;
    const wealth = leaFor(levy, baselineGoal).capacityPerPupil;
    const baselineHelp = Math.max(0, baselineGoal - wealth);
    const addedByPolicy = Math.max(0, goal - Math.max(baselineGoal, wealth));
    const chartTotal = Math.max(wealth, goal);
    const scale = chartTotal || 1;
    const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / scale))}%`;
    // Keep the floating "Goal" label from clipping off the right edge when
    // the goal line sits at the very end of the bar.
    const labelPct = (v: number) => `${Math.max(0, Math.min(96, (100 * v) / scale))}%`;
    const propertyValuePerStudent = levy.av / levy.enrollment;
    const qualifies = wealth < goal;
    return (
      <figure>
        <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#94a3b8]" />
            What their property could raise
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#8b5cf6]" />
            State help (LEA)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#c4b5fd]" />
            Added by your policy
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block w-3 border-t-2 border-dashed border-[#8b5cf6]"
              aria-hidden
            />
            Goal
          </span>
        </figcaption>
        <div className="mt-4 flex items-center gap-3">
          <div className="w-28 shrink-0 text-right">
            <p className="font-bold leading-tight" data-no-translate>{name}</p>
            <p className="text-[11px] text-ink-muted">
              {qualifies ? 'State help available' : 'No state help'}
            </p>
          </div>
          <div className="relative flex-1 h-16 pt-6">
            <div
              className="absolute top-0 z-10 whitespace-nowrap text-sm font-bold tabular-nums text-[#7c3aed]"
              style={{ left: labelPct(goal), transform: 'translateX(-50%)' }}
            >
              {values.leaThreshold > 0 ? 'Your goal' : 'Goal today'}:{' '}
              {fmtMoneyFull(Math.round(goal))}
            </div>
            <div className="absolute inset-x-0 bottom-0 h-10 rounded bg-[#e2e8f0]" />
            <div className="absolute inset-x-0 bottom-0 flex h-10">
              <div
                className="h-full rounded-l bg-[#94a3b8] flex items-center justify-center text-sm font-semibold text-white"
                style={{ width: pct(wealth) }}
              >
                {wealth / scale > 0.16 && fmtMoneyFull(Math.round(wealth))}
              </div>
              {baselineHelp > 0 && (
                <div
                  className="h-full bg-[#8b5cf6] flex items-center justify-center text-sm font-semibold text-white"
                  style={{ width: pct(baselineHelp) }}
                >
                  {baselineHelp / scale > 0.16 && fmtMoneyFull(Math.round(baselineHelp))}
                </div>
              )}
              {addedByPolicy > 0 && (
                <div
                  className="h-full bg-[#c4b5fd] flex items-center justify-center text-sm font-semibold text-[#3b0764]"
                  style={{ width: pct(addedByPolicy) }}
                >
                  {addedByPolicy / scale > 0.16 && `+${fmtMoneyFull(Math.round(addedByPolicy))}`}
                </div>
              )}
            </div>
            <div
              className="absolute bottom-0 h-10 border-l-[3px] border-dashed border-[#8b5cf6]"
              style={{ left: pct(goal) }}
              title={`Goal: ${fmtMoneyFull(Math.round(goal))} per student`}
            />
          </div>
          <div className="w-20 shrink-0 text-lg font-bold tabular-nums">
            {fmtMoneyFull(Math.round(chartTotal))}
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-secondary">
          $1.50/$1,000 ×{' '}
          {fmtMoneyFull(Math.round(propertyValuePerStudent))} in property value
          per student = <strong className="text-ink">{fmtMoneyFull(Math.round(wealth))}</strong>.
          {' '}
          {qualifies
            ? `${name} falls below the ${fmtMoneyFull(Math.round(goal))} goal, so it qualifies for LEA.`
            : `${name} is above the ${fmtMoneyFull(Math.round(goal))} goal, so it does not qualify for LEA.`}
        </p>
      </figure>
    );
  }

  // Special education is expressed as the excess-cost multiplier used in the
  // formula, rather than as a made-up dollar amount per student. The dashed
  // line is the multiplier that would cover what this district really spends.
  if (lever.id === 'spedMultiplier') {
    const spent = actualSpendPerUnit('spedMultiplier', district.record);
    const spentPerStudent = SPENDING[district.record.code]?.spedPerStudent ?? 0;
    // Headroom keeps the dashed spending rule off the bar's right edge.
    const scale = Math.max(lever.max, spent ? spent * 1.02 : 0);
    const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / scale))}%`;
    const added = values.spedMultiplier - lever.baseline;
    const covered = spent != null && values.spedMultiplier >= spent;
    return (
      <figure>
        <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#d15f78]" />
            Current formula multiplier
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#f9c7d1]" />
            Your increase
          </span>
          {spent != null && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 border-t-2 border-dashed border-ink" />
              What they actually spend
            </span>
          )}
        </figcaption>
        <div className="mt-4 flex items-center gap-3">
          <div className="w-28 shrink-0 text-right">
            <p className="font-bold leading-tight" data-no-translate>{name}</p>
            <p className="text-[11px] text-ink-muted">
              {groupCount(district.record.demo.sped, district.record.enrollment)} students served
            </p>
          </div>
          <div className="relative flex-1 h-16 pt-6">
            {spent != null && (
              <div
                className="absolute top-0 z-10 whitespace-nowrap text-sm font-bold tabular-nums text-ink"
                style={{ left: markerPct(spent, scale), transform: 'translateX(-50%)' }}
              >
                Actually spends: {spent.toFixed(2)}×
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex h-10 rounded overflow-hidden">
              <div
                className="h-full bg-[#d15f78] flex items-center justify-center text-sm font-semibold text-white"
                style={{ width: pct(lever.baseline) }}
              >
                {lever.baseline / scale > 0.16 && `${lever.baseline.toFixed(2)}×`}
              </div>
              {added > 0 && (
                <div
                  className="h-full bg-[#f9c7d1] flex items-center justify-center text-sm font-semibold text-[#831843]"
                  style={{ width: pct(added) }}
                >
                  {added / scale > 0.16 && `+${added.toFixed(2)}×`}
                </div>
              )}
            </div>
            {spent != null && (
              <div
                className="absolute bottom-0 h-10 border-l-[3px] border-dashed border-ink"
                style={{ left: pct(spent) }}
                title={`Actually spent: ${spent.toFixed(2)}x basic education`}
              />
            )}
          </div>
          <div className="w-20 shrink-0 text-lg font-bold tabular-nums">
            {values.spedMultiplier.toFixed(2)}×
          </div>
        </div>
        {spent != null && (
          <p className="mt-4 text-sm text-ink-secondary">
            {/* What the district SPENDS (from all its money), not what the
                state gives it - the gap between the two is the whole point. */}
            <span data-no-translate>{name}</span> spends{' '}
            <strong className="text-ink">{fmtMoneyFull(spentPerStudent)}</strong>{' '}
            on special education per student with a disability -
            about <strong className="text-ink">{spent.toFixed(2)}×</strong> basic
            education.{' '}
            {covered
              ? 'Your plan covers that in full.'
              : `Today's ${lever.baseline.toFixed(2)}× formula leaves the rest for the district to cover out of other money.`}
            {spent > lever.max && ' Fully funding it is past the top of this slider.'}
          </p>
        )}
      </figure>
    );
  }

  // The concentration bonus is all-or-nothing at 60% low-income. Below that
  // line this district gets nothing at any slider value, so show that plainly
  // instead of a bar implying money it will never receive.
  if (lever.id === 'povertyBonus') {
    const share =
      district.record.enrollment > 0
        ? district.record.demo.lowIncome / district.record.enrollment
        : 0;
    if (share < 0.6) {
      return (
        <p className="text-sm text-ink-secondary">
          <strong className="text-ink" data-no-translate>{name}</strong> is{' '}
          <strong className="text-ink">{(100 * share).toFixed(0)}%</strong>{' '}
          low-income, under the 60% line this bonus is built around, so it
          receives <strong className="text-ink">nothing</strong> from this
          policy no matter how high the amount goes.
        </p>
      );
    }
  }

  /*
    Substitutes are charted in days per funded position, the formula's own
    unit, rather than in dollars: a district's dollar figure is just its own
    allowance scaled, so the days say the same thing without a position count
    the reader cannot check. The dashed line is the days it would take to cover
    what the district actually paid for temporary school staff.
  */
  if (lever.id === 'substituteDays') {
    const pair = costGapsFor(district.record.code)?.substitutes ?? null;
    const spent = actualSpendPerUnit('substituteDays', district.record);
    const scale = Math.max(lever.max, spent ? spent * 1.02 : 0);
    const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / scale))}%`;
    const added = values.substituteDays - lever.baseline;
    const covered = spent != null && values.substituteDays >= spent;
    const days = (v: number) => `${Math.round(v)} days`;
    return (
      <figure>
        <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#0e7490]" />
            Funded today
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm bg-[#a5f3fc]" />
            Your increase
          </span>
          {spent != null && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 border-t-2 border-dashed border-ink" />
              What they pay subs + other temp staff
            </span>
          )}
        </figcaption>
        <div className="mt-4 flex items-center gap-3">
          <div className="w-28 shrink-0 text-right">
            <p className="font-bold leading-tight" data-no-translate>{name}</p>
            <p className="text-[11px] text-ink-muted">
              {pair && pair.funded > 0
                ? `${fmtMoney(pair.funded)} allowance`
                : 'No allowance on file'}
            </p>
          </div>
          <div className="relative flex-1 h-16 pt-6">
            {spent != null && (
              <div
                className="absolute top-0 z-10 whitespace-nowrap text-sm font-bold tabular-nums text-ink"
                style={{ left: markerPct(spent, scale), transform: 'translateX(-50%)' }}
              >
                Subs + temp staff: {days(spent)}
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex h-10 rounded overflow-hidden">
              <div
                className="h-full bg-[#0e7490] flex items-center justify-center text-sm font-semibold text-white"
                style={{ width: pct(lever.baseline) }}
              >
                {/* 4 of 50 is a narrow band, so the label threshold is lower here. */}
                {lever.baseline / scale > 0.07 && days(lever.baseline)}
              </div>
              {added > 0 && (
                <div
                  className="h-full bg-[#a5f3fc] flex items-center justify-center text-sm font-semibold text-[#164e63]"
                  style={{ width: pct(added) }}
                >
                  {added / scale > 0.16 && `+${days(added)}`}
                </div>
              )}
            </div>
            {spent != null && (
              <div
                className="absolute bottom-0 h-10 border-l-[3px] border-dashed border-ink"
                style={{ left: pct(spent) }}
                title={`Paid substitutes and other temporary staff the equivalent of ${days(spent)} per funded position`}
              />
            )}
          </div>
          <div className="w-20 shrink-0 text-lg font-bold tabular-nums">
            {days(values.substituteDays)}
          </div>
        </div>
        {pair && spent != null ? (
          <p className="mt-4 text-sm text-ink-secondary">
            <span data-no-translate>{name}</span> paid{' '}
            <strong className="text-ink">{fmtMoney(pair.spent)}</strong> for
            substitutes and other temporary school staff in {COST_GAPS_YEAR}, against a{' '}
            <strong className="text-ink">{fmtMoney(pair.funded)}</strong>{' '}
            allowance - the equivalent of about{' '}
            <strong className="text-ink">{days(spent)}</strong> per funded
            position.{' '}
            {covered
              ? 'Your plan covers that in full.'
              : `Closing the gap takes ${days(spent - lever.baseline)} more per position.`}
            {spent > lever.max && ' That is past the top of this slider.'}
          </p>
        ) : (
          <p className="mt-4 text-sm text-ink-secondary">
            OSPI&apos;s {COST_GAPS_YEAR} files carry no substitute allowance or
            temporary staff pay for <span data-no-translate>{name}</span>, so
            there is nothing to compare here.
          </p>
        )}
      </figure>
    );
  }

  /*
    Transportation is the one lever whose "today" is genuinely per-district:
    the STARS formula pays on riders and route miles, so the statewide average
    ($708) describes no actual district - Bellevue gets $385, Creston $9,455.
    Using the slider's statewide baseline here told every district it already
    received the average, which reversed the gap for the many that do not.
    The slider itself is a top-up over that baseline, so the plan adds the
    same per-student amount on top of whatever this district actually gets.
  */
  const transportBase =
    stateTransportationPerStudent(district.record.code, district.record.enrollment) ??
    BASELINE_TRANSPORTATION_PER_STUDENT;
  // MSOC works the same way: start from what this district really gets, then
  // add the slider's increase on top.
  const msocRate = simulatorControl('msoc')!.baseline;
  const msocBase =
    msocFundingPerFte(district.record.code, district.record.fundingEnrollment) ?? msocRate;

  // Everything else: a simple today-vs-plan per-student comparison.
  const counts: Partial<Record<LeverId, { base: number; now: number; who: string }>> = {
    povertyBonus: {
      base: 0,
      now: values.povertyBonus,
      who: `${groupCount(district.record.demo.lowIncome, district.record.enrollment, withheldByOspi(district.record.demo, 'lowIncome'))} low-income students`,
    },
    ellWeight: {
      base: BASELINE_ELL_PER_STUDENT,
      now: BASELINE_ELL_PER_STUDENT * values.ellWeight,
      who: `${groupCount(district.record.demo.ell, district.record.enrollment)} English learners`,
    },
    msoc: {
      base: msocBase,
      now: msocBase + (values.msoc - msocRate),
      who: `${fmtInt(Math.round(district.record.fundingEnrollment))} funding FTE`,
    },
    transportation: {
      base: transportBase,
      now:
        transportBase +
        (values.transportation - BASELINE_TRANSPORTATION_PER_STUDENT),
      who: `${fmtInt(district.record.enrollment)} students`,
    },
  };
  const c = counts[lever.id];
  if (!c) return null;
  // MSOC and transportation have a real F-196 spending line to compare with;
  // the rest are formula-only, so the chart stays a plain today-vs-plan bar.
  const spent = actualSpendPerUnit(lever.id, district.record);
  // A hair of headroom past the spending line so its dashed rule never sits
  // on the bar's right edge, where it would render half outside.
  const scale = Math.max(c.now, c.base, spent ? spent * 1.02 : 0) || 1;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / scale))}%`;
  const added = Math.max(0, c.now - c.base);
  const covered = spent != null && c.now >= spent;
  /*
    Transportation and MSOC: the district-wide gap in dollars, straight from
    AESD's Big 3 (cost minus funding) - the same gap the district page shows.
    Only stated when it is a real shortfall; a surplus is not a "gap".
  */
  const aesd = big3For(district.record.code);
  const aesdGap =
    aesd && (lever.id === 'transportation' || lever.id === 'msoc')
      ? aesd[lever.id].cost - aesd[lever.id].revenue
      : null;
  const gapDollars = aesdGap != null && aesdGap > 0 ? aesdGap : null;
  /*
    MSOC only: the utilities and insurance part of the rate, from
    cost-gaps.json (AESD's definition), so the one cost a district
    can least adjust is visible inside the whole-MSOC comparison. Per student
    uses the card's own denominator, funding FTE, which is also what the rate
    is paid on.
  */
  const utilitiesPair =
    lever.id === 'msoc'
      ? (costGapsFor(district.record.code)?.utilitiesInsurance ?? null)
      : null;
  const utilities =
    utilitiesPair && hasMeasure(utilitiesPair) && district.record.fundingEnrollment > 0
      ? utilitiesPair
      : null;

  return (
    <figure>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-sm bg-series-state" />
          Today
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-sm bg-series-local" />
          Your plan adds
        </span>
        {spent != null && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 border-t-2 border-dashed border-ink" />
            What they actually spend
          </span>
        )}
      </figcaption>
      <div className={`flex items-center gap-3 ${spent != null ? 'mt-4' : 'mt-3'}`}>
        <div className="w-28 shrink-0 text-right">
          <p className="font-bold leading-tight" data-no-translate>{name}</p>
          <p className="text-[11px] text-ink-muted">{c.who}</p>
        </div>
        {spent == null ? (
          <div className="flex-1 h-9 flex rounded overflow-hidden">
            {c.base > 0 && (
              <div
                className="h-full rounded-l bg-series-state flex items-center justify-center text-white text-sm font-semibold"
                style={{ width: pct(c.base) }}
              >
                {c.base / scale > 0.16 && fmtMoneyFull(Math.round(c.base))}
              </div>
            )}
            {added > 0 && (
              <div
                className={`h-full bg-series-local flex items-center justify-center text-sm font-semibold text-white ${c.base > 0 ? '' : 'rounded-l'}`}
                style={{ width: pct(added) }}
              >
                {added / scale > 0.1 && `+${fmtMoneyFull(Math.round(added))}`}
              </div>
            )}
          </div>
        ) : (
          <div className="relative flex-1 h-16 pt-6">
            <div
              className="absolute top-0 z-10 whitespace-nowrap text-sm font-bold tabular-nums text-ink"
              style={{ left: markerPct(spent, scale), transform: 'translateX(-50%)' }}
            >
              Actually spends: {fmtMoneyFull(Math.round(spent))}
            </div>
            <div className="absolute inset-x-0 bottom-0 flex h-10 rounded overflow-hidden">
              {c.base > 0 && (
                <div
                  className="h-full bg-series-state flex items-center justify-center text-white text-sm font-semibold"
                  style={{ width: pct(c.base) }}
                >
                  {c.base / scale > 0.16 && fmtMoneyFull(Math.round(c.base))}
                </div>
              )}
              {added > 0 && (
                <div
                  className="h-full bg-series-local flex items-center justify-center text-sm font-semibold text-white"
                  style={{ width: pct(added) }}
                >
                  {added / scale > 0.1 && `+${fmtMoneyFull(Math.round(added))}`}
                </div>
              )}
            </div>
            <div
              className="absolute bottom-0 h-10 border-l-[3px] border-dashed border-ink"
              style={{ left: pct(spent) }}
              title={`Actually spent: ${fmtMoneyFull(Math.round(spent))} per student`}
            />
          </div>
        )}
        <div className="w-20 shrink-0 text-lg font-bold tabular-nums">
          {fmtMoneyFull(Math.round(c.now))}
        </div>
      </div>
      {spent != null && (
        <p className="mt-4 text-sm text-ink-secondary">
          <span data-no-translate>{name}</span> spends{' '}
          <strong className="text-ink">{fmtMoneyFull(Math.round(spent))}</strong>{' '}
          per student here, against{' '}
          <strong className="text-ink">{fmtMoneyFull(Math.round(c.base))}</strong>{' '}
          from the formula
          {gapDollars != null &&
            `, a gap of ${fmtMoney(Math.abs(gapDollars))} across the district`}
          .{' '}
          {covered
            ? 'Your plan covers that in full.'
            : `Closing the gap takes ${fmtMoneyFull(Math.round(spent - c.base))} more per student.`}
          {spent > lever.max && ' That is past the top of this slider.'}
        </p>
      )}
      {/* Poverty bonus, qualifying districts only (the rest returned above):
          show the share too, not just the head count. */}
      {lever.id === 'povertyBonus' && district.record.enrollment > 0 && (
        <p className="mt-4 text-sm text-ink-secondary">
          <span data-no-translate>{name}</span> is{' '}
          <strong className="text-ink">
            {((100 * district.record.demo.lowIncome) / district.record.enrollment).toFixed(0)}%
          </strong>{' '}
          low-income, over the 60% line, so every one of its low-income
          students counts.
        </p>
      )}
      {utilities && (
        <p className="mt-2 text-sm text-ink-secondary">
          Within MSOC, {fmtMoneyCents(COST_GAPS_FORMULA.utilitiesPerStudent)} per
          general-education student was for utilities and insurance in{' '}
          {COST_GAPS_YEAR}. <span data-no-translate>{name}</span> spent{' '}
          <strong className="text-ink">
            {fmtMoneyFull(Math.round(utilities.spent / district.record.fundingEnrollment))}
          </strong>{' '}
          per student on them, against{' '}
          <strong className="text-ink">
            {fmtMoneyFull(Math.round(utilities.funded / district.record.fundingEnrollment))}
          </strong>{' '}
          from that part of its MSOC funding -{' '}
          {fmtMoney(Math.abs(utilities.spent - utilities.funded))}{' '}
          {utilities.spent >= utilities.funded ? 'more' : 'less'} across the
          district.
        </p>
      )}
    </figure>
  );
}

/** One numbered policy card: slider, context, district picture, stat strip. */
function LeverCard({
  lever,
  index,
  values,
  setValues,
  district,
}: {
  lever: Lever;
  index: number;
  values: Values;
  setValues: React.Dispatch<React.SetStateAction<Values>>;
  district: SimDistrict | null;
}) {
  const value = values[lever.id];
  const changed = value !== lever.baseline;
  // Seattle already sits above the standard levy cap, so its effective policy
  // is its own higher limit until the slider passes it. Showing the raw slider
  // value there would contradict both the "Today" label and the $0 impact.
  const districtCap =
    lever.id === 'levyPerPupil' && district
      ? currentCapFor(district.record.code)
      : null;
  const shownValue = districtCap != null ? Math.max(value, districtCap) : value;
  /*
    Transportation's slider sets a statewide average, but every other figure on
    the card is this district's own - so the readouts disagreed: "$787 per
    student" sat above a bar reading $385 + $79 = $464, two different answers
    to the same question. The slider is a top-up, so shifting its readouts by
    the distance between this district's allotment and the statewide average
    states them in the district's terms, and the whole card agrees again. The
    slider's underlying value is untouched; only what it reads out changes.
  */
  // MSOC gets the same shift: its readout shows this district's own funding.
  const msocRate = simulatorControl('msoc')!.baseline;
  const districtShift = !district
    ? 0
    : lever.id === 'transportation'
      ? (stateTransportationPerStudent(
          district.record.code,
          district.record.enrollment
        ) ?? BASELINE_TRANSPORTATION_PER_STUDENT) -
        BASELINE_TRANSPORTATION_PER_STUDENT
      : lever.id === 'msoc'
        ? (msocFundingPerFte(district.record.code, district.record.fundingEnrollment) ??
            msocRate) - msocRate
        : 0;
  const forDistrict = (v: number) => v + districtShift;
  const impact = district ? leverImpactFor(lever.id, values, district) : null;
  const current = district?.record.rev.total ?? 0;
  const newMoney = impact?.newMoney ?? 0;

  /*
    Two levers have a real eligibility test: LEA is a wealth test, and the
    poverty bonus has a 60% cliff. For a district that fails the test, showing
    "+$1,800 per student" next to the slider - and again at the top of its
    range - reads as money arriving when the actual answer is zero. Those
    labels become "Does not qualify" instead.
  */
  const gated = lever.id === 'leaThreshold' || lever.id === 'povertyBonus';
  const failsAt = (v: number) =>
    !!district &&
    gated &&
    v !== lever.baseline &&
    Math.round(
      leverImpactFor(lever.id, { ...values, [lever.id]: v }, district)?.newMoney ?? 0
    ) === 0;
  const disqualified = failsAt(value);
  const disqualifiedAtMax = failsAt(lever.max);

  return (
    <section
      className={`card p-5 md:p-6 ${
        lever.id === 'leaThreshold' ? 'bg-[#f7f4ff]' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: changed ? lever.color : `${lever.color}18`,
            color: changed ? '#fff' : lever.color,
          }}
        >
          <LeverIcon name={lever.icon} />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg md:text-xl font-bold">
            {index}. {lever.label}
          </h2>
          <p className="mt-0.5 text-ink-secondary">{lever.description}</p>
          <p className="mt-2 text-sm text-ink-secondary">
            {lever.bill}
          </p>
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={lever.id} className="text-sm font-semibold">
            {lever.sliderLabel}
          </label>
          {disqualified ? (
            <span className="text-lg font-bold text-ink-muted">
              Does not qualify
            </span>
          ) : (
            <span
              className="text-lg font-bold tabular-nums"
              style={{ color: lever.color }}
            >
              {lever.effect(forDistrict(shownValue))}
            </span>
          )}
        </div>
        <div className="relative mt-2">
          {/*
            The slider runs on a normalized 0-1000 position rather than the
            lever's own units. A raw `step` that does not divide evenly into
            (max - min) leaves the top of the range unreachable - the levy cap
            stopped at $5,988 of $6,000 - and coarse steps feel notchy. One
            thousand positions is smooth and always lands exactly on max.
          */}
          <input
            id={lever.id}
            type="range"
            min={0}
            max={SLIDER_STEPS}
            step={1}
            value={Math.round(
              ((value - lever.min) / (lever.max - lever.min)) * SLIDER_STEPS
            )}
            /*
              The slider's real min/max/value are all internal 0-1000
              positions (see the comment above on why), so a screen reader
              announcing them by default reads "617 of 1000" rather than the
              dollar figure a sighted user sees. aria-valuetext overrides the
              announcement with the same string already shown at line 1256.
            */
            aria-valuetext={
              disqualified ? 'Does not qualify' : lever.effect(shownValue)
            }
            onInput={(event) => {
              const position = Number(event.currentTarget.value);
              setValues((previous) => ({
                ...previous,
                [lever.id]: valueAtPosition(position, lever.min, lever.max),
              }));
            }}
            className="range-slider w-full"
            style={
              {
                '--track-color': lever.color,
                '--fill': `${(value - lever.min) / (lever.max - lever.min)}`,
              } as React.CSSProperties
            }
          />
          {lever.markers.map((marker) => {
            const pct =
              ((marker.value - lever.min) / (lever.max - lever.min)) * 100;
            return (
              <div
                key={marker.value}
                /*
                  Pinned to the bottom edge of the painted 8px track, not to
                  the bottom of the input: the input is now 44px tall for the
                  benefit of thumbs, and top-full would leave the tick
                  floating 18px below the track it marks.
                */
                className="pointer-events-none absolute top-[26px] flex -translate-x-1/2 flex-col items-center"
                style={{ left: `${pct}%` }}
              >
                <div
                  className="h-1.5 w-0.5"
                  style={{ backgroundColor: lever.color }}
                />
                <span
                  className="mt-0.5 whitespace-nowrap text-[10px] font-semibold"
                  style={{ color: lever.color }}
                >
                  {marker.label}
                </span>
              </div>
            );
          })}
        </div>
        {/* mt-6, not mt-4: the marker labels above are out of flow and a
            16px margin let the cap tick collide with "Today (...)". */}
        <div className="flex justify-between text-xs text-ink-muted mt-6">
          <span>
            Today (
            {districtShift !== 0
              ? // This district's own allotment, not the statewide average the
                // lever's static label names.
                `${lever.effect(forDistrict(lever.baseline))} for ${district!.record.name.replace(/ School District.*/, '')}`
              : 'todayLabel' in lever && lever.todayLabel
                ? lever.todayLabel
                : // Seattle's levy cap is higher than every other district's, so
                  // "today" for this lever depends on who is selected.
                  lever.effect(districtCap ?? lever.baseline)}
            )
          </span>
          <span>
            {disqualifiedAtMax
              ? 'Still does not qualify'
              : lever.effect(forDistrict(lever.max))}
          </span>
        </div>
      </div>

      {lever.note && (
        <p className="mt-4 text-sm text-ink-secondary">{lever.note}</p>
      )}

      {district && (
        <div className="mt-5">
          <LeverBar lever={lever} values={values} district={district} />
        </div>
      )}

      {district && impact && (
        <div className="mt-5 pt-4 border-t border-line grid grid-cols-2 md:grid-cols-4 gap-4">
          <CardStat label="Current revenue" value={fmtMoney(current)} />
          <CardStat
            label={impact.local ? 'New local room' : 'New money'}
            value={newMoney > 0 ? `+${fmtMoney(newMoney)}` : fmtMoney(0)}
            tone={newMoney > 0 ? 'good' : 'plain'}
          />
          {/* Levy room is not money in hand, so its total says "if voters use it". */}
          <CardStat
            label={impact.local ? 'Total if voters use it' : 'New total'}
            value={fmtMoney(current + newMoney)}
          />
          <CardStat
            label="Change"
            value={
              current > 0
                ? `${newMoney > 0 ? '+' : ''}${((100 * newMoney) / current).toFixed(2)}%`
                : '-'
            }
            tone={newMoney > 0 ? 'good' : 'plain'}
          />
        </div>
      )}
    </section>
  );
}

const BASELINE = Object.fromEntries(
  LEVERS.map((lever) => [lever.id, lever.baseline])
) as Values;

export default function Simulator() {
  const [values, setValues] = useState<Values>(BASELINE);
  const [code, setCode] = useState('');
  const dirty = LEVERS.some(
    (lever) => values[lever.id] !== lever.baseline
  );

  // Restore whatever district the visitor picked elsewhere on the site, or
  // open on the site-wide default if they haven't picked one.
  useEffect(() => {
    const initial = initialDistrictCode((c) =>
      data.districts.some((d) => d.code === c)
    );
    if (initial) setCode(initial);
  }, []);

  const pickerDistricts = useMemo(
    () =>
      [...data.districts]
        .map((d) => ({ code: d.code, name: d.name, county: d.county }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    []
  );
  const district: SimDistrict | null = useMemo(() => {
    const record = data.districts.find((d) => d.code === code);
    if (!record) return null;
    return { record, levy: LEVY_DISTRICTS[code] ?? null };
  }, [code]);

  const chooseDistrict = useCallback((next: string) => {
    setCode(next);
    // A policy plan belongs to the district it was built for. Starting a new
    // district with the old sliders would make its summary look pre-filled.
    setValues(BASELINE);
    // Clearing has to reach the shared selection too, or the district the
    // visitor just dismissed returns on the next page or the next reload.
    writeSelectedDistrict(next || null);
  }, []);

  /**
   * This district's own totals. Kept separate from the statewide figures
   * because a lever can cost the state billions and still send this district
   * nothing - a property-rich district gets no LEA, for instance.
   */
  const districtTotals = useMemo(() => {
    let state = 0;
    let local = 0;
    let unlocked = 0;
    let needsVote = 0;
    const zeroLevers: string[] = [];
    // Every moved lever that pays this district something, so the headline
    // number can be read back as the list of choices that produced it.
    const breakdown: {
      id: LeverId;
      label: string;
      color: string;
      effect: string;
      amount: number;
      local: boolean;
    }[] = [];
    if (!district)
      return { state, local, unlocked, needsVote, zeroLevers, breakdown };
    for (const lever of LEVERS) {
      if (values[lever.id] === lever.baseline) continue;
      const impact = leverImpactFor(lever.id, values, district);
      const amount = impact?.newMoney ?? 0;
      if (impact?.local) local += amount;
      else state += amount;
      unlocked += impact?.unlocked ?? 0;
      needsVote += impact?.needsVote ?? 0;
      // Flag levers the user moved that do nothing here, so the difference
      // between the statewide and district totals is explained rather than
      // looking like a bug.
      if (Math.round(amount) === 0) zeroLevers.push(lever.label);
      else
        breakdown.push({
          id: lever.id,
          label: lever.label,
          color: lever.color,
          effect: lever.effect(values[lever.id]),
          amount,
          local: Boolean(impact?.local),
        });
    }
    breakdown.sort((a, b) => b.amount - a.amount);
    return { state, local, unlocked, needsVote, zeroLevers, breakdown };
  }, [district, values]);

  /*
    What the whole plan costs the state: every district added up. A lawmaker
    needs this number first - a district's share means little without the
    price tag. Levy room is kept separate because it is local property tax,
    not state money.
  */
  const statewideTotals = useMemo(() => {
    let state = 0;
    let local = 0;
    let gaining = 0;
    const byLever = new Map<LeverId, number>();
    for (const record of data.districts) {
      const d: SimDistrict = { record, levy: LEVY_DISTRICTS[record.code] ?? null };
      let districtState = 0;
      for (const lever of LEVERS) {
        if (values[lever.id] === lever.baseline) continue;
        const impact = leverImpactFor(lever.id, values, d);
        const amount = impact?.newMoney ?? 0;
        if (impact?.local) local += amount;
        else districtState += amount;
        byLever.set(lever.id, (byLever.get(lever.id) ?? 0) + amount);
      }
      state += districtState;
      if (Math.round(districtState) > 0) gaining += 1;
    }
    return { state, local, gaining, total: data.districts.length, byLever };
  }, [values]);

  /*
    Publish the plan to the assistant: every slider with its current and
    baseline value, plus what the plan sends this district. The assistant
    reads these rather than the rendered numbers, so a question like "what
    does my plan do for this district?" is answered from the same figures the
    cards are drawing.
  */
  const assistantValues = useMemo(
    () =>
      LEVERS.map((lever) => ({
        id: lever.id,
        label: lever.label,
        baseline: lever.baseline,
        value: values[lever.id],
      })),
    [values]
  );
  const assistantImpact = useMemo(
    () =>
      district
        ? {
            stateDollars: districtTotals.state,
            localDollars: districtTotals.local,
            levyAlreadyApproved: districtTotals.unlocked,
            levyNeedsVote: districtTotals.needsVote,
            breakdown: districtTotals.breakdown.map((item) => ({
              label: item.label,
              amount: item.amount,
            })),
          }
        : null,
    [district, districtTotals]
  );
  const setAssistantControl = useCallback((id: LeverId, value: number) => {
    setValues((current) => ({ ...current, [id]: value }));
  }, []);
  const resetAssistant = useCallback(() => setValues(BASELINE), []);
  useAssistantSimulator(assistantValues, assistantImpact, {
    setControl: setAssistantControl,
    reset: resetAssistant,
  });
  useAssistantDistrict(code, { select: chooseDistrict });

  return (
    <div className="max-w-site mx-auto px-4 md:px-6 pt-10">
      <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
        Build a school funding policy
      </h1>
      <p className="mt-3 text-ink-secondary">
        Choose which student needs Washington should fund more strongly. Each
        slider is a policy lawmakers could actually change.
      </p>

      <section className="mt-8 card p-5 md:p-6">
        <h2 className="text-xl font-bold">How this works</h2>
        <p className="mt-2 text-ink-secondary">
          Washington sends extra money for students with extra needs. Turn those
          up and see what it would cost.
        </p>

        <ol className="mt-5 grid gap-4 sm:grid-cols-3">
          {[
            {
              title: 'Start at today',
              body: 'Every slider begins at current law.',
              icon: (
                <>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </>
              ),
            },
            {
              title: 'Move a slider',
              body: 'Each one shows what students would get.',
              icon: (
                <>
                  <path d="M4 8h16M4 16h16" />
                  <circle cx="9" cy="8" r="2.5" />
                  <circle cx="15" cy="16" r="2.5" />
                </>
              ),
            },
            {
              title: 'See the cost',
              body: 'The total updates as you go.',
              icon: (
                <>
                  <circle cx="12" cy="12" r="9" />
                  <path d="M15 8.5c-.7-.6-1.6-.9-2.7-.9-1.6 0-2.8.8-2.8 2s1 1.8 3 2.3 3 1.2 3 2.4-1.3 2.1-3.1 2.1c-1.2 0-2.3-.4-3.1-1.1M12 5.5v13" />
                </>
              ),
            },
          ].map((step) => (
            <li key={step.title} className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {step.icon}
                </svg>
              </span>
              <div>
                <h3 className="font-bold">{step.title}</h3>
                <p className="mt-0.5 text-sm text-ink-secondary">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <details className="mt-5 pt-4 border-t border-line">
          <summary className="font-semibold text-accent cursor-pointer">
            Estimate details and assumptions
          </summary>
          <ul className="mt-3 space-y-2 text-sm text-ink-secondary list-disc pl-5">
            <li>
              This is an educational estimate for comparing ideas, not an
              official fiscal note. It applies simplified statewide averages to
              real 2024-25 enrollment.
            </li>
            <li>
              Low-income, English learner, and special education counts come
              from statewide district enrollment data.
            </li>
            <li>
              The high-poverty bonus applies to low-income students in districts
              where at least 60% of students are identified as low-income.
            </li>
            <li>
              Supplies and operating costs (MSOC) use annual-average funding FTE
              rather than October student headcount.
            </li>
            <li>
              Local Effort Assistance uses Washington&apos;s actual formula and
              real district data - assessed valuation, voter-approved levy, and
              LEA enrollment from OSPI&apos;s{' '}
              <a
                className="text-accent hover:underline"
                href="https://ospi.k12.wa.us/policy-funding/school-apportionment/budget-preparations"
                target="_blank"
                rel="noopener noreferrer"
              >
                Enrichment Levy Pre-Ballot Approval worksheet
              </a>
              . A district&apos;s $1.50 levy capacity is subtracted from the
              state guarantee ({fmtMoneyFull(LEA.leaThresholdPerPupil)} per
              student for calendar {levyData.calendarYear}), then scaled by its
              levy rate. Statewide cost is summed district by district.
            </li>
            <li>
              &ldquo;Actually received&rdquo; LEA is F-196 revenue code 3300 for
              2024-25, a different period than the {levyData.calendarYear}{' '}
              estimate, so the two will not match exactly.
            </li>
            <li>
              A district&apos;s levy limit is the lesser of the tax-rate cap and
              the per-student cap, so raising the rate does not always raise the
              limit.
            </li>
            <li>
              The special education multiplier is priced off each
              district&apos;s own{' '}
              <strong className="text-ink">2024-25 state allocation</strong>,
              which already embeds today&apos;s{' '}
              <strong className="text-ink">
                {SPED_BASELINE_MULTIPLIER.toFixed(2)}×
              </strong>{' '}
              multiplier: dividing that back out recovers the basic-education
              base the multiplier acts on, so moving the slider scales the
              money the district actually receives, and closing the gap to what
              it spends, net of other special-education revenue, matches the
              special-education gap on its district page. The multilingual
              weight still converts at a flat{' '}
              <strong className="text-ink">$1,800</strong> per student, a
              statewide figure rather than any one district&apos;s rate.
            </li>
            <li>
              Transportation is the sum of every district&apos;s actual 2024-25
              state transportation allotment (revenue code 4199), not an
              estimate. It is divided by October headcount, while MSOC is
              divided by funding FTE, so those two per-student figures do not
              share a denominator.
            </li>
            <li>
              The local levy limit is shown separately because it is local
              property-tax authority voters may approve, not state spending, and
              it assumes districts use the full increase.
            </li>
            <li>
              The far end of each slider is a comparison ceiling, not a
              recommendation or a prediction.
            </li>
            <li>
              &ldquo;What they actually spend&rdquo; on special education,
              MSOC and transportation is this district&apos;s own{' '}
              <strong className="text-ink">2024-25 F-196</strong> General Fund
              actuals: special education is the state programs 21, 22 and 26
              (program 24, federally funded IDEA supplemental, is excluded so
              the figure lines up with the state allocation it is compared
              against), MSOC follows{' '}
              <strong className="text-ink">
                the Superintendent of Public Instruction&apos;s 2026
                budget-request definition
              </strong>{' '}
              - the same scope behind AESD&apos;s Big 3 dashboard: non-staff
              objects across basic education, career and technical education,
              and the categorical programs, less items that are not operating
              costs (student transportation purchases, tuition, debt, land and
              buildings) - and transportation is program 99. Scoping MSOC
              matters: counting every non-salary object across every program
              would pull in capital outlay and the non-salary share of special
              education, transportation, and food service, double-counting the
              other two lines. Because these are{' '}
              <strong className="text-ink">General Fund only</strong>,
              transportation excludes buses bought through the Transportation
              Vehicle Fund and so understates the true cost - for most districts
              it lands below the modeled state allocation for that reason.
            </li>
            <li>
              The substitute lever and the utilities line inside the MSOC card
              follow AESD&apos;s dashboard, computed from OSPI&apos;s {COST_GAPS_YEAR}{' '}
              files. The substitute allowance is the
              apportionment extract&apos;s explicit substitute allocation (
              {SUB_DAYS} days at {fmtMoneyCents(SUB_RATE)} per funded
              teacher); the pay it is compared with is the temporary
              salaries (NCES object 120) of teachers and other school staff, which can
              include temporary staff who are not substitutes. A district&apos;s
              &ldquo;actually pays&rdquo; is that pay expressed in days: {SUB_DAYS}{' '}
              × what it paid ÷ its allowance. Raising the days scales each
              district&apos;s own allowance by the same proportion. Utilities and
              insurance are F-196 activities 65 and 68 in districtwide support, against the{' '}
              {fmtMoneyCents(COST_GAPS_FORMULA.utilitiesPerStudent)} utilities
              part of the MSOC rate.
            </li>
            <li>
              The levers do not all share one &ldquo;today&rdquo;. The levy cap
              and LEA levers start at the{' '}
              <strong className="text-ink">calendar-2027</strong> schedule
              already in statute (displayed as the 2026-27 school year); MSOC
              starts at the rate set for{' '}
              <strong className="text-ink">2025-26</strong>, the school year
              funded by this site&apos;s 2024-25 data (the 2026-27 budget rate
              is about $1,656); the special education multiplier (1.16x) has
              not changed since September 2025; transportation starts at the
              2024-25 statewide average; and the substitute allowance is the{' '}
              {COST_GAPS_YEAR} workbook rate.
            </li>
            <li>
              On the MSOC card, &ldquo;today&rdquo; is the district&apos;s own{' '}
              <strong className="text-ink">2024-25 MSOC funding</strong> per
              funding FTE (AESD&apos;s Big 3 figure, the same one on its district
              page), so it sits in the same year as the spending it is compared
              with. The slider itself starts at the{' '}
              <strong className="text-ink">$1,614 per-student</strong> rate set
              for 2025-26 and adds the same amount per student on top of what
              each district already gets.
            </li>
          </ul>
        </details>
      </section>

      {/* Pick a district first: every card below is then shown for it. The
          panel stays plain so the picker inside it is what carries the tint -
          same reasoning as the home page's quick-find. */}
      <section className="mt-8 card p-5 md:p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-lg md:text-xl font-bold">
              Start by choosing a district
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Every policy below will show what it would mean for that district:
              its own numbers, and the money the change would add.
            </p>
          </div>
          <div className="w-full md:w-80">
            <DistrictCombobox
              districts={pickerDistricts}
              onPick={chooseDistrict}
              onClear={() => chooseDistrict('')}
              selectedName={district?.record.name}
              placeholder="Choose or search for a district"
            />
          </div>
        </div>
        {district && (
          <p className="mt-3 text-sm text-ink-secondary">
            <strong className="text-ink" data-no-translate>{district.record.name}</strong> -{' '}
            {fmtInt(district.record.enrollment)} students,{' '}
            {fmtMoney(district.record.rev.total)} in general fund revenue.
          </p>
        )}
      </section>

      {district && (
        <section className="mt-6 card p-5">
          <h2 className="text-sm text-ink-secondary">
            Your plan for{' '}
            <strong className="text-ink">
              <span data-no-translate>{district.record.name.replace(/ School District.*$/, '')}</span>
            </strong>{' '}
            <span className="inline-block rounded-full bg-accent-wash px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent-deep align-middle">
              Estimate
            </span>
          </h2>
          {/* The big number is STATE money only. Levy room is local property
              tax that voters must approve, so it gets its own line below. */}
          <p
            className={`mt-1 text-4xl font-bold tracking-tight ${
              districtTotals.state > 0 ? 'text-accent-deep' : 'text-ink'
            }`}
          >
            {fmtSignedMoney(districtTotals.state)}
            {Math.round(districtTotals.state) !== 0 && (
              <span className="text-base font-normal text-ink-secondary"> / year</span>
            )}
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            {Math.round(districtTotals.state) === 0
              ? districtTotals.local > 0
                ? 'No new state money reaches this district yet.'
                : 'No money from your plan reaches this district yet.'
              : `New state money: ${((100 * districtTotals.state) / district.record.rev.total).toFixed(2)}% on top of its ${fmtMoney(district.record.rev.total)} budget.`}
          </p>
          {districtTotals.local > 0 && (
            <p className="mt-3 text-sm text-ink-secondary">
              Plus{' '}
              <strong className="text-ink">{fmtSignedMoney(districtTotals.local)}</strong>{' '}
              of local levy room: property tax the district could raise, not
              state money, so it is not in the number above.
            </p>
          )}
          {/*
            Levy room splits in two. Money the cap blocks today is money voters
            have ALREADY approved, so calling all of it "if voters approve"
            would be wrong for the 46 districts in that position.
          */}
          {districtTotals.unlocked > 0 && (
            <p className="mt-2 text-sm text-ink-secondary">
              <strong className="text-ink">
                {fmtSignedMoney(districtTotals.unlocked)}
              </strong>{' '}
              of that is local levy money{' '}
              <strong className="text-ink">voters have already approved</strong>{' '}
              but the cap blocks today - no new election needed.
            </p>
          )}
          {districtTotals.needsVote > 0 && (
            <p className="mt-2 text-sm text-ink-secondary">
              <strong className="text-ink">
                {fmtSignedMoney(districtTotals.needsVote)}
              </strong>{' '}
              of that is local levy room beyond what voters have approved, so it
              would take a new levy vote.
            </p>
          )}
          {/* Which slider produced which share of the headline number. */}
          {districtTotals.breakdown.length > 0 && (
            <ul className="mt-4 pt-4 border-t border-line space-y-2.5">
              {districtTotals.breakdown.map((item) => {
                const total = districtTotals.state + districtTotals.local;
                const share = total > 0 ? (100 * item.amount) / total : 0;
                return (
                  <li key={item.id}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        <span
                          className="mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-sm align-middle"
                          style={{ backgroundColor: item.color }}
                        />
                        <strong className="text-ink">{item.label}</strong>{' '}
                        <span className="text-ink-muted">- {item.effect}</span>
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-ink">
                        {fmtSignedMoney(item.amount)}
                        {item.local && (
                          <span className="ml-1 font-normal text-xs text-ink-muted">
                            local
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-1 ml-[18px] h-1.5 rounded-full bg-baseline/40">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(2, share)}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {districtTotals.zeroLevers.length > 0 && (
            <p className="mt-3 pt-3 border-t border-line text-xs text-ink-muted">
              Nothing from{' '}
              {districtTotals.zeroLevers.map((label, i) => (
                <span key={label}>
                  {i > 0 && (i === districtTotals.zeroLevers.length - 1 ? ' or ' : ', ')}
                  <strong className="text-ink-secondary">{label}</strong>
                </span>
              ))}
              : at these settings this district receives nothing.
            </p>
          )}
        </section>
      )}

      {/* The plan's price for the whole state. Shown with or without a
          district picked, so "See the cost" is always true. */}
      <section className="mt-6 card p-5">
        <h2 className="text-sm text-ink-secondary">
          What your plan costs the state{' '}
          <span className="inline-block rounded-full bg-accent-wash px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent-deep align-middle">
            Estimate
          </span>
        </h2>
        {!dirty ? (
          <p className="mt-2 text-sm text-ink-secondary">
            Move any slider below to see what your plan would cost the state.
          </p>
        ) : (
          <>
            <p className="mt-1 text-4xl font-bold tracking-tight text-ink">
              {fmtSignedMoney(statewideTotals.state)}
              <span className="text-base font-normal text-ink-secondary"> / year</span>
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              {`New state money across Washington. ${fmtInt(statewideTotals.gaining)} of ${fmtInt(statewideTotals.total)} districts, charter and tribal compact schools get some of it.`}
            </p>
            {statewideTotals.local > 0 && (
              <p className="mt-2 text-sm text-ink-secondary">
                {`It also lets districts raise up to ${fmtMoney(statewideTotals.local)} more in local levies, if their voters approve. That is property tax, not state money.`}
              </p>
            )}
            {/* Cost of each moved slider, so the price can be read back lever by lever. */}
            <ul className="mt-4 pt-4 border-t border-line space-y-1.5 text-sm">
              {LEVERS.filter((lever) => statewideTotals.byLever.has(lever.id)).map((lever) => (
                <li key={lever.id} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0">
                    <span
                      className="mr-2 inline-block h-2.5 w-2.5 shrink-0 rounded-sm align-middle"
                      style={{ backgroundColor: lever.color }}
                    />
                    <strong className="text-ink">{lever.label}</strong>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-ink">
                    {fmtSignedMoney(statewideTotals.byLever.get(lever.id) ?? 0)}
                    {lever.id === 'levyPerPupil' && (
                      <span className="ml-1 font-normal text-xs text-ink-muted">local</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div data-assistant-section="simulator-controls" className="mt-6 space-y-5">
        {!district && (
          <p className="card p-5 text-sm text-ink-muted">
            Pick a district above to see each policy applied to real numbers.
          </p>
        )}
        {LEVERS.map((lever, i) => (
          <LeverCard
            key={lever.id}
            lever={lever}
            index={i + 1}
            values={values}
            setValues={setValues}
            district={district}
          />
        ))}
        {dirty && (
          <button
            type="button"
            onClick={() => setValues(BASELINE)}
            className="w-full card px-4 py-2.5 text-sm font-medium text-accent hover:border-accent transition-colors"
          >
            Reset all policies to current law
          </button>
        )}
        <p className="text-xs text-ink-muted">
          Want lawmakers to consider your priorities?{' '}
          <Link href="/take-action" className="text-accent hover:underline">
            Tell your legislators →
          </Link>
        </p>
      </div>
    </div>
  );
}
