import type { Metadata } from 'next';
import Link from 'next/link';
import {
  GapSummary,
  GapTable,
  TopicPage,
  TopicSection,
} from '@/components/topic/TopicPage';
import { pageMetadata } from '@/lib/site-metadata';
import { STATEWIDE } from '@/lib/topic-stats';
import {
  COST_GAPS_FORMULA,
  COST_GAPS_YEAR,
  costGapTotals,
  rankedByCostGap,
} from '@/lib/cost-gaps';
import { fmtMoney, fmtMoneyCents, fmtMoneyFull } from '@/lib/format';

const TITLE = 'Substitute Teacher Funding in Washington Schools | K12Funding.org';
const H1 = 'Substitute teachers: what the formula funds and what districts pay';
const DESCRIPTION =
  'Washington funds substitute teachers at a few days per funded position. See the formula allowance, what districts actually paid for temporary staff, and the gap by district.';

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  titleIsComplete: true,
  description: DESCRIPTION,
  path: '/substitute-teacher-funding/',
});

/*
  The days and the daily rate are read from the apportionment workbook's State
  Constants (through cost-gaps.json), not restated here: the rate moves with
  each budget, and the MSOC page already showed what happens when two pages
  carry the same figure independently.
*/
const { substituteDays: DAYS, substituteRatePerDay: RATE } = COST_GAPS_FORMULA;

export default function SubstituteTeacherFundingPage() {
  const gap = costGapTotals('substitutes');
  const topSmall = rankedByCostGap('substitutes', { limit: 8 });
  const topLarge = rankedByCostGap('substitutes', { limit: 8, minFte: 10000 });
  const multiple = gap.allocated > 0 ? Math.round(gap.spent / gap.allocated) : 0;

  return (
    <TopicPage
      title={TITLE}
      h1={H1}
      description={DESCRIPTION}
      path="/substitute-teacher-funding/"
      lede={
        <>
          Washington&apos;s funding formula pays for substitute teachers at{' '}
          <strong className="text-ink">{DAYS} days</strong> per funded
          teacher, at {fmtMoneyCents(RATE)} a day. In{' '}
          {COST_GAPS_YEAR} that came to{' '}
          <strong className="text-ink">{fmtMoney(gap.allocated)}</strong>{' '}
          statewide, while districts paid{' '}
          <strong className="text-ink">{fmtMoney(gap.spent)}</strong> for
          substitutes and other temporary school staff - about {multiple} times
          the allowance.
        </>
      }
      related={[
        {
          href: '/prototypical-school-funding-model',
          title: 'The prototypical school model',
          blurb: 'The positions the substitute days are attached to.',
        },
        {
          href: '/msoc-funding',
          title: 'MSOC funding',
          blurb: 'The other fixed-rate allowance districts outspend.',
        },
        {
          href: '/special-education-funding',
          title: 'Special education funding',
          blurb: 'Funding for students with disabilities, and the gap districts cover.',
        },
        {
          href: '/districts',
          title: 'District Explorer',
          blurb: 'Your district’s own figures, year by year.',
        },
        {
          href: '/washington-school-funding',
          title: 'How Washington funds K-12 schools',
          blurb: 'Where the substitute allowance sits in the whole allocation.',
        },
        {
          href: '/sources',
          title: 'Sources & methodology',
          blurb: 'Which F-196 codes and workbook items are compared here.',
        },
      ]}
    >
      <TopicSection id="how-it-works" title="How substitutes are funded">
        <p>
          The prototypical school model generates certificated instructional
          positions - classroom teachers, librarians, counselors and the other
          roles the statute funds - and the state budget adds {DAYS} substitute
          days for each funded teacher at a daily rate it sets,{' '}
          {fmtMoneyCents(RATE)} in{' '}
          {COST_GAPS_YEAR}. The money is part of the basic education allocation,
          not a separate grant: a district can spend it as it sees fit, and it
          can spend other money on substitutes.
        </p>
        <p>
          Classrooms need cover for sick leave, for training days and for the
          long-term absences a year brings, and nothing in the formula ties the
          allowance to any of them. The comparison below is the result: the{' '}
          {DAYS}-day allowance against what districts actually paid for temporary
          school staff.
        </p>
      </TopicSection>

      <TopicSection id="the-gap" title="Allowance versus actual pay">
        <div className="not-prose">
          <GapSummary
            program="substitute pay"
            allocated={gap.allocated}
            spent={gap.spent}
            gap={gap.gap}
            districtsAbove={gap.districtsAbove}
            districtsCompared={gap.districtsCompared}
            costNote="Temporary pay for school staff"
          />
        </div>
        <p>
          Statewide, temporary school staff pay came to{' '}
          <strong className="text-ink">
            {fmtMoneyFull(gap.spent / STATEWIDE.fundingEnrollment)}
          </strong>{' '}
          per funded student in {COST_GAPS_YEAR}, against a{' '}
          {fmtMoneyFull(gap.allocated / STATEWIDE.fundingEnrollment)} allowance.{' '}
          <strong className="text-ink">{gap.districtsAbove}</strong> of{' '}
          {gap.districtsCompared} districts paid more than their allowance; the
          difference comes out of the rest of the basic education allocation,
          local levy and other general-fund money.
        </p>
      </TopicSection>

      <TopicSection id="by-district" title="Where the gap is largest">
        <p>
          Ranked by the per-student difference. The extremes are mostly very
          small districts, charter schools and tribal compact schools, where one
          long-term absence is a large share of a small payroll.
        </p>
        <div className="not-prose">
          <GapTable
            rows={topSmall}
            caption="Washington districts with the largest per-student substitute pay gap"
          />
        </div>
        <p className="pt-4">
          Among districts with more than 10,000 funded students:
        </p>
        <div className="not-prose">
          <GapTable
            rows={topLarge}
            caption="Large Washington districts with the largest per-student substitute pay gap"
          />
        </div>
      </TopicSection>

      <TopicSection id="caveats" title="How to read these numbers">
        <p>
          Spending is temporary salaries (NCES object 120) paid to teachers
          and other school staff (F-196 objects 2 and 3) in basic education,
          alternative learning and career and technical education, from
          OSPI&apos;s {COST_GAPS_YEAR} expenditure detail. &ldquo;Temporary&rdquo;
          is wider than &ldquo;substitute&rdquo;: a teacher hired on a one-year
          temporary contract is counted here too, so a district&apos;s figure
          can run above what it reports as substitute cost. Funding is the
          formula&apos;s explicit substitute allocation in OSPI&apos;s
          apportionment extract, for basic education, small schools and career
          and technical education, plus the same allowance for
          alternative-learning students.
        </p>
        <p>
          The allowance is a funding assumption, not a cap: nothing stops a
          district spending more, and nearly all do. But every dollar above it
          comes from money the formula generated for something else.
        </p>
        <p className="text-sm text-ink-muted">
          Both sides follow AESD&apos;s dashboard, whose comparison the
          December 2026 complaint by Lake Washington, Tacoma and Yakima against
          the state (King County Superior Court no. 26-2-38226-3 SEA) cites.
          The figures are computed from OSPI&apos;s files and equal the
          dashboard&apos;s. Full detail on{' '}
          <Link href="/sources" className="text-accent hover:underline">
            Sources &amp; Methodology
          </Link>
          .
        </p>
      </TopicSection>
    </TopicPage>
  );
}
