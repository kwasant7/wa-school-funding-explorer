'use client';

/**
 * The "2027 Bills" tab: what bills filed before the 2027 session would mean
 * for school money.
 *
 * It opens on the whole state: one card per bill with a plain summary and the
 * statewide amount. Picking a district adds that district's amount to each
 * card and how it comes about, step by step. The method is folded away, and the
 * bills that cannot be put in dollars are listed below without a figure.
 *
 * Figures: src/lib/bills-2027.ts. Method and checks:
 * scripts/build-bills-2027.py.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import DistrictCombobox from '@/components/DistrictCombobox';
import Trans from '@/components/Trans';
import { OTHER_BILLS } from '@/components/bills-2027-other';
import districtsData from '@/data/districts.json';
import {
  AVERAGE_LEVY_RATE,
  BILL_IDS,
  BILL_RATES,
  STATEWIDE_COUNTS,
  STILL_OVER,
  addUp,
  busParts,
  costParts,
  districtChange,
  forestParts,
  levyOutcome,
  levyParts,
  rateParts,
  statewideChange,
  type BillId,
  type Change,
  type LevyParts,
} from '@/lib/bills-2027';
import { useAssistantDistrict } from '@/lib/assistant/store';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull, fmtSignedMoney } from '@/lib/format';
import { LEVY_ELECTIONS_THROUGH } from '@/lib/levy-coverage';
import { writeSelectedDistrict } from '@/lib/selected-district';

const DISTRICTS = districtsData.districts;
const exists = (code: string) => DISTRICTS.some((d) => d.code === code);
const wholeDollars = (n: number) => `$${fmtInt(Math.round(n))}`;

const BILLS: Record<BillId, { number: string; title: string; sponsor: string; filed: string }> = {
  sb5131: {
    number: 'SB 5131',
    title: 'Levy limits and state levy aid',
    sponsor: 'Sen. Wellman',
    filed: 'December 18, 2026',
  },
  sb5116: {
    number: 'SB 5116',
    title: 'Insurance and utilities: a higher rate',
    sponsor: 'Sens. Nobles and Cortes',
    filed: 'December 16, 2026',
  },
  sb5146: {
    number: 'SB 5146',
    title: 'Insurance and utilities: actual costs',
    sponsor: 'Sen. Dozier',
    filed: 'December 22, 2026',
  },
  sb5107: {
    number: 'SB 5107',
    title: 'Transportation safety net',
    sponsor: 'Sen. Cortes',
    filed: 'December 15, 2026',
  },
  hb1114: {
    number: 'HB 1114',
    title: 'Federal forest money',
    sponsor: 'Rep. Perez',
    filed: 'December 18, 2026',
  },
};

/** The Legislature's own page for a bill: text, status, hearings, comments. */
function OfficialLink({ number, className = '' }: { number: string; className?: string }) {
  return (
    <a
      href={`https://app.leg.wa.gov/billsummary?BillNumber=${number.replace(/\D/g, '')}&Year=2027`}
      target="_blank"
      rel="noopener noreferrer"
      className={`font-bold text-accent hover:underline ${className}`}
      data-no-translate
    >
      {number}
    </a>
  );
}

export default function Bills2027() {
  // Opens on the whole state, even for a visitor who picked a district on
  // another tab: the statewide amounts are the first thing to read here.
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('d');
    if (fromUrl && exists(fromUrl)) setCode(fromUrl);
  }, []);

  const pick = useCallback((next: string) => {
    setCode(next);
    writeSelectedDistrict(next);
  }, []);
  const clear = useCallback(() => setCode(null), []);
  useAssistantDistrict(code, { select: pick, clear });

  const name = DISTRICTS.find((d) => d.code === code)?.name;

  return (
    <div className="max-w-site mx-auto px-4 md:px-6 py-8 md:py-10">
      <header data-assistant-section="hero">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">
          2027 regular session
        </p>
        <h1 className="mt-1 text-3xl md:text-4xl font-bold tracking-tight">
          What the 2027 bills would mean for school money
        </h1>
        <p className="mt-3 max-w-3xl text-ink-secondary">
          Lawmakers have already filed 295 measures for the session that starts
          January 11, 2027. These are the main ones about school money. All are at
          the first step: filed, with no hearing or vote yet.
        </p>
        <p className="mt-2 text-sm text-ink-muted">List checked December 22, 2026.</p>
      </header>

      <section
        data-assistant-section="district-picker"
        className="mt-6 card border-accent-soft bg-accent-wash p-5"
        aria-labelledby="picker-title"
      >
        <h2 id="picker-title" className="font-bold">
          Amounts are for all of Washington. Add your district:
        </h2>
        <div className="mt-3">
          <DistrictCombobox
            districts={DISTRICTS}
            onPick={pick}
            onClear={clear}
            selectedName={name}
            tone="plain"
          />
        </div>
      </section>

      <section className="mt-8" data-assistant-section="bills" aria-labelledby="priced-title">
        <h2 id="priced-title" className="text-2xl font-bold">
          Five bills we can put in dollars
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Change in a year compared with today&apos;s law, each bill on its own. SB
          5116 and SB 5146 rewrite the same rule, so do not add them up.
        </p>
        <div className="mt-4 space-y-4">
          {BILL_IDS.map((id) => (
            <BillCard key={id} id={id} code={code} name={name} />
          ))}
        </div>
      </section>

      <OtherBills />

      <section className="mt-10 card p-5 md:p-6 border-accent-soft bg-accent-wash">
        <h2 className="text-xl font-bold">Have a view on one of these?</h2>
        <p className="mt-2 text-ink-secondary">
          Lawmakers decide between January and April. Even a bill that passes only
          helps if the state budget pays for it.
        </p>
        <Link
          href="/take-action"
          className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-accent px-4 font-semibold text-white hover:bg-accent-deep"
        >
          Find your lawmakers
        </Link>
      </section>
    </div>
  );
}

