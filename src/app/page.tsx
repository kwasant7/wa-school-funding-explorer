import type { Metadata } from 'next';
import HomeExplainer from '@/components/HomeExplainer';
import JsonLd from '@/components/JsonLd';
import { datasetJsonLd, pageMetadata, websiteJsonLd } from '@/lib/site-metadata';
import { statewideBig3 } from '@/lib/statewide';
import { LATEST, YEARS } from '@/lib/years';

/*
  A server wrapper around the interactive explainer.

  The explainer is a client component - it holds the selected district in
  React state - and a client component cannot export `metadata`, so before this
  split the home page silently inherited the root layout's generic title and
  had no way to set its own canonical or description. Keeping the interactive
  half untouched in HomeExplainer and wrapping it here gets the page real
  metadata and structured data without changing anything a visitor sees.
*/

/*
  The words people type are "Washington (State) K-12 / school funding", so the
  title leads with exactly that. The old tail ("District Data & Funding Gaps")
  ran the title to 70 characters and Google cut it off mid-phrase; the
  description below still says both.
*/
export const metadata: Metadata = pageMetadata({
  title: 'Washington State K-12 School Funding Explorer | K12Funding.org',
  titleIsComplete: true,
  description:
    'Explore how Washington State funds K-12 schools. Compare district revenue, funding gaps, special education, levies, transportation, and official OSPI data.',
  path: '/',
});

export default function HomePage() {
  const { programs, net } = statewideBig3();
  return (
    <>
      <JsonLd
        data={[
          websiteJsonLd(),
          datasetJsonLd({
            name: 'Washington K-12 school funding, by district and school year',
            description:
              'General-fund revenue by source, funding FTE enrollment, per-student revenue, expenditures and fund balance for every Washington school district and charter school, from OSPI F-196 and Report Card data.',
            path: '/districts/',
            temporalCoverage: `${YEARS[0]}/${LATEST}`,
          }),
        ]}
      />

      <HomeExplainer statewideBig3={{ programs, net }} />
    </>
  );
}
