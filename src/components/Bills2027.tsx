'use client';

/**
 * The "2027 Bills" tab: what bills filed before the 2027 session would mean
 * for school money.
 *
 * One card per bill: a plain summary, what it would change for the picked
 * district and how that adds up, step by step. The whole state is one amount
 * with no steps. It opens on the visitor's district, or on Seattle, like the
 * other tabs. One fold-out under the cards holds the method, and the bills that
 * cannot be put in dollars are listed below without a figure.
 * No small print: what matters is said at normal size, the rest is left out.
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
  STILL_OVER,
  addUp,
  addUpTo,
  busParts,
  costParts,
  districtChange,
  forestParts,
  levyOutcome,
  levyParts,
  rateParts,
  statewideChange,
  type BillId,
  type BusParts,
  type Change,
  type CostParts,
  type ForestParts,
  type LevyParts,
  type RateParts,
} from '@/lib/bills-2027';
import { useAssistantDistrict } from '@/lib/assistant/store';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull, fmtSignedMoney } from '@/lib/format';
import { LEVY_ELECTIONS_THROUGH } from '@/lib/levy-coverage';
import {
  DEFAULT_DISTRICT_CODE,
  initialDistrictCode,
  writeSelectedDistrict,
} from '@/lib/selected-district';

const DISTRICTS = districtsData.districts;
const exists = (code: string) => DISTRICTS.some((d) => d.code === code);
const wholeDollars = (n: number) => `$${fmtInt(Math.round(n))}`;

const CARDS: Record<BillId, { number: string; title: string }> = {
  sb5131: { number: 'SB 5131', title: 'Levy limits and state levy aid' },
  sb5116: { number: 'SB 5116', title: 'Insurance and utilities: a higher rate' },
  sb5146: { number: 'SB 5146', title: 'Insurance and utilities: actual costs' },
  sb5107: { number: 'SB 5107', title: 'Transportation safety net' },
  hb1114: { number: 'HB 1114', title: 'Federal forest money' },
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
  const [code, setCode] = useState<string | null>(DEFAULT_DISTRICT_CODE);

  // A district in the link comes first, then the one saved on another tab.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('d');
    setCode(fromUrl && exists(fromUrl) ? fromUrl : initialDistrictCode(exists));
  }, []);

  const pick = useCallback((next: string) => {
    setCode(next);
    writeSelectedDistrict(next);
  }, []);
  const clear = useCallback(() => {
    setCode(null);
    writeSelectedDistrict(null);
  }, []);
  useAssistantDistrict(code, { select: pick, clear });

  const name = DISTRICTS.find((d) => d.code === code)?.name;

  return (
    <div className="max-w-site mx-auto px-4 md:px-6 py-8 md:py-10">
      <header data-assistant-section="hero">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
          What the 2027 bills would mean for school money
        </h1>
        <p className="mt-3 max-w-3xl text-ink-secondary">
          As of December 23, 2026, lawmakers have filed 308 measures for the session
          that starts January 11, 2027. These are the main ones about school money.
          None has had a hearing or vote yet.
        </p>
      </header>

      <section
        data-assistant-section="district-picker"
        className="mt-6 card border-accent-soft bg-accent-wash p-5"
        aria-labelledby="picker-title"
      >
        <h2 id="picker-title" className="text-lg font-bold">
          Start with your own school district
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
        <p className="mt-2 max-w-3xl text-ink-secondary">
          These are our estimates of the change in a year compared with today&apos;s law.
          SB 5116 and SB 5146 change the same rule, so do not add them up.{' '}
          <span>Amounts are rounded.</span>
        </p>
        <div className="mt-4 space-y-4">
          {BILL_IDS.map((id) => (
            <BillCard key={id} id={id} code={code} name={name} />
          ))}
        </div>
        <details className="card mt-4 p-5 md:p-6">
          <summary className="cursor-pointer font-bold text-accent">
            How we worked this out
          </summary>
          <div className="mt-4 space-y-5">
            {BILL_IDS.map((id) => (
              <div key={id}>
                <h3 className="font-bold" data-no-translate>
                  {CARDS[id].number}
                </h3>
                <ul className="mt-1 max-w-3xl list-disc space-y-1 pl-5 text-ink-secondary">
                  <Method id={id} />
                </ul>
              </div>
            ))}
          </div>
        </details>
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
  const bill = CARDS[id];
  return (
    <article id={id} className="card scroll-mt-6 p-5 md:p-6">
      <div className="grid gap-x-8 md:grid-cols-[minmax(0,1fr)_17rem] md:grid-rows-[auto_1fr]">
        <div>
          <h3 className="text-lg font-bold leading-snug">
            <OfficialLink number={bill.number} className="mr-2" />
            <span>{bill.title}</span>
          </h3>
          <Summary id={id} />
        </div>
        {/* Beside both the summary and the steps; between them on a phone. */}
        <div className="mt-4 md:col-start-2 md:row-span-2 md:row-start-1 md:mt-0 md:border-l md:border-line md:pl-6">
          <Amounts id={id} code={code} name={name} />
        </div>
        {code && name && (
          <div className="mt-4 self-start rounded-lg border-l-4 border-[#c79000] bg-[#fdf6e3] px-4 py-3 md:col-start-1">
            <h4 className="font-bold">
              <Trans
                t="How this adds up for {district}"
                values={{ district: <span data-no-translate>{name}</span> }}
              />
            </h4>
            <DistrictSteps id={id} code={code} />
          </div>
        )}
      </div>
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
              Counties with national forest land get federal forest money and share part of
              it with all their school districts. But the state usually subtracts it from
              what it pays a district, so the district gains nothing.
            </>
          }
          bill={<>The state could no longer subtract it.</>}
          short={<>Districts would keep their federal forest money on top of their state money.</>}
        />
      );
  }
}

