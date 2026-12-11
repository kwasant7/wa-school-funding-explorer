import { districtCount } from '@/lib/data';

const WASHINGTON_DISTRICTS = 295;

/**
 * The line under a "School districts" count, for the districts a year leaves
 * out. The site starts from the Report Card's enrollment, so a district with
 * no published headcount has no row: Star has none, Shaw Island reports zero,
 * and from 2025-26 OSPI withholds Benge's as fewer than ten students. How many
 * are missing varies by year, so the note is chosen by the count instead of
 * saying "two" under a year that is missing three.
 *
 * Whole literals, not a template: translations.json is keyed by them.
 */
export function districtCountNote(year: string): string | undefined {
  switch (WASHINGTON_DISTRICTS - districtCount(year)) {
    case 1:
      return "Of Washington's 295 — one tiny district has no published enrollment";
    case 2:
      return "Of Washington's 295 — two tiny districts report no enrollment";
    case 3:
      return "Of Washington's 295 — three tiny districts have no published enrollment";
    default:
      return undefined;
  }
}