function BillCard({ id, code, name }: { id: BillId; code: string | null; name?: string }) {
  const bill = BILLS[id];
  return (
    <article id={id} className="card scroll-mt-6 p-5 md:p-6">
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-[1fr_17rem]">
        <div>
          <h3 className="text-lg font-bold leading-snug">
            <OfficialLink number={bill.number} className="mr-2" />
            <span>{bill.title}</span>
          </h3>
          <Summary id={id} />
          <p className="mt-3 text-xs text-ink-muted">
            <Trans t="{sponsor}, filed {date}" values={{ sponsor: bill.sponsor, date: bill.filed }} />
          </p>
          {id === 'sb5116' && (
            <p className="mt-1 text-xs text-ink-muted">The state superintendent asked for this bill.</p>
          )}
        </div>
        <div className="md:border-l md:border-line md:pl-6">
          <p className="text-sm text-ink-secondary">All of Washington</p>
          <StateAmount id={id} />
        </div>
      </div>
      {code && name && (
        <div className="mt-4 rounded-lg border-l-4 border-[#c79000] bg-[#fdf6e3] px-4 py-3">
          <p>
            <strong data-no-translate>{name}</strong>
            {': '}
            <DistrictAmount
              id={id}
              change={districtChange(code, id)}
              // SB 5146's payback is the most it could be, so its total is too.
              atMost={id === 'sb5146' && (costParts(code)?.reimbursement ?? 0) > 0}
            />
          </p>
          {id === 'sb5131' && <WhyLevy code={code} />}
          {id === 'sb5116' && <WhyRate code={code} />}
          {id === 'sb5146' && <WhyCosts code={code} />}
          {id === 'sb5107' && <WhyBuses code={code} />}
          {id === 'hb1114' && <WhyForest code={code} />}
        </div>
      )}
      <details className="mt-4 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-accent">
          How we worked this out
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-secondary">
          <Method id={id} />
        </ul>
      </details>
    </article>
  );
}

