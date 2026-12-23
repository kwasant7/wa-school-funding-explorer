#!/usr/bin/env node
/**
 * Kindergarten enrollment by district and school year, for the charts that set
 * it against births -> src/data/kindergarten-districts.json
 *
 * Source: the same OSPI Report Card Enrollment datasets on data.wa.gov that
 * fetch-data.mjs reads, October headcount, Kindergarten plus Half-Day
 * Kindergarten. Transition to Kindergarten is not included. OSPI spells the
 * half-day grade two ways ("Half-Day", "Half-day"), so grades are matched
 * without regard to case.
 *
 * The run stops if a year's districts do not add up to the statewide count in
 * enrollment-prices.json, give or take 1%: charter and tribal schools can be
 * listed apart from districts.
 *
 * The file was first filled on 2026-12-23 from the same datasets and grades.
 *
 * Usage: node scripts/fetch-kindergarten.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/kindergarten-districts.json');
const DATASETS = {
  '2019-20': 'gtd3-scga',
  '2020-21': 'nvpc-yr7b',
  '2021-22': 'ymi4-syjv',
  '2022-23': 'dij7-mbxg',
  '2023-24': 'q4ba-s3jc',
  '2024-25': '2rwv-gs2e',
  '2025-26': 'wvqy-yp3m',
};

const { kindergarten } = JSON.parse(
  await readFile(path.join(ROOT, 'src/data/enrollment-prices.json'), 'utf8')
);
const districts = {};

for (const [i, year] of kindergarten.years.entries()) {
  const query = new URLSearchParams({
    $select: 'districtcode,sum(all_students) as students',
    $where:
      "organizationlevel='District' AND upper(gradelevel) in('KINDERGARTEN','HALF-DAY KINDERGARTEN')",
    $group: 'districtcode',
    $limit: '2000',
  });
  const res = await fetch(`https://data.wa.gov/resource/${DATASETS[year]}.json?${query}`);
  if (!res.ok) throw new Error(`${year}: HTTP ${res.status}`);
  let total = 0;
  for (const row of await res.json()) {
    const students = Number(row.students);
    if (!row.districtcode || !Number.isFinite(students)) continue;
    const code = String(row.districtcode).padStart(5, '0');
    (districts[code] ??= Array(kindergarten.years.length).fill(null))[i] = students;
    total += students;
  }
  const statewide = kindergarten.students[i];
  console.log(`${year}: ${total} in districts, ${statewide} statewide`);
  if (Math.abs(total / statewide - 1) > 0.01) throw new Error(`${year}: districts do not add up`);
}

await writeFile(
  OUT,
  JSON.stringify({
    source: 'OSPI Report Card Enrollment (data.wa.gov), October headcount',
    years: kindergarten.years,
    districts: Object.fromEntries(Object.entries(districts).sort()),
  }) + '\n'
);
console.log(`Wrote ${OUT}`);
