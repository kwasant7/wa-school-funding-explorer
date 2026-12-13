'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import Big3Gap from '@/components/charts/Big3Gap';
import CompareBar from '@/components/charts/CompareBar';
import NetByYearStrip from '@/components/charts/NetByYearStrip';
import RevenueTrendChart from '@/components/charts/RevenueTrendChart';
import SourceShareBar from '@/components/charts/SourceShareBar';
import TrendChart from '@/components/charts/TrendChart';
import { BIG3_DASHBOARD_URL, BIG3_YEAR } from '@/lib/big3';
import {
  COST_GAPS_FORMULA,
  COST_GAPS_YEAR,
  costGapTotals,
  safetyNetTotals,
} from '@/lib/cost-gaps';
import { balanceYear } from '@/lib/data';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull, fmtSignedMoney, pct } from '@/lib/format';
import { reserveDays } from '@/lib/reserves';
import { STATEWIDE_NAME } from '@/lib/selected-district';
import { statewideBig3, statewideYear, statewideYears } from '@/lib/statewide';
import { LATEST, YEARS } from '@/lib/years';

/**
 * The whole state as one profile, opened from the District Explorer at
 * `/districts?d=all`. It follows the district profile card for card - money in
 * and out, trends, sources, students, the Big 3 - with every figure added up
 * across all districts (src/lib/statewide.ts).
 *
 * Loaded on demand by DistrictsExplorer, so the statewide roll-ups and the
 * data files only they need stay out of the explorer's first load.
 */

/**
 * Statewide totals run to eleven digits, where fmtMoney's one decimal turns
 * $21.04B of revenue and $21.08B of spending into "$21.0B" and "$21.1B" - a
 * $0.1B difference printed beside a real one of $36M. Two decimals keeps the
 * pair honest.
 */
function fmtBig(n: number): string {
  const abs = Math.abs(n);
  if (abs < 1e9) return fmtMoney(n);
  return `${n < 0 ? '−' : ''}$${(abs / 1e9).toFixed(2)}B`;
}

