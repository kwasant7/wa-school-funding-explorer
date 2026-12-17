import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import { isSchoolDistrict } from '@/lib/entity';
import StatTile from '@/components/StatTile';
import Trans from '@/components/Trans';
import NonHighMsocNote from '@/components/NonHighMsocNote';
import { big3For } from '@/lib/big3';
import { DISTRICT_REFS, districtBySlug, districtPath } from '@/lib/district-slug';
import { districtProfile, districtMetaDescription } from '@/lib/district-profile';
import { LATEST } from '@/lib/years';
import {
  breadcrumbJsonLd,
  pageMetadata,
  webPageJsonLd,
} from '@/lib/site-metadata';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull, fmtSignedMoney, ordinal, pct } from '@/lib/format';
import { aleContractsMaterial } from '@/lib/diagnosis';
import { COST_GAPS_FORMULA, safetyNetSentence } from '@/lib/cost-gaps';
import { OVERSIGHT_CHECKED_ON, oversightFor } from '@/data/oversight';
import levyJson from '@/data/levy.json';
import { LEVY_ELECTIONS_THROUGH } from '@/lib/levy-coverage';
import {
  RESERVE_BENCHMARK_PCT,
  RESERVE_THIN_PCT,
  RESERVE_MARGINAL_NEGATIVE_PCT,
  balanceGapIsMaterial,
  reserveDays,
} from '@/lib/reserves';

const LEVY_CALENDAR_YEAR = levyJson.calendarYear;
const LEA_SCHOOL_YEAR = levyJson.actualLeaSchoolYear;

/*
  315 static pages, one per district, emitted at build time by `output:
  'export'`. Everything below renders on the server, so the numbers land in the
  HTML a crawler receives on first byte - the interactive explorer at
  /districts/ needs a click and a JavaScript run before it shows any of this.

  Nothing here recomputes a funding figure. Each value is read from the same
  modules the explorer uses, so a correction to the pipeline moves both.
*/

export function generateStaticParams() {
  return DISTRICT_REFS.map((d) => ({ slug: d.slug }));
}

type Params = { params: { slug: string } };

