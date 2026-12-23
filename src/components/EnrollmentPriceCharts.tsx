import type { ReactNode } from 'react';
import Trans from '@/components/Trans';
import IndexLines, { type LineSeries } from '@/components/charts/IndexLines';
import {
  BIG3_DASHBOARD_URL,
  BIG3_YEAR,
  big3For,
  big3Gap,
  big3Sources,
  type Big3Key,
  type Big3Sources,
} from '@/lib/big3';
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
import type { StatewideBig3 } from '@/lib/statewide';

/** One meaning per color, the same in all four cards. */
const STATE = '#1f6fe5';
const DISTRICT = '#c79000';
/** What the state and district lines are compared with: births and prices. Dashed. */
const COMPARISON = '#52514e';
const SHORTFALL = '#d03b3b';
/** State, federal and other money in the Big 3 bars: one hue, so a bar still reads as its row's. */
const STATE_SHADES = [STATE, '#86b2f3', '#c9dcfa'];
const DISTRICT_SHADES = [DISTRICT, '#e2bf66', '#f0dfae'];

const pct = (share: number, digits = 0) => `${(share * 100).toFixed(digits)}%`;
const signed = (share: number) => `${share < 0 ? '−' : '+'}${Math.abs(share * 100).toFixed(1)}%`;
const dollars = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e8 ? `$${Math.round(n / 1e6)}M` : fmtMoney(n);

const PROGRAMS: { key: Big3Key; label: string }[] = [
  { key: 'sped', label: 'Special education' },
  { key: 'msoc', label: 'Operating costs (MSOC)' },
  { key: 'transportation', label: 'Transportation' },
];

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

/** The statewide Big 3 totals, worked out on the server: they need every district's file. */
type Statewide = Pick<StatewideBig3, 'programs' | 'net'>;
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

/** "Down 8.7%", "up 2.0%" or "the same", as whole sentences so each can be translated. */
function Compared({
  index,
  wording: [down, up, same],
}: {
  index: (number | null)[] | null;
  /** Down, up and about the same. */
  wording: [string, string, string];
}) {
  const latest = index?.[CPI.years.length - 1];
  if (latest == null) return <Trans t="Too few students or no data to compare." />;
  const percent = Math.abs(latest - 100).toFixed(1);
  const t = percent === '0.0' ? same : latest < 100 ? down : up;
  return <Trans t={t} values={{ percent: `${percent}%`, year: CPI.years[0] }} />;
}

/** The color a name has in the chart below it. */
function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="mr-1.5 inline-block h-3 w-3 rounded-full align-[-1px]"
      style={{ background: color }}
    />
  );
}

function Both({
  name,
  statewide,
  district,
}: {
  name: string;
  statewide: ReactNode;
  district: ReactNode;
}) {
  return (
    <>
      <p>
        <Dot color={STATE} />
        <strong className="font-semibold text-ink">
          <span>Statewide</span>:
        </strong>{' '}
        {statewide}
      </p>
      <p>
        <Dot color={DISTRICT} />
        <strong className="font-semibold text-ink" data-no-translate>
          {name}:
        </strong>{' '}
        {district}
      </p>
    </>
  );
}

/** Rounded down near the top, so a cost that is not fully covered never reads as 100%. */
const coverage = (share: number) =>
  share > 0.99 ? `${(Math.floor(share * 1000) / 10).toFixed(1)}%` : pct(share);

