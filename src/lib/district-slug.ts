import districtRefs from '@/data/district-refs.json';
import districtsJson from '@/data/districts.json';

/**
 * Stable, human-readable URLs for the districts, charters and tribal compact
 * schools districts.json describes, made from the official OSPI name so a
 * slug never has to be maintained by hand.
 *
 * scripts/fetch-data.mjs writes district-refs.json and keeps a slug once it is
 * given, so a renamed district (Lopez School District became Lopez Island
 * School District in 2025-26) keeps its URL. A new entity gets slugify() of
 * its name, with its code appended if that slug is taken, so a duplicate is a
 * slightly uglier URL instead of a missing page.
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    // Drop combining marks left behind by NFKD so "Cañon" and "Canon" agree.
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export type DistrictRef = { code: string; name: string; slug: string };

/*
  Pages are for the entities districts.json describes. The registry also keeps
  the slugs of entities missing from its year - Benge, whose 2025-26
  enrollment OSPI withholds, and Summit Public School: Olympus, closed - so
  one that comes back gets its old URL.
*/
const CURRENT = new Set(districtsJson.districts.map((d) => d.code));
const REFS: DistrictRef[] = districtRefs.filter((r) => CURRENT.has(r.code));

const BY_SLUG = new Map(REFS.map((r) => [r.slug, r]));
const BY_CODE = new Map(REFS.map((r) => [r.code, r]));

/** Every district, sorted by name - the order the directory renders in. */
export const DISTRICT_REFS: DistrictRef[] = [...REFS].sort((a, b) =>
  a.name.localeCompare(b.name)
);

export function districtBySlug(slug: string): DistrictRef | null {
  return BY_SLUG.get(slug) ?? null;
}

export function districtByCode(code: string): DistrictRef | null {
  return BY_CODE.get(code) ?? null;
}

/** Canonical site path for a district, with the trailing slash the export emits. */
export function districtPath(codeOrRef: string | DistrictRef): string {
  const ref = typeof codeOrRef === 'string' ? BY_CODE.get(codeOrRef) : codeOrRef;
  return ref ? `/districts/${ref.slug}/` : '/districts/';
}