/** The bill in three plain rows: the rule today, what changes, the upshot. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-[4.75rem_1fr]">
      <dt className="font-bold">{label}</dt>
      <dd className="text-ink-secondary">{children}</dd>
    </div>
  );
}

function Rows({ now, bill, short }: { now: ReactNode; bill: ReactNode; short?: ReactNode }) {
  return (
    <dl className="mt-3 space-y-2">
      <Row label="Now">{now}</Row>
      <Row label="The bill">{bill}</Row>
      {short && <Row label="In short">{short}</Row>}
    </dl>
  );
}

const perStudent = (rate: { general: number; utilitiesInsurance: number }) =>
  wholeDollars(rate.general + rate.utilitiesInsurance);

function Summary({ id }: { id: BillId }) {
  switch (id) {
    case 'sb5131':
      return (
        <>
          <p className="mt-2 text-ink-secondary">
            A levy is local property tax that voters approve for their schools. From
            2028, this bill would change two things.
          </p>
          <h4 className="mt-4 font-bold text-accent">1. How much a district can collect</h4>
          <Rows
            now={
              <>
                Up to $2.50 per $1,000 of property value, or a set amount per student,
                whichever is less.
              </>
            }
            bill={
              <>
                Up to 30% of the main state funding a district gets. For example, with $100
                million in state funding the limit is $30 million, minus any state levy
                aid. Voters would still have to approve it.
              </>
            }
          />
          <h4 className="mt-4 font-bold text-accent">
            2. State levy aid where property values are low (LEA)
          </h4>
          <Rows
            now={<>The state adds money where property value per student is low.</>}
            bill={
              <>
                Where property values are low, raising the same money takes a higher tax
                rate. If that rate would be above the state average, the state would help
                cover the difference.
              </>
            }
          />
          <p className="mt-4 border-t border-line pt-3">
            <strong className="mr-2">In short</strong>
            <span>
              The limit would depend on state funding, not on property values, and the
              state would give more help where property values are low.
            </span>
          </p>
        </>
      );
    case 'sb5116':
      return (
        <Rows
          now={
            <Trans
              t="The state pays a set amount per student for operating costs such as supplies, insurance and utilities. In 2027-28 that would be about {now}."
              values={{ now: wholeDollars(BILL_RATES.currentLaw2027_28) }}
            />
          }
          bill={
            <Trans
              t="The amount would rise to {next}. Of that, {part} could only pay for insurance and utilities, and that part would grow another 8% the next year."
              values={{
                next: perStudent(BILL_RATES.sb5116),
                part: wholeDollars(BILL_RATES.sb5116.utilitiesInsurance),
              }}
            />
          }
          short={<>More state money per student, with part of it only for insurance and utilities.</>}
        />
      );
    case 'sb5146':
      return (
        <Rows
          now={
            <>
              The state pays every district the same amount per student, even if its
              insurance and utilities cost more.
            </>
          }
          bill={
            <Trans
              t="If utilities and liability insurance cost more than {part} per student, the state would pay the rest. Money for operating costs would follow a three-year average of students, so it would change more slowly."
              values={{ part: wholeDollars(BILL_RATES.sb5146.utilitiesInsurance) }}
            />
          }
          short={<>The state would pay what utilities and liability insurance really cost.</>}
        />
      );
    case 'sb5107':
      return (
        <Rows
          now={
            <>
              Some districts spend more on transportation than the state pays them, often
              for students in special education, in foster care or without stable housing.
              Extra help comes only when a state budget includes it.
            </>
          }
          bill={
            <>
              The extra help would become permanent. Districts could apply for it, and each
              state budget would decide how much money there is.
            </>
          }
          short={<>A permanent program for districts whose transportation costs more than the state pays.</>}
        />
      );
    case 'hb1114':
      return (
        <Rows
          now={
            <>
              Schools near national forests get federal forest money. But the state usually
              subtracts it from what it pays the district, so the district gains nothing.
            </>
          }
          bill={<>The state could no longer subtract it.</>}
          short={<>Districts would keep their federal forest money on top of their state money.</>}
        />
      );
  }
}

/** The big statewide number and, under it, who pays or what it rests on. */
function StateAmount({ id }: { id: BillId }) {
  const { state, local } = statewideChange(id);
  const big = (text: ReactNode) => (
    <p className="text-3xl font-bold tabular-nums text-[#1f6fe5]">{text}</p>
  );
  const note = (text: ReactNode) => <p className="mt-1 text-sm text-ink-secondary">{text}</p>;
  switch (id) {
    case 'sb5131':
      return (
        <>
          {big(fmtSignedMoney(state))}
          {note(
            <Trans
              t="a year in state levy aid, to {after} districts instead of {before}. Local levies: {local}."
              values={{
                after: fmtInt(STATEWIDE_COUNTS.aidBill),
                before: fmtInt(STATEWIDE_COUNTS.aidNow),
                local: fmtSignedMoney(local),
              }}
            />
          )}
        </>
      );
    case 'sb5146':
      return (
        <>
          {big(<Trans t="up to {amount}" values={{ amount: fmtMoney(state) }} />)}
          {note('a year in state money')}
        </>
      );
    case 'sb5107':
      return (
        <>
          {big(<Trans t="up to {amount}" values={{ amount: fmtMoney(state) }} />)}
          {note(
            <Trans
              t="a year, what {districts} districts spent above state funding. The bill names no amount."
              values={{ districts: fmtInt(STATEWIDE_COUNTS.transportation) }}
            />
          )}
        </>
      );
    case 'hb1114':
      return (
        <>
          {big(fmtSignedMoney(state))}
          {note(
            <Trans
              t="for {districts} districts in 2025-26, an unusually high year."
              values={{ districts: fmtInt(STATEWIDE_COUNTS.forest) }}
            />
          )}
        </>
      );
    default:
      return (
        <>
          {big(fmtSignedMoney(state))}
          {note('a year in state money')}
        </>
      );
  }
}