type Line = { text: ReactNode; note?: ReactNode };

/** A bill's amounts for the state or one district, each with what it is. */
function amountLines(
  id: BillId,
  { state, local }: Change,
  { atMost, wholeState = false }: { atMost: boolean; wholeState?: boolean }
): Line[] {
  if (Math.round(state) === 0 && Math.round(local) === 0) return [{ text: <>No change</> }];
  const upTo = <Trans t="up to {amount}" values={{ amount: fmtMoney(state) }} />;
  const text = atMost && state > 0 ? upTo : fmtSignedMoney(state);
  if (id === 'hb1114') {
    // High for the state; not for every district (Bellevue got more the year before).
    return [
      { text, note: wholeState ? <>in 2025-26, an unusually high year</> : <>in 2025-26</> },
    ];
  }
  if (id !== 'sb5131') return [{ text, note: <>a year in state money</> }];
  const lines: Line[] = [];
  if (Math.round(local) !== 0) {
    lines.push({ text: fmtSignedMoney(local), note: <>a year in local levy</> });
  }
  if (Math.round(state) !== 0) {
    lines.push({ text: fmtSignedMoney(state), note: <>a year in state levy aid</> });
  }
  return lines;
}

/** The picked district's amount, large, and the whole state's under it. */
function Amounts({ id, code, name }: { id: BillId; code: string | null; name?: string }) {
  const change = code ? districtChange(code, id) : null;
  // SB 5107 names no amount, and SB 5146's payback is the most it could be.
  const ceiling = id === 'sb5146' || id === 'sb5107';
  const atMost = ceiling && (id === 'sb5107' || (costParts(code ?? '')?.reimbursement ?? 0) > 0);
  return (
    <>
      {name && (
        <div className="mb-4 border-b border-line pb-4">
          <p className="font-bold" data-no-translate>
            {name}
          </p>
          {change ? (
            amountLines(id, change, { atMost }).map(({ text, note }, i) => (
              <div key={i} className="mt-1">
                <p className="text-3xl font-bold tabular-nums">{text}</p>
                {note && <p className="text-ink-secondary">{note}</p>}
              </div>
            ))
          ) : (
            <p className="mt-1 text-xl font-bold">No figure</p>
          )}
        </div>
      )}
      <p className="font-bold">All of Washington</p>
      {amountLines(id, statewideChange(id), { atMost: ceiling, wholeState: true }).map(
        ({ text, note }, i) => (
          <div key={i} className="mt-1">
            <p className="text-xl font-bold tabular-nums text-[#1f6fe5]">{text}</p>
            {note && <p className="text-ink-secondary">{note}</p>}
          </div>
        )
      )}
    </>
  );
}

