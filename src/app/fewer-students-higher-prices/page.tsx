import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Trans from '@/components/Trans';
import IndexLines from '@/components/charts/IndexLines';
import { TopicPage } from '@/components/topic/TopicPage';
import { BIG3_DASHBOARD_URL, BIG3_YEAR, type Big3Key } from '@/lib/big3';
import {
  BIRTHS,
  BIRTHS_URL,
  BUYING_POWER,
  CPI,
  CPI_LATEST,
  ENROLLMENT,
  HEADLINES,
  indexed,
  KINDERGARTEN,
  STATE_PER_STUDENT,
} from '@/lib/enrollment-prices';
import { fmtInt, fmtMoneyFull } from '@/lib/format';
import { pageMetadata } from '@/lib/site-metadata';
import { statewideBig3 } from '@/lib/statewide';

const TITLE = 'Fewer Students, Higher Prices in WA Schools | K12Funding.org';
const DESCRIPTION =
  'Washington pays schools mostly by the student. See enrollment and its forecast, births and kindergarten, state funding against inflation, and the Big 3 shortfall.';
const PATH = '/fewer-students-higher-prices/';

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  titleIsComplete: true,
  description: DESCRIPTION,
  path: PATH,
});

const BLUE = '#2a78d6';
const GREY = '#8f8d84';
const RED = '#d03b3b';

const pct = (share: number, digits = 0) => `${(share * 100).toFixed(digits)}%`;
const signed = (share: number) => `${share < 0 ? '−' : '+'}${Math.abs(share * 100).toFixed(1)}%`;
const millions = (n: number) => `$${Math.round(n / 1e6)}M`;
const billions = (n: number) => `$${(n / 1e9).toFixed(2)}B`;