/** The one line a district adds: whole sentences, so they translate cleanly. */
function DistrictAmount({
  id,
  change,
  atMost,
}: {
  id: BillId;
  change: Change | null;
  atMost: boolean;
}) {
  if (!change) {
    return id === 'sb5131' ? (
      <>no figure. The bill does not change charter or tribal compact schools, and state files lack data for a few very small districts.</>
    ) : (
      <>no figure, because state files have no data for it.</>
    );
  }
  const { state, local } = change;
  const bold = (n: number) => <strong className="tabular-nums">{fmtSignedMoney(n)}</strong>;
  if (Math.round(state) === 0 && Math.round(local) === 0) return <>no change</>;
  if (id === 'sb5107' || (atMost && state > 0)) {
    return <Trans t="up to {amount} a year" values={{ amount: <strong>{fmtMoney(state)}</strong> }} />;
  }
  if (id === 'hb1114') {
    return <Trans t="{amount}, based on 2025-26" values={{ amount: bold(state) }} />;
  }
  if (id !== 'sb5131') return <Trans t="{amount} a year" values={{ amount: bold(state) }} />;
  if (Math.round(local) === 0) {
    return <Trans t="{amount} a year in state levy aid" values={{ amount: bold(state) }} />;
  }
  if (Math.round(state) === 0) {
    return <Trans t="{amount} a year in local levy" values={{ amount: bold(local) }} />;
  }
  return (
    <Trans
      t="{state} a year in state levy aid and {local} in local levy"
      values={{ state: bold(state), local: bold(local) }}
    />
  );
}

/** fmtMoney, but with a second decimal on the millions of a district whose
    limits are under $10M: they are often less than $100,000 apart. */
function moneyFor({ limitNow, limitBill }: LevyParts) {
  const small = Math.max(limitNow, limitBill) < 1e7;
  return (n: number) => (small && n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : fmtMoney(n));
}

/** SB 5131 only: where the picked district's amounts come from. */
function WhyLevy({ code }: { code: string }) {
  const parts = levyParts(code);
  if (!parts) return null;
  const money = moneyFor(parts);
  // Under a tenth of a percent of the limit, it is lost in the rounding.
  const showShift = Math.abs(parts.shift) >= parts.limitBill / 1000;
  return (
    <div className="mt-3 border-t border-[#c79000]/30 pt-3">
      <h4 className="font-bold">1. Local levy</h4>
      <dl className="mt-2 space-y-2">
        <Figure label="Voters approved" amount={money(parts.approved)} />
        <Figure label="Limit now" amount={money(parts.limitNow)}>
          {parts.perStudent ? (
            <Trans
              t="{amount} per student, the lower of today's two limits"
              values={{ amount: wholeDollars(parts.perStudent) }}
            />
          ) : (
            <>$2.50 per $1,000 of property value, the lower of today&apos;s two limits</>
          )}
        </Figure>
        <Figure label="Limit under the bill" amount={money(parts.limitBill)}>
          <Line t="30% of {amount} in main state funding" amount={money(parts.base)} />
          {parts.maxAid > 0 && (
            <Line t="minus {amount}, the most state levy aid it could get" amount={money(parts.maxAid)} />
          )}
          {showShift && parts.shift > 0 && (
            <Line
              t="plus {amount} it pays other districts to teach its high school students"
              amount={money(parts.shift)}
            />
          )}
          {showShift && parts.shift < 0 && (
            <Line
              t="minus {amount} other districts pay it to teach their high school students"
              amount={money(-parts.shift)}
            />
          )}
        </Figure>
      </dl>
      <p className="mt-3">
        <LevyReason parts={parts} />
      </p>
      <h4 className="mt-4 font-bold">2. State levy aid</h4>
      {parts.leaNow > 0 || parts.leaBill > 0 ? (
        <dl className="mt-2 space-y-2">
          <Figure label="Now" amount={money(parts.leaNow)} />
          <Figure label="Under the bill" amount={money(parts.leaBill)} />
        </dl>
      ) : (
        <p className="mt-2">None now, and none under the bill.</p>
      )}
      <p className="mt-2">
        <AidReason parts={parts} />
      </p>
      <p className="mt-3 text-sm text-ink-secondary">
        These are 2027 figures, rounded. The bill would start in 2028.
      </p>
    </div>
  );
}