/** One line of a sum: what it is and the amount. */
function Step({
  label,
  amount,
  total = false,
}: {
  label: ReactNode;
  amount: string;
  total?: boolean;
}) {
  const cells = (
    <>
      <dt>{label}</dt>
      <dd className="text-right font-bold tabular-nums">{amount}</dd>
    </>
  );
  return total ? (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 border-t border-[#c79000]/40 pt-2 font-bold">
      {cells}
    </div>
  ) : (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4">{cells}</div>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return <dl className="mt-2 max-w-xl space-y-2">{children}</dl>;
}

/** How the picked district's amount comes about, line by line. */
function DistrictSteps({ id, code }: { id: BillId; code: string }) {
  if (!districtChange(code, id)) {
    return id === 'sb5131' ? (
      <p className="mt-2">
        The bill does not change charter or tribal compact schools, and state files lack data
        for a few very small districts.
      </p>
    ) : (
      <p className="mt-2">State files have no data for it.</p>
    );
  }
  switch (id) {
    case 'sb5131':
      return <LevySteps parts={levyParts(code)!} />;
    case 'sb5116':
      return <RateSteps parts={rateParts(code)!} />;
    case 'sb5146':
      return <CostSteps parts={costParts(code)!} students={rateParts(code)!.students} />;
    case 'sb5107':
      return <BusSteps parts={busParts(code)!} />;
    case 'hb1114':
      return <ForestSteps parts={forestParts(code)!} />;
  }
}

/** Limits of $10M and up print with one decimal, smaller ones with two: theirs
    are often less than $100,000 apart. */
const hasSmallLimits = ({ limitNow, limitBill }: LevyParts) => Math.max(limitNow, limitBill) < 1e7;

function moneyFor(parts: LevyParts) {
  const small = hasSmallLimits(parts);
  return (n: number) => (small && n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : fmtMoney(n));
}

/** SB 5131: the levy first, then state levy aid. */
function LevySteps({ parts }: { parts: LevyParts }) {
  const money = moneyFor(parts);
  const { limitBill, maxAid } = parts;
  // Under a tenth of a percent of the limit, it is lost in the rounding.
  const shift = Math.abs(parts.shift) >= limitBill / 1000 ? parts.shift : 0;
  const amounts = [limitBill + maxAid - shift];
  if (maxAid > 0) amounts.push(-maxAid);
  if (shift !== 0) amounts.push(shift);
  const lines = hasSmallLimits(parts) ? addUp(...amounts) : addUpTo(1e5, ...amounts);
  return (
    <>
      <h5 className="mt-2 font-semibold">1. Local levy</h5>
      <Steps>
        <Step label="Voters approved" amount={money(parts.approved)} />
        <Step
          label={
            parts.perStudent ? (
              <Trans
                t="Limit now, {amount} per student"
                values={{ amount: wholeDollars(parts.perStudent) }}
              />
            ) : (
              <>Limit now, $2.50 per $1,000 of property value</>
            )
          }
          amount={money(parts.limitNow)}
        />
        {amounts.length === 1 && (
          <Step
            label={
              <Trans
                t="Limit under the bill, 30% of {amount} in main state funding"
                values={{ amount: money(parts.base) }}
              />
            }
            amount={money(limitBill)}
          />
        )}
      </Steps>
      {/* A list of its own: these lines add up, the ones above do not. */}
      {amounts.length > 1 && (
        <div className="mt-5">
          <Steps>
            <Step
              label={
                <Trans
                  t="30% of {amount} in main state funding"
                  values={{ amount: money(parts.base) }}
                />
              }
              amount={lines[0]}
            />
            {maxAid > 0 && <Step label="The most state levy aid it could get" amount={lines[1]} />}
            {shift > 0 && (
              <Step
                label="Paid to other districts to teach its high school students"
                amount={lines[amounts.length - 1]}
              />
            )}
            {shift < 0 && (
              <Step
                label="Paid by other districts to teach their high school students"
                amount={lines[amounts.length - 1]}
              />
            )}
            <Step label="Limit under the bill" amount={money(limitBill)} total />
          </Steps>
        </div>
      )}
      <p className="mt-3">
        <LevyReason parts={parts} />
      </p>
      <h5 className="mt-4 font-semibold">2. State levy aid</h5>
      {parts.leaNow > 0 || parts.leaBill > 0 ? (
        <Steps>
          <Step label="Aid now" amount={money(parts.leaNow)} />
          <Step label="Aid under the bill" amount={money(parts.leaBill)} />
        </Steps>
      ) : (
        <p className="mt-2">None now, and none under the bill.</p>
      )}
      <p className="mt-2">
        <AidReason parts={parts} />
      </p>
    </>
  );
}

/** SB 5116: the raise per student, times students, plus special education. */
function RateSteps({ parts }: { parts: RateParts }) {
  const now = BILL_RATES.currentLaw2027_28;
  const next = BILL_RATES.sb5116.general + BILL_RATES.sb5116.utilitiesInsurance;
  const [all, special, total] = addUp(parts.msoc, parts.sped);
  return (
    <Steps>
      <Step label="Per student now" amount={fmtMoneyCents(now)} />
      <Step label="Per student under the bill" amount={fmtMoneyCents(next)} />
      <Step label="More per student" amount={fmtMoneyCents(next - now)} total />
      <Step
        label={
          <Trans
            t="For {students} students"
            values={{ students: fmtInt(Math.round(parts.students)) }}
          />
        }
        amount={all}
      />
      {parts.sped > 0 && (
        <>
          <Step label="Special education" amount={special} />
          <Step label="Total for the district" amount={total} total />
        </>
      )}
    </Steps>
  );
}

/** SB 5146: what would be paid back, then the three parts together. */
function CostSteps({ parts, students }: { parts: CostParts; students: number }) {
  const { general, utilitiesInsurance } = BILL_RATES.sb5146;
  const raise = fmtMoneyCents(general + utilitiesInsurance - BILL_RATES.currentLaw2027_28);
  const paysBack = parts.reimbursement > 0;
  const atMost = paysBack && parts.rate + parts.averaging + parts.reimbursement > 0;
  // Whole students, or tenths where whole numbers would hide the difference.
  const tenths = students < 100 || Math.round(students) === Math.round(parts.averageStudents);
  const count = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: tenths ? 1 : 0 });

  // Other money worth less than $1,000 is left inside the line above it.
  const other = parts.other >= 1000 ? parts.other : 0;
  const sign = paysBack ? -1 : 1;
  const [spentText, coveredText, otherText] = addUp(
    parts.spent,
    sign * (parts.covered + parts.other - other),
    sign * other
  );
  const [rateText, averageText, paybackText, totalText] = addUp(
    parts.rate,
    parts.averaging,
    parts.reimbursement
  );
  // The amounts for grades 9-12 have an average of their own, so the count of
  // all students does not always explain which way the line goes.
  const push = Math.sign(parts.averageStudents - students);
  const explains = push !== 0 && push === Math.sign(parts.averaging);
  return (
    <>
      <h5 className="mt-2 font-semibold">1. Insurance and utilities the state would pay back</h5>
      <Steps>
        <Step label="Spent in 2025-26" amount={spentText} />
        <Step
          label={
            <Trans
              t="Covered by the bill, {amount} × {students} students"
              values={{
                amount: fmtMoneyCents(utilitiesInsurance),
                students: count(parts.averageStudents),
              }}
            />
          }
          amount={coveredText}
        />
        {other > 0 && <Step label="Covered by other state money" amount={otherText} />}
        {paysBack && <Step label="Paid back, at most" amount={paybackText} total />}
      </Steps>
      {!paysBack && (
        <p className="mt-3">
          The state money already covers what the district spent, so nothing would be paid back.
        </p>
      )}

      <h5 className="mt-4 font-semibold">2. Everything together</h5>
      <Steps>
        {paysBack && <Step label="Paid back, at most" amount={paybackText} />}
        <Step
          label={
            <Trans t="Amount per student goes up {amount}" values={{ amount: raise }} />
          }
          amount={rateText}
        />
        {Math.round(parts.averaging) !== 0 && (
          <Step label="Three-year average of students" amount={averageText} />
        )}
        {atMost ? (
          <Step label="Total, at most" amount={totalText} total />
        ) : (
          <Step label="Total for the district" amount={totalText} total />
        )}
      </Steps>
      {explains && (
        <p className="mt-3">
          {push < 0 ? (
            <>
              The district has more students now than its three-year average, so the average
              costs it money.
            </>
          ) : (
            <>
              The district has fewer students now than its three-year average, so the average
              brings it money.
            </>
          )}
        </p>
      )}
    </>
  );
}