/** Who paid for how much of a program's cost, and what was left over or short. */
function CoverageRow({
  name,
  shades,
  sources,
  spent,
}: {
  name: ReactNode;
  /** The row's color for state, federal and other money, darkest first. */
  shades: readonly string[];
  sources: Big3Sources;
  spent: number;
}) {
  const received = sources.state + sources.federal + sources.other;
  const gap = spent - received;
  const parts = [
    { label: 'State', amount: sources.state, color: shades[0] },
    { label: 'Federal', amount: sources.federal, color: shades[1] },
    { label: 'Other', amount: sources.other, color: shades[2] },
    { label: 'Shortfall', amount: gap, color: SHORTFALL },
  ].filter(({ amount }) => amount >= 1);
  const total = Math.max(spent, received);
  return (
    <div className="mt-1">
      <div className="flex justify-between gap-3 text-[13px] leading-snug">
        <span className="truncate text-ink-secondary">{name}</span>
        <span className="whitespace-nowrap">
          {spent <= 0 ? (
            <Trans t="No spending" />
          ) : gap >= 1 ? (
            <Trans
              t="{percent} of {amount} covered"
              values={{ percent: coverage(received / spent), amount: dollars(spent) }}
            />
          ) : (
            <Trans t="All of {amount} covered" values={{ amount: dollars(spent) }} />
          )}
        </span>
      </div>
      <div aria-hidden="true" className="my-0.5 flex h-[10px] gap-px overflow-hidden rounded-r">
        {parts.map(({ label, amount, color }) => (
          <span key={label} style={{ width: `${(amount / total) * 100}%`, background: color }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-3 text-xs text-ink-secondary">
        {parts.map(({ label, amount, color }) => (
          <li key={label} className="flex items-center gap-1 whitespace-nowrap">
            <span aria-hidden="true" className="h-2 w-2" style={{ background: color }} />
            <span>{label}</span>
            <span className="font-semibold text-ink">{dollars(amount)}</span>
          </li>
        ))}
        {gap <= -1 && (
          <li>
            <Trans t="{amount} left over" values={{ amount: dollars(-gap) }} />
          </li>
        )}
      </ul>
    </div>
  );
}

/** Room for "+32.1%" after a line's last point. */
const RIGHT = 64;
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
  statewide: Statewide;
  district: District;
}) {
  const lastActual = ENROLLMENT.years.indexOf(ENROLLMENT.lastActual);
  const lastYear = ENROLLMENT.years.length - 1;
  const birthsIndex = indexed(BIRTHS);
  const kindergartenIndex = indexed(KINDERGARTEN.students);
  const fundingIndex = indexed(STATE_PER_STUDENT);
  const cpiIndex = indexed(CPI.index);
  const { programs, net } = statewide;
  const fte = ENROLLMENT.fte.map(fmtInt);

  const name = district.name.replace(/ School District.*$/, '');
  const label = <span data-no-translate>{name}</span>;
  const own = districtFigures(district.code);
  const ownBig3 = big3For(district.code);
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
  const ownShort = ownBig3 ? PROGRAMS.filter(({ key }) => big3Gap(ownBig3[key]) > 0).length : 0;

  const beside = (state: ReactNode, ofDistrict: ReactNode) => (
    <Both name={name} statewide={state} district={ofDistrict} />
  );
  const withName = (t: string) => <Trans t={t} values={{ name: label }} />;

  return (
    <>
      <div className="mt-6 grid auto-rows-fr gap-4 md:grid-cols-2">
        <Card
          title="Enrollment is falling again after its 2020 drop"
          text={beside(
            <Trans
              t="The state expects about {count} fewer full-time-equivalent students by {end} than in {start}."
              values={{
                count: fmtInt(Math.round(HEADLINES.expectedLoss / 1000) * 1000),
                end: ENROLLMENT.years[lastYear],
                start: ENROLLMENT.lastActual,
              }}
            />,
            <Compared
              index={ownEnrollment}
              wording={[
                'Enrollment is down {percent} since {year}.',
                'Enrollment is up {percent} since {year}.',
                'Enrollment is about the same as in {year}.',
              ]}
            />
          )}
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
          text={beside(
            <Trans
              t="Since {year}, kindergarten is down {kindergarten}. Births for those classes are down about {births}, so fewer births explain only part of it."
              values={{
                year: KINDERGARTEN.years[0],
                kindergarten: pct(HEADLINES.kindergartenDrop),
                births: pct(HEADLINES.birthsDrop),
              }}
            />,
            <Compared
              index={ownKindergarten}
              wording={[
                'Kindergarten is down {percent} since {year}.',
                'Kindergarten is up {percent} since {year}.',
                'Kindergarten is about the same as in {year}.',
              ]}
            />
          )}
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
          text={beside(
            <Trans
              t="State funding buys {percent} less per student than in {year}. The consumer price index (CPI) rose {cpi} in the year to August 2026."
              values={{
                percent: pct(HEADLINES.buyingPowerLoss, 1),
                year: CPI.years[0],
                cpi: `${CPI_LATEST.percent}%`,
              }}
            />,
            <Compared
              index={ownBuyingPower}
              wording={[
                'State funding buys {percent} less per student than in {year}.',
                'State funding buys {percent} more per student than in {year}.',
                'State funding buys about the same per student as in {year}.',
              ]}
            />
          )}
          source={
            <>
              2019-20 = 100. Sources: OSPI, <Ext href={CPI.url}>Revenue Forecast Council</Ext>,{' '}
              <Ext href={CPI_LATEST.url}>BLS</Ext>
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
          title={
            <Trans
              t="Schools are ${amount} million short on the “Big 3”"
              values={{ amount: String(Math.round(net / 1e6)) }}
            />
          }
          text={beside(
            <Trans
              t="In {year}, districts spent more on special education, operating costs and transportation than they received for them."
              values={{ year: BIG3_YEAR }}
            />,
            !ownBig3 ? (
              <Trans t="OSPI has no figures for these programs." />
            ) : ownShort > 0 ? (
              <Trans
                t="Funding fell short on {count} of the 3 programs."
                values={{ count: String(ownShort) }}
              />
            ) : (
              <Trans t="Funding covered all 3 programs." />
            )
          )}
          source={
            <Trans
              t="For MSOC, only state funding is counted; districts also use levies and other local money. Source: {source}"
              values={{ source: 'OSPI' }}
            />
          }
        >
          <ul className="flex flex-1 flex-col justify-evenly">
            {PROGRAMS.map(({ key, label: program }) => (
              <li key={key} className="py-0.5">
                <p className="text-[15px] font-semibold leading-snug">{program}</p>
                <CoverageRow
                  name="Statewide"
                  shades={STATE_SHADES}
                  sources={programs[key].sources}
                  spent={programs[key].spent}
                />
                {ownBig3 && (
                  <CoverageRow
                    name={label}
                    shades={DISTRICT_SHADES}
                    sources={big3Sources(ownBig3[key])}
                    spent={ownBig3[key].cost}
                  />
                )}
              </li>
            ))}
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
              withName('Enrollment, {name}'),
              'Births, statewide (estimated)',
              'Kindergarten, statewide',
              withName('Kindergarten, {name}'),
            ]}
            rows={ENROLLMENT.years.map((year, i) => [
              i > lastActual ? <Trans key="y" t="{year} (forecast)" values={{ year }} /> : year,
              fte[i],
              cell(own.enrollment[i], (n) => fmtInt(Math.round(n))),
              cell(BIRTHS[i], fmtInt),
              cell(KINDERGARTEN.students[i], fmtInt),
              cell(own.kindergarten[i], fmtInt),
            ])}
          />
          <DataTable
            head={[
              'School year',
              'State funding per student, statewide',
              withName('State funding per student, {name}'),
              'Buying power compared with 2019-20, statewide',
              withName('Buying power compared with 2019-20, {name}'),
            ]}
            rows={CPI.years.map((year, i) => [
              year,
              fmtMoneyFull(STATE_PER_STUDENT[i]),
              cell(own.statePerStudent[i], fmtMoneyFull),
              i === 0 ? '0.0%' : signed(BUYING_POWER[i]),
              i === 0 && ownBuyingPower ? '0.0%' : cell(ownBuyingPower?.[i], change),
            ])}
          />
          {[
            {
              id: 'state',
              who: 'Statewide',
              of: (key: Big3Key) => ({
                sources: programs[key].sources,
                spent: programs[key].spent,
              }),
            },
            ...(ownBig3
              ? [
                  {
                    id: 'district',
                    who: label,
                    of: (key: Big3Key) => ({
                      sources: big3Sources(ownBig3[key]),
                      spent: ownBig3[key].cost,
                    }),
                  },
                ]
              : []),
          ].map(({ id, who, of }) => (
            <DataTable
              key={id}
              head={[
                <Trans key="h" t="Big 3, {year}, {name}" values={{ year: BIG3_YEAR, name: who }} />,
                'State',
                'Federal',
                'Other',
                'Funding received',
                'Amount spent',
                'Shortfall',
              ]}
              rows={PROGRAMS.map(({ key, label: program }) => {
                const { sources, spent } = of(key);
                const received = sources.state + sources.federal + sources.other;
                return [
                  program,
                  fmtMoneyFull(sources.state),
                  fmtMoneyFull(sources.federal),
                  fmtMoneyFull(sources.other),
                  fmtMoneyFull(received),
                  fmtMoneyFull(spent),
                  fmtMoneyFull(spent - received),
                ];
              })}
            />
          ))}
          <p>
            Vertical axes do not start at zero, except for the Big 3 bars. Births are estimated for
            each kindergarten class: two thirds of the births five calendar years earlier and one
            third of the births six years earlier.
          </p>
          <p>
            <Trans
              t="District enrollment is funding FTE, a slightly broader count than the statewide line. By that count, statewide enrollment changed {funding} from 2019-20 to 2025-26, not {statewide}. Births are published statewide, not by school district."
              values={{
                funding: change(FUNDING_FTE_INDEX),
                statewide: change(stateEnrollment[lastActual]),
              }}
            />
          </p>
          <p>
            State funding per student is state general-fund revenue divided by funding FTE.
            Inflation is the Seattle-area CPI-U averaged over each state fiscal year, July to June.
          </p>
          <p>
            <Trans
              t="The Big 3 shortfall is what each program cost minus the funding received for it, added up for all districts, on the definitions of the {dashboard}. Districts that received more than they spent lower the total."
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
            Federal money is mostly special education grants (IDEA) and Medicaid. Other money is
            mostly payments from other school districts. Operating costs count state funding only:
            districts also spend levies and other local money on them, but OSPI does not report how
            much. That state funding comes from the August 2026 apportionment, the last month of the
            school year; the other figures are year-end actuals. Operating costs are materials,
            supplies and operating costs (MSOC), such as utilities, insurance and textbooks.
          </p>
        </div>
      </details>
    </>
  );
}