/** SB 5116 only: the raise per student, times students, plus special education. */
function WhyRate({ code }: { code: string }) {
  const parts = rateParts(code);
  if (!parts) return null;
  const { general, utilitiesInsurance } = BILL_RATES.sb5116;
  const now = BILL_RATES.currentLaw2027_28;
  const raise = fmtMoneyCents(general + utilitiesInsurance - now);
  const [all, special, total] = addUp(parts.msoc, parts.sped);
  return (
    <div className="mt-3 border-t border-[#c79000]/30 pt-3">
      <h4 className="font-bold">How this adds up</h4>
      <dl className="mt-2 space-y-2">
        <Figure label="Per student now" amount={fmtMoneyCents(now)}>
          the 2026-27 amount plus OSPI&apos;s 2.7% inflation estimate
        </Figure>
        <Figure label="Per student under the bill" amount={fmtMoneyCents(general + utilitiesInsurance)}>
          <Trans
            t="{general} for supplies and other operating costs, plus {utilities} for insurance and utilities"
            values={{ general: fmtMoneyCents(general), utilities: fmtMoneyCents(utilitiesInsurance) }}
          />
        </Figure>
        <Figure label="More per student" amount={raise} />
      </dl>
      <dl className="mt-3 space-y-2 border-t border-[#c79000]/30 pt-3">
        <Figure label="For all students" amount={all}>
          <Trans
            t="{amount} × {students} students"
            values={{ amount: raise, students: fmtInt(Math.round(parts.students)) }}
          />
        </Figure>
        {parts.sped > 0 && (
          <>
            <Figure label="Special education" amount={special}>
              paid as a share of the per-student amount, so it goes up too
            </Figure>
            <Figure label="Total for the district" amount={total} />
          </>
        )}
      </dl>
      <p className="mt-3">
        This is state money, not local property tax. It is based on 2025-26 student
        counts, so if a district has fewer students, it would get less.
      </p>
      <p className="mt-3 text-sm text-ink-secondary">Amounts are rounded.</p>
    </div>
  );
}

/** SB 5146 only: three parts, and how the payback is worked out. */
function WhyCosts({ code }: { code: string }) {
  const parts = costParts(code);
  const students = rateParts(code)?.students;
  if (!parts || !students) return null;
  const { general, utilitiesInsurance } = BILL_RATES.sb5146;
  const now = BILL_RATES.currentLaw2027_28;
  const raise = fmtMoneyCents(general + utilitiesInsurance - now);
  // Whole students, or tenths where whole numbers would hide the difference.
  const tenths = students < 100 || Math.round(students) === Math.round(parts.averageStudents);
  const count = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: tenths ? 1 : 0 });

  const averagingAll = parts.averaging - parts.averagingHigh;
  const [rateText, averageText, highText, paybackText, totalText] = addUp(
    parts.rate,
    averagingAll,
    parts.averagingHigh,
    parts.reimbursement
  );
  const paysBack = parts.reimbursement > 0;
  const atMost = paysBack && parts.rate + parts.averaging + parts.reimbursement > 0;

  // Subtracted from the spending where something is left to pay back. Other
  // money worth less than $1,000 is left inside the line above it.
  const sign = paysBack ? -1 : 1;
  const other = parts.other >= 1000 ? parts.other : 0;
  const [spentText, coveredText, otherText] = addUp(
    parts.spent,
    sign * (parts.covered + parts.other - other),
    sign * other
  );
  return (
    <div className="mt-3 border-t border-[#c79000]/30 pt-3">
      <h4 className="font-bold">1. Amount per student</h4>
      <dl className="mt-2 space-y-2">
        <Figure label="Per student now" amount={fmtMoneyCents(now)}>
          the 2026-27 amount plus OSPI&apos;s 2.7% inflation estimate
        </Figure>
        <Figure label="Per student under the bill" amount={fmtMoneyCents(general + utilitiesInsurance)}>
          <Trans
            t="{general} for supplies and other operating costs, plus {utilities} for insurance and utilities"
            values={{ general: fmtMoneyCents(general), utilities: fmtMoneyCents(utilitiesInsurance) }}
          />
        </Figure>
        <Figure label="More per student" amount={raise} />
      </dl>

      <h4 className="mt-4 font-bold">2. Insurance and utilities the state would pay back</h4>
      <dl className="mt-2 space-y-2">
        <Figure label="Spent in 2025-26" amount={spentText}>
          on insurance and utilities
        </Figure>
        <Figure label="Covered by the bill" amount={coveredText}>
          <Trans
            t="{amount} × {students} students, a three-year average"
            values={{ amount: fmtMoneyCents(utilitiesInsurance), students: count(parts.averageStudents) }}
          />
        </Figure>
        {other > 0 && (
          <Figure label="Covered by other state money" amount={otherText}>
            for career and technical education and small schools
          </Figure>
        )}
        {paysBack && <Figure label="Paid back, at most" amount={paybackText} />}
      </dl>
      <p className="mt-3">
        {paysBack ? (
          <>
            This is a high estimate. The bill pays back utilities and liability insurance,
            but state files do not separate liability from other insurance.
          </>
        ) : (
          <>The state money already covers what the district spent, so nothing would be paid back.</>
        )}
      </p>

      <h4 className="mt-4 font-bold">3. Everything together</h4>
      <dl className="mt-2 space-y-2">
        <Figure label="Higher amount per student" amount={rateText}>
          <Trans
            t="{amount} × {students} students, plus special education"
            values={{ amount: raise, students: count(students) }}
          />
        </Figure>
        {Math.round(averagingAll) !== 0 && (
          <Figure label="Three-year average" amount={averageText}>
            <Trans
              t="paid for {average} students instead of {students}"
              values={{ average: count(parts.averageStudents), students: count(students) }}
            />
          </Figure>
        )}
        {parts.averagingHigh !== 0 && (
          <Figure label="Grades 9-12 and career classes" amount={highText}>
            this extra money follows a three-year average too
          </Figure>
        )}
        {paysBack && <Figure label="Paid back, at most" amount={paybackText} />}
        {atMost ? (
          <Figure label="Total, at most" amount={totalText} />
        ) : (
          <Figure label="Total for the district" amount={totalText} />
        )}
      </dl>
      <p className="mt-3">
        {averagingAll < 0 && (
          <span>
            The district has more students now than its three-year average, so the average
            costs it money.{' '}
          </span>
        )}
        {averagingAll > 0 && (
          <span>
            The district has fewer students now than its three-year average, so the average
            brings it money.{' '}
          </span>
        )}
        <span>This is state money, not local property tax.</span>
      </p>
      <p className="mt-3 text-sm text-ink-secondary">Amounts are rounded.</p>
    </div>
  );
}

