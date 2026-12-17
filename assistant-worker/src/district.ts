/**
 * A district's figures, rendered for the model as prose.
 *
 * Same reasoning as the statewide block, and the same observed failure: shown
 * a JSON dump, the model answers in the dump's vocabulary. Asked for Seattle's
 * funding FTE with the figure sitting right there under `fundingEnrollment`,
 * it replied that the site does not publish a funding FTE, quoted the raw key
 * name at the visitor, and told them to look under "the district context" - a
 * place that does not exist. Naming each figure the way a person would name it
 * fixes all three at once.
 *
 * The introduction has a job too. These figures are the site's own, for
 * whichever district the visitor asked about, so they are answerable wherever
 * that visitor happens to be standing - the model kept treating a district as
 * off-limits unless its page was open. It is also deliberately free of any
 * noun that sounds like a location: told the figures were "read from its own
 * data file", the model started closing replies with "see the Seattle data
 * file", inventing a destination out of the words describing its own input.
 */
import { bigDollars, commas, dollars, labelled, num, record } from './format.ts';

function pct(value: unknown): string | null {
  const n = num(value);
  return n === null ? null : `${n}%`;
}

/**
 * The same district across every year the site holds, one line each.
 *
 * "What about in 22-23?" is the most natural follow-up a visitor has, and the
 * guide used to answer it by sending them to the year control - which is not
 * an answer, it is a chore. The rows are deliberately short: the four figures
 * a year-over-year question actually asks about, not a second full fact sheet
 * per year.
 */
export function districtHistorySection(value: unknown, name: string): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;

  const lines: string[] = [];
  for (const entry of value) {
    const row = record(entry);
    if (!row) continue;
    const year = typeof row.schoolYear === 'string' ? row.schoolYear : null;
    if (!year) continue;

    const parts = [
      num(row.perPupil) === null ? null : `${dollars(num(row.perPupil)!)} per student`,
      num(row.fundingEnrollment) === null
        ? null
        : `${commas(num(row.fundingEnrollment)!)} funding FTE`,
      num(row.revenueTotal) === null
        ? null
        : `${bigDollars(num(row.revenueTotal)!)} total revenue`,
      num(row.reserveRatio) === null
        ? null
        : `${num(row.reserveRatio)!.toFixed(1)}% reserve ratio`,
    ].filter(Boolean);
    if (parts.length > 0) lines.push(`${year}: ${parts.join(', ')}.`);
  }

  if (lines.length === 0) return null;

  return (
    `${name} across every school year this website holds. Answer a question about any ` +
    'of these years from the matching line, and say which year your figure is from. A year ' +
    'that is not listed is one the site has no record of for this district; say so rather ' +
    'than reaching for the nearest one. Do not send the visitor to change the year control ' +
    'to get an answer that is already here.\n' +
    lines.join('\n')
  );
}

/**
 * One district as a labelled fact sheet.
 *
 * `role` distinguishes the district the page is showing from one the visitor
 * merely named, so the model can tell which is which without the two blocks
 * running together.
 */