export default function StatewideProfile({ year }: { year: string }) {
  const s = useMemo(() => statewideYear(year), [year]);
  const years = useMemo(() => statewideYears(), []);
  const big3 = useMemo(() => statewideBig3(), []);
  const utilities = useMemo(() => costGapTotals('utilitiesInsurance'), []);
  const substitutes = useMemo(() => costGapTotals('substitutes'), []);
  const safetyNet = useMemo(() => safetyNetTotals(), []);

  const deficit = s.surplus < 0;
  /*
    Year-end fund balances are published later than revenue and spending, so
    the newest year can have none. The savings tiles then show the most recent
    year that has them, under a line that says so, and the long-run sentence
    ends on the last year with balances instead of on a zero.
  */
  const b = useMemo(() => statewideYear(balanceYear(year)), [year]);
  const first = years[0];
  const last = [...years].reverse().find((y) => y.reserveRatio != null) ?? first;
  const shortIn = (above: number, compared: number) =>
    `Cost more than its funding in ${above} of the ${compared}`;

  return (
    <>
      <h2 className="mt-3 text-3xl md:text-4xl font-bold tracking-tight">
        {STATEWIDE_NAME}
      </h2>
      <p className="mt-1 text-ink-secondary">
        {s.districts} school districts, {s.charters} charter schools and{' '}
        {s.compacts} tribal compact schools, added together · {s.year}
      </p>

      <div data-assistant-section="fund-balance" className="mt-6 card p-5">
        <h2 className="font-semibold">Money in vs. money out ({s.year})</h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Every general fund in the state, added together. The general fund is
          where a district&apos;s day-to-day money flows; one that spends more
          than it takes in dips into savings (its fund balance).
        </p>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-lg border border-line p-4">
            <div className="text-sm text-ink-secondary">Total revenue (in)</div>
            <div className="text-2xl font-bold">{fmtBig(s.rev.total)}</div>
          </div>
          <div className="rounded-lg border border-line p-4">
            <div className="text-sm text-ink-secondary">Total spending (out)</div>
            <div className="text-2xl font-bold">{fmtBig(s.exp)}</div>
          </div>
          <div
            className={`rounded-lg border p-4 ${
              deficit ? 'border-critical/40 bg-red-50' : 'border-good/40 bg-green-50'
            }`}
          >
            <div className="text-sm text-ink-secondary">Revenue minus spending</div>
            <div className={`text-2xl font-bold ${deficit ? 'text-critical' : 'text-good'}`}>
              {fmtSignedMoney(s.surplus)}
            </div>
            <div className="text-xs text-ink-muted mt-0.5">
              {s.deficits} of the {s.entities} spent more than they took in
            </div>
          </div>
        </div>

        {b.year !== s.year && (
          <p className="mt-3 text-sm text-ink-secondary">
            Year-end fund balances for {s.year} are not published yet. The most
            recent on record are from the end of {b.year}.
          </p>
        )}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-line p-4">
            <div className="text-sm text-ink-secondary">Fund balances (savings on hand)</div>
            <div className="text-2xl font-bold">{fmtBig(b.fundBalance)}</div>
            {b.fundBalanceChange != null && (
              <div
                className={`text-xs font-medium mt-0.5 ${
                  b.fundBalanceChange < 0 ? 'text-critical' : 'text-good'
                }`}
              >
                {fmtSignedMoney(b.fundBalanceChange)} from last year
              </div>
            )}
            <div className="text-xs text-ink-muted mt-1">
              Year-end savings, all districts added together
            </div>
          </div>
          {b.reserveRatio != null && (
            <div className="rounded-lg border border-line p-4">
              <div className="text-sm text-ink-secondary">Reserve ratio</div>
              <div className="text-2xl font-bold">
                {b.reserveRatio.toFixed(1)}%
                <span className="text-sm font-medium text-ink-secondary">
                  {' '}about {reserveDays(b.reserveRatio)} days
                </span>
              </div>
              <div className="text-xs mt-0.5 font-medium text-ink-secondary">
                {b.belowBenchmark} of the {b.withReserveRatio} with a balance on
                record are below the State Auditor&apos;s 60-day benchmark
              </div>
              <div className="text-xs text-ink-muted mt-1">
                Combined year-end savings ÷ combined annual spending
              </div>
            </div>
          )}
        </div>

        <div className="mt-5">
          <div className="text-xs font-medium text-ink-secondary mb-2">
            Revenue minus spending by year
          </div>
          <NetByYearStrip
            points={years.map((y) => ({ label: y.year, value: y.surplus }))}
            ariaLabel="Statewide revenue minus spending by year"
          />
        </div>

        {first !== last && (
          <p className="mt-4 text-sm text-ink-secondary">
            Combined fund balances went from {fmtBig(first.fundBalance)} at the
            end of {first.year} to {fmtBig(last.fundBalance)} at the end of{' '}
            {last.year}, a{' '}
            <strong className={last.fundBalance < first.fundBalance ? 'text-critical' : 'text-good'}>
              {last.fundBalance < first.fundBalance ? 'drop' : 'rise'} of{' '}
              {fmtMoney(Math.abs(last.fundBalance - first.fundBalance))}
            </strong>
            , while yearly spending grew from {fmtBig(first.exp)} to{' '}
            {fmtBig(last.exp)}.
          </p>
        )}
        <p className="mt-2 text-xs text-ink-muted">
          OSPI F-196 actuals; fund balances from fiscal.wa.gov. Bars show each
          year&apos;s revenue minus spending. Fund balances also move with
          money sent to other district funds and prior-year adjustments, so the
          two can differ.
        </p>
      </div>

      <div className="mt-4 grid lg:grid-cols-2 gap-4 items-start">
        <div className="card p-5">
          <h2 className="font-semibold mb-1">Enrollment since {first.year}</h2>
          <p className="text-xs text-ink-muted mb-3">October headcount · hover for values</p>
          <TrendChart
            points={years.map((y) => ({ label: y.year, value: y.enrollment }))}
            format={(v) => fmtInt(Math.round(v))}
            ariaLabel="Statewide enrollment by year"
          />
        </div>
        <div className="card p-5">
          <h2 className="font-semibold mb-1">Reserve ratio since {first.year}</h2>
          <p className="text-xs text-ink-muted mb-3">
            Combined savings ÷ combined spending · hover for values
          </p>
          <TrendChart
            points={years.map((y) => ({ label: y.year, value: y.reserveRatio }))}
            format={(v) => `${v.toFixed(1)}%`}
            ariaLabel="Statewide reserve ratio by year"
          />
        </div>
      </div>

      <div className="mt-4 card p-5">
        <h2 className="font-semibold mb-1">
          Where the money came from, {YEARS[0]} to {LATEST}
        </h2>
        <p className="text-xs text-ink-muted mb-4">
          Share of each year&apos;s general-fund revenue · hover a year for
          exact amounts
        </p>
        <RevenueTrendChart years={years.map((y) => ({ label: y.year, ...y.rev }))} />
        <p className="mt-3 text-xs text-ink-muted">
          Federal share peaks in the pandemic years and falls back as ESSER
          money expires - a bulge districts had to plan around, not a permanent
          increase.
        </p>
      </div>

      <div data-assistant-section="funding-sources" className="mt-4 grid lg:grid-cols-2 gap-4 items-start">
        <div className="card p-5">
          <h2 className="font-semibold mb-3">
            Where Washington districts&apos; money comes from ({s.year})
          </h2>
          <SourceShareBar slices={s.rev} />
          <table className="mt-4 w-full text-sm">
            <caption className="sr-only">Statewide revenues by source</caption>
            <tbody>
              {(
                [
                  ['State', s.rev.state],
                  ['Local', s.rev.local],
                  ['Federal', s.rev.federal],
                  ['Other', s.rev.other],
                ] as const
              ).map(([label, v]) => (
                <tr key={label} className="border-t border-line">
                  <td className="py-1.5 text-ink-secondary">{label}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmtMoneyFull(v)}</td>
                  <td className="py-1.5 text-right tabular-nums w-16 text-ink-muted">
                    {pct(v, s.rev.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card p-5">
          <h2 className="font-semibold mb-1">Who the students are ({s.year})</h2>
          <p className="text-xs text-ink-muted mb-4">
            Share of all {fmtInt(s.enrollment)} enrolled students
          </p>
          <div className="space-y-4">
            <CompareBar label="Low income" value={s.demoShare.lowIncome} />
            <CompareBar label="English language learners" value={s.demoShare.ell} />
            <CompareBar label="Students with disabilities" value={s.demoShare.sped} />
            <CompareBar label="Highly capable" value={s.demoShare.highlyCapable} />
            <CompareBar label="Experiencing homelessness" value={s.demoShare.homeless} />
            <CompareBar label="Migrant" value={s.demoShare.migrant} />
          </div>
        </div>
      </div>

      <div data-assistant-section="big-3" className="mt-4 card p-5">
        <h2 className="font-semibold">
          The &ldquo;Big 3&rdquo; funding gaps, statewide ({BIG3_YEAR})
        </h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Washington&apos;s school leaders call special education, student
          transportation, and everyday operating costs <strong>the Big 3</strong>:
          the three places the state formula falls furthest short of what running
          a district actually costs. Here is each one for all {big3.entities}{' '}
          districts, charter schools and tribal compact schools together, worked
          out from OSPI&apos;s records the way AESD&apos;s Big 3 dashboard does.
        </p>

        <div className="mt-5 grid gap-6 sm:grid-cols-3 sm:gap-4">
          <Big3Gap
            title="Special education"
            detail={shortIn(big3.programs.sped.districtsAbove, big3.programs.sped.districtsCompared)}
            cost={big3.programs.sped.spent}
            funding={big3.programs.sped.allocated}
          />
          <Big3Gap
            title="Transportation"
            detail={shortIn(
              big3.programs.transportation.districtsAbove,
              big3.programs.transportation.districtsCompared
            )}
            cost={big3.programs.transportation.spent}
            funding={big3.programs.transportation.allocated}
          />
          <Big3Gap
            title="Operating costs (MSOC)"
            detail={shortIn(big3.programs.msoc.districtsAbove, big3.programs.msoc.districtsCompared)}
            cost={big3.programs.msoc.spent}
            funding={big3.programs.msoc.allocated}
          />
        </div>

        <p className="mt-5 rounded-xl border border-accent-soft bg-accent-wash p-3.5 text-sm text-ink-secondary">
          Added together, the three cost{' '}
          <strong className="text-ink">{fmtMoney(big3.net)}</strong> more than
          the funding that arrived for them in {BIG3_YEAR} - about{' '}
          <strong className="text-ink">
            ${fmtInt(Math.round(big3.perStudent))} per student
          </strong>
          , covered out of levies and other local money. That total lets a
          district whose funding covered a program offset one where it fell
          short. Counting only the shortfalls, the way each district&apos;s own
          profile does, they add up to{' '}
          <strong className="text-ink">{fmtMoney(big3.shortfallsOnly)}</strong>{' '}
          across {big3.entitiesShort} of the {big3.entities}.
        </p>

        <p className="mt-3 text-xs text-ink-muted">
          These figures follow{' '}
          <a
            href={BIG3_DASHBOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-accent hover:underline"
          >
            AESD&apos;s Big 3 dashboard ↗
          </a>
          , computed from OSPI&apos;s F-196 actuals and apportionment files. AESD&apos;s own
          statewide totals differ by about $1M or less per program, because its
          list and this site&apos;s differ by a handful of very small districts
          and charter schools. &ldquo;Funding&rdquo; counts every source that
          pays for a program, including federal grants. Per-student amounts
          divide by K-12 students plus alternative learning and transitional
          kindergarten students.
        </p>
      </div>

      <div className="mt-4 card p-5">
        <h2 className="font-semibold">Beyond the Big 3, statewide ({COST_GAPS_YEAR})</h2>
        <p className="mt-0.5 text-sm text-ink-secondary">
          Two more costs the formula funds at a fixed rate, and the fund
          districts can turn to for their most expensive special education
          students, across the same {utilities.districtsCompared}. These are
          this site&apos;s own readings of OSPI&apos;s files, not AESD&apos;s
          figures, and they are not added to the Big 3 total above.
        </p>

        <div className="mt-5 grid gap-6 sm:grid-cols-2 sm:gap-4">
          <Big3Gap
            title="Utilities & insurance"
            detail={`Inside the MSOC line above · over its funding in ${utilities.districtsAbove} of the ${utilities.districtsCompared}`}
            cost={utilities.spent}
            funding={utilities.allocated}
          />
          <Big3Gap
            title="Substitute & other temporary teacher pay"
            detail={`${COST_GAPS_FORMULA.substituteDays} funded days per teacher at ${fmtMoneyCents(COST_GAPS_FORMULA.substituteRatePerDay)} · over that in ${substitutes.districtsAbove} of the ${substitutes.districtsCompared}`}
            cost={substitutes.spent}
            funding={substitutes.allocated}
          />
        </div>

        <p className="mt-5 text-sm text-ink-secondary">
          In {COST_GAPS_YEAR}, {safetyNet.applicants} of the {safetyNet.entities}{' '}
          applied to OSPI&apos;s special education safety net, asking for help
          with {fmtInt(safetyNet.hniRequested)} high-cost students;{' '}
          {fmtInt(safetyNet.hniAwarded)} were approved, for{' '}
          {fmtMoney(safetyNet.hniAwardAmount)} of the{' '}
          {fmtMoney(safetyNet.hniRequestAmount)} requested. Another{' '}
          {fmtMoney(safetyNet.ciAwardAmount)} came as community-impact
          safety-net funding.
        </p>
        <p className="mt-3 text-xs text-ink-muted">
          Temporary teacher pay can include staff who are not substitutes. Read
          more on{' '}
          <Link href="/substitute-teacher-funding" className="text-accent hover:underline">
            substitute teacher funding
          </Link>
          ,{' '}
          <Link href="/msoc-funding#utilities-insurance" className="text-accent hover:underline">
            utilities inside MSOC
          </Link>{' '}
          and{' '}
          <Link href="/special-education-funding" className="text-accent hover:underline">
            the safety net
          </Link>
          .
        </p>
      </div>

      <Link
        href="/simulator"
        className="card mt-8 flex items-center justify-between gap-4 p-5 no-underline hover:border-accent"
      >
        <span>
          <span className="block font-semibold text-accent">
            What would closing these gaps cost?
          </span>
          <span className="mt-0.5 block text-sm text-ink-secondary">
            Change a funding lever in the Policy Simulator and see what it would
            cost statewide.
          </span>
        </span>
        <span aria-hidden className="text-xl leading-none text-accent">
          →
        </span>
      </Link>
    </>
  );
}