/** SB 5107 only: transportation cost less the money for it. */
function WhyBuses({ code }: { code: string }) {
  const parts = busParts(code);
  if (!parts) return null;
  const [cost, revenue, excess] = addUp(parts.cost, parts.excess > 0 ? -parts.revenue : parts.revenue);
  return (
    <div className="mt-3 border-t border-[#c79000]/30 pt-3">
      <h4 className="font-bold">How this adds up</h4>
      {parts.cost === 0 ? (
        <p className="mt-2">
          The district reported no transportation costs in 2025-26, so it would have nothing
          to ask for.
        </p>
      ) : (
        <>
          <dl className="mt-2 space-y-2">
            <Figure label="Spent in 2025-26" amount={cost}>
              on student transportation
            </Figure>
            <Figure label="Transportation funding" amount={revenue}>
              what it received for transportation that year
            </Figure>
            {parts.excess > 0 && <Figure label="Not covered" amount={excess} />}
          </dl>
          {parts.excess > 0 ? (
            <>
              <p className="mt-3">
                <strong>This is the most the district could ask for, not what it would get.</strong>{' '}
                <span>
                  Only some of these costs would count, such as rides for students in special
                  education, in foster care or without stable housing.
                </span>
              </p>
              <p className="mt-2">
                <Trans
                  t="Each state budget would decide how much money there is. The state set aside $13 million for all districts in 2024 and again in 2025. In 2025-26, {count} districts were short {amount} in total."
                  values={{
                    count: fmtInt(STATEWIDE_COUNTS.transportation),
                    amount: fmtMoney(statewideChange('sb5107').state),
                  }}
                />
              </p>
            </>
          ) : (
            <p className="mt-3">
              Its funding covered its transportation costs, so it would have nothing to ask for.
            </p>
          )}
          <p className="mt-3 text-sm text-ink-secondary">Amounts are rounded.</p>
        </>
      )}
    </div>
  );
}