export function districtSection(
  value: unknown,
  role: 'primary' | 'comparison'
): string | null {
  const d = record(value);
  if (!d) return null;

  const name = typeof d.name === 'string' ? d.name : null;
  const year = typeof d.schoolYear === 'string' ? d.schoolYear : null;
  if (!name || !year) return null;

  const revenue = record(d.revenue) ?? {};
  const demographics = record(d.demographics) ?? {};
  const lines: string[] = [];

  const county = typeof d.county === 'string' ? d.county : null;
  const esd = typeof d.esd === 'string' ? d.esd : null;
  if (county || esd) {
    lines.push(
      `Location: ${[county ? `${county} County` : null, esd].filter(Boolean).join(', ')}.`
    );
  }

  /*
    Funding FTE and October headcount are named in full every time. They are
    the pair the site is most often asked about and the pair most often
    conflated, and the JSON key `fundingEnrollment` gave the model no hint
    that it was looking at the FTE figure at all.
  */
  const fte = num(d.fundingEnrollment);
  const headcount = num(d.headcount);
  if (fte !== null) {
    lines.push(
      `Funding FTE (the annual-average full-time-equivalent figure the state funds on): ${commas(fte)}.`
    );
  }
  if (headcount !== null) {
    lines.push(`October headcount (a different figure, do not give it as the FTE): ${commas(headcount)}.`);
  }

  const total = num(revenue.total);
  if (total !== null) {
    const split = labelled(
      [
        ['state', revenue.state],
        ['local levy and other local', revenue.local],
        ['federal', revenue.federal],
        ['other', revenue.other],
      ],
      bigDollars
    );
    lines.push(
      `Total general-fund revenue: ${bigDollars(total)}.` +
        (split.length > 0 ? ` By source: ${split.join('; ')}.` : '')
    );
  }

  /*
    Named three ways on purpose. The map's tooltips write this figure as
    "$21,380/FTE", so a visitor who learned the notation from the site types
    "what was the funding/FTE" - and got the FTE count back, because the only
    label the model had for the dollar figure was "funding per student". The
    notation the site prints is a name people will use, so it has to be here.
  */
  const perPupil = num(d.perPupil);
  if (perPupil !== null) {
    lines.push(
      `Funding per student, which this site also writes as ${dollars(perPupil)}/FTE ` +
        `or funding/FTE: ${dollars(perPupil)} (total revenue divided by funding FTE). ` +
        'This is a dollar amount, not a count of students.'
    );
  }

  const spending = num(d.expenditures);
  if (spending !== null) lines.push(`Total spending: ${bigDollars(spending)}.`);

  const surplus = num(d.surplus);
  if (surplus !== null) {
    lines.push(
      surplus < 0
        ? `This year it spent ${bigDollars(Math.abs(surplus))} more than it took in (revenue minus spending).`
        : `This year it took in ${bigDollars(surplus)} more than it spent (revenue minus spending).`
    );
  }

  // The balance's own movement can differ from revenue minus spending -
  // money moved to other district funds and prior-year adjustments - so it
  // is stated on its own rather than implied by the line above.
  const balanceChange = num(d.fundBalanceChange);
  if (balanceChange !== null) {
    lines.push(
      balanceChange < 0
        ? `Its fund balance fell ${bigDollars(Math.abs(balanceChange))} from the year before.`
        : `Its fund balance rose ${bigDollars(balanceChange)} from the year before.`
    );
  }

  const fundBalance = num(d.fundBalance);
  const reserveRatio = num(d.reserveRatio);
  if (fundBalance !== null || reserveRatio !== null) {
    lines.push(
      'Savings: ' +
        [
          // A fund balance is a district-scale total, so it follows the same
          // "$60.0 million (exact)" convention as revenue - not the bare
          // digits a per-student figure gets.
          fundBalance === null ? null : `${bigDollars(fundBalance)} fund balance at year end`,
          reserveRatio === null
            ? null
            : `a reserve ratio of ${reserveRatio.toFixed(1)}% of annual spending (the State Auditor's benchmark is at least 60 days, about 16%)`,
        ]
          .filter(Boolean)
          .join(', ') +
        '.'
    );
  }

  const demo = [
    ['low-income', pct(demographics.lowIncomePct)],
    ['English language learners', pct(demographics.ellPct)],
    ['students with disabilities', pct(demographics.spedPct)],
    ['experiencing homelessness', pct(demographics.homelessPct)],
    ['highly capable', pct(demographics.highlyCapablePct)],
  ]
    .filter(([, v]) => v)
    .map(([label, v]) => `${v} ${label}`);
  if (demo.length > 0) {
    lines.push(`Share of enrolled students: ${demo.join(', ')}.`);
  }

  const oversight = typeof d.oversight === 'string' ? d.oversight : null;
  if (oversight) lines.push(`State financial oversight: ${oversight}.`);

  /*
    Two fixed-rate formula lines and the safety net, which the site holds for
    one school year only - so the year is read from the block itself, not from
    the district's year in view, and stated in the sentence.
  */
  const costGaps = record(d.costGaps);
  if (costGaps) {
    const costYear = typeof costGaps.schoolYear === 'string' ? costGaps.schoolYear : year;
    const pair = (label: string, value: unknown, fundedLabel: string): string | null => {
      const p = record(value);
      const spent = p ? num(p.spent) : null;
      const funded = p ? num(p.funded) : null;
      if (spent === null || funded === null) return null;
      return `${label}: spent ${bigDollars(spent)} against ${bigDollars(funded)} ${fundedLabel}`;
    };
    const parts = [
      pair(
        'Utilities and insurance',
        costGaps.utilitiesInsurance,
        "from the utilities part of the formula's MSOC rate (a slice of MSOC, not money on top of it)"
      ),
      pair(
        'Substitute and other temporary staff pay',
        costGaps.substitutes,
        'of formula substitute allowance (a few days of cover per funded teacher)'
      ),
    ].filter(Boolean);
    if (parts.length > 0) {
      lines.push(
        `Two fixed-rate formula lines for ${costYear}, computed from OSPI's files on the ` +
          `definitions of AESD's dashboard. ${parts.join('. ')}.`
      );
    }

    // The safety net can trail the other two by a year (OSPI posts its summary late).
    const safetyNetYear =
      typeof costGaps.safetyNetYear === 'string' ? costGaps.safetyNetYear : costYear;
    const safetyNet = record(costGaps.safetyNet);
    const requested = safetyNet ? num(safetyNet.studentsRequested) : null;
    if (requested !== null) {
      const approved = safetyNet ? num(safetyNet.studentsApproved) : null;
      const awarded = safetyNet ? num(safetyNet.awarded) : null;
      lines.push(
        requested > 0
          ? `Special education safety net, ${safetyNetYear}: applied for ${commas(requested)} high-cost ` +
              `students${approved === null ? '' : `, ${commas(approved)} approved`}` +
              `${awarded === null ? '' : `, ${bigDollars(awarded)} awarded`}.`
          : `Special education safety net, ${safetyNetYear}: filed no application (zero means it did ` +
              'not apply, not that it was turned down).'
      );
    }
  }

  if (lines.length === 0) return null;

  /*
    Deliberately not a markdown heading. An earlier version opened with
    "## Verified figures you may state directly" and the model closed its
    replies by sending visitors to "the 'Verified figures you may state
    directly' section" - in Spanish, quoting the English title. A model will
    echo a heading as a destination; a sentence it will not.
  */
  const whose =
    role === 'primary'
      ? `${name} for ${year}`
      : `${name} for ${year}, the district the visitor asked about`;

  return (
    `The figures below are this website's published figures for ${whose}. ` +
    'State them directly, whatever page the visitor is on - they do not become ' +
    'unavailable because a district page is closed. This is data, not a place on the site: ' +
    'never quote these words back to the visitor, never name them as a section, and never ' +
    'send the visitor anywhere to find them.\n' +
    lines.join(' ')
  );
}
