'use client';

/**
 * The levy card in the Policy Simulator.
 *
 * One idea, told in order:
 *   1. voters approve a levy, but state law caps what a district collects;
 *   2. this district's three amounts today - the lowest one wins;
 *   3. two sliders to try other limits;
 *   4. before and after, in plain words, with the key numbers;
 *   5. why the same limits land differently on rich and poor districts;
 *   6. the law and the data, folded away.
 *
 * All maths lives in lib/levy-limits.ts. This file only draws it.
 */
import { useState, type ReactNode } from 'react';
import levyData from '@/data/levy.json';
import districtsData from '@/data/districts.json';
import Trans from '@/components/Trans';
import { fmtInt, fmtMoney, fmtMoneyCents, fmtMoneyFull } from '@/lib/format';
import { simulatorControl } from '@/lib/simulator-config';
import {
  LEVY_COLLECTION_YEAR,
  PER_PUPIL_CAP_2031,
  RATE_CAP,
  RATE_CAP_MAX,
  RATE_CAP_STEP,
  STANDARD_PER_PUPIL_CAP,
  currentLaw,
  currentPerPupilCap,
  levyScenario,
  type LevyConstraint,
} from '@/lib/levy-limits';

type LevyRecord = (typeof levyData.districts)[keyof typeof levyData.districts];
const LEVY = levyData.districts as Record<string, LevyRecord>;