/** HB 1114 only: forest money received, and what the state took out for it. */
function WhyForest({ code }: { code: string }) {
  const parts = forestParts(code);
  if (!parts) return null;
  const { deducted, received, receivedBefore } = parts;
  // The two files can be a few dollars apart; that is not money kept.
  const kept = received - deducted;
  const keptSome = kept > received * 0.02;
  return (
    <div className="mt-3 border-t border-[#c79000]/30 pt-3">
      <h4 className="font-bold">How this adds up</h4>
      {received === 0 && deducted === 0 ? (
        <p className="mt-2">
          The district received no federal forest money in 2025-26, so nothing would change.
        </p>
      ) : (
        <>
          <dl className="mt-2 space-y-2">
            {received >= deducted && (
              <Figure label="Received in 2025-26" amount={fmtMoneyFull(received)}>
                in federal forest money
              </Figure>
            )}
            <Figure label="Taken out by the state" amount={fmtMoneyFull(-deducted)}>
              from its regular state funding
            </Figure>
            {keptSome && <Figure label="Kept by the district" amount={fmtMoneyFull(kept)} />}
          </dl>
          <p className="mt-3">
            {deducted === 0 ? (
              <span>The state took nothing out, so nothing would change.</span>
            ) : (
              <Trans
                t="The bill would stop the state from taking money out, so the district would have {amount} more."
                values={{ amount: <strong className="tabular-nums">{fmtMoneyFull(deducted)}</strong> }}
              />
            )}
            {keptSome && (
              <span>
                {' '}
                Today&apos;s law lets some districts, such as those with high poverty, keep some or
                all of this money.
              </span>
            )}
          </p>
        </>
      )}
      {(received > 0 || receivedBefore > 0) && (
        <p className="mt-2">
          <Trans
            t="The amount changes from year to year. In 2024-25 the district received {amount}."
            values={{ amount: fmtMoneyFull(receivedBefore) }}
          />
        </p>
      )}
    </div>
  );
}

function Figure({ label, amount, children }: { label: string; amount: string; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-4 sm:grid-cols-[12.5rem_5.75rem_1fr]">
      <dt>{label}</dt>
      <dd className="text-right font-bold tabular-nums">{amount}</dd>
      {children && (
        <dd className="col-span-2 text-sm text-ink-secondary sm:col-span-1 sm:pt-0.5">{children}</dd>
      )}
    </div>
  );
}

/** One step of the bill's limit, on a line of its own. */
function Line({ t, amount }: { t: string; amount: string }) {
  return (
    <span className="block">
      <Trans t={t} values={{ amount }} />
    </span>
  );
}

function LevyReason({ parts }: { parts: LevyParts }) {
  const money = moneyFor(parts);
  // Rounded like the district's line above, so the two agree.
  const change = (
    <strong className="tabular-nums">{fmtMoney(Math.abs(parts.levyBill - parts.levyNow))}</strong>
  );
  switch (levyOutcome(parts)) {
    case 'none':
      return (
        <Trans
          t="Voters had not approved a 2027 levy by {date}, so there is nothing to collect."
          values={{ date: LEVY_ELECTIONS_THROUGH }}
        />
      );
    case 'under':
      return <>What voters approved fits under both limits, so the levy would not change.</>;
    case 'all':
      return (
        <>
          <Trans
            t="Today the limit stops the district at {now}. The bill's limit is higher, so it could collect everything voters approved. That is {change} more."
            values={{ now: money(parts.levyNow), change }}
          />{' '}
          <LocalTax />
        </>
      );
    case 'part':
      return (
        <>
          <Trans
            t="Today the limit stops the district at {now}. The bill's limit is higher, so it could collect {change} more of what voters approved."
            values={{ now: money(parts.levyNow), change }}
          />{' '}
          <LocalTax />
        </>
      );
    case 'less':
      return (
        <Trans
          t="The bill's limit is lower. The district could collect {bill} instead of {now}. That is {change} less, and property owners in the district would pay less."
          values={{ bill: money(parts.levyBill), now: money(parts.levyNow), change }}
        />
      );
  }
}

function LocalTax() {
  return (
    <span>This is local property tax. Property owners in the district would pay it, not the state.</span>
  );
}

function AidReason({ parts }: { parts: LevyParts }) {
  const money = moneyFor(parts);
  // To the cent, or to a tenth of a cent where that would print them alike.
  const digits = parts.rate.toFixed(2) === AVERAGE_LEVY_RATE.toFixed(2) ? 3 : 2;
  const values = {
    rate: `$${parts.rate.toFixed(digits)}`,
    average: `$${AVERAGE_LEVY_RATE.toFixed(digits)}`,
  };
  if (parts.maxAid === 0) {
    return (
      <Trans
        t="To raise 18% of its main state funding, the district would need a tax rate of {rate} per $1,000 of property value. That is below the state average of {average}, so the bill gives it no aid."
        values={values}
      />
    );
  }
  return (
    <>
      <Trans
        t="To raise 18% of its main state funding, the district would need a tax rate of {rate} per $1,000 of property value. That is above the state average of {average}, so the state would help."
        values={values}
      />{' '}
      {parts.approved === 0 ? (
        <span>But aid goes only to districts with a levy voters approved.</span>
      ) : (
        money(parts.leaBill) !== money(parts.maxAid) && (
          <Trans
            t="A bigger levy would bring more aid, up to {amount}."
            values={{ amount: money(parts.maxAid) }}
          />
        )
      )}
    </>
  );
}