const PROGRAMS: { key: Big3Key; label: string }[] = [
  { key: 'sped', label: 'Special education' },
  { key: 'msoc', label: 'Operating costs (MSOC)' },
  { key: 'transportation', label: 'Transportation' },
];

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="text-accent hover:underline" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Card({ title, text, source, children }: { title: ReactNode; text: ReactNode; source: ReactNode; children: ReactNode }) {
  return (
    <section className="card flex flex-col p-4 md:p-5">
      <h2 className="text-xl font-bold leading-snug">{title}</h2>
      <p className="mb-2 mt-1 text-[15px] text-ink-secondary">{text}</p>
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
              <th key={i} scope="col" className={`py-2 pr-4 font-semibold ${i ? 'text-right' : 'text-left'}`}>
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

export default function FewerStudentsPage() {
  const lastActual = ENROLLMENT.years.indexOf(ENROLLMENT.lastActual);
  const lastYear = ENROLLMENT.years.length - 1;
  const birthsIndex = indexed(BIRTHS);
  const kindergartenIndex = indexed(KINDERGARTEN.students);
  const fundingIndex = indexed(STATE_PER_STUDENT);
  const cpiIndex = indexed(CPI.index);
  const end = CPI.years.length - 1;
  const { programs, net } = statewideBig3();
  const largestCost = Math.max(...PROGRAMS.map((p) => programs[p.key].spent));
  const fte = ENROLLMENT.fte.map(fmtInt);

  return (
    <TopicPage
      title={TITLE}
      h1="Fewer students, higher prices"
      description={DESCRIPTION}
      path={PATH}
      lede={
        <p className="max-w-3xl">
          <Trans
            t="Washington pays its schools mostly by the student. Enrollment is falling and is forecast to keep falling, while the Seattle-area consumer price index (CPI) has risen {percent} in six years."
            values={{ percent: pct(HEADLINES.cpiRise) }}
          />
        </p>
      }
      related={[
        {
          href: '/washington-school-funding',
          title: 'How Washington funds K-12 schools',
          blurb: 'State formula, local levies and federal money.',
        },
        {
          href: '/msoc-funding',
          title: 'MSOC funding',
          blurb: 'Materials, supplies and operating costs.',
        },
        {
          href: '/special-education-funding',
          title: 'Special education funding',
          blurb: 'The multiplier, and what districts add to it.',
        },
      ]}
    >
      <div className="mt-8 grid auto-rows-fr gap-4 md:grid-cols-2">
        <Card
          title="Enrollment is falling again after its 2020 drop"
          text={
            <Trans
              t="The state expects about {count} fewer full-time-equivalent students by {end} than in {start}."
              values={{
                count: fmtInt(Math.round(HEADLINES.expectedLoss / 1000) * 1000),
                end: ENROLLMENT.years[lastYear],
                start: ENROLLMENT.lastActual,
              }}
            />
          }
          source={
            <Trans
              t="Source: {source}"
              values={{ source: <Ext href={ENROLLMENT.url}><Trans t="Caseload Forecast Council" /></Ext> }}
            />
          }
        >
          <IndexLines
            years={ENROLLMENT.years}
            domain={[1_000_000, 1_110_000]}
            ticks={[1, 1.05, 1.1].map((m) => ({ value: m * 1e6, text: `${m.toFixed(2)}M` }))}
            yearTicks={[0, lastActual, lastYear]}
            ariaLabel="Line chart of statewide enrollment with the state forecast"
            series={[
              {
                label: 'Actual',
                color: BLUE,
                values: ENROLLMENT.fte.map((v, i) => (i <= lastActual ? v : null)),
                readout: fte,
                labels: [
                  { at: 0, text: fte[0], place: 'above' },
                  { at: lastActual, text: fte[lastActual], place: 'above' },
                ],
              },
              {
                label: 'November 2026 forecast',
                color: GREY,
                values: ENROLLMENT.fte.map((v, i) => (i >= lastActual ? v : null)),
                readout: fte,
                labels: [{ at: lastYear, text: fte[lastYear], place: 'below', anchor: 'end' }],
              },
            ]}
          />
        </Card>

        <Card
          title="Kindergarten fell much faster than births"
          text={
            <Trans
              t="Since {year}, kindergarten is down {kindergarten}. Births for those classes are down about {births}, so fewer births explain only part of it."
              values={{
                year: KINDERGARTEN.years[0],
                kindergarten: pct(HEADLINES.kindergartenDrop),
                births: pct(HEADLINES.birthsDrop),
              }}
            />
          }
          source={
            <>
              2019-20 = 100. Sources: <Ext href={BIRTHS_URL}><Trans t="Department of Health" /></Ext>,{' '}
              <Ext href={KINDERGARTEN.url}>OSPI</Ext>
            </>
          }
        >
          <IndexLines
            years={KINDERGARTEN.years}
            domain={[75, 106]}
            ticks={[80, 90, 100].map((value) => ({ value, text: String(value) }))}
            yearTicks={[0, 3, 6]}
            ariaLabel="Line chart comparing births with kindergarten enrollment"
            series={[
              {
                label: 'Births (estimated)',
                color: GREY,
                values: birthsIndex,
                readout: BIRTHS.map(fmtInt),
                labels: [{ at: end, text: birthsIndex[end].toFixed(0), place: 'above', anchor: 'end' }],
              },
              {
                label: 'Kindergarten',
                color: BLUE,
                values: kindergartenIndex,
                readout: KINDERGARTEN.students.map(fmtInt),
                labels: [{ at: end, text: kindergartenIndex[end].toFixed(0), place: 'below', anchor: 'end' }],
              },
            ]}
          />
        </Card>

        <Card
          title="State funding fell behind Seattle-area inflation"
          text={
            <Trans
              t="State funding buys {percent} less per student than in {year}. The consumer price index (CPI) rose {cpi} in the year to August 2026."
              values={{
                percent: pct(HEADLINES.buyingPowerLoss, 1),
                year: CPI.years[0],
                cpi: `${CPI_LATEST.percent}%`,
              }}
            />
          }
          source={
            <>
              2019-20 = 100. Sources: OSPI, <Ext href={CPI.url}>Revenue Forecast Council</Ext>,{' '}
              <Ext href={CPI_LATEST.url}>BLS</Ext>
            </>
          }
        >
          <IndexLines
            years={CPI.years}
            domain={[95, 136]}
            ticks={[100, 110, 120, 130].map((value) => ({ value, text: String(value) }))}
            yearTicks={[0, 3, 6]}
            right={64}
            ariaLabel="Line chart comparing state funding per student with the Seattle-area consumer price index"
            series={[
              {
                label: 'State funding per student',
                color: BLUE,
                values: fundingIndex,
                readout: STATE_PER_STUDENT.map(fmtMoneyFull),
                labels: [{ at: end, text: signed(fundingIndex[end] / 100 - 1), place: 'right' }],
              },
              {
                label: 'Seattle-area consumer price index (CPI)',
                color: RED,
                values: cpiIndex,
                readout: cpiIndex.map((v) => signed(v / 100 - 1)),
                labels: [{ at: end, text: signed(cpiIndex[end] / 100 - 1), place: 'right' }],
              },
            ]}
          />
        </Card>

        <Card
          title={
            <Trans
              t="Schools are ${amount} million short on the “Big 3”"
              values={{ amount: String(Math.round(net / 1e6)) }}
            />
          }
          text={
            <Trans
              t="In {year}, districts spent more on special education, operating costs and transportation than they received for them."
              values={{ year: BIG3_YEAR }}
            />
          }
          source={<Trans t="Source: {source}" values={{ source: 'OSPI' }} />}
        >
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-[3px] w-4 rounded" style={{ background: BLUE }} />
              <span>Funding received</span>
            </li>
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="h-[3px] w-4 rounded" style={{ background: RED }} />
              <span>Shortfall</span>
            </li>
          </ul>
          <ul className="flex flex-1 flex-col justify-evenly">
            {PROGRAMS.map(({ key, label }) => {
              const p = programs[key];
              return (
                <li key={key} className="py-1.5">
                  <div className="flex justify-between gap-3 text-[15px] leading-snug">
                    <span>{label}</span>
                    <strong className="whitespace-nowrap font-semibold">
                      <Trans t="{amount} short" values={{ amount: millions(p.gap) }} />
                    </strong>
                  </div>
                  <div aria-hidden="true" className="my-1 flex h-[18px] gap-0.5">
                    <span style={{ width: `${(p.allocated / largestCost) * 100}%`, background: BLUE }} />
                    <span
                      className="rounded-r"
                      style={{ width: `${(p.gap / largestCost) * 100}%`, background: RED }}
                    />
                  </div>
                  <p className="text-xs text-ink-muted">
                    <Trans
                      t="{received} received, {spent} spent"
                      values={{ received: billions(p.allocated), spent: billions(p.spent) }}
                    />
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <details className="mt-6 text-ink-secondary">
        <summary className="cursor-pointer py-2 text-ink">See the numbers and notes behind the charts</summary>
        <div className="mt-2 space-y-6 text-sm">
          <DataTable
            head={['School year', 'Enrollment (FTE)', 'Births (estimated)', 'Kindergarten']}
            rows={ENROLLMENT.years.map((year, i) => [
              i > lastActual ? <Trans key="y" t="{year} (forecast)" values={{ year }} /> : year,
              fte[i],
              BIRTHS[i] ? fmtInt(BIRTHS[i]) : '',
              KINDERGARTEN.students[i] ? fmtInt(KINDERGARTEN.students[i]) : '',
            ])}
          />
          <DataTable
            head={['School year', 'State funding per student', 'Buying power compared with 2019-20']}
            rows={CPI.years.map((year, i) => [
              year,
              fmtMoneyFull(STATE_PER_STUDENT[i]),
              i === 0 ? '0.0%' : signed(BUYING_POWER[i]),
            ])}
          />
          <DataTable
            head={[<Trans key="h" t="Big 3, {year}" values={{ year: BIG3_YEAR }} />, 'Funding received', 'Amount spent', 'Shortfall']}
            rows={PROGRAMS.map(({ key, label }) => {
              const p = programs[key];
              return [label, fmtMoneyFull(p.allocated), fmtMoneyFull(p.spent), fmtMoneyFull(p.gap)];
            })}
          />
          <p>
            Vertical axes do not start at zero, except for the Big 3 bars. Births are estimated for
            each kindergarten class: two thirds of the births five calendar years earlier and one
            third of the births six years earlier.
          </p>
          <p>
            State funding per student is state general-fund revenue divided by funding FTE. Inflation
            is the Seattle-area CPI-U averaged over each state fiscal year, July to June.
          </p>
          <p>
            <Trans
              t="The Big 3 shortfall is what each program cost minus the funding received for it, added up for all districts, on the definitions of the {dashboard}. Districts that received more than they spent lower the total."
              values={{ dashboard: <Ext href={BIG3_DASHBOARD_URL}><Trans t="AESD Big 3 dashboard" /></Ext> }}
            />
          </p>
          <p>
            Special education funding includes some federal money. Funding for operating costs comes
            from the August 2026 apportionment, the last month of the school year; the other figures
            are year-end actuals. Operating costs are materials, supplies and operating costs (MSOC),
            such as utilities, insurance and textbooks.
          </p>
        </div>
      </details>
    </TopicPage>
  );
}
