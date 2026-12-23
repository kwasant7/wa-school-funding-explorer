import type { ReactNode } from 'react';
import Trans from '@/components/Trans';
import IndexLines, { type LineSeries } from '@/components/charts/IndexLines';
import { BIG3_DASHBOARD_URL, BIG3_YEAR, big3For } from '@/lib/big3';
import { COST_GAPS_FORMULA, costGapsFor, hasMeasure } from '@/lib/cost-gaps';
import {
  BIRTHS,
  BIRTHS_URL,
  BUYING_POWER,
  CPI,
  CPI_LATEST,
  districtFigures,
  ENROLLMENT,
  HEADLINES,
  indexed,
  indexedFrom2019,
  FUNDING_FTE_INDEX,
  KINDERGARTEN,
  STATE_PER_STUDENT,
} from '@/lib/enrollment-prices';
import { fmtInt, fmtMoney, fmtMoneyFull } from '@/lib/format';
import type { ProgramGap } from '@/lib/topic-stats';

/** One meaning per color, the same in all four cards. */
const STATE = '#1f6fe5';
const DISTRICT = '#c79000';
/** What the state and district lines are compared with: births and prices. Dashed. */
const COMPARISON = '#52514e';
const SHORTFALL = '#d03b3b';

const pct = (share: number, digits = 0) => `${(share * 100).toFixed(digits)}%`;
const signed = (share: number) => `${share < 0 ? '−' : '+'}${Math.abs(share * 100).toFixed(1)}%`;
const dollars = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e8 ? `$${Math.round(n / 1e6)}M` : fmtMoney(n);

type CostKey = 'sped' | 'msoc' | 'utilitiesInsurance' | 'substitutes' | 'transportation';
type Cost = { received: number; spent: number };

/** `part` marks a cost already counted in the one above it, so the two are never added up. */
const COSTS: { key: CostKey; label: string; part?: boolean }[] = [
  { key: 'sped', label: 'Special education' },
  { key: 'msoc', label: 'Operating costs (MSOC)' },
  { key: 'utilitiesInsurance', label: 'Utilities & insurance, part of MSOC', part: true },
  { key: 'substitutes', label: 'Substitutes and temporary staff' },
  { key: 'transportation', label: 'Transportation' },
];

const COST_ROW = { className: 'col-span-full grid grid-cols-subgrid py-0.5' };
const PART_ROW = {
  className: 'col-span-full ml-1 grid grid-cols-subgrid border-l-2 border-line pl-3',
};

/** One district's costs; null where OSPI's files have nothing for it. */
function districtCosts(code: string): Record<CostKey, Cost | null> {
  const big3 = big3For(code);
  const gaps = costGapsFor(code);
  const program = (key: 'sped' | 'msoc' | 'transportation') =>
    big3 && { received: big3[key].revenue, spent: big3[key].cost };
  const measure = (key: 'utilitiesInsurance' | 'substitutes') =>
    gaps && hasMeasure(gaps[key]) ? { received: gaps[key].funded, spent: gaps[key].spent } : null;
  return {
    sped: program('sped'),
    msoc: program('msoc'),
    utilitiesInsurance: measure('utilitiesInsurance'),
    substitutes: measure('substitutes'),
    transportation: program('transportation'),
  };
}

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      className="text-accent hover:underline"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}

function Card({
  title,
  text,
  source,
  children,
}: {
  title: ReactNode;
  text: ReactNode;
  source: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card flex flex-col p-4 md:p-5">
      <h3 className="text-xl font-bold leading-snug">{title}</h3>
      <div className="mb-2 mt-1 space-y-1 text-[15px] text-ink-secondary">{text}</div>
      {children}
      <p className="mt-2 text-xs text-ink-muted">{source}</p>
    </section>
  );
}

function DataTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            {head.map((cell, i) => (
              <th
                key={i}
                scope="col"
                className={`py-2 pr-4 font-semibold ${i ? 'text-right' : 'text-left'}`}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-line/60">
              {row.map((cell, i) => (
                <td key={i} className={`py-2 pr-4 tabular-nums ${i ? 'text-right' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One sentence on why the four charts matter. */
export function EnrollmentPriceIntro() {
  return (
    <Trans
      t="Washington pays its schools mostly by the student. Enrollment is falling and is forecast to keep falling, while the Seattle-area consumer price index (CPI) has risen {percent} in six years."
      values={{ percent: pct(HEADLINES.cpiRise) }}
    />
  );
}

/** Statewide funding and cost, added up on the server from every district's file. */
export type StatewideCosts = Record<CostKey, Pick<ProgramGap, 'allocated' | 'spent'>>;
type District = { code: string; name: string };

/** Axis steps that keep a chart to a handful of lines, whatever the district's range. */
function axis(series: (number | null)[][]): {
  domain: [number, number];
  ticks: { value: number; text: string }[];
} {
  const values = series.flat().filter((v): v is number => v !== null);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = [5, 10, 20, 50, 100, 200, 500, 1000].find((s) => (high - low) / s <= 4) ?? 2000;
  const pad = (high - low) * 0.08;
  const domain: [number, number] = [low - pad, high + pad];
  const ticks = [];
  for (let value = Math.ceil(domain[0] / step) * step; value <= domain[1]; value += step) {
    ticks.push({ value, text: String(value) });
  }
  return { domain, ticks };
}

const lastIndex = (values: (number | null)[]) =>
  values.reduce<number>((at, v, i) => (v === null ? at : i), -1);
const change = (index: number) => signed(index / 100 - 1);
/** The label on a line's last point. */
const endLabel = (values: (number | null)[]): LineSeries['labels'] => {
  const at = lastIndex(values);
  return at < 0 ? [] : [{ at, text: change(values[at] as number), place: 'right' }];
};

/** Says why a chart has no line or bars for the district. */
function Missing({ name, reason }: { name: string; reason: ReactNode }) {
  return (
    <p>
      <strong className="font-semibold text-ink" data-no-translate>
        {name}:
      </strong>{' '}
      {reason}
    </p>
  );
}

/** Rounded down near the top, so a cost that is not fully covered never reads as 100%. */
const coverage = (share: number) =>
  share > 0.99 ? `${(Math.floor(share * 1000) / 10).toFixed(1)}%` : pct(share);

/**
 * How much of a program's cost its funding covered, for the state or one
 * district. The columns are the list's own, so every bar has the same scale
 * in every language.
 */
function CoverageRow({
  name,
  color,
  received,
  spent,
}: {
  name: ReactNode;
  color: string;
  received: number;
  spent: number;
}) {
  const gap = spent - received;
  const share = spent > 0 ? Math.min(1, received / spent) : 0;
  return (
    <div className="col-span-full mt-1 grid grid-cols-subgrid items-center text-[13px] leading-snug">
      <span className="truncate text-ink-secondary">{name}</span>
      <span className="whitespace-nowrap text-right lg:order-last">
        {spent <= 0 ? (
          <Trans t="No spending" />
        ) : gap >= 1 ? (
          <Trans
            t="{percent} covered, {amount} short"
            values={{ percent: coverage(share), amount: dollars(gap) }}
          />
        ) : gap > -1 ? (
          <Trans t="Fully covered" />
        ) : (
          <Trans t="Covered, with {amount} left" values={{ amount: dollars(-gap) }} />
        )}
      </span>
      <div
        aria-hidden="true"
        className="col-span-2 mt-0.5 flex h-[10px] gap-px overflow-hidden rounded-r lg:col-span-1 lg:mt-0 lg:h-3"
      >
        {spent > 0 && <span style={{ width: `${share * 100}%`, background: color }} />}
        {spent > 0 && gap >= 1 && (
          <span style={{ width: `${(1 - share) * 100}%`, background: SHORTFALL }} />
        )}
      </div>
    </div>
  );
}

/** Room for "+32.1%" after a line's last point. */
const RIGHT = 64;
const NO_FIGURES: ReturnType<typeof districtFigures> = {
  enrollment: [],
  kindergarten: [],
  statePerStudent: [],
};
/** A table cell for a figure that can be missing. */
const cell = (value: number | null | undefined, format: (n: number) => string) =>
  value == null ? '–' : format(value);

/**
 * The four charts and the figures behind them, for the whole state beside the
 * district picked on the home page.
 */
export default function EnrollmentPriceCharts({
  statewide,
  district,
}: {
  statewide: StatewideCosts;
  /** Null for the whole state, which the statewide lines and bars already show. */
  district: District | null;
}) {
  const lastActual = ENROLLMENT.years.indexOf(ENROLLMENT.lastActual);
  const lastYear = ENROLLMENT.years.length - 1;
  const birthsIndex = indexed(BIRTHS);
  const kindergartenIndex = indexed(KINDERGARTEN.students);
  const fundingIndex = indexed(STATE_PER_STUDENT);
  const cpiIndex = indexed(CPI.index);
  const fte = ENROLLMENT.fte.map(fmtInt);

  const name = district?.name.replace(/ School District.*$/, '') ?? '';
  const label = <span data-no-translate>{name}</span>;
  const own = district ? districtFigures(district.code) : NO_FIGURES;
  const ownCosts = district && districtCosts(district.code);
  const hasCosts = ownCosts !== null && Object.values(ownCosts).some(Boolean);
  const ownEnrollment = indexedFrom2019(own.enrollment);
  const ownKindergarten = indexedFrom2019(own.kindergarten);
  // Rebased like the others, but dollars have no "too few" first year.
  const firstFunding = own.statePerStudent[0];
  const ownFunding = firstFunding
    ? own.statePerStudent.map((v) => (v === null ? null : (v / firstFunding) * 100))
    : null;
  const readout = (values: (number | null)[], format: (n: number) => string) =>
    values.map((v) => (v === null ? '' : format(v)));
  const ownLine = (values: (number | null)[] | null, text: string[]): LineSeries[] =>
    values
      ? [
          {
            id: 'district',
            label,
            color: DISTRICT,
            values,
            readout: text,
            labels: endLabel(values),
          },
        ]
      : [];

  const stateEnrollment = indexed(ENROLLMENT.fte);
  const paddedEnrollment =
    ownEnrollment && ENROLLMENT.years.map((_, i) => ownEnrollment[i] ?? null);
  const districtAhead = (ownEnrollment?.[lastActual] ?? 0) >= stateEnrollment[lastActual];
  const enrollmentSeries: LineSeries[] = [
    {
      id: 'state',
      label: 'Statewide',
      color: STATE,
      values: stateEnrollment.map((v, i) => (i <= lastActual ? v : null)),
      readout: fte,
      labels: [
        {
          at: lastActual,
          text: change(stateEnrollment[lastActual]),
          place: districtAhead ? 'below' : 'above',
          anchor: districtAhead ? 'end' : 'start',
        },
      ],
    },
    {
      id: 'forecast',
      label: 'November 2026 forecast',
      color: STATE,
      dashed: true,
      values: stateEnrollment.map((v, i) => (i >= lastActual ? v : null)),
      readout: fte.map((v, i) => (i > lastActual ? v : '')),
      labels: endLabel(stateEnrollment),
    },
    ...ownLine(
      paddedEnrollment,
      readout(own.enrollment, (n) => fmtInt(Math.round(n)))
    ).map((s) => ({
      ...s,
      labels: s.labels.map((l) => ({
        ...l,
        place: districtAhead ? ('above' as const) : ('below' as const),
        anchor: districtAhead ? ('start' as const) : ('middle' as const),
      })),
    })),
  ];
  const birthsSeries: LineSeries[] = [
    {
      id: 'births',
      label: 'Births, statewide (estimated)',
      color: COMPARISON,
      dashed: true,
      values: birthsIndex,
      readout: BIRTHS.map(fmtInt),
      labels: endLabel(birthsIndex),
    },
    {
      id: 'state',
      label: 'Kindergarten, statewide',
      color: STATE,
      values: kindergartenIndex,
      readout: KINDERGARTEN.students.map(fmtInt),
      labels: endLabel(kindergartenIndex),
    },
    ...ownLine(ownKindergarten, readout(own.kindergarten, fmtInt)).map((s) => ({
      ...s,
      label: <Trans t="Kindergarten, {name}" values={{ name: label }} />,
    })),
  ];
  const fundingSeries: LineSeries[] = [
    {
      id: 'cpi',
      label: 'Seattle-area consumer price index (CPI)',
      color: COMPARISON,
      dashed: true,
      values: cpiIndex,
      readout: cpiIndex.map(change),
      labels: endLabel(cpiIndex),
    },
    {
      id: 'state',
      label: 'State funding, statewide',
      color: STATE,
      values: fundingIndex,
      readout: STATE_PER_STUDENT.map(fmtMoneyFull),
      labels: endLabel(fundingIndex),
    },
    ...ownLine(ownFunding, readout(own.statePerStudent, fmtMoneyFull)).map((s) => ({
      ...s,
      label: <Trans t="State funding, {name}" values={{ name: label }} />,
    })),
  ];
  const ownBuyingPower =
    ownFunding?.map((v, i) => (v === null ? null : (v / cpiIndex[i]) * 100)) ?? null;
  const missing = district && (
    <Missing name={name} reason={<Trans t="Too few students or no data to compare." />} />
  );
  const withName = (t: string) => <Trans t={t} values={{ name: label }} />;
  /** A table column for the district, left out for the whole state. */
  const ownColumn = (content: ReactNode) => (district ? [content] : []);

  return (
    <>
      <div className="mt-6 grid auto-rows-fr gap-4 md:grid-cols-2">
        <Card
          title="Enrollment is falling again after its 2020 drop"
          text={
            <>
              <p>
                <Trans
                  t="The state expects about {count} fewer students by {end}."
                  values={{
                    count: fmtInt(Math.round(HEADLINES.expectedLoss / 1000) * 1000),
                    end: ENROLLMENT.years[lastYear],
                  }}
                />
              </p>
              {!ownEnrollment && missing}
            </>
          }
          source={
            <>
              2019-20 = 100. Sources:{' '}
              <Ext href={ENROLLMENT.url}>
                <Trans t="Caseload Forecast Council" />
              </Ext>
              , OSPI
            </>
          }
        >
          <IndexLines
            years={ENROLLMENT.years}
            {...axis(enrollmentSeries.map((s) => s.values))}
            right={RIGHT}
            yearTicks={[0, lastActual, lastYear]}
            ariaLabel="Line chart of statewide enrollment with the state forecast"
            series={enrollmentSeries}
          />
        </Card>

        <Card
          title="Kindergarten fell much faster than births"
          text={
            <>
              <p>Fewer births explain only part of the drop statewide.</p>
              {!ownKindergarten && missing}
            </>
          }
          source={
            <>
              2019-20 = 100. Sources:{' '}
              <Ext href={BIRTHS_URL}>
                <Trans t="Department of Health" />
              </Ext>
              , <Ext href={KINDERGARTEN.url}>OSPI</Ext>
            </>
          }
        >
          <IndexLines
            years={KINDERGARTEN.years}
            {...axis(birthsSeries.map((s) => s.values))}
            right={RIGHT}
            yearTicks={[0, 3, 6]}
            ariaLabel="Line chart comparing births with kindergarten enrollment"
            series={birthsSeries}
          />
        </Card>

        <Card
          title="State funding fell behind Seattle-area inflation"
          text={
            <>
              <p>
                <Trans
                  t="State funding buys {percent} less per student statewide than in {year}."
                  values={{ percent: pct(HEADLINES.buyingPowerLoss, 1), year: CPI.years[0] }}
                />
              </p>
              {!ownFunding && missing}
            </>
          }
          source={
            <>
              2019-20 = 100. Sources: OSPI, <Ext href={CPI.url}>Revenue Forecast Council</Ext>
            </>
          }
        >
          <IndexLines
            years={CPI.years}
            {...axis(fundingSeries.map((s) => s.values))}
            yearTicks={[0, 3, 6]}
            right={RIGHT}
            ariaLabel="Line chart comparing state funding per student with the Seattle-area consumer price index"
            series={fundingSeries}
          />
        </Card>

        <Card
          title="Funding falls short of what schools actually pay"
          text={
            <>
              <p>
                <Trans
                  t="In {year}, all 4 costs ran above their funding statewide."
                  values={{ year: BIG3_YEAR }}
                />
              </p>
              {district && !hasCosts && (
                <Missing
                  name={name}
                  reason={<Trans t="OSPI has no figures for these programs." />}
                />
              )}
            </>
          }
          source={
            <Trans
              t="MSOC counts state funding only. Source: {source}"
              values={{ source: 'OSPI' }}
            />
          }
        >
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="flex gap-0.5">
                {(hasCosts ? [STATE, DISTRICT] : [STATE]).map((color) => (
                  <span key={color} className="h-[10px] w-4" style={{ background: color }} />
                ))}
              </span>
              <span>Funding</span>
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-[10px] w-4" style={{ background: SHORTFALL }} />
              <span>Shortfall</span>
            </li>
          </ul>
          <ul className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] content-evenly gap-x-3 lg:grid-cols-[fit-content(8rem)_minmax(0,1fr)_auto]">
            {COSTS.map(({ key, label: cost, part }) => {
              const ownCost = ownCosts?.[key];
              return (
                <li key={key} {...(part ? PART_ROW : COST_ROW)}>
                  <p className="col-span-full text-[15px] leading-snug">
                    {part ? cost : <strong className="font-semibold">{cost}</strong>}
                  </p>
                  <CoverageRow
                    name="Statewide"
                    color={STATE}
                    received={statewide[key].allocated}
                    spent={statewide[key].spent}
                  />
                  {ownCost && <CoverageRow name={label} color={DISTRICT} {...ownCost} />}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <details className="mt-6 text-ink-secondary">
        <summary className="cursor-pointer py-2 text-ink">
          See the numbers and notes behind the charts
        </summary>
        <div className="mt-2 space-y-6 text-sm">
          <DataTable
            head={[
              'School year',
              'Enrollment, statewide',
              ...ownColumn(withName('Enrollment, {name}')),
              'Births, statewide (estimated)',
              'Kindergarten, statewide',
              ...ownColumn(withName('Kindergarten, {name}')),
            ]}
            rows={ENROLLMENT.years.map((year, i) => [
              i > lastActual ? <Trans key="y" t="{year} (forecast)" values={{ year }} /> : year,
              fte[i],
              ...ownColumn(cell(own.enrollment[i], (n) => fmtInt(Math.round(n)))),
              cell(BIRTHS[i], fmtInt),
              cell(KINDERGARTEN.students[i], fmtInt),
              ...ownColumn(cell(own.kindergarten[i], fmtInt)),
            ])}
          />
          <DataTable
            head={[
              'School year',
              'State funding per student, statewide',
              ...ownColumn(withName('State funding per student, {name}')),
              'Buying power compared with 2019-20, statewide',
              ...ownColumn(withName('Buying power compared with 2019-20, {name}')),
            ]}
            rows={CPI.years.map((year, i) => [
              year,
              fmtMoneyFull(STATE_PER_STUDENT[i]),
              ...ownColumn(cell(own.statePerStudent[i], fmtMoneyFull)),
              i === 0 ? '0.0%' : signed(BUYING_POWER[i]),
              ...ownColumn(i === 0 && ownBuyingPower ? '0.0%' : cell(ownBuyingPower?.[i], change)),
            ])}
          />
          {[
            {
              id: 'state',
              who: 'Statewide',
              of: (key: CostKey): Cost | null => ({
                received: statewide[key].allocated,
                spent: statewide[key].spent,
              }),
            },
            ...(hasCosts
              ? [{ id: 'district', who: label, of: (key: CostKey) => ownCosts?.[key] ?? null }]
              : []),
          ].map(({ id, who, of }) => (
            <DataTable
              key={id}
              head={[
                <Trans
                  key="h"
                  t="Costs and funding, {year}, {name}"
                  values={{ year: BIG3_YEAR, name: who }}
                />,
                'Funding',
                'Amount spent',
                'Shortfall',
              ]}
              rows={COSTS.map(({ key, label: cost }) => {
                const figures = of(key);
                return [
                  cost,
                  cell(figures?.received, fmtMoneyFull),
                  cell(figures?.spent, fmtMoneyFull),
                  cell(figures && figures.spent - figures.received, fmtMoneyFull),
                ];
              })}
            />
          ))}
          <p>
            The line charts&apos; vertical axes do not start at zero. Births are estimated for each
            kindergarten class: two thirds of the births five calendar years earlier and one third
            of the births six years earlier.
          </p>
          <p>
            <Trans
              t="Enrollment counts full-time-equivalent students. The Seattle-area CPI rose {cpi} in the year to August 2026 ({source})."
              values={{
                cpi: `${CPI_LATEST.percent}%`,
                source: <Ext href={CPI_LATEST.url}>BLS</Ext>,
              }}
            />
          </p>
          {district && (
            <p>
              <Trans
                t="District enrollment is funding FTE, a slightly broader count than the statewide line. By that count, statewide enrollment changed {funding} from 2019-20 to 2025-26, not {statewide}. Births are published statewide, not by school district."
                values={{
                  funding: change(FUNDING_FTE_INDEX),
                  statewide: change(stateEnrollment[lastActual]),
                }}
              />
            </p>
          )}
          <p>
            State funding per student is state general-fund revenue divided by funding FTE.
            Inflation is the Seattle-area CPI-U averaged over each state fiscal year, July to June.
          </p>
          <p>
            <Trans
              t="Each statewide shortfall is the cost minus the funding for it, added up for all districts, on the definitions of the {dashboard}. Districts that received more than they spent lower the total."
              values={{
                dashboard: (
                  <Ext href={BIG3_DASHBOARD_URL}>
                    <Trans t="AESD Big 3 dashboard" />
                  </Ext>
                ),
              }}
            />
          </p>
          <p>
            Special education funding includes some federal money. Operating costs are materials,
            supplies and operating costs (MSOC). Utilities and insurance are already counted in
            MSOC, so do not add the two together. Their funding is the utilities part of the
            state&apos;s MSOC rate.
          </p>
          <p>
            <Trans
              t="Substitute funding is the state formula's allowance of {days} substitute days for each funded teacher. The spending can include temporary staff who are not substitutes."
              values={{ days: String(COST_GAPS_FORMULA.substituteDays) }}
            />
          </p>
          <p>
            Funding for operating costs and substitutes comes from the August 2026 apportionment,
            the last month of the school year; the other figures are year-end actuals.
          </p>
        </div>
      </details>
    </>
  );
}