function Method({ id }: { id: BillId }) {
  switch (id) {
    case 'sb5131':
      return (
        <>
          <li>
            Main state funding is basic education, special education, transportation,
            food service, highly capable, learning assistance and bilingual money.
          </li>
          <li>
            The bill starts with 2028 levies. OSPI&apos;s newest levy file is for 2027,
            so we compare both rules in 2027, with state payments from 2025-26.
          </li>
          <li>
            <Trans
              t="A district gets aid if a levy worth 18% of its state money would need a tax rate above the state average, about {rate} per $1,000 of property."
              values={{ rate: fmtMoneyCents(AVERAGE_LEVY_RATE) }}
            />
          </li>
          <li>
            <Trans
              t="Levies are the ones voters approved through {date}. Local property owners pay them, and raising more would take another vote."
              values={{ date: LEVY_ELECTIONS_THROUGH }}
            />
          </li>
          <li>
            State levy aid is set to drop in 2028 under today&apos;s law, so the real
            gain in 2028 would be larger.
          </li>
          <li>
            Left out: transfers between districts that run programs together, and
            reductions ordered by the state auditor.
          </li>
        </>
      );
    case 'sb5116':
      return (
        <>
          <li>
            <Trans
              t="In 2027-28 the bill pays {next} per student. Today's law would pay about {now}, using OSPI's 2.7% inflation estimate."
              values={{
                next: fmtMoneyCents(BILL_RATES.sb5116.general + BILL_RATES.sb5116.utilitiesInsurance),
                now: fmtMoneyCents(BILL_RATES.currentLaw2027_28),
              }}
            />
          </li>
          <li>
            We multiply the difference by 2025-26 students. Special education money
            is based on the same rate, so it rises too and is included.
          </li>
          <li>
            <Trans
              t="Districts with higher costs could ask for more, up to {amount} statewide, if the state budget allows. That is not included."
              values={{ amount: fmtMoney(STILL_OVER) }}
            />
          </li>
          <li>Our method matches OSPI&apos;s own cost estimate for 2026-27 within 3%.</li>
        </>
      );
    case 'sb5146':
      return (
        <>
          <li>
            Most of the amount is 2025-26 spending on utilities and insurance above
            $489.78 per student. State files do not separate liability insurance
            from other insurance, so the real amount could be lower.
          </li>
          <li>
            <Trans
              t="The rest is a slightly higher rate per student ({next} instead of about {now}) and the three-year average, 2023-24 to 2025-26. The average helps districts losing students and costs growing ones."
              values={{
                next: fmtMoneyCents(BILL_RATES.sb5146.general + BILL_RATES.sb5146.utilitiesInsurance),
                now: fmtMoneyCents(BILL_RATES.currentLaw2027_28),
              }}
            />
          </li>
        </>
      );
    case 'sb5107':
      return (
        <>
          <li>
            The amount is 2025-26 transportation cost minus transportation funding,
            in districts where cost was higher. Only some of it would qualify.
          </li>
          <li>
            Each state budget would set the total. The state set aside $13 million in
            2024 and again in 2025.
          </li>
        </>
      );
    case 'hb1114':
      return (
        <>
          <li>The amount is the federal forest deduction in OSPI&apos;s August 2026 payment file.</li>
          <li>
            Districts received $13.5 million of this money in 2025-26 and $2.1 million
            in 2024-25, because Congress let the program lapse and then paid it back.
            A normal year would be smaller.
          </li>
        </>
      );
  }
}

function OtherBills() {
  return (
    <section className="mt-12" aria-labelledby="other-title">
      <h2 id="other-title" className="text-2xl font-bold">
        More bills about school money
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-ink-secondary">
        We cannot put these in dollars yet. The bill sets no amount, or it depends
        on things no public file shows, such as what a district buys.
      </p>
      <div className="mt-5 grid gap-x-8 gap-y-8 lg:grid-cols-2">
        {OTHER_BILLS.map((group) => (
          <div key={group.heading}>
            <h3 className="text-lg font-bold">{group.heading}</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {group.bills.map((bill) => (
                <li key={bill.numbers} className="py-3">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    {bill.numbers.split(', ').map((number) => (
                      <OfficialLink key={number} number={number} />
                    ))}
                    <span className="font-semibold">{bill.title}</span>
                  </p>
                  <p className="mt-1 text-sm text-ink-secondary">{bill.summary}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
