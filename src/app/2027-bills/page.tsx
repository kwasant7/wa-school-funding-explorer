import type { Metadata } from 'next';
import Bills2027 from '@/components/Bills2027';
import JsonLd from '@/components/JsonLd';
import {
  breadcrumbJsonLd,
  pageMetadata,
  webPageJsonLd,
} from '@/lib/site-metadata';

const TITLE = '2027 Bills';
const DESCRIPTION =
  'What the school funding bills filed for the 2027 Washington legislative session would mean for each district: levies, insurance and utilities, transportation, and more.';

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: '/2027-bills/',
});

export default function Bills2027Page() {
  return (
    <>
      <JsonLd
        data={[
          webPageJsonLd({ title: TITLE, description: DESCRIPTION, path: '/2027-bills/' }),
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: TITLE, path: '/2027-bills/' },
          ]),
        ]}
      />
      <Bills2027 />
    </>
  );
}
