import type { Metadata } from 'next';
import Link from 'next/link';
import {
  GapSummary,
  GapTable,
  TopicPage,
  TopicSection,
} from '@/components/topic/TopicPage';
import { pageMetadata } from '@/lib/site-metadata';
import { programGap, rankedByGap, STATEWIDE } from '@/lib/topic-stats';
import { fmtInt, fmtMoney, fmtMoneyFull } from '@/lib/format';
import { ANALYSIS_YEAR } from '@/lib/years';
import districtsJson from '@/data/districts.json';
import {
  COST_GAPS_SAFETY_NET_URL,
  COST_GAPS_YEAR,
  SAFETY_NET_YEAR,
  rankedBySafetyNet,
  safetyNetTotals,
} from '@/lib/cost-gaps';

const TITLE = 'Special Education Funding in Washington | K12Funding.org';
const H1 = 'Special education funding in Washington';
const DESCRIPTION =
  'How Washington funds special education as a multiplier on basic education, what districts actually spend, and the gap they cover from local and federal money.';

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  titleIsComplete: true,
  description: DESCRIPTION,
  path: '/special-education-funding/',
});

export default function SpecialEducationFundingPage() {
  const gap = programGap('sped');
  const topSmall = rankedByGap('sped', { limit: 8 });
  const topLarge = rankedByGap('sped', { limit: 8, minFte: 10000 });
  const spedStudents = districtsJson.districts.reduce(
    (n, d) => n + d.demo.sped,
    0
  );
  const safetyNet = safetyNetTotals();
  const topSafetyNet = rankedBySafetyNet({ limit: 8 });

  return (
    <TopicPage
      title={TITLE}
      h1={H1}
      description={DESCRIPTION}
      path="/special-education-funding/"
      lede={
        <>
          Washington funds special education as a multiplier on top of basic
          education, under RCW 28A.150.390. In {ANALYSIS_YEAR} every source that pays
          for it - the state, federal IDEA grants, Medicaid, and payments from
          other districts - brought{' '}
          <strong className="text-ink">{fmtMoney(gap.allocated)}</strong>, while
          the programs cost{' '}
          <strong className="text-ink">{fmtMoney(gap.spent)}</strong>, leaving{' '}
          <strong className="text-ink">{fmtMoney(gap.gap)}</strong> for districts
          to cover from local and other money.
        </>
      }
      related={[
        {
          href: '/washington-school-funding',
          title: 'How Washington funds K-12 schools',
          blurb: 'Where special education sits in the whole allocation.',
        },
        {
          href: '/prototypical-school-funding-model',
          title: 'The prototypical school model',
          blurb: 'The basic education allocation the multiplier applies to.',
        },
        {
          href: '/simulator',
          title: 'Policy Simulator',
          blurb: 'Move the special education multiplier and see the cost.',
        },
        {
          href: '/districts',
          title: 'District Explorer',
          blurb: 'Your district’s own allocation-versus-spending figures.',
        },
        {
          href: '/msoc-funding',
          title: 'MSOC funding',
          blurb: 'The other program with a published statewide gap.',
        },
        {
          href: '/sources',
          title: 'Sources & methodology',
          blurb: 'Exactly which F-196 programs are counted on each side.',
        },
      ]}
    >
      <TopicSection id="how-it-works" title="How the funding works">
        <p>
          Special education is not funded by a separate per-student amount. The
          state calculates a district&apos;s basic education allocation first,
          then applies an excess-cost multiplier for students eligible for
          special education services - the allocation sits{' '}
          <em>on top of</em> basic education rather than replacing it.
        </p>
        <p>
          In 2025, E2SSB 5263 raised the multiplier and removed the enrollment
          cap that had previously limited how many students a district could
          claim it for. Whether the current rate covers actual costs remains
          actively debated in the Legislature.
        </p>
        <p>
          Washington districts served{' '}
          <strong className="text-ink">{fmtInt(spedStudents)}</strong> students
          with disabilities in {ANALYSIS_YEAR}, about{' '}
          {((100 * spedStudents) / STATEWIDE.enrollment).toFixed(1)}% of total
          enrollment.
        </p>
      </TopicSection>

      <TopicSection id="the-gap" title="What special education costs vs. what funds it">
        <p>
          These follow AESD&apos;s Big 3 definition. The cost counts state and
          federal special education programs together; the funding counts every
          revenue line that pays for them - the state allocation, federal IDEA
          grants, Medicaid, and payments from other districts. A federal dollar
          appears on both sides, so the difference is what the district covers
          from its own money.
        </p>
        <div className="not-prose">
          <GapSummary
            program="special education"
            allocated={gap.allocated}
            spent={gap.spent}
            gap={gap.gap}
            districtsAbove={gap.districtsAbove}
            districtsCompared={gap.districtsCompared}
          />
        </div>
        <p>
          Statewide that is{' '}
          <strong className="text-ink">
            {fmtMoneyFull(gap.spent / spedStudents)}
          </strong>{' '}
          of special education cost per student with disabilities.{' '}
          {gap.districtsAbove} of the {gap.districtsCompared} districts cost more
          than the funding that arrived; the difference comes out of local levy
          and other general-fund money.
        </p>
      </TopicSection>

      <TopicSection id="by-district" title="Where the gap is largest">
        <p>
          Ranked by the per-student difference between spending and allocation.
          The extremes are mostly very small districts and charter schools, where
          a single student&apos;s placement can move the per-student figure by
          thousands of dollars.
        </p>
        <div className="not-prose">
          <GapTable
            rows={topSmall}
            caption="Washington districts with the largest per-student special education gap"
          />
        </div>
        <p className="pt-4">
          Among districts with more than 10,000 funded students, where a single
          placement cannot skew the average:
        </p>
        <div className="not-prose">
          <GapTable
            rows={topLarge}
            caption="Large Washington districts with the largest per-student special education gap"
          />
        </div>
      </TopicSection>

      <TopicSection id="safety-net" title="The special education safety net">
        <p>
          When one student&apos;s services cost far more than the formula
          provides, a district can apply to OSPI&apos;s special education
          safety net (RCW 28A.150.392) for the cost above a threshold the state
          sets each year. An award covers only documented costs above that
          threshold, so it never pays the whole bill, and a state oversight
          committee reviews each application student by student.
        </p>
        <div className="not-prose mt-4 grid sm:grid-cols-3 gap-3">
          <div className="card p-4">
            <div className="stat-label">Districts that applied</div>
            <div className="text-2xl font-semibold">
              {safetyNet.applicants} of {safetyNet.entities}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {SAFETY_NET_YEAR}; the rest filed nothing
            </p>
          </div>
          <div className="card p-4">
            <div className="stat-label">Students applied for</div>
            <div className="text-2xl font-semibold">{fmtInt(safetyNet.hniRequested)}</div>
            <p className="mt-1 text-xs text-ink-muted">
              {fmtInt(safetyNet.hniAwarded)} approved
            </p>
          </div>
          <div className="card p-4">
            <div className="stat-label">Awarded</div>
            <div className="text-2xl font-semibold">
              {fmtMoneyFull(safetyNet.hniAwardAmount)}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              of {fmtMoneyFull(safetyNet.hniRequestAmount)} requested, plus{' '}
              {fmtMoney(safetyNet.ciAwardAmount)} in community-impact awards
            </p>
          </div>
        </div>
        <p>
          Those awards arrive as state special education revenue, so they are
          already counted on the funding side of the comparison above; the gap
          there is what remains after them. The districts that applied for the
          most students:
        </p>
        <div className="not-prose mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Washington districts with the most special education safety-net
              applications, {SAFETY_NET_YEAR}
            </caption>
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="py-2 pr-4 font-semibold">District</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">Students applied for</th>
                <th scope="col" className="py-2 pr-4 font-semibold text-right">Approved</th>
                <th scope="col" className="py-2 font-semibold text-right">Awarded</th>
              </tr>
            </thead>
            <tbody>
              {topSafetyNet.map((r) => (
                <tr key={r.code} className="border-b border-line/60">
                  <th scope="row" className="py-2 pr-4 text-left font-medium">
                    <Link href={r.href} className="text-accent hover:underline">
                      {r.name}
                    </Link>
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.hniRequested)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{fmtInt(r.hniAwarded)}</td>
                  <td className="py-2 text-right tabular-nums">{fmtMoneyFull(r.hniAwardAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-muted">
          Source: OSPI&apos;s{' '}
          <a
            href={COST_GAPS_SAFETY_NET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent hover:underline"
          >
            {SAFETY_NET_YEAR} Safety Net Application Summary ↗
          </a>
          . A district absent from that summary filed no application, so a
          zero on its page means it did not apply, not that it was turned down.
          Each district&apos;s own applications, approvals and award are on its
          page.
        </p>
      </TopicSection>

      <TopicSection id="caveats" title="How to read these numbers">
        <p>
          Both sides follow AESD&apos;s Big 3 dashboard, built from OSPI&apos;s
          apportionment and F-196 actuals. Counting federal IDEA money on both
          the cost and the funding side - rather than state-only spending
          against the state allocation - keeps the comparison like-for-like: the
          gap is what the district pays beyond every dedicated dollar, not an
          artifact of leaving federal money off one side.
        </p>
        <p>
          These are reported actuals, not a needs assessment. A district whose
          costs run above its funding is evidence that the money did not cover
          its costs that year, not a measure of what adequate services would
          cost.
        </p>
        <p className="text-sm text-ink-muted">
          Sources: OSPI apportionment and F-196 actuals, {ANALYSIS_YEAR}, on
          the definitions of AESD&apos;s Big 3 dashboard. Full detail on{' '}
          <Link href="/sources" className="text-accent hover:underline">
            Sources &amp; Methodology
          </Link>
          .
        </p>
      </TopicSection>
    </TopicPage>
  );
}