export function generateMetadata({ params }: Params): Metadata {
  const ref = districtBySlug(params.slug);
  const profile = ref ? districtProfile(ref.code) : null;
  if (!ref || !profile) return { title: 'District not found' };

  return pageMetadata({
    title: `${ref.name} Funding: Revenue, Gaps & Trends | K12Funding.org`,
    titleIsComplete: true,
    description: districtMetaDescription(profile),
    path: districtPath(ref),
  });
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="pt-10">
      <h2 className="text-xl md:text-2xl font-bold tracking-tight">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function DistrictPage({ params }: Params) {
  const ref = districtBySlug(params.slug);
  const profile = ref ? districtProfile(ref.code) : null;
  // A slug outside generateStaticParams cannot be reached in an export build,
  // but notFound() keeps the type narrowing honest and gives the dev server the
  // same 404 the static host serves.
  if (!ref || !profile) notFound();

  const p = profile;
  const path = districtPath(ref);
  const rev = p.revenue;
  const oversight = oversightFor(p.code);
  const hasTrend = p.trend.filter((t) => t.total != null).length > 1;
  // Voters can approve more than the law lets a district collect (OSPI's
  // LevyCalc row O, "rollback"). Which of the two limits binds decides how the
  // blocked amount is explained.
  const levyCapped = p.levy != null && p.levy.payableLevy < p.levy.levy;
  const rateCapBinds =
    p.levy != null &&
    p.levy.maxLevy ===
      Math.round((p.levy.av * levyJson.assumptions.maxLevyRate) / 1000);

  const revenueRows = [
    ['State', rev.state, 'The prototypical-school formula allocation, plus other state programs.'],
    [
      'Local',
      rev.local,
      // Charter and tribal compact schools cannot levy a property tax.
      isSchoolDistrict(p.metrics.record)
        ? 'Local property taxes, mostly voter-approved enrichment levies.'
        : 'Local property taxes - this school cannot levy one, so this is zero or close to it.',
    ],
    ['Federal', rev.federal, 'Title I, IDEA, child nutrition and other federal programs.'],
    ['Other', rev.other, 'Fees, donations, interest, grants, payments from other districts and agencies, and transfers in.'],
  ] as const;

  return (
    <div className="max-w-site mx-auto px-4 md:px-6 pb-16">
      <JsonLd
        data={[
          webPageJsonLd({
            title: `${p.name} school funding`,
            description: districtMetaDescription(p),
            path,
          }),
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'District Explorer', path: '/districts/' },
            { name: p.name, path },
          ]),
        ]}
      />

      <nav aria-label="Breadcrumb" className="pt-6 text-sm text-ink-secondary">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link href="/" className="text-accent hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/districts" className="text-accent hover:underline">
              District Explorer
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">
            {p.name}
          </li>
        </ol>
      </nav>

      <header className="pt-4">
        <p className="text-sm font-semibold text-accent uppercase tracking-wide">
          <Trans t="{county} County · {esd}" values={{ county: p.county, esd: p.esd }} />
        </p>
        <h1 className="mt-2 text-3xl md:text-4xl font-bold tracking-tight">
          <Trans t="{name} funding" values={{ name: p.name }} />
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          <Trans
            t="In {year}, {name} reported {revenue} in general-fund revenue for {students} funded students ({headcount} enrolled in the October headcount), or {perStudent} per student. The statewide median is {median}."
            values={{
              year: p.schoolYear,
              name: p.name,
              revenue: <strong className="text-ink">{fmtMoneyFull(rev.total)}</strong>,
              students: <strong className="text-ink">{fmtInt(Math.round(p.fundingFte))}</strong>,
              headcount: fmtInt(p.headcount),
              perStudent: <strong className="text-ink">{fmtMoneyFull(p.perPupil)}</strong>,
              median: fmtMoneyFull(p.statewideMedianPerPupil),
            }}
          />
        </p>
      </header>

      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile
          label="Funded students"
          value={fmtInt(Math.round(p.fundingFte))}
          note={`${fmtInt(p.headcount)} enrolled in October`}
        />
        <StatTile
          label="Total revenue"
          value={fmtMoney(rev.total)}
          note={`General fund, ${p.schoolYear}`}
        />
        <StatTile
          label="Per student"
          value={fmtMoneyFull(p.perPupil)}
          note={`${ordinal(Math.round(p.perPupilPercentile))} percentile statewide`}
        />
        <StatTile
          label="Reserves"
          value={p.reserveRatio != null ? `${p.reserveRatio}%` : 'Not reported'}
          note={
            p.reserveRatio == null ? (
              'No fund-balance figure published'
            ) : p.balanceYear === p.schoolYear ? (
              'Fund balance as a share of annual spending'
            ) : (
              // The newest year's ending balances are not out yet.
              <>
                Fund balance as a share of annual spending
                <span>
                  {' · '}
                  <Trans t="end of {year}" values={{ year: p.balanceYear }} />
                </span>
              </>
            )
          }
        />
      </div>

      <Section id="where-the-money-comes-from" title="Where the money comes from">
        <p className="text-ink-secondary">
          Washington districts run on three main streams. The state formula pays
          for basic education; local levies fund enrichment on top of it; federal
          money is mostly targeted at specific student groups.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              <Trans
                t="{name} general-fund revenue by source, {year}"
                values={{ name: p.name, year: p.schoolYear }}
              />
            </caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="py-2 pr-4 font-semibold">Source</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">Amount</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">Share</th>
                <th scope="col" className="py-2 font-semibold">What it covers</th>
              </tr>
            </thead>
            <tbody>
              {revenueRows.map(([label, amount, note]) => (
                <tr key={label} className="border-b border-line/60 align-top">
                  <th scope="row" className="py-2 pr-4 font-medium text-left">{label}</th>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {fmtMoneyFull(amount)}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {pct(amount, rev.total)}
                  </td>
                  <td className="py-2 text-ink-secondary">{note}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <th scope="row" className="py-2 pr-4 text-left">Total</th>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {fmtMoneyFull(rev.total)}
                </td>
                <td className="py-2 pr-4 text-right tabular-nums">100%</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-ink-muted">
          <Trans
            t="Source: OSPI F-196 general-fund revenue actuals, {year}. See {sources} for the revenue codes behind each row."
            values={{
              year: p.schoolYear,
              sources: (
                <Link href="/sources" className="text-accent hover:underline">
                  <Trans t="Sources & Methodology" />
                </Link>
              ),
            }}
          />
          {rev.state + rev.local + rev.federal + rev.other !== rev.total && (
            <>
              {' '}
              Each row is rounded to the dollar on its own, so the four can add
              up to a dollar or two away from the total.
            </>
          )}
        </p>
      </Section>

      {p.gaps.length > 0 && (
        <Section
          id="formula-vs-actual"
          title="The “Big 3”: what these programs cost vs. what funds them"
        >
          <p className="text-ink-secondary">
            {p.gaps[0].aesd ? (
              <>
                Special education, student transportation, and materials,
                supplies &amp; operating costs (MSOC) are the three programs the
                Legislature calls the &ldquo;Big 3.&rdquo; Each line below is a
                program&apos;s full cost against every revenue line that funds
                it. Where cost runs above funding, the difference comes out of
                local levy and other general-fund money.
              </>
            ) : (
              <>
                For three programs the site compares what the district spent with
                what funded it. Where cost runs above funding, the difference
                comes out of local levy and other general-fund money. AESD
                publishes no Big 3 figures for this school, so these are the
                site&apos;s own state-program figures.
              </>
            )}
          </p>
          {/*
            The table's caption is for screen readers only, and the sentence
            under it that names the year appears only where there is a
            shortfall - so the year is also said here, in sight, for a section
            that can trail the rest of the page by a year.
          */}
          <p className="mt-2 text-sm text-ink-muted">
            <Trans t="Figures in this section are for {year}." values={{ year: p.analysisYear }} />
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                <Trans
                  t="{name} Big 3 program cost compared with the funding it receives, {year}"
                  values={{ name: p.name, year: p.analysisYear }}
                />
              </caption>
              <thead>
                <tr className="border-b border-line text-left">
                  <th scope="col" className="py-2 pr-4 font-semibold">Program</th>
                  <th scope="col" className="py-2 pr-4 font-semibold text-right">Funding it receives</th>
                  <th scope="col" className="py-2 pr-4 font-semibold text-right">What it costs</th>
                  <th scope="col" className="py-2 pr-4 font-semibold text-right">Difference</th>
                  <th scope="col" className="py-2 font-semibold text-right">Per student</th>
                </tr>
              </thead>
              <tbody>
                {p.gaps.map((g) => (
                  <tr key={g.key} className="border-b border-line/60">
                    <th scope="row" className="py-2 pr-4 font-medium text-left">
                      {g.label}
                    </th>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {fmtMoneyFull(g.funding)}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {fmtMoneyFull(g.cost)}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {fmtSignedMoney(g.gap)}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {fmtSignedMoney(Math.round(g.gapPerPupil))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.coveredLocally > 0 && (
            <p className="mt-3">
              <Trans
                t="Where funding fell short, {name} covered about {amount} from its own general money beyond what the programs' dedicated funding paid for in {year}."
                values={{
                  name: p.name,
                  amount: <strong>{fmtMoney(p.coveredLocally)}</strong>,
                  year: p.analysisYear,
                }}
              />
              {p.msocAhead > 0 && (
                <>
                  {' '}
                  <Trans
                    t="MSOC funding, which is not restricted to its own use, exceeded its cost by {amount}."
                    values={{ amount: <strong>{fmtMoney(p.msocAhead)}</strong> }}
                  />{' '}
                  {p.coveredLocally > p.msocAhead ? (
                    <Trans
                      t="After subtracting that, the remaining shortfall is {amount}."
                      values={{ amount: <strong>{fmtMoney(p.coveredLocally - p.msocAhead)}</strong> }}
                    />
                  ) : (
                    <>That is more than the shortfall.</>
                  )}
                </>
              )}
            </p>
          )}
          {aleContractsMaterial(p.metrics) && (
            <p className="mt-3 text-sm text-ink-muted">
              <Trans
                t="The MSOC cost above includes {amount} that {name}'s alternative learning (online) program paid outside providers to teach its students - teaching more than a true operating cost, which AESD's definition folds in here. The brief sets it apart when it weighs this program."
                values={{
                  amount: (
                    <strong className="text-ink-secondary">
                      {fmtMoney(p.metrics.spend?.msocBig3AleContracts ?? 0)}
                    </strong>
                  ),
                  name: p.name,
                }}
              />
            </p>
          )}
          {p.gaps.some((g) => g.key === 'sped' && g.gap > 0) && (
            <p className="mt-3 text-sm text-ink-muted">
              <Trans
                t="The special education figures are {year}, before E2SSB 5263 took effect September 1, 2025, raising the special-education multiplier and removing the enrollment cap. These actuals predate that change and do not measure the gap under the current formula."
                values={{ year: p.analysisYear }}
              />
            </p>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            <Trans
              t={
                p.gaps[0].aesd
                  ? "These figures follow {dashboard}, computed from OSPI F-196 actuals and apportionment - the same definition OSPI and the Legislature use. “Funding” counts every revenue line for a program: state, federal special education (IDEA) and Medicaid money, and payments from other districts. Per-student amounts divide by AESD's K-12 plus alternative-learning student count. Read more on {sped}, {msoc} and {transportation}."
                  : "AESD publishes no Big 3 line for this school, so these are the site's own state-program figures - cost and the state allocation plus other program revenue. Read more on {sped}, {msoc} and {transportation}."
              }
              values={{
                dashboard: (
                  <a
                    href="https://app.powerbi.com/view?r=eyJrIjoiMzNiMGJlMjUtMTcwNC00YWMwLTg0ODktYTU5Zjg3NGJmOWJmIiwidCI6ImE5ZWIyNzExLTg0M2YtNDhjMC04M2NkLWM0M2FjNjAwOTgzMSJ9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:underline"
                  >
                    <Trans t="AESD's Big 3 dashboard ↗" />
                  </a>
                ),
                sped: (
                  <Link href="/special-education-funding" className="text-accent hover:underline">
                    <Trans t="special education funding" />
                  </Link>
                ),
                msoc: (
                  <Link href="/msoc-funding" className="text-accent hover:underline">
                    MSOC
                  </Link>
                ),
                transportation: (
                  <Link href="/school-transportation-funding" className="text-accent hover:underline">
                    <Trans t="student transportation" />
                  </Link>
                ),
              }}
            />
          </p>
          {big3For(p.code)?.msocCostDiffers && (
            <p className="mt-3 text-sm text-ink-muted">
              <NonHighMsocNote name={p.name} />
            </p>
          )}
        </Section>
      )}

      {p.beyondBig3 && (
        <Section
          id="beyond-big-3"
          title="Beyond the Big 3: utilities, insurance and substitutes"
        >
          <p className="text-ink-secondary">
            <Trans
              t={
                p.gaps.length > 0
                  ? 'Two more costs the formula funds at a fixed rate, against what {name} spent in {year}. Utilities and insurance are already inside the MSOC line above, so that row is a closer look at MSOC, not an addition to it. Substitute pay is funded at {days} days per funded teacher, at {rate} a day.'
                  : 'Two more costs the formula funds at a fixed rate, against what {name} spent in {year}. Utilities and insurance are already inside MSOC, so that row is a closer look at MSOC, not an addition to it. Substitute pay is funded at {days} days per funded teacher, at {rate} a day.'
              }
              values={{
                name: p.name,
                year: p.beyondBig3.schoolYear,
                days: COST_GAPS_FORMULA.substituteDays,
                rate: fmtMoneyCents(COST_GAPS_FORMULA.substituteRatePerDay),
              }}
            />
          </p>
          {p.beyondBig3.rows.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">
                  <Trans
                    t="{name} utilities, insurance and substitute pay compared with the formula's allowance, {year}"
                    values={{ name: p.name, year: p.beyondBig3.schoolYear }}
                  />
                </caption>
                <thead>
                  <tr className="border-b border-line text-left">
                    <th scope="col" className="py-2 pr-4 font-semibold">Cost</th>
                    <th scope="col" className="py-2 pr-4 font-semibold text-right">Formula allowance</th>
                    <th scope="col" className="py-2 pr-4 font-semibold text-right">What it cost</th>
                    <th scope="col" className="py-2 pr-4 font-semibold text-right">Difference</th>
                    <th scope="col" className="py-2 font-semibold text-right">Per student</th>
                  </tr>
                </thead>
                <tbody>
                  {p.beyondBig3.rows.map((g) => (
                    <tr key={g.key} className="border-b border-line/60">
                      <th scope="row" className="py-2 pr-4 font-medium text-left">
                        {g.label}
                      </th>
                      <td className="py-2 pr-4 text-right tabular-nums">
                        {fmtMoneyFull(g.funding)}
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">
                        {fmtMoneyFull(g.cost)}
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">
                        {fmtSignedMoney(g.gap)}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {fmtSignedMoney(Math.round(g.gapPerPupil))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3">
            {safetyNetSentence(p.name, p.beyondBig3.schoolYear, p.beyondBig3.safetyNet)}
          </p>
          <p className="mt-3 text-sm text-ink-muted">
            <Trans
              t="These follow AESD's dashboard, computed from OSPI's F-196 and apportionment files. Utilities and insurance are F-196 activities 65 and 68 in districtwide support, against the utilities part of the MSOC rate ({rate} per general-education student). Temporary staff pay is the temporary salaries of teachers and other school staff, which can include staff who are not substitutes. Per-student amounts use the same student count as the Big 3 table. Read more on {substitutes} and {msoc}."
              values={{
                rate: fmtMoneyCents(COST_GAPS_FORMULA.utilitiesPerStudent),
                substitutes: (
                  <Link href="/substitute-teacher-funding" className="text-accent hover:underline">
                    <Trans t="substitute teacher funding" />
                  </Link>
                ),
                msoc: (
                  <Link href="/msoc-funding" className="text-accent hover:underline">
                    MSOC
                  </Link>
                ),
              }}
            />
          </p>
        </Section>
      )}

      {hasTrend && (
        <Section id="trends" title={`Funding trends since ${p.firstYearWithData}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                <Trans t="{name} revenue and enrollment by school year" values={{ name: p.name }} />
              </caption>
              <thead>
                <tr className="border-b border-line text-left">
                  <th scope="col" className="py-2 pr-4 font-semibold">School year</th>
                  <th scope="col" className="py-2 pr-4 font-semibold text-right">Total revenue</th>
                  <th scope="col" className="py-2 pr-4 font-semibold text-right">Per student</th>
                  <th scope="col" className="py-2 font-semibold text-right">Funded students</th>
                </tr>
              </thead>
              <tbody>
                {p.trend.map((t) => (
                  <tr key={t.year} className="border-b border-line/60">
                    <th scope="row" className="py-2 pr-4 font-medium text-left">
                      {t.year}
                    </th>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {t.total != null ? fmtMoneyFull(t.total) : '—'}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {t.perPupil != null ? fmtMoneyFull(t.perPupil) : '—'}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {t.enrollment != null ? fmtInt(Math.round(t.enrollment)) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {p.enrollmentChange != null && (
            <p className="mt-3 text-ink-secondary">
              <Trans
                t={
                  p.enrollmentChange >= 0
                    ? "Funded enrollment has grown by {change} since 2019-20. Because most state funding follows enrollment, that change moves the district's allocation directly."
                    : "Funded enrollment has fallen by {change} since 2019-20. Because most state funding follows enrollment, that change moves the district's allocation directly."
                }
                values={{
                  change: (
                    <strong className="text-ink">
                      {Math.abs(p.enrollmentChange).toFixed(1)}%
                    </strong>
                  ),
                }}
              />
            </p>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            <Trans
              t="Dollars are nominal - not adjusted for inflation. Explore these trends as charts in the {explorer}."
              values={{
                explorer: (
                  <Link href={`/districts?d=${p.code}`} className="text-accent hover:underline">
                    <Trans t="interactive District Explorer" />
                  </Link>
                ),
              }}
            />
          </p>
        </Section>
      )}

      <Section id="students" title="Students this district serves">
        <p className="text-ink-secondary">
          Several state programs are funded on these counts, so a district&apos;s
          mix of students shapes its allocation as much as its total enrollment
          does. Shares are of the October headcount.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              <Trans
                t="{name} student demographics compared with the statewide share"
                values={{ name: p.name }}
              />
            </caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="py-2 pr-4 font-semibold">Student group</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">Students</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">District share</th>
                <th scope="col" className="py-2 font-semibold text-right">Statewide share</th>
              </tr>
            </thead>
            <tbody>
              {p.demographics.map((d) => (
                <tr key={d.label} className="border-b border-line/60">
                  <th scope="row" className="py-2 pr-4 font-medium text-left">
                    {d.label}
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {d.reported ? d.countText : 'Not reported'}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {d.reported ? d.rateText : '-'}
                  </td>
                  <td className="py-2 text-right tabular-nums text-ink-secondary">
                    {d.statewideRate.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {p.levy && (
        <Section id="levy" title="Local levy and Local Effort Assistance">
          <p className="text-ink-secondary">
            State law limits an enrichment levy to the lesser of $2.50 per
            $1,000 of assessed value and a set amount per student, and
            property-poor districts receive Local Effort Assistance to close part
            of the gap between what their property base raises and the statewide
            goal.
          </p>
          {/*
            Levies and LEA are calendar-year money, while everything else on
            this page is a September-August school year - and the two figures
            here are not even the same year as each other. A district business
            office reading "levy rate" with no year attached cannot tell which
            levy it is, so each figure carries its own.
          */}
          <p className="mt-2 text-sm text-ink-muted">
            Levies and Local Effort Assistance are paid by calendar year, not by
            school year, so each figure below is labeled with its year.
          </p>
          <dl className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="card p-4">
              <dt className="stat-label">
                <Trans t="Voter-approved levy, {year}" values={{ year: LEVY_CALENDAR_YEAR }} />
              </dt>
              <dd className="text-xl font-semibold">{fmtMoneyFull(p.levy.levy)}</dd>
              <dd className="mt-1 text-xs text-ink-muted">
                {p.levy.levy === 0 && p.levy.lastLevy
                  ? `No levy approved for ${LEVY_CALENDAR_YEAR}. The last one, for ${p.levy.lastLevyYear}, was ${fmtMoneyFull(p.levy.lastLevy)}.`
                  : `Calendar year ${LEVY_CALENDAR_YEAR} amount, as approved by voters`}
              </dd>
            </div>
            <div className="card p-4">
              <dt className="stat-label">
                <Trans t="Levy rate, {year}" values={{ year: LEVY_CALENDAR_YEAR }} />
              </dt>
              <dd className="text-xl font-semibold">
                ${p.levy.payableLevyRate.toFixed(2)}
                <span className="text-sm font-normal text-ink-muted">
                  {' '}per $1,000 of value
                </span>
              </dd>
              <dd className="mt-1 text-xs text-ink-muted">
                {/*
                  Voters approve a dollar amount, not a rate, so this never
                  says "voters approved $X per $1,000": levy / current
                  assessed value is our arithmetic, not the ballot's
                  estimated rate (Spokane's ballot said $2.50; that division
                  gave $2.78).
                */}
                {levyCapped ? (
                  rateCapBinds ? (
                    <>
                      The $2.50 rate limit. OSPI estimate, from current property
                      values.
                    </>
                  ) : (
                    <Trans
                      t="Set by the state's per-student limit ({limit}), not the $2.50 rate limit. OSPI estimate, from current property values."
                      values={{ limit: fmtMoneyFull(p.levy.payableLevy) }}
                    />
                  )
                ) : p.levy.levy === 0 ? (
                  <>No enrichment levy approved for this year</>
                ) : p.levy.maxLevy > 0 && p.levy.levy >= 0.95 * p.levy.maxLevy ? (
                  <Trans
                    t="{share}% of the most state law allows ({max})"
                    values={{
                      // Rounded, but never "100%" for a levy still under the limit.
                      share: Math.min(
                        p.levy.levy < p.levy.maxLevy ? 99 : 100,
                        Math.round((100 * p.levy.levy) / p.levy.maxLevy)
                      ),
                      max: fmtMoneyFull(p.levy.maxLevy),
                    }}
                  />
                ) : (
                  <>OSPI estimate, from current property values</>
                )}
              </dd>
            </div>
            <div className="card p-4">
              <dt className="stat-label">
                <Trans t="Local Effort Assistance received, {year}" values={{ year: LEA_SCHOOL_YEAR }} />
              </dt>
              <dd className="text-xl font-semibold">
                {fmtMoneyFull(p.levy.actualLea)}
              </dd>
              <dd className="mt-1 text-xs text-ink-muted">
                <Trans
                  t="School year {year} (September to August), from the district's financial report"
                  values={{ year: LEA_SCHOOL_YEAR }}
                />
              </dd>
            </div>
          </dl>
          {levyCapped && (
            <p className="mt-4">
              <Trans
                t={
                  rateCapBinds
                    ? "On OSPI's current projection, state law blocks about {amount} of the levy voters approved here for {year}: that much is above the limit of $2.50 per $1,000 of assessed value, so the district cannot collect it without a change to state law rather than a new election."
                    : "On OSPI's current projection, state law blocks about {amount} of the levy voters approved here for {year}: that much is above the statutory per-student limit, so the district cannot collect it without a change to state law rather than a new election."
                }
                values={{
                  amount: <strong>{fmtMoney(p.levy.levy - p.levy.payableLevy)}</strong>,
                  year: LEVY_CALENDAR_YEAR,
                }}
              />
            </p>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            <Trans
              t={
                p.levy.eligible
                  ? "Levy amounts are OSPI's and include elections through {date}; a levy passed since then is not shown yet. This district qualifies for Local Effort Assistance. The full formula is walked through step by step on {lea}, with more context on {levies}."
                  : "Levy amounts are OSPI's and include elections through {date}; a levy passed since then is not shown yet. This district does not qualify for Local Effort Assistance - its property base raises more than the statewide goal at the standard rate. The full formula is walked through step by step on {lea}, with more context on {levies}."
              }
              values={{
                date: LEVY_ELECTIONS_THROUGH,
                lea: (
                  <Link href="/lea" className="text-accent hover:underline">
                    <Trans t="how Local Effort Assistance works" />
                  </Link>
                ),
                levies: (
                  <Link href="/school-levies-and-lea" className="text-accent hover:underline">
                    <Trans t="school levies and LEA" />
                  </Link>
                ),
              }}
            />
          </p>
        </Section>
      )}

      <Section id="budget" title="Spending, surplus and reserves">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatTile label="Total revenue" value={fmtMoneyFull(rev.total)} />
          <StatTile label="Total spending" value={fmtMoneyFull(p.expenditures)} />
          <StatTile
            label={p.surplus >= 0 ? 'Surplus' : 'Deficit'}
            value={fmtSignedMoney(p.surplus)}
            note={`Revenue minus spending, ${p.schoolYear}`}
          />
          <StatTile
            label="Ending fund balance"
            value={p.fundBalance != null ? fmtMoneyFull(p.fundBalance) : 'Not reported'}
            note={
              // Each case a whole template, so the language switcher can
              // match it as one pattern.
              p.reserveRatio == null
                ? undefined
                : p.balanceYear === p.schoolYear
                  ? p.reserveRatio < 0
                    ? `${p.reserveRatio}% of spending`
                    : `${p.reserveRatio}% of spending, about ${reserveDays(p.reserveRatio)} days`
                  : p.reserveRatio < 0
                    ? `End of ${p.balanceYear} · ${p.reserveRatio}% of spending`
                    : `End of ${p.balanceYear} · ${p.reserveRatio}% of spending, about ${reserveDays(p.reserveRatio)} days`
            }
          />
        </div>
        {p.fundBalance != null && p.balanceYear !== p.schoolYear && (
          <p className="mt-4 text-ink-secondary">
            <Trans
              t="Year-end fund balances for {year} are not published yet. The most recent on record are from the end of {balanceYear}."
              values={{ year: p.schoolYear, balanceYear: p.balanceYear }}
            />
          </p>
        )}
        {(() => {
          // Sets a year's balance movement against the same year's result, so
          // it is printed only when the tiles above show that year.
          if (p.balanceYear !== p.schoolYear) return null;
          const change = p.fundBalanceChange;
          if (!balanceGapIsMaterial(p.surplus, change, p.expenditures) || change == null) return null;
          return (
            <p className="mt-4 text-ink-secondary">
              <Trans
                t={
                  change < 0
                    ? "The fund balance itself fell {change} in {year}. The {difference} difference from revenue minus spending comes from general-fund money moved to other district funds, such as capital projects, which the spending total leaves out, or from adjustments to earlier years' books."
                    : "The fund balance itself rose {change} in {year}. The {difference} difference from revenue minus spending comes from general-fund money moved to other district funds, such as capital projects, which the spending total leaves out, or from adjustments to earlier years' books."
                }
                values={{
                  change: fmtMoneyFull(Math.abs(change)),
                  year: p.schoolYear,
                  difference: fmtMoneyFull(Math.abs(change - p.surplus)),
                }}
              />
            </p>
          );
        })()}
        {p.reserveRatio != null && (
          <>
            <p className="mt-4 text-ink-secondary">
              {p.reserveRatio < 0 ? (
                p.reserveRatio > RESERVE_MARGINAL_NEGATIVE_PCT ? (
                  <Trans
                    t={
                      p.balanceYearSurplus < 0
                        ? "The district's general-fund balance ended {year} just below zero ({ratio}% of spending): its savings were used up, leaving a small shortfall to carry into the next year, after a {deficit} deficit for the year."
                        : "The district's general-fund balance ended {year} just below zero ({ratio}% of spending): its savings were used up, leaving a small shortfall to carry into the next year."
                    }
                    values={{
                      year: p.balanceYear,
                      ratio: p.reserveRatio,
                      deficit: fmtMoney(Math.abs(p.balanceYearSurplus)),
                    }}
                  />
                ) : (
                  <>
                    A negative fund balance means the district has spent all of
                    its savings and is carrying a shortfall into the next year.
                  </>
                )
              ) : p.reserveRatio >= RESERVE_BENCHMARK_PCT ? (
                <Trans
                  t="A fund balance of {ratio}% of spending would run the district for about {days} days. That meets the State Auditor's benchmark of at least 60 days (about 16% of a year's spending)."
                  values={{ ratio: p.reserveRatio, days: reserveDays(p.reserveRatio) }}
                />
              ) : p.reserveRatio >= RESERVE_THIN_PCT ? (
                <Trans
                  t="A fund balance of {ratio}% of spending would run the district for about {days} days. That is short of the State Auditor's benchmark of at least 60 days (about 16% of a year's spending), and the Auditor rates a general fund below it as concerning."
                  values={{ ratio: p.reserveRatio, days: reserveDays(p.reserveRatio) }}
                />
              ) : (
                <Trans
                  t="A fund balance of {ratio}% of spending would run the district for about {days} days - less than one month, and well short of the State Auditor's benchmark of at least 60 days (about 16% of a year's spending)."
                  values={{ ratio: p.reserveRatio, days: reserveDays(p.reserveRatio) }}
                />
              )}
            </p>
            <p className="mt-2 text-sm text-ink-muted">
              The ending fund balance comes from the balance sheet in the
              district&apos;s F-196 report to OSPI.{' '}
              The 60-day benchmark comes from the State Auditor&apos;s Financial
              Intelligence Tool, which adopts the Government Finance Officers
              Association&apos;s two-month guideline. It is not a legal
              requirement, and each school board sets its own minimum fund
              balance in policy.
            </p>
          </>
        )}
        {oversight && (
          <p className="mt-3 rounded-lg border border-line bg-surface p-4 text-sm">
            <Trans
              t={
                oversight.level === 'enhanced'
                  ? oversight.since
                    ? 'OSPI lists {name} under enhanced financial oversight; its most recent update was in {since}. {detail} Checked {checked}.'
                    : 'OSPI lists {name} under enhanced financial oversight. {detail} Checked {checked}.'
                  : oversight.since
                    ? 'OSPI lists {name} under binding conditions; its most recent update was in {since}. {detail} Checked {checked}.'
                    : 'OSPI lists {name} under binding conditions. {detail} Checked {checked}.'
              }
              values={{
                name: p.name,
                since: oversight.since,
                detail: oversight.detail,
                checked: OVERSIGHT_CHECKED_ON,
              }}
            />
          </p>
        )}
      </Section>

      <Section id="learn-more" title="Keep reading">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Link
            href={`/districts?d=${p.code}`}
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">
              <Trans t="Charts for {name}" values={{ name: p.name }} />
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              Revenue trends, fund balance and need-vs-funding, interactively.
            </p>
          </Link>
          <Link
            href="/washington-school-funding"
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">How Washington funds schools</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Where the $21 billion comes from and where it goes.
            </p>
          </Link>
          <Link
            href="/prototypical-school-funding-model"
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">The prototypical school model</p>
            <p className="mt-1 text-sm text-ink-secondary">
              The formula that turns enrollment into a state allocation.
            </p>
          </Link>
          <Link
            href="/simulator"
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">Policy Simulator</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Change a funding lever and see what it would cost statewide.
            </p>
          </Link>
          <Link
            href={`/take-action?d=${p.code}`}
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">Take action</p>
            <p className="mt-1 text-sm text-ink-secondary">
              The legislators for this district and the bills in play.
            </p>
          </Link>
          <Link
            href="/sources"
            className="card p-4 hover:border-accent transition-colors"
          >
            <p className="font-semibold">Sources &amp; methodology</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Every dataset and statute behind these numbers.
            </p>
          </Link>
        </div>
        <p className="mt-6 text-sm text-ink-muted">
          <Trans
            t={
              // A closed school, or a district with no published headcount in
              // the newest year, stops a year earlier than the rest.
              p.schoolYear === LATEST
                ? 'Unless a section names another source or year, figures are OSPI actuals for {year}, the most recent school year with published F-196 revenue. Browse {all}.'
                : 'Unless a section names another source or year, figures are OSPI actuals for {year}, the latest school year this site has for it. Browse {all}.'
            }
            values={{
              year: p.schoolYear,
              all: (
                <Link href="/districts" className="text-accent hover:underline">
                  <Trans
                    t="all {count} Washington districts and charters"
                    values={{ count: DISTRICT_REFS.length }}
                  />
                </Link>
              ),
            }}
          />
        </p>
      </Section>
    </div>
  );
}