/** "Tacoma School District" -> "Tacoma". */
export function shortName(name: string) {
  const short = name
    .replace(/ School District(?: No\.| #)? ?\d*$/i, '') // "Seattle School District No. 1" -> "Seattle"
    .replace(/ School District (\(.+\))$/, ' $1') // keeps the county: two districts are named "East Valley"
    .replace(/ Public Schools$/, '');
  // One source row is all capitals ("CASHMERE SCHOOL DISTRICT").
  return short === short.toUpperCase() ? short.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : short;
}

const NAMES = new Map(districtsData.districts.map((d) => [d.code, shortName(d.name)]));

// One meaning per color, everywhere on this card (checked for color-blind
// separation). Red also gets stripes, so it never relies on color alone.
const BLUE = '#256abf'; // can be collected today
const GREEN = '#2fa866'; // newly collectible in the scenario
const RED = '#c0302c'; // approved by voters, but over a limit
const RED_FILL = `repeating-linear-gradient(135deg, ${RED} 0 7px, #9e2421 7px 10px)`;
const GRAY = '#c3c2b7'; // legal room voters have not used

const PER_PUPIL_MAX = simulatorControl('levyPerPupil')!.max;
const SLIDER_STEPS = 1000;

/** CY2027 -> "2026-27": districts budget a collection year into that school year. */
function schoolYearOf(calendarYear: number) {
  return `${calendarYear - 1}-${String(calendarYear).slice(-2)}`;
}
const SCHOOL_YEAR = schoolYearOf(LEVY_COLLECTION_YEAR);
const YEAR = String(LEVY_COLLECTION_YEAR);

/** Labels for the three amounts. (A switch, so the translation collector sees each string.) */
function limitLabel(id: LevyConstraint) {
  switch (id) {
    case 'approved':
      return 'Voter-approved levy';
    case 'rate':
      return 'Property tax rate limit';
    default:
      return 'Per-student limit';
  }
}

/** The limit(s) holding a levy back, as words that fit mid-sentence. */
function limitPhrase(binding: LevyConstraint[]) {
  const limits = binding.filter((b) => b !== 'approved');
  if (limits.length === 2) return 'both the per-student limit and the property tax rate limit';
  if (limits[0] === 'rate') return 'the property tax rate limit';
  if (limits[0] === 'perPupil') return 'the per-student limit';
  return 'the amount voters approved';
}

const money = (n: number) => <strong className="text-ink">{fmtMoney(n)}</strong>;

export type LevyCardDistrict = {
  code: string;
  /** Short name: "Tacoma". */
  name: string;
  /** 2024-25 general fund revenue. */
  revenue: number;
  levy: LevyRecord | null;
};

export default function LevyCard({
  index,
  label,
  icon,
  bill,
  district,
  perPupilCap,
  rateCap,
  onChange,
  onReset,
}: {
  index: number;
  label: string;
  icon: ReactNode;
  bill: ReactNode;
  district: LevyCardDistrict | null;
  /** The per-student cap slider (the cap for districts under 40,000). */
  perPupilCap: number;
  /** The rate cap slider, dollars per $1,000. */
  rateCap: number;
  onChange: (patch: { levyPerPupil?: number; levyRate?: number }) => void;
  onReset: () => void;
}) {
  // Any change from current law, anywhere in the state, is a hypothetical.
  const changed = perPupilCap !== STANDARD_PER_PUPIL_CAP || rateCap !== RATE_CAP;

  // Seattle has its own higher cap today. Its slider starts there.
  const ownCap = district ? currentPerPupilCap(district.code) : STANDARD_PER_PUPIL_CAP;
  const shownCap = Math.max(perPupilCap, ownCap);
  const capPosition = Math.round(
    ((shownCap - ownCap) / (PER_PUPIL_MAX - ownCap)) * SLIDER_STEPS
  );
  const capMarkers =
    PER_PUPIL_CAP_2031 > ownCap
      ? [
          {
            pct: ((PER_PUPIL_CAP_2031 - ownCap) / (PER_PUPIL_MAX - ownCap)) * 100,
            label: (
              <Trans
                t="{year} law: {cap}"
                values={{ year: '2031', cap: fmtMoneyFull(PER_PUPIL_CAP_2031) }}
              />
            ),
          },
        ]
      : [];

  const levy = district?.levy ?? null;
  const name = district?.name ?? '';
  const law = currentLaw(district?.code ?? '');
  const s = levy ? levyScenario(levy, law, { perPupilCap, rateCap }) : null;
  // Did THIS district's limits move? (Seattle's does not until the slider passes its own cap.)
  const movedHere = !!s && (shownCap !== ownCap || rateCap !== RATE_CAP);

  return (
    <section className="card p-5 md:p-6" aria-labelledby="levy-card-title">
      {/* 1. The message: what voters approved vs what the law lets schools collect. */}
      <div className="flex items-start gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: changed ? BLUE : `${BLUE}18`, color: changed ? '#fff' : BLUE }}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-secondary">
            {index}. {label}
          </p>
          <h2 id="levy-card-title" className="mt-1 text-xl md:text-2xl font-bold leading-snug">
            Voters approved the funding. State law limits how much schools can collect.
          </h2>
          <p className="mt-2 text-sm text-ink-secondary">{bill}</p>
        </div>
      </div>

      <div className="mt-4 space-y-2 text-ink-secondary">
        <p>Washington State limits local school levy collections in two ways:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong className="text-ink">Per-student cap.</strong> How much a school
            district can collect for each student.
          </li>
          <li>
            <strong className="text-ink">Property tax rate cap.</strong> How much it can
            collect for each $1,000 of property value.
          </li>
        </ul>
        <p>
          A district can collect only the smallest of three amounts: what its voters
          approved, its per-student limit, or its property tax rate limit.
        </p>
      </div>

      {/* 2. This district today. */}
      {district && !levy && (
        <p className="mt-5 rounded-lg bg-paper p-4 text-sm text-ink-secondary">
          <Trans
            t="{name} has no local levy: charter schools and tribal compact schools cannot levy local property taxes, so these limits do not apply to it."
            values={{ name }}
          />
        </p>
      )}
      {s && (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-lg font-bold">
            <Trans t="{name} under current law" values={{ name }} />
          </h3>
          <p className="text-sm text-ink-muted">
            <Trans
              t="{year} levy collections ({schoolYear} school year)"
              values={{ year: YEAR, schoolYear: SCHOOL_YEAR }}
            />
          </p>
          <LimitBars limits={s.now} />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <BigStat fill={BLUE} label="Current collectible levy" value={fmtMoney(s.now.collectible)} />
            <BigStat
              fill={RED_FILL}
              label="Voter-approved funding that cannot be collected"
              value={fmtMoney(s.now.uncollectible)}
            />
          </div>
          <p className="mt-3 text-sm text-ink-secondary">
            {s.now.approved === 0 ? (
              <Trans
                t="{name}'s voters have not approved an enrichment levy for {year}, so it has nothing to collect. The limits matter only once voters approve one."
                values={{ name, year: YEAR }}
              />
            ) : s.now.uncollectible > 0.5 ? (
              <Trans
                t="{name}'s voters approved {approved}, but {limit} is lower, at {collectible}. A district collects only the lowest of the three amounts."
                values={{
                  name,
                  approved: money(s.now.approved),
                  limit: limitPhrase(s.now.binding),
                  collectible: money(s.now.collectible),
                }}
              />
            ) : (
              <Trans
                t="{name} can collect all {approved} its voters approved: both legal limits are higher."
                values={{ name, approved: money(s.now.approved) }}
              />
            )}
          </p>
        </div>
      )}

      {/* 3. Two sliders, one per limit. */}
      <div className="mt-6 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold">Try different limits</h3>
          {changed && (
            <span className="rounded-full bg-[#fff4e5] px-2.5 py-1 text-xs font-semibold text-[#7a4a00]">
              Hypothetical policy scenario - not enacted law
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-ink-secondary">
          Each slider changes one limit. Everything below updates as you move it.
        </p>

        <LimitSlider
          id="levyPerPupil"
          label="Per-student levy cap"
          readout={`${fmtMoneyFull(shownCap)} per student`}
          min={0}
          max={SLIDER_STEPS}
          step={1}
          value={capPosition}
          onValue={(position) =>
            onChange({
              // Back at the left end means current law for everyone.
              levyPerPupil:
                position <= 0
                  ? STANDARD_PER_PUPIL_CAP
                  : ownCap + (position / SLIDER_STEPS) * (PER_PUPIL_MAX - ownCap),
            })
          }
          startLabel={<Trans t="Today ({cap} per student)" values={{ cap: fmtMoneyFull(ownCap) }} />}
          endLabel={`${fmtMoneyFull(PER_PUPIL_MAX)} per student`}
          markers={capMarkers}
          effect={s && <CapEffect which="perPupil" s={s} name={name} ownCap={ownCap} levy={levy!} />}
        />

        <LimitSlider
          id="levyRate"
          label="Property tax rate cap"
          readout={`${fmtMoneyCents(rateCap)} per $1,000 of property value`}
          // Whole cents, so $0.05 steps never pick up float noise (2.5500000001).
          min={Math.round(RATE_CAP * 100)}
          max={Math.round(RATE_CAP_MAX * 100)}
          step={Math.round(RATE_CAP_STEP * 100)}
          value={Math.round(rateCap * 100)}
          onValue={(cents) => onChange({ levyRate: cents / 100 })}
          startLabel={<Trans t="Today ({rate} per $1,000)" values={{ rate: fmtMoneyCents(RATE_CAP) }} />}
          endLabel={`${fmtMoneyCents(RATE_CAP_MAX)} per $1,000`}
          markers={[]}
          effect={s && <CapEffect which="rate" s={s} name={name} ownCap={ownCap} levy={levy!} />}
        />

        <button
          type="button"
          onClick={onReset}
          disabled={!changed}
          className="mt-5 rounded-lg border border-line px-4 py-2 text-sm font-semibold text-accent hover:border-accent disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:border-line"
        >
          Reset to current law
        </button>
      </div>

      {/* 4. Before and after, what it means, and the numbers. */}
      {s && s.now.approved > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-lg font-bold">Before and after</h3>
          <p className="text-sm text-ink-muted">
            <Trans
              t="Both bars use the same scale: the full {approved} voters approved."
              values={{ approved: fmtMoney(s.now.approved) }}
            />
          </p>
          <StackBar
            title="Current law"
            total={s.now.approved}
            segments={[
              { label: 'Can be collected', amount: s.now.collectible, fill: BLUE, light: false },
              { label: 'Cannot be collected', amount: s.now.uncollectible, fill: RED_FILL, light: false },
            ]}
          />
          <StackBar
            title={changed ? 'Your scenario (hypothetical)' : 'Your scenario'}
            total={s.now.approved}
            segments={[
              { label: 'Already collectible', amount: s.now.collectible, fill: BLUE, light: false },
              { label: 'Newly collectible', amount: s.additional, fill: GREEN, light: true },
              { label: 'Still cannot be collected', amount: s.next.uncollectible, fill: RED_FILL, light: false },
            ]}
          />
        </div>
      )}

      {s && (
        <div className="mt-5 rounded-lg bg-paper p-4">
          <h3 className="font-bold">What this means</h3>
          <Story s={s} name={name} movedHere={movedHere} perPupilMoved={shownCap !== ownCap} />
        </div>
      )}

      {s && s.now.approved > 0 && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Kpi label="Current collectible levy" value={fmtMoney(s.now.collectible)} />
            <Kpi
              label="Additional revenue"
              value={s.additional > 0.5 ? `+${fmtMoney(s.additional)}` : fmtMoney(0)}
              good={s.additional > 0.5}
            />
            <Kpi label="Total collectible under your scenario" value={fmtMoney(s.next.collectible)} />
            <Kpi label="Remaining uncollectible levy" value={fmtMoney(s.next.uncollectible)} />
            <Kpi
              label="Share of voter-approved levy collectible"
              value={`${(100 * (s.shareCollectible ?? 0)).toFixed(1)}%`}
            />
            <Kpi label="Projected district revenue" value={fmtMoney(district!.revenue + s.additional)} />
            <Kpi
              label="Change in district revenue"
              value={
                district!.revenue > 0
                  ? `${s.additional > 0.5 ? '+' : ''}${((100 * s.additional) / district!.revenue).toFixed(2)}%`
                  : '-'
              }
              good={s.additional > 0.5}
            />
          </div>
          {/* District-wide above; per student here, kept apart on purpose. */}
          <p className="mt-3 text-sm text-ink-secondary">
            <Trans
              t="Per student: {now} collectible today, {next} in your scenario, of {approved} approved."
              values={{
                now: money(s.now.collectible / levy!.enrollment),
                next: money(s.next.collectible / levy!.enrollment),
                approved: money(s.now.approved / levy!.enrollment),
              }}
            />
          </p>
          <p className="mt-2 text-xs text-ink-muted">
            Additional revenue is levy money voters already approved that the new
            limits would let the district collect. The school board still sets the
            final levy, and final property values change the exact amount.
            District revenue is 2024-25 general fund revenue plus that additional levy.
          </p>
        </>
      )}

      {/* 5. Same limits, different districts. */}
      <Equity selected={levy ? district!.code : null} perPupilCap={perPupilCap} rateCap={rateCap} />

      {/* 6. The law and the data. */}
      <HowCalculated />
    </section>
  );
}

/** The three amounts on one scale. Blue = can be collected; the lowest wins. */
function LimitBars({ limits }: { limits: ReturnType<typeof levyScenario>['now'] }) {
  const rows: [LevyConstraint, number][] = [
    ['approved', limits.approved],
    ['rate', limits.rateLimit],
    ['perPupil', limits.perPupilLimit],
  ];
  const scale = Math.max(...rows.map(([, amount]) => amount)) || 1;
  const pct = (v: number) => `${(100 * v) / scale}%`;
  return (
    <>
      <ul className="mt-4 space-y-3">
        {rows.map(([id, amount]) => {
          const lowest = limits.binding.includes(id);
          const collectible = Math.min(amount, limits.collectible);
          const over = amount - collectible;
          return (
            <li key={id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold text-ink">
                  {limitLabel(id)}
                  {lowest && amount > 0 && (
                    <span className="ml-2 inline-block rounded-full bg-accent-wash px-2 py-0.5 text-xs font-semibold text-accent-deep">
                      {id === 'approved'
                        ? 'Lowest: all of it can be collected'
                        : 'Lowest: this sets what it can collect'}
                    </span>
                  )}
                </span>
                <span className="font-bold tabular-nums">{fmtMoney(amount)}</span>
              </div>
              <div className="mt-1 flex h-5 w-full gap-0.5 rounded bg-paper" aria-hidden>
                <div className="h-full rounded-l" style={{ width: pct(collectible), background: BLUE }} />
                {over > 0.5 && (
                  <div
                    className="h-full rounded-r"
                    style={{ width: pct(over), background: id === 'approved' ? RED_FILL : GRAY }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-ink-muted">
        Blue is what can be collected. Red is approved money over a limit. Gray is
        legal room voters have not used.
      </p>
    </>
  );
}

function BigStat({ fill, label, value }: { fill: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line p-3">
      <span className="h-8 w-2 shrink-0 rounded" style={{ background: fill }} aria-hidden />
      <div>
        <p className="text-xs font-semibold text-ink-secondary">{label}</p>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function Kpi({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className={`mt-0.5 text-lg font-bold tabular-nums ${good ? 'text-good' : ''}`}>{value}</p>
    </div>
  );
}

/** One slider with its readout, end labels, schedule markers and what it does here. */
function LimitSlider({
  id,
  label,
  readout,
  min,
  max,
  step,
  value,
  onValue,
  startLabel,
  endLabel,
  markers,
  effect,
}: {
  id: string;
  label: string;
  readout: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onValue: (value: number) => void;
  startLabel: ReactNode;
  endLabel: string;
  markers: { pct: number; label: ReactNode }[];
  effect: ReactNode;
}) {
  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <span className="text-lg font-bold tabular-nums" style={{ color: BLUE }}>
          {readout}
        </span>
      </div>
      <div className="relative mt-2">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={readout}
          onChange={(event) => onValue(Number(event.currentTarget.value))}
          className="range-slider w-full"
          style={
            {
              '--track-color': BLUE,
              '--fill': `${(value - min) / (max - min)}`,
            } as React.CSSProperties
          }
        />
        {markers.map((marker) => (
          <div
            key={marker.pct}
            className="pointer-events-none absolute top-[26px] flex -translate-x-1/2 flex-col items-center"
            style={{ left: `${marker.pct}%` }}
          >
            <div className="h-1.5 w-0.5" style={{ backgroundColor: BLUE }} />
            <span className="mt-0.5 whitespace-nowrap text-[10px] font-semibold text-accent-deep">
              {marker.label}
            </span>
          </div>
        ))}
      </div>
      <div className={`flex justify-between text-xs text-ink-muted ${markers.length ? 'mt-6' : 'mt-1'}`}>
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
      {effect && <p className="mt-2 text-sm text-ink-secondary">{effect}</p>}
    </div>
  );
}

type Scenario = ReturnType<typeof levyScenario>;

/** Under each slider: how far that cap can help this district before another limit takes over. */
function CapEffect({
  which,
  s,
  name,
  ownCap,
  levy,
}: {
  which: LevyConstraint;
  s: Scenario;
  name: string;
  ownCap: number;
  levy: LevyRecord;
}) {
  const n = s.next;
  if (n.approved === 0) {
    return (
      <Trans
        t="For {name}, neither cap changes what it collects: its voters have not approved a levy."
        values={{ name }}
      />
    );
  }
  if (which === 'perPupil') {
    // The most this cap can unlock is whatever the other two amounts allow.
    const other = Math.min(n.approved, n.rateLimit);
    const capWhereItStops = other / levy.enrollment;
    const limit = n.approved <= n.rateLimit ? 'the amount voters approved' : 'the property tax rate limit';
    return capWhereItStops <= ownCap + 0.005 ? (
      <Trans t="For {name}, this cap makes no difference at these settings: {limit} is lower." values={{ name, limit }} />
    ) : (
      <Trans
        t="For {name}, this cap matters up to {cap} per student. Above that, {limit} is lower."
        values={{ name, cap: <strong className="text-ink">{fmtMoneyFull(capWhereItStops)}</strong>, limit }}
      />
    );
  }
  const other = Math.min(n.approved, n.perPupilLimit);
  const rateWhereItStops = other / (levy.av / 1000);
  const limit = n.approved <= n.perPupilLimit ? 'the amount voters approved' : 'the per-student limit';
  return rateWhereItStops <= RATE_CAP + 0.00005 ? (
    <Trans t="For {name}, this cap makes no difference at these settings: {limit} is lower." values={{ name, limit }} />
  ) : (
    <Trans
      t="For {name}, this cap matters up to {rate} per $1,000. Above that, {limit} is lower."
      values={{ name, rate: <strong className="text-ink">{fmtMoneyCents(rateWhereItStops)}</strong>, limit }}
    />
  );
}

/** The plain-English story of the scenario, a sentence at a time. */
function Story({
  s,
  name,
  movedHere,
  perPupilMoved,
}: {
  s: Scenario;
  name: string;
  movedHere: boolean;
  perPupilMoved: boolean;
}) {
  const { now, next } = s;
  const lines: ReactNode[] = [];

  if (now.approved === 0) {
    lines.push(
      <Trans
        t="{name}'s voters have not approved an enrichment levy for {year}. The limits let it ask voters for up to {legal}, but no money arrives unless voters approve a levy."
        values={{ name, year: YEAR, legal: money(next.legalLimit) }}
      />
    );
  } else {
    lines.push(
      now.uncollectible > 0.5 ? (
        <Trans
          t="{name} voters approved {approved} in local school funding. Under the current legal limits, the district can collect only {collectible}."
          values={{ name, approved: money(now.approved), collectible: money(now.collectible) }}
        />
      ) : (
        <Trans
          t="{name} voters approved {approved} in local school funding, and the district can collect all of it under current law."
          values={{ name, approved: money(now.approved) }}
        />
      )
    );

    if (!movedHere) {
      if (now.uncollectible > 0.5) lines.push('Move either slider to see which limit gives way first.');
    } else {
      const rateMoved = next.rateLimit !== now.rateLimit;
      const change =
        perPupilMoved && rateMoved
          ? 'Raising both caps'
          : perPupilMoved
            ? 'Raising the per-student cap'
            : 'Raising the property tax rate cap';

      if (s.additional > 0.5) {
        lines.push(
          <Trans
            t="{change} lets {name} collect about {additional} more of what voters already approved."
            values={{ change, name, additional: money(s.additional) }}
          />
        );
        // Which limit stops it now?
        if (next.uncollectible > 0.5) {
          const limits = next.binding.filter((b) => b !== 'approved');
          lines.push(
            limits.length === 2
              ? 'Both limits now stop at the same amount, so raising only one of them adds nothing.'
              : limits[0] === 'rate'
                ? 'Raising the per-student cap further will not add anything, because the district has reached the property tax rate limit.'
                : 'Raising the property tax rate cap further will not add anything, because the per-student limit now holds it back.'
          );
        }
      } else if (now.uncollectible > 0.5) {
        lines.push(
          <Trans
            t="{change} does not help {name}: {limit} still holds it at {collectible}."
            values={{ change, name, limit: limitPhrase(next.binding), collectible: money(next.collectible) }}
          />
        );
      } else {
        lines.push(
          <Trans
            t="{name} already collects everything its voters approved, so higher limits add nothing it can collect now."
            values={{ name }}
          />
        );
      }

      if (next.uncollectible > 0.5) {
        lines.push(
          <Trans
            t="{remaining} of what voters approved still cannot be collected."
            values={{ remaining: money(next.uncollectible) }}
          />
        );
      } else if (now.uncollectible > 0.5) {
        lines.push(
          'The district can now collect the full amount approved by voters. Collecting additional levy revenue beyond this amount would require additional voter authorization.'
        );
      }

      // Legal room is not money: say so plainly.
      if (s.needsVote > 0.5) {
        lines.push(
          <Trans
            t="The new limits would also let {name} levy up to {room} more than its voters approved. That is legal room, not money: it arrives only if voters approve a bigger levy."
            values={{ name, room: money(s.needsVote) }}
          />
        );
      }
    }
  }

  return (
    <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
      {lines.map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}

/** A bar split into labeled pieces. Amounts sit on the bar and again below it. */
function StackBar({
  title,
  total,
  segments,
}: {
  title: string;
  total: number;
  segments: { label: string; amount: number; fill: string; light: boolean }[];
}) {
  const shown = segments.filter((seg) => seg.amount > 0.5);
  const pct = (v: number) => (100 * v) / (total || 1);
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold text-ink">{title}</p>
      <div className="mt-1 flex h-9 w-full gap-0.5" aria-hidden>
        {shown.map((seg, i) => (
          <div
            key={seg.label}
            className={`flex h-full items-center justify-center overflow-hidden text-xs font-bold tabular-nums ${
              i === 0 ? 'rounded-l' : ''
            } ${i === shown.length - 1 ? 'rounded-r' : ''} ${seg.light ? 'text-ink' : 'text-white'}`}
            style={{ width: `${pct(seg.amount)}%`, background: seg.fill }}
          >
            {pct(seg.amount) >= 14 && fmtMoney(seg.amount)}
          </div>
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
        {shown.map((seg) => (
          <li key={seg.label} className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: seg.fill }} aria-hidden />
            {seg.label} <strong className="tabular-nums text-ink">{fmtMoney(seg.amount)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/*
  The comparison table's default columns: the districts of 10,000+ students
  with the most and the least property value per student (Seattle and Yakima
  today). Worked out from the data, so it follows the data.
*/
// Only the site's districts: levy.json also holds a statewide total row
// (00000) and two codes the site does not list.
const DISTRICT_LEVY = Object.entries(LEVY).filter(([code]) => NAMES.has(code));
const BY_WEALTH = DISTRICT_LEVY.filter(([, d]) => d.enrollment >= 10_000)
  .sort(([, a], [, b]) => a.av / a.enrollment - b.av / b.enrollment)
  .map(([code]) => code);
const LEVY_CODES = DISTRICT_LEVY.map(([code]) => code).sort((a, b) =>
  (NAMES.get(a) ?? a).localeCompare(NAMES.get(b) ?? b)
);

/** Same limits, different districts: why property wealth decides which limit binds. */
function Equity({
  selected,
  perPupilCap,
  rateCap,
}: {
  selected: string | null;
  perPupilCap: number;
  rateCap: number;
}) {
  const [picked, setPicked] = useState<[string | null, string | null]>([null, null]);
  const pool = BY_WEALTH.filter((code) => code !== selected);
  const compare = [picked[0] ?? pool[pool.length - 1], picked[1] ?? pool[0]];
  const columns = [selected, ...compare].filter((code): code is string => !!code);

  // Where the two limits cross: below this much property per student the rate limit is the lower one.
  const switchPoint = (perPupilCap / rateCap) * 1000;
  const below = DISTRICT_LEVY.filter(([, d]) => d.av / d.enrollment < switchPoint).length;

  const rows = columns.map((code) => {
    const d = LEVY[code];
    const s = levyScenario(d, currentLaw(code), { perPupilCap, rateCap });
    return { code, d, s };
  });
  const perStudent = (n: number, d: LevyRecord) => fmtMoneyFull(n / d.enrollment);

  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="text-lg font-bold">Why the Same Levy Limits Affect Districts Differently</h3>
      <p className="mt-1 text-sm text-ink-secondary">
        The same tax rate raises more money per student where property is worth more
        per student. So the same two limits hold districts back in different ways:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
        <li>
          Where property value per student is low, the property tax rate limit is
          the lower of the two limits.
        </li>
        <li>Where it is high, the per-student limit is lower, and the rate cap rarely matters.</li>
      </ul>
      <p className="mt-2 text-sm text-ink-secondary">
        <Trans
          t="At these limits the switch point is {amount} of property per student. {below} of {total} districts are below it."
          values={{
            amount: <strong className="text-ink">{fmtMoney(switchPoint)}</strong>,
            below: fmtInt(below),
            total: fmtInt(DISTRICT_LEVY.length),
          }}
        />
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-line text-left align-bottom">
              <th className="py-2 pr-3 font-semibold text-ink-muted">
                <span className="sr-only">Measure</span>
              </th>
              {rows.map(({ code }, i) => {
                const slot = selected ? i - 1 : i;
                return (
                  <th key={`${code}-${i}`} className="py-2 pr-3 font-bold">
                    {slot < 0 ? (
                      <span data-no-translate>{NAMES.get(code)}</span>
                    ) : (
                      <select
                        aria-label="Compare with"
                        value={code}
                        onChange={(event) => {
                          const next = [...picked] as [string | null, string | null];
                          next[slot] = event.currentTarget.value;
                          setPicked(next);
                        }}
                        className="max-w-[11rem] rounded border border-line bg-surface px-1.5 py-1 font-bold"
                        data-no-translate
                      >
                        {LEVY_CODES.map((option) => (
                          <option key={option} value={option}>
                            {NAMES.get(option)}
                          </option>
                        ))}
                      </select>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <EquityRow label="Property value per student">
              {rows.map(({ d }, i) => (
                <td key={i} className="py-2 pr-3 font-semibold">{fmtMoney(d.av / d.enrollment)}</td>
              ))}
            </EquityRow>
            <EquityRow label="Most it can collect per student, current law">
              {rows.map(({ d, s }, i) => (
                <td key={i} className="py-2 pr-3">{perStudent(s.now.legalLimit, d)}</td>
              ))}
            </EquityRow>
            <EquityRow label="Most it can collect per student, your scenario">
              {rows.map(({ d, s }, i) => (
                <td key={i} className="py-2 pr-3 font-semibold">{perStudent(s.next.legalLimit, d)}</td>
              ))}
            </EquityRow>
            <EquityRow label="Extra levy room from your scenario">
              {rows.map(({ d, s }, i) => {
                const room = s.next.legalLimit - s.now.legalLimit;
                return (
                  <td key={i} className="py-2 pr-3">
                    {room > 0.5 ? `+${fmtMoney(room)}` : fmtMoney(0)}
                    <span className="block text-xs text-ink-muted">
                      {`${(room > 0.5 ? '+' : '') + perStudent(room, d)} per student`}
                    </span>
                  </td>
                );
              })}
            </EquityRow>
            <EquityRow label="Local Effort Assistance (LEA), held constant">
              {rows.map(({ d }, i) => (
                <td key={i} className="py-2 pr-3">
                  {d.payableLea > 0 ? (
                    <>
                      {fmtMoney(d.payableLea)}
                      <span className="block text-xs text-ink-muted">
                        {`${perStudent(d.payableLea, d)} per student`}
                      </span>
                    </>
                  ) : (
                    'None'
                  )}
                </td>
              ))}
            </EquityRow>
            <EquityRow label="What limits it in your scenario">
              {rows.map(({ s }, i) => (
                <td key={i} className="py-2 pr-3">
                  {s.next.approved === 0
                    ? 'No levy approved'
                    : limitLabel(s.next.binding.find((b) => b !== 'approved') ?? 'approved')}
                  {s.next.uncollectible > 0.5 && (
                    <span className="block text-xs text-ink-muted">
                      <Trans
                        t="{amount} approved but not collectible"
                        values={{ amount: fmtMoney(s.next.uncollectible) }}
                      />
                    </span>
                  )}
                </td>
              ))}
            </EquityRow>
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-ink-muted">
        LEA is held constant. It is state money for districts with less property
        wealth, figured from property value and the levy rate up to $1.50 per $1,000.
        Neither limit here can push an LEA district below $1.50 per $1,000, so these
        sliders do not change it. If districts asked voters for bigger levies in
        response, LEA could change; that is not modeled.
      </p>
      <p className="mt-2 text-xs text-ink-muted">
        A higher limit is permission to tax, not new money. On its own it does not
        close the gaps between state funding and school costs shown elsewhere on
        this page.
      </p>
    </div>
  );
}

function EquityRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr className="border-b border-line align-top">
      <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-secondary">
        {label}
      </th>
      {children}
    </tr>
  );
}

/** The law and the data behind every number above, for readers who want it. */
function HowCalculated() {
  return (
    <details className="mt-6 border-t border-line pt-4">
      <summary className="cursor-pointer font-semibold text-accent">
        How Are These Limits Calculated?
      </summary>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-secondary">
        <li>
          <strong className="text-ink">The law.</strong>{' '}
          <a className="font-semibold text-accent underline underline-offset-2" href="https://app.leg.wa.gov/rcw/default.aspx?cite=84.52.0531" target="_blank" rel="noopener noreferrer">
            RCW 84.52.0531
          </a>
          , as amended by{' '}
          <a className="font-semibold text-accent underline underline-offset-2" href="https://app.leg.wa.gov/billsummary?BillNumber=2049&Year=2025" target="_blank" rel="noopener noreferrer">
            ESHB 2049 (2025)
          </a>{' '}
          (Chapter 404, Laws of 2025, effective July 27, 2025).
        </li>
        <li>
          <strong className="text-ink">Collection year.</strong> Calendar 2027, which
          districts budget into the 2026-27 school year.
        </li>
        <li>
          <strong className="text-ink">Per-student caps for 2027.</strong> $4,134.96 for
          districts under 40,000 students and $4,704.17 for districts of 40,000 or more
          (only Seattle). OSPI raised the 2026 caps ($3,838.26 and $4,505.91) by
          Seattle-area inflation of 4.4%, plus 3.33 percentage points for districts
          under 40,000 students.
        </li>
        <li>
          <strong className="text-ink">Scheduled caps.</strong> For 2028 to 2030, each
          year&apos;s cap is the last one plus inflation (plus 3.33 points for districts
          under 40,000), so the dollar amounts are not known yet. From 2031, one cap of
          $5,035 applies to every district, rising with inflation from 2032.
        </li>
        <li>
          <strong className="text-ink">Property tax rate cap.</strong> $2.50 per $1,000 of
          assessed value. The statute does not adjust it for inflation.
        </li>
        <li>
          <strong className="text-ink">Enrollment.</strong> Annual average full-time
          equivalent students in the prior school year (2025-26), adjusted for students
          who attend school in another district.
        </li>
        <li>
          <strong className="text-ink">Property value.</strong> OSPI&apos;s latest actual
          assessed value (assessed in 2025 for taxes due in 2026), carried forward to
          2027. Actual 2027 values will differ.
        </li>
        <li>
          <strong className="text-ink">Voter-approved levy.</strong> OSPI&apos;s
          &ldquo;Voter Approved&rdquo; sheet, updated October 7, 2026, including the
          February 10 and April 28, 2026 elections.
        </li>
        <li>
          <strong className="text-ink">District revenue.</strong> 2024-25 general fund
          revenue (OSPI F-196).
        </li>
        <li>
          <strong className="text-ink">Data.</strong>{' '}
          <a className="font-semibold text-accent underline underline-offset-2" href={levyData.sources.workbook} target="_blank" rel="noopener noreferrer">
            OSPI&apos;s 2027 levy projection workbook
          </a>{' '}
          (version of October 19, 2026), downloaded November 17, 2026. Statute text
          checked December 14, 2026.
        </li>
        <li>
          <strong className="text-ink">Method.</strong> Per-student limit = enrollment ×
          per-student cap. Property tax rate limit = assessed value ÷ 1,000 × rate cap.
          Collectible levy = the smallest of the voter-approved levy and the two limits.
          Additional revenue = collectible in your scenario minus collectible today.
          Remaining uncollectible = voter-approved levy minus collectible in your
          scenario. Exact source figures are used; only the display is rounded.
        </li>
        <li>
          <strong className="text-ink">Not modeled.</strong> Final levies certified by
          county assessors, unpaid taxes, audit-based reductions under RCW 43.09.2856,
          and how districts or voters might respond to new limits.
        </li>
      </ul>
    </details>
  );
}