/** SB 5107: transportation cost less the money for it. */
function BusSteps({ parts }: { parts: BusParts }) {
  const short = parts.excess > 0;
  // From `excess`, so that the last line is the amount at the top of the card.
  const [cost, revenue, excess] = addUp(
    parts.cost,
    short ? parts.excess - parts.cost : parts.revenue
  );
  if (parts.cost === 0) {
    return (
      <p className="mt-2">
        The district reported no transportation costs in 2025-26, so it would have nothing to
        ask for.
      </p>
    );
  }
  return (
    <>
      <Steps>
        <Step label="Spent on transportation in 2025-26" amount={cost} />
        <Step label="Transportation funding" amount={revenue} />
        {short && <Step label="Not covered" amount={excess} total />}
      </Steps>
      {short ? (
        <p className="mt-3">
          <strong>This is the most the district could ask for, not what it would get.</strong>{' '}
          <span>
            Each state budget would set the total for all districts. The state set aside $13
            million in 2024 and again in 2025.
          </span>
        </p>
      ) : (
        <p className="mt-3">
          Its funding covered its transportation costs, so it would have nothing to ask for.
        </p>
      )}
    </>
  );
}

/** HB 1114: forest money received, less what the district kept. */
function ForestSteps({ parts }: { parts: ForestParts }) {
  const { deducted, received, receivedBefore } = parts;
  // The two files can be a few dollars apart; that is not money kept.
  const kept = received - deducted;
  const keptSome = kept > received * 0.02;
  return (
    <>
      {received === 0 && deducted === 0 ? (
        <p className="mt-2">
          The district received no federal forest money in 2025-26, so nothing would change.
        </p>
      ) : (
        <Steps>
          {received >= deducted && (
            <Step label="Forest money received in 2025-26" amount={fmtMoneyFull(received)} />
          )}
          {keptSome && <Step label="Kept by the district" amount={fmtMoneyFull(-kept)} />}
          <Step
            label="Taken out by the state, which the bill would stop"
            amount={fmtMoneyFull(deducted)}
            total
          />
        </Steps>
      )}
      {(received > 0 || receivedBefore > 0) && (
        <p className="mt-3">
          <Trans
            t="The amount changes from year to year. In 2024-25 the district received {amount}."
            values={{ amount: fmtMoneyFull(receivedBefore) }}
          />
        </p>
      )}
    </>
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
            State levy aid is set to drop in 2028 under today&apos;s law, so the real
            gain in 2028 would be larger.
          </li>
        </>
      );
    case 'sb5116':
      return (
        <>
          <li>
            Today&apos;s amount for 2027-28 is the 2026-27 amount plus OSPI&apos;s 2.7%
            inflation estimate.
          </li>
          <li>
            Special education is paid as a share of the per-student amount, so it goes up
            too.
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
            The average is of 2023-24 to 2025-26. It helps districts losing students
            and costs growing ones.
          </li>
        </>
      );
    case 'sb5107':
      return (
        <>
          <li>
            Both amounts are from the year-end financial reports districts file with OSPI.
          </li>
          <li>
            Only some of these costs would count, such as rides for students in special
            education, in foster care or without stable housing.
          </li>
        </>
      );
    case 'hb1114':
      return (
        <>
          <li>The amount is the federal forest deduction in OSPI&apos;s August 2026 payment file.</li>
          <li>
            Today&apos;s law lets some districts, such as those with high poverty, keep some
            or all of this money.
          </li>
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
      <p className="mt-2 max-w-3xl text-ink-secondary">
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
                  <p className="mt-1 text-ink-secondary">{bill.summary}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
