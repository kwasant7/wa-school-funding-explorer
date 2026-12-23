'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ANALYSIS_YEAR, District, LATEST, districtCount, yearData } from '@/lib/data';
import EnrollmentPriceCharts, {
  EnrollmentPriceIntro,
  type StatewideCosts,
} from '@/components/EnrollmentPriceCharts';
import StatTile from '@/components/StatTile';
import { districtCountNote } from '@/components/districtCountNote';
import SourceShareBar from '@/components/charts/SourceShareBar';
import CountUp from '@/components/interactive/CountUp';
import DistrictQuickFind from '@/components/interactive/DistrictQuickFind';
import SchoolBuilder from '@/components/interactive/SchoolBuilder';
import ClassSizeViz from '@/components/interactive/ClassSizeViz';
import FundingJourney from '@/components/interactive/FundingJourney';
import { useAssistantDistrict, useAssistantYear } from '@/lib/assistant/store';
import { yearData as yearDataFor } from '@/lib/data';
import { isStatewide, selectionRecord } from '@/lib/statewide-selection';
import {
  DEFAULT_DISTRICT_CODE,
  STATEWIDE_CODE,
  initialDistrictCode,
  writeSelectedDistrict,
} from '@/lib/selected-district';

/** Names the year the formula walkthrough uses when it is not the year on screen. */
function ModelYearNote({ year }: { year: string }) {
  return (
    <p className="mt-2 text-sm text-ink-muted">
      The formula sections below use {year}, the latest year with the
      state&apos;s final allocation figures.
    </p>
  );
}

