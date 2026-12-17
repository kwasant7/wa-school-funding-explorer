import Trans from '@/components/Trans';

/**
 * A note under Big 3 figures for a year AESD has not published, so the site's
 * figures for it are not checked against the dashboard (big3.json's
 * `checkedAgainstDashboard`; see scripts/build-big3.py).
 */
export default function Big3UncheckedNote() {
  return (
    <Trans t="AESD has not published its 2025-26 Big 3 figures yet, so these could not be checked against its dashboard. They come from OSPI's August 2026 apportionment file, and OSPI's final file for the year, due about January, can change them slightly." />
  );
}
