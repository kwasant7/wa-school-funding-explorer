import type { Metadata } from 'next';
import localFont from 'next/font/local';
import Link from 'next/link';
import './globals.css';
import TabNav from '@/components/TabNav';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import SchoolYearSwitcher from '@/components/SchoolYearSwitcher';
import AssistantLauncher from '@/components/assistant/AssistantLauncher';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import { SITE_URL } from '@/lib/site-metadata';
import { KEEP_SERVER_PAGE_SCRIPT } from '@/lib/stale-build';

/*
  Google Sans, self-hosted. Both files are the variable fonts subset to the
  scripts this site actually renders - Latin, Latin Extended, Cyrillic, and
  Vietnamese - which is every translation except Chinese and Korean, where the
  system stack takes over anyway. The variable axes cover 400-700, so semibold
  and bold headings interpolate out of the one file instead of loading four.
*/
const googleSans = localFont({
  src: [
    {
      path: '../fonts/GoogleSans-Variable.woff2',
      weight: '400 700',
      style: 'normal',
    },
    {
      path: '../fonts/GoogleSans-Italic-Variable.woff2',
      weight: '400 700',
      style: 'italic',
    },
  ],
  display: 'swap',
  variable: '--font-google-sans',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
});

/*
  The explainer pages, linked from every page's footer.

  They were reachable only from each other and from the district pages - not
  from the home page or the tab row - so the page written to answer "how does
  Washington fund its schools" sat three clicks deep, and a crawler weighs a
  page partly by how the site itself links to it. Labels reuse the short titles
  the topic pages already give each other, which are in the translation
  dictionary.
*/
const GUIDES = [
  { href: '/washington-school-funding', label: 'How Washington funds K-12 schools' },
  { href: '/fewer-students-higher-prices', label: 'Fewer students, higher prices' },
  { href: '/prototypical-school-funding-model', label: 'The prototypical school model' },
  { href: '/special-education-funding', label: 'Special education funding' },
  { href: '/school-levies-and-lea', label: 'Levies and Local Effort Assistance' },
  { href: '/lea', label: 'The LEA formula, step by step' },
  { href: '/msoc-funding', label: 'MSOC funding' },
  { href: '/school-transportation-funding', label: 'Student transportation funding' },
  { href: '/substitute-teacher-funding', label: 'Substitute teacher funding' },
];

const DESCRIPTION =
  'How Washington State pays for its public schools: the prototypical funding model explained, funding data for every district, a policy simulator, and ways to take action.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'WA School Funding Explorer',
    template: '%s · WA School Funding Explorer',
  },
  description: DESCRIPTION,
  /*
    Deliberately no `alternates.canonical` here. Every indexable route sets its
    own through pageMetadata(), and a root-level canonical is inherited rather
    than overridden by children that forget to - which would quietly tell
    crawlers that a district page's canonical URL is the home page. The home
    page now sets its own: it was split into a server page wrapping the client
    explainer precisely so it could.
  */
  /*
    Site-wide fallback so a route that doesn't call pageMetadata() still shares
    with a real title, description, and image instead of a blank card - every
    route used to render identically empty when pasted into Slack, iMessage, or
    a social feed.
  */
  openGraph: {
    title: 'WA School Funding Explorer',
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: 'WA School Funding Explorer',
    type: 'website',
    images: [{ url: '/og-image.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WA School Funding Explorer',
    description: DESCRIPTION,
    images: ['/og-image.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={googleSans.variable}>
      <head>
        {/* Keeps the page readable if a deploy removes its JavaScript: see lib/stale-build. */}
        <script dangerouslySetInnerHTML={{ __html: KEEP_SERVER_PAGE_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col">
        <GoogleAnalytics />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-white focus:shadow-lg"
        >
          Skip to content
        </a>
        <header className="border-b border-line bg-surface">
          <div className="max-w-site mx-auto px-4 md:px-6 pt-5 pb-0">
            <div className="flex items-baseline justify-between gap-4 flex-wrap">
              <Link href="/" className="group">
                <span className="text-lg md:text-xl font-bold tracking-tight">
                  WA School Funding <span className="text-accent">Explorer</span>
                </span>
              </Link>
              <div className="flex items-center gap-3 md:gap-4 flex-wrap">
                <span
                  className="text-xs text-ink-muted"
                  title="OSPI publishes a school year's F-196 actuals the following December, so 2025-26 is the most recent complete year. Its cost comparisons use OSPI's August 2026 apportionment file until the final one is out."
                >
                  OSPI data · 2019-20 to 2025-26
                </span>
                <SchoolYearSwitcher />
                <LanguageSwitcher />
              </div>
            </div>
            <TabNav />
          </div>
        </header>
        <main id="main" className="flex-1">{children}</main>
        <footer className="border-t border-line bg-surface mt-16">
          <div className="max-w-site mx-auto px-4 md:px-6 pt-8 pb-24 md:pb-8 text-sm text-ink-secondary space-y-2">
            <nav aria-label="Guides" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pb-2">
              <span className="font-semibold text-ink">Guides</span>
              {GUIDES.map((guide) => (
                <Link key={guide.href} href={guide.href} className="text-accent hover:underline">
                  {guide.label}
                </Link>
              ))}
            </nav>
            <p>
              Data: OSPI Report Card headcount, P-223 funding FTE, and F-196
              general fund revenue actuals, school years 2019-20 through
              2025-26, via{' '}
              <a
                className="text-accent hover:underline"
                href="https://data.wa.gov"
                target="_blank"
                rel="noopener noreferrer"
              >
                data.wa.gov
              </a>{' '}
              and{' '}
              <a
                className="text-accent hover:underline"
                href="https://ospi.k12.wa.us/safs-data-files"
                target="_blank"
                rel="noopener noreferrer"
              >
                OSPI SAFS data files
              </a>
              .
            </p>
            <p className="text-ink-muted">
              An independent civic education project. Not affiliated with OSPI,
              any school district, or the Washington State Legislature. Simulator results are educational
              estimates, not official fiscal projections.
            </p>
            <p className="text-ink-muted">
              Built by William Yoon, a 12th grader at Interlake High School in the
              Bellevue School District. Corrections:{' '}
              <a
                className="text-accent hover:underline"
                href="mailto:williamyoon777@gmail.com"
              >
                williamyoon777@gmail.com
              </a>
              .
            </p>
          </div>
        </footer>
        <AssistantLauncher />
      </body>
    </html>
  );
}