export default function HomeExplainer({
  statewideCosts,
}: {
  /** Added up on the server from every district's figures. */
  statewideCosts: StatewideCosts;
}) {
  const [year, setYear] = useState(LATEST);
  /*
    Opens on the default district rather than on none, so the page the server
    sends already carries the whole explainer. Starting empty and filling it in
    after load left about a hundred words in that HTML: everything below the picker is
    written about one district, and a crawler that does not run JavaScript, or
    one whose JavaScript failed, saw none of it.
  */
  const [selectedDistrict, setSelectedDistrict] = useState<District | null>(
    () =>
      yearData(LATEST).districts.find((d) => d.code === DEFAULT_DISTRICT_CODE) ?? null
  );
  /*
    Whatever the visitor picked on this page or any other - the Simulator and
    Take Action already restore it the same way. `restored` flips exactly once
    after that check, and keys DistrictQuickFind so it remounts with the right
    initial district instead of the default it opened with. A first-time
    visitor has nothing saved and stays on that default.
  */
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const districts = yearData(LATEST).districts;
    const code = initialDistrictCode((c) => districts.some((d) => d.code === c));
    const record = districts.find((d) => d.code === code) ?? null;
    if (record) setSelectedDistrict(record);
    setRestored(true);
  }, []);
  const s = yearData(year).statewide;

  /*
    The model walkthrough runs on the state's final allocation figures, which
    trail the newest year (ANALYSIS_YEAR in lib/years). On the newest year its
    two sections use the district's record for the allocation year instead - a
    complete walkthrough under its own year label, rather than one with the
    allocation left out. A school with no record that year keeps the year on
    screen.
  */
  const modelRecord =
    selectedDistrict && year === LATEST && ANALYSIS_YEAR !== LATEST
      ? selectionRecord(selectedDistrict.code, ANALYSIS_YEAR)
      : null;
  const modelYear = modelRecord ? ANALYSIS_YEAR : year;
  const wholeState = isStatewide(selectedDistrict);

  /*
    Publish this page's state to the assistant. Selection here is a District
    object held in local state rather than a code in the URL, so the setter
    resolves the code back to the record the page already renders from.
  */
  const selectDistrict = useCallback(
    (code: string) => {
      const record =
        yearDataFor(year).districts.find((d) => d.code === code) ?? null;
      if (record) {
        setSelectedDistrict(record);
        writeSelectedDistrict(record.code);
      }
    },
    [year]
  );
  const clearDistrict = useCallback(() => {
    setSelectedDistrict(null);
    writeSelectedDistrict(null);
  }, []);
  useAssistantYear(year, setYear);
  useAssistantDistrict(wholeState ? null : (selectedDistrict?.code ?? null), {
    select: selectDistrict,
    clear: clearDistrict,
  });

  return (
    <div className="max-w-site mx-auto px-4 md:px-6">
      {/* Hero */}
      <section data-assistant-section="hero" className="pt-10 md:pt-14 pb-8">
        {/* The school-year control lives in the site header, beside the
            language control - see SchoolYearSwitcher. */}
        <h1 className="text-3xl md:text-5xl font-bold tracking-tight max-w-3xl">
          How K-12 schools are funded in Washington State
        </h1>
        <p className="mt-4 text-lg text-ink-secondary">
          The state funds a make-believe &ldquo;prototypical school&rdquo; and
          uses a formula to give money to each school
        </p>
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/*
            Not "the state general fund": this is every district's general-fund
            revenue added up, and roughly a quarter of it is local levy and
            federal money. Labelling it as the state's own total invited anyone
            quoting the figure to overstate the state's share by about $4.9B.
          */}
          <StatTile
            label={`All school funding, ${year}`}
            value={<CountUp value={s.revenues.total} kind="money" />}
            note="every district's general fund combined — state, local levy and federal"
          />
          <StatTile
            label="Students"
            value={<CountUp value={Math.round(s.fundingEnrollment)} kind="int" />}
            note="Funding FTE, not October headcount"
          />
          <StatTile
            label="School districts"
            value={<CountUp value={districtCount(year)} kind="plain" />}
            note={districtCountNote(year)}
          />
          <StatTile
            label="Average per student"
            value={<CountUp value={s.avgPerPupil} kind="moneyFull" />}
            note="Same funding FTE as above"
          />
        </div>
      </section>

      {/* Personalize */}
      <section data-assistant-section="district-picker" className="pb-8">
        <DistrictQuickFind
          key={restored ? 'ready' : 'loading'}
          onPick={setSelectedDistrict}
          year={year}
          initialCode={selectedDistrict?.code}
        />
      </section>

      {selectedDistrict ? (
        <>
      {/* Money sources */}
      <section data-assistant-section="funding-sources" className="pb-8">
        <div className="card p-5 md:p-6">
          <h2 className="text-lg md:text-xl font-bold">
            {wholeState ? (
              "How Washington's school funding is split"
            ) : (
              <>
                How <span data-no-translate>{selectedDistrict.name}</span>&apos;s funding is split
              </>
            )}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Actual {year} general-fund revenue by source. Tap or hover the bar for
            exact amounts and shares.
          </p>
          <div className="mt-4">
            <SourceShareBar slices={selectedDistrict.rev} />
          </div>
        </div>
      </section>

      {/* Model explainer -> builder. It and the seven steps walk through one
          district, so the whole state skips both. */}
      {!wholeState && (
      <section data-assistant-section="prototypical-model" className="py-6">
        <h2 className="text-2xl md:text-3xl font-bold">
          How the formula funds <span data-no-translate>{selectedDistrict.name}</span>
        </h2>
        <p className="mt-2 text-ink-secondary">
          Washington does not start with each school&apos;s actual payroll. Instead,
          it uses one statewide recipe to estimate the staff and operating
          dollars a district should receive.{' '}
          <Link
            href="/prototypical-school-funding-model"
            className="text-accent hover:underline"
          >
            Read the full explainer
          </Link>{' '}
          for further information.
        </p>
        {modelYear !== year && <ModelYearNote year={modelYear} />}
        <div className="mt-5 grid gap-5">
          <div>
            <h3 className="text-lg font-bold">How the model actually works</h3>
            {/*
              Four steps that used to sit in one washed panel. On a phone the
              single-column stack ran them together into one unbroken column of
              text; giving each step its own card keeps the four beats separate
              at every width.
            */}
            <ol className="mt-4 grid md:grid-cols-2 lg:grid-cols-4 gap-3 text-sm text-ink-secondary">
              {[
                {
                  title: 'Start with enrollment',
                  body: (
                    <>
                      The state counts students in{' '}
                      <strong className="text-ink">
                        FTE (full-time equivalent)
                      </strong>{' '}
                      - a measure of enrollment by how much school a student
                      is enrolled in, not attendance. A student enrolled
                      half-time counts as 0.5 FTE.
                    </>
                  ),
                },
                {
                  title: 'Divide into model schools',
                  body: (
                    <>
                      Each grade span&apos;s funding FTE is divided by its
                      prototype size. 600 elementary FTE ÷ 400 = 1.5 model
                      elementary schools, which generates 1.5 times the
                      elementary staffing.
                    </>
                  ),
                },
                {
                  title: 'Generate a staffing allocation',
                  body: (
                    <>
                      Each model school generates teachers at a funded class
                      size and fractional positions for eleven other roles, from
                      principals to nurses. Very small and remote schools get
                      extra staff on top, so none falls below a minimum.
                    </>
                  ),
                },
                {
                  title: 'Turn positions into dollars',
                  body: (
                    <>
                      Each position is priced at a statewide salary allocation,
                      then multiplied by a{' '}
                      <strong className="text-ink">regionalization factor</strong>{' '}
                      that pays more where hiring costs more. Benefits,
                      operating costs, and money for students with additional
                      needs are added on top.
                    </>
                  ),
                },
              ].map((step, i) => (
                <li key={step.title} className="card p-4">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    <span
                      aria-hidden
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-wash text-xs font-bold text-accent"
                    >
                      {i + 1}
                    </span>
                    {step.title}
                  </p>
                  <p className="mt-2">{step.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-ink-secondary">
              These are funding allocations, not staffing rules: a district can
              organize its schools differently, but must cover anything beyond
              the formula out of other revenue. The exceptions are K-3 class
              size, funded in full only when a district actually meets it, and
              program money such as the Learning Assistance Program, which must
              be spent on that program.
            </p>
          </div>
          <SchoolBuilder district={modelRecord ?? selectedDistrict} year={modelYear} />
          <ClassSizeViz />
        </div>
      </section>
      )}

      {/* Steps */}
      {!wholeState && (
      <section data-assistant-section="funding-journey" className="py-8">
        <h2 className="text-2xl md:text-3xl font-bold">
          How state money reaches <span data-no-translate>{selectedDistrict.name}</span>, in 7 steps
        </h2>
        <p className="mt-2 text-ink-secondary">
          The prototypical model is a state formula, so this path ends at the
          state allocation - not the district&apos;s whole budget, which also
          includes local levy and federal money.
        </p>
        {modelYear !== year && <ModelYearNote year={modelYear} />}
        <FundingJourney district={modelRecord ?? selectedDistrict} year={modelYear} />
      </section>
      )}

      <section data-assistant-section="enrollment-prices" className="py-8">
        <h2 className="text-2xl md:text-3xl font-bold">Fewer students, higher prices</h2>
        <p className="mt-2 max-w-3xl text-ink-secondary">
          <EnrollmentPriceIntro />
        </p>
        <EnrollmentPriceCharts
          statewide={statewideCosts}
          district={wholeState ? null : selectedDistrict}
        />
      </section>

      {/* CTA */}
      <section className="py-8">
        <div className="grid md:grid-cols-3 gap-4">
          {/*
            Names the district in the URL: a bare /districts opens the whole
            state, which is not what this card promises.
          */}
          <Link
            href={`/districts?d=${wholeState ? STATEWIDE_CODE : selectedDistrict.code}`}
            className="card p-5 hover:border-accent transition-colors group"
          >
            <p className="text-xs text-ink-muted">Next up</p>
            <h3 className="mt-1 font-bold group-hover:text-accent">
              {wholeState ? 'Explore the statewide numbers →' : <>Explore your district&apos;s numbers →</>}
            </h3>
          </Link>
          <Link href="/simulator" className="card p-5 hover:border-accent transition-colors group">
            <p className="text-xs text-ink-muted">Experiment</p>
            <h3 className="mt-1 font-bold group-hover:text-accent">
              Rewrite the formula yourself →
            </h3>
          </Link>
          <Link href="/take-action" className="card p-5 hover:border-accent transition-colors group">
            <p className="text-xs text-ink-muted">Get involved</p>
            <h3 className="mt-1 font-bold group-hover:text-accent">
              Tell your legislators what you think →
            </h3>
          </Link>
        </div>
      </section>
        </>
      ) : (
        <section className="pb-10">
          {/*
            The pre-selection empty state. It is the only thing standing where
            the district content will be, so before data-nosnippet it was the
            most likely snippet for the home page - a search result reading
            "Choose a school district above" instead of anything about funding.
          */}
          <div className="card p-5 md:p-6 text-center border-dashed" data-nosnippet>
            <p className="font-semibold">Choose a school district above</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Its funding sources and personalized prototypical-school model
              will appear here after you select it.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
