/**
 * Builds bundled district data from public OSPI sources, one entry per school
 * year from 2019-20 onward:
 *  - Enrollment + demographics: OSPI Report Card Enrollment (data.wa.gov, one
 *    dataset per school year) for the displayed October headcount
 *  - Funding enrollment: OSPI Final Enrollment Summary (P-223 annual-average
 *    K-12 FTE plus Running Start college FTE)
 *  - General Fund revenues: OSPI F-196 actuals CSVs (SAFS data files)
 *
 * Outputs:
 *  - src/data/districts.json  - ANALYSIS_YEAR only (cost comparisons + simulator)
 *  - src/data/history.json    - every year (district explorer + trends)
 *
 * Run: npm run fetch-data
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.join(__dirname, 'raw');
const DATA_DIR = path.join(__dirname, '..', 'src', 'data');
const PUBLIC_DIR = path.join(__dirname, '..', 'public', 'data');

// One Report Card Enrollment dataset per year on data.wa.gov; F-196 CSVs from
// ospi.k12.wa.us/safs-data-files (2019-20 through 2021-22 share one file).
const OSPI = 'https://ospi.k12.wa.us/sites/default/files';
const FUNDING_ENROLLMENT_FILE = 'historical-enrollment-summary-2001-02.xlsx';
const FUNDING_ENROLLMENT_URL =
  `${OSPI}/2024-11/historical-enrollment-summary-2001-02.xlsx`;
const REVENUE_FILES = {
  'gf-revenues-1922.csv': `${OSPI}/2023-08/actualsgeneralfundrevenues.csv`,
  'gf-revenues-2223.csv': `${OSPI}/2023-12/actualsgeneralfundrevenues-safs3dw_actualsgeneralfundrevenues.csv`,
  'gf-revenues-2324.csv': `${OSPI}/2024-12/actualsgeneralfundrevenues2023-24.csv`,
  'gf-revenues-2425.csv': `${OSPI}/2025-12/24-25-actuals-general-fund-revenues.csv`,
  'gf-revenues-2526.csv': `${OSPI}/2026-12/actualsgeneralfundrevenues2526.csv`,
};
// F-196 general fund EXPENDITURES (sum of all amounts = total expenditures).
// The 2019-2022 combined file is an OSPI F-196 export mirrored to the repo's
// scripts/raw (OSPI's SAFS page rotates its exact URL); the rest are live.
const EXPENDITURE_FILES = {
  'gf-exp-1922.csv': `${OSPI}/2023-08/actualsgeneralfundexpenditures.csv`,
  'gf-exp-2223.csv': `${OSPI}/2023-12/actualsgeneralfundexpenditures-safs3dw_actualsgeneralfundexpenditures.csv`,
  'gf-exp-2324.csv': `${OSPI}/2024-12/actualsgeneralfundexpenditures2023-24.csv`,
  'gf-exp-2425.csv': `${OSPI}/2025-12/24-25-actuals-general-fund-expenditures.csv`,
  'gf-exp-2526.csv': `${OSPI}/2026-12/actualsgeneralfundexpenditures2526.csv`,
};

// The funding-enrollment sheet for a year is found by its name, which is the
// label ("2025-26"): OSPI adds each new year as the first sheet, so sheet
// numbers move every year.
const PUBLISHED_YEARS = [
  { label: '2019-20', enrollmentId: 'gtd3-scga', revenueFile: 'gf-revenues-1922.csv', expenditureFile: 'gf-exp-1922.csv', revenueYear: '2019-2020' },
  { label: '2020-21', enrollmentId: 'nvpc-yr7b', revenueFile: 'gf-revenues-1922.csv', expenditureFile: 'gf-exp-1922.csv', revenueYear: '2020-2021' },
  { label: '2021-22', enrollmentId: 'ymi4-syjv', revenueFile: 'gf-revenues-1922.csv', expenditureFile: 'gf-exp-1922.csv', revenueYear: '2021-2022' },
  { label: '2022-23', enrollmentId: 'dij7-mbxg', revenueFile: 'gf-revenues-2223.csv', expenditureFile: 'gf-exp-2223.csv', revenueYear: '2022-2023' },
  { label: '2023-24', enrollmentId: 'q4ba-s3jc', revenueFile: 'gf-revenues-2324.csv', expenditureFile: 'gf-exp-2324.csv', revenueYear: '2023-2024' },
  { label: '2024-25', enrollmentId: '2rwv-gs2e', revenueFile: 'gf-revenues-2425.csv', expenditureFile: 'gf-exp-2425.csv', revenueYear: '2024-2025' },
  { label: '2025-26', enrollmentId: 'wvqy-yp3m', revenueFile: 'gf-revenues-2526.csv', expenditureFile: 'gf-exp-2526.csv', revenueYear: '2025-2026' },
];

/*
  The one year districts.json describes. It is joined by district code with
  allocation.json, spending.json, big3.json, cost-gaps.json and levy.json, so
  it has to be the year those describe - not the newest year above. Move this
  only together with those files. For 2025-26 they are built from OSPI's
  August 2026 monthly apportionment extract, since the final extract for the
  year comes out about January; see DATA_SOURCES.md.
*/
const ANALYSIS_YEAR = '2025-26';

/*
  The years the site shows: none newer than ANALYSIS_YEAR. From 2026-12-11 to
  2026-12-13 the site showed 2025-26 revenue beside 2024-25 Big 3 figures and
  end-of-2024-25 balances, so one district page described two school years.
  Every page stays on one year; moving ANALYSIS_YEAR forward brings the newer
  row in.
*/
const YEARS = PUBLISHED_YEARS.filter((year) => year.label <= ANALYSIS_YEAR);

// F-196 general fund revenue rollup codes
const ROLLUP_CODES = {
  1000: 'localTaxes',
  2000: 'localNonTax',
  3000: 'stateGeneral',
  4000: 'stateSpecial',
  5000: 'federalGeneral',
  6000: 'federalSpecial',
  7000: 'otherDistricts',
  8000: 'otherAgencies',
  9000: 'otherFinancing',
};

async function ensureFile(name, url) {
  const file = path.join(RAW_DIR, name);
  try {
    await access(file);
  } catch {
    console.log(`Downloading ${name}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
    await mkdir(RAW_DIR, { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFile(file, 'utf8');
}

async function ensureBuffer(name, url) {
  const file = path.join(RAW_DIR, name);
  try {
    await access(file);
  } catch {
    console.log(`Downloading ${name}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
    await mkdir(RAW_DIR, { recursive: true });
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  return readFile(file);
}

/**
 * Reads one file from an XLSX/ZIP archive using only Node built-ins. XLSX
 * central-directory entries point to each compressed XML member.
 */
function zipEntry(archive, wantedName) {
  for (let offset = 0; offset <= archive.length - 46; ) {
    if (archive.readUInt32LE(offset) !== 0x02014b50) {
      offset++;
      continue;
    }
    const method = archive.readUInt16LE(offset + 10);
    const compressedSize = archive.readUInt32LE(offset + 20);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const localOffset = archive.readUInt32LE(offset + 42);
    const name = archive.toString('utf8', offset + 46, offset + 46 + nameLength);
    if (name === wantedName) {
      if (archive.readUInt32LE(localOffset) !== 0x04034b50) {
        throw new Error(`Invalid XLSX local header for ${wantedName}`);
      }
      const localNameLength = archive.readUInt16LE(localOffset + 26);
      const localExtraLength = archive.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = archive.subarray(start, start + compressedSize);
      if (method === 0) return compressed.toString('utf8');
      if (method === 8) return inflateRawSync(compressed).toString('utf8');
      throw new Error(`Unsupported XLSX compression method ${method}`);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`Missing XLSX entry: ${wantedName}`);
}

function decodeXml(value) {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'");
}

function columnNumber(ref) {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? '';
  return [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0);
}

function rowCells(rowInner, sharedStrings) {
  const cells = new Map();
  for (const cellMatch of rowInner.matchAll(/<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = cellMatch[1];
    const ref = attrs.match(/\br="([^"]+)"/)?.[1];
    if (!ref) continue;
    const body = cellMatch[2] ?? '';
    const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
    if (raw === undefined) continue;
    const type = attrs.match(/\bt="([^"]+)"/)?.[1];
    cells.set(columnNumber(ref), type === 's' ? sharedStrings[Number(raw)] : Number(raw));
  }
  return cells;
}

function parseFundingSheet(sheetXml, sharedStrings, label) {
  // Every line after the K-12 grade columns is located by its row-2 merged
  // section header rather than a fixed offset, because the column layout shifts
  // between years:
  //
  //  - Running Start at college and Open Doors: two columns each (Non-Voc,
  //    Voc). Running Start is headed "Running Start" through 2023-24 and
  //    "RS @ College" after; it sat at AB:AC in 2019-20/2020-21 and AI:AJ since.
  //  - Transitional Kindergarten: a separately apportioned line present from
  //    2023-24 on, headed "TK" (2024-25) or "Trans-" (2023-24); absent before.
  //  - NonStandard - Total K-12: regular-year enrollment in nonstandard
  //    settings (chiefly students a district sends to a regional skills center)
  //    that OSPI apportions to this district. It spans five grade columns
  //    (K-3, 4, 5-6, 7-8, 9-12); the "- CTE"/"- ALE" sections that follow are
  //    breakdowns of it, not additions.
  //
  // fiscal.wa.gov's "Total FTE Enrollment (1)" (OSPI Apportionment AAFTE,
  // excluding only *summer* skills centers, institutions and pre-K special ed)
  // includes both lines, and the matching state revenue is already in the
  // district's F-196 general fund - so the funding-FTE denominator must include
  // them too, or skills-center hosts and TK-heavy districts read high on every
  // per-student figure. Verified exact against fiscal.wa.gov: Tacoma 27,781,
  // Aberdeen 3,105 for 2024-25.
  const headerRow = [...sheetXml.matchAll(/<row\s+[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)]
    .find((match) => match[1] === '2');
  const sections = headerRow ? rowCells(headerRow[2], sharedStrings) : new Map();
  const sectionStart = (test) => {
    for (const [col, name] of sections) if (test(String(name ?? ''))) return col;
    return null;
  };
  const transitionalKColumn = sectionStart((name) => /^(TK|Trans)/i.test(name));
  const nonStandardStart = sectionStart((name) => name === 'NonStandard - Total K-12');
  const runningStartStart = sectionStart((name) => /^(Running Start|RS @ College)$/.test(name.trim()));
  const openDoorsStart = sectionStart((name) => name.trim() === 'Open Doors');
  // C:O must still be the K-12 grade columns ("K-12 FTE - Includes ALE";
  // 2025-26 shortens the header to "K-12 FTE" but the figures still include
  // ALE - Omak's 5,872 there holds its 4,583 ALE FTE).
  if (
    !/^K-12 FTE/.test(String(sections.get(3) ?? '')) ||
    runningStartStart == null ||
    openDoorsStart == null ||
    nonStandardStart == null
  ) {
    throw new Error(
      `${label}: the Final Enrollment Summary sheet has no K-12, Running Start, Open Doors or NonStandard header where expected - OSPI changed the layout`
    );
  }

  const result = new Map();
  for (const rowMatch of sheetXml.matchAll(/<row\s+[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = rowCells(rowMatch[1], sharedStrings);
    const code = String(cells.get(1) ?? '').padStart(5, '0');
    if (!/^\d{5}$/.test(code) || code === '00000') continue;

    // C:O is OSPI's final annual-average K-12 FTE (including ALE). Running
    // Start at college and Open Doors are reported separately.
    const sumColumns = (start, end) => {
      let total = 0;
      for (let column = start; column <= end; column++) {
        total += num(cells.get(column));
      }
      return total;
    };
    const k3 = sumColumns(3, 6);
    const grades46 = sumColumns(7, 9);
    const elementary = k3 + grades46;
    const middle = sumColumns(10, 11);
    const high = sumColumns(12, 15);
    const runningStart =
      num(cells.get(runningStartStart)) +
      num(cells.get(runningStartStart + 1));
    const openDoors =
      num(cells.get(openDoorsStart)) +
      num(cells.get(openDoorsStart + 1));
    const transitionalK = transitionalKColumn ? num(cells.get(transitionalKColumn)) : 0;
    const nonStandard = sumColumns(nonStandardStart, nonStandardStart + 4);
    // Matches OSPI Apportionment AAFTE (fiscal.wa.gov): basic-ed K-12 (incl.
    // ALE) + Running Start + Open Doors + Transitional Kindergarten +
    // NonStandard K-12. Excludes summer skills centers, institutions, pre-K
    // special ed - the categories fiscal.wa.gov's footnote (1) also excludes.
    const total =
      elementary + middle + high + runningStart + openDoors + transitionalK + nonStandard;
    if (total > 0) {
      result.set(code, {
        total,
        elementary,
        k3,
        grades46,
        middle,
        high,
        runningStart,
        openDoors,
        transitionalK,
        nonStandard,
      });
    }
  }
  return result;
}

/** Sheet name -> worksheet XML path, from the workbook's own index. */
function sheetPaths(archive) {
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  const targets = new Map();
  for (const [tag] of zipEntry(archive, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)) {
    targets.set(attr(tag, 'Id'), `xl/${attr(tag, 'Target').replace(/^\/?(xl\/)?/, '')}`);
  }
  const paths = new Map();
  for (const [tag] of zipEntry(archive, 'xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)) {
    paths.set(decodeXml(attr(tag, 'name')), targets.get(attr(tag, 'r:id')));
  }
  return paths;
}

let fundingEnrollmentCache;
async function fundingEnrollmentBySheet() {
  if (fundingEnrollmentCache) return fundingEnrollmentCache;
  const archive = await ensureBuffer(FUNDING_ENROLLMENT_FILE, FUNDING_ENROLLMENT_URL);
  const sharedXml = zipEntry(archive, 'xl/sharedStrings.xml');
  const sharedStrings = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) =>
    [...match[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
      .map((textMatch) => decodeXml(textMatch[1]))
      .join('')
  );
  const paths = sheetPaths(archive);
  fundingEnrollmentCache = new Map();
  for (const { label } of YEARS) {
    if (!paths.get(label)) {
      throw new Error(
        `${FUNDING_ENROLLMENT_FILE} has no "${label}" sheet - delete the cached copy in scripts/raw to fetch OSPI's current one`
      );
    }
    fundingEnrollmentCache.set(
      label,
      parseFundingSheet(zipEntry(archive, paths.get(label)), sharedStrings, label)
    );
  }
  return fundingEnrollmentCache;
}

/**
 * Splits one CSV line honoring double-quoted fields, so a quoted comma (a
 * town name like "Somewhere, WA") or a quoted "" escape doesn't shift every
 * later column in the row - a plain `.split(',')` did, and num() below used
 * to turn the resulting garbage into a silent 0 instead of failing loudly.
 */
function splitCsvLine(line) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      cells.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells;
}

/**
 * `requiredColumns` catches an OSPI rename (e.g. "Revenue Code" ->
 * "RevenueCode") at parse time. Without this, a renamed column made every
 * row's `ROLLUP_CODES[row['Revenue Code']]` lookup undefined, silently
 * skipping every row - the script still exited 0, and the site rendered $0
 * per student statewide with no error anywhere in the pipeline.
 */
function parseCsv(text, requiredColumns = []) {
  const lines = text.replace(/^﻿/, '').trim().split(/\r?\n/);
  const headers = splitCsvLine(lines[0]);
  const missing = requiredColumns.filter((c) => !headers.includes(c));
  if (missing.length) {
    throw new Error(
      `CSV is missing expected column(s): ${missing.join(', ')} (found: ${headers.join(', ')})`
    );
  }
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row = {};
    headers.forEach((h, i) => (row[h] = cells[i]));
    return row;
  });
}

/**
 * Empty cells are legitimately 0 (OSPI leaves a revenue code blank rather
 * than writing 0). Anything else that fails to parse - a stray "N/A", a
 * misaligned column from a parsing bug - throws instead of silently becoming
 * 0, which is what let a bad row disappear into the totals unnoticed before.
 */
function num(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) {
    throw new Error(`Expected a number, got ${JSON.stringify(v)}`);
  }
  return n;
}

/** revenueFile name -> Map(yearCode -> Map(districtCode -> rollups)) */
const revenueCache = new Map();

async function revenuesForYear(revenueFile, revenueYear) {
  if (!revenueCache.has(revenueFile)) {
    const rows = parseCsv(
      await ensureFile(revenueFile, REVENUE_FILES[revenueFile]),
      ['Revenue Code', 'School Year Code', 'County District Code', 'Amount']
    );
    const byYear = new Map();
    for (const row of rows) {
      const key = ROLLUP_CODES[row['Revenue Code']];
      if (!key) continue;
      const year = row['School Year Code'];
      const code = String(row['County District Code']).padStart(5, '0');
      if (!byYear.has(year)) byYear.set(year, new Map());
      const districts = byYear.get(year);
      if (!districts.has(code)) districts.set(code, {});
      districts.get(code)[key] = (districts.get(code)[key] || 0) + num(row['Amount']);
    }
    revenueCache.set(revenueFile, byYear);
  }
  return revenueCache.get(revenueFile).get(revenueYear) ?? new Map();
}

/**
 * Ending total fund balance by year label -> district code. Generated from
 * OSPI's F-196 item-number files by scripts/build-fund-balance.py (run that
 * first; output cached at scripts/raw/fund-balance.json).
 */
let fundBalanceData = {};
async function loadFundBalance() {
  try {
    fundBalanceData = JSON.parse(
      await readFile(path.join(RAW_DIR, 'fund-balance.json'), 'utf8')
    );
  } catch {
    console.warn('  (no fund-balance.json - run scripts/build-fund-balance.py; keeping the fund balances already in history.json)');
    fundBalanceData = {};
    YEARS.forEach(({ label }, i) => {
      const prior = YEARS[i - 1]?.label;
      for (const d of committed[label]?.districts ?? []) {
        if (d.fundBalance != null) (fundBalanceData[label] ??= {})[d.code] = d.fundBalance;
        if (prior && d.priorFundBalance != null) (fundBalanceData[prior] ??= {})[d.code] = d.priorFundBalance;
      }
    });
  }
}

/*
  Two inputs are not always on hand: OSPI rotates the URL of the combined
  2019-20..2021-22 expenditure file, and fund-balance.json is built by a
  separate script, build-fund-balance.py. A rebuild without them used to stop (the
  former) or null every fund balance in every year (the latter). Each now
  keeps the figures already in history.json for the years it cannot
  recompute, and the run says which.
*/
let committed = {};
async function loadCommitted() {
  try {
    committed = JSON.parse(await readFile(path.join(DATA_DIR, 'history.json'), 'utf8')).byYear;
  } catch {
    committed = {};
  }
}

/** expenditureFile -> Map(yearCode -> Map(districtCode -> totalExpenditures)) */
const expenditureCache = new Map();

async function expendituresForYear(expenditureFile, revenueYear, label) {
  if (!expenditureCache.has(expenditureFile)) {
    let text;
    try {
      text = await ensureFile(expenditureFile, EXPENDITURE_FILES[expenditureFile]);
    } catch (err) {
      console.warn(`  (${expenditureFile} unavailable: ${err.message})`);
      expenditureCache.set(expenditureFile, null);
    }
    if (text !== undefined) {
      const rows = parseCsv(text, ['Fund Code', 'School Year Code', 'County District Code', 'Amount']);
      const byYear = new Map();
      for (const row of rows) {
        if (row['Fund Code'] !== '1') continue; // general fund only
        const year = row['School Year Code'];
        const code = String(row['County District Code']).padStart(5, '0');
        if (!byYear.has(year)) byYear.set(year, new Map());
        const districts = byYear.get(year);
        districts.set(code, (districts.get(code) || 0) + num(row['Amount']));
      }
      expenditureCache.set(expenditureFile, byYear);
    }
  }
  const byYear = expenditureCache.get(expenditureFile);
  if (!byYear) {
    if (!committed[label]) throw new Error(`${label}: no ${expenditureFile} and no spending in history.json to keep`);
    console.warn(`  (${label}: keeping the spending already in history.json)`);
    return new Map(committed[label].districts.map((d) => [d.code, d.exp]));
  }
  return byYear.get(revenueYear) ?? new Map();
}

async function buildYear({ label, enrollmentId, revenueFile, expenditureFile, revenueYear }) {
  const url = `https://data.wa.gov/resource/${enrollmentId}.json?$limit=2000&organizationlevel=District&gradelevel=All%20Grades`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Enrollment fetch failed for ${label}: ${res.status}`);
  const enrollRows = await res.json();
  const revenues = await revenuesForYear(revenueFile, revenueYear);
  const expenditures = await expendituresForYear(expenditureFile, revenueYear, label);
  const fundingEnrollment =
    (await fundingEnrollmentBySheet()).get(label) ?? new Map();

  const districts = [];
  let missingFinance = 0;
  let missingFundingEnrollment = 0;
  for (const row of enrollRows) {
    const code = String(row.districtcode).padStart(5, '0');
    const enrollment = num(row.all_students);
    if (enrollment === 0) continue;
    const rev = revenues.get(code);
    if (!rev) {
      missingFinance++;
      continue;
    }
    const districtFunding = fundingEnrollment.get(code);
    if (!districtFunding) {
      missingFundingEnrollment++;
      continue;
    }
    const roundedFundingEnrollment =
      Math.round(districtFunding.total * 100) / 100;
    const roundFte = (value) => Math.round(value * 100) / 100;
    // Buckets follow fiscal.wa.gov's K12FinanceDistrict report exactly, so each
    // dollar figure can be checked against a row there: "Local Taxes" is code
    // 1000 only, and "Other Revenues" is 2000 local non-tax + 7000 + 8000 +
    // 9000. Checked against Aberdeen and Crescent 2024-25 to the dollar.
    const local = rev.localTaxes || 0;
    const state = (rev.stateGeneral || 0) + (rev.stateSpecial || 0);
    const federal = (rev.federalGeneral || 0) + (rev.federalSpecial || 0);
    const other =
      (rev.localNonTax || 0) +
      (rev.otherDistricts || 0) +
      (rev.otherAgencies || 0) +
      (rev.otherFinancing || 0);
    const total = local + state + federal + other;
    if (total === 0) {
      missingFinance++;
      continue;
    }
    const roundedLocal = Math.round(local);
    const roundedState = Math.round(state);
    const roundedFederal = Math.round(federal);
    const roundedOther = Math.round(other);
    // Rounded from the unrounded total, not added up from the four rounded
    // categories, so it is the figure OSPI's own F-196 total rounds to. The
    // categories can therefore add up to $1 or $2 either side of it. Rounded
    // to the cent first: a sum of floats lands a hair under an exact .50 (two
    // 2023-24 totals did) and would otherwise round down.
    const roundedTotal = Math.round(Math.round(total * 100) / 100);
    const roundedExp = Math.round(expenditures.get(code) || 0);
    const fundBalance = fundBalanceData[label]?.[code] ?? null;
    // Last year's ending balance, so the page can show how much the balance
    // actually moved. Null for the first year on the site.
    const priorLabel = YEARS[YEARS.findIndex((y) => y.label === label) - 1]?.label;
    const priorFundBalance = priorLabel ? fundBalanceData[priorLabel]?.[code] ?? null : null;
    districts.push({
      code,
      name: row.districtname,
      county: row.county,
      // Charters and tribal compact schools belong to no ESD. The 2025-26
      // dataset writes the string "NULL" there; earlier years leave it out.
      esd: (row.esdname === 'NULL' ? '' : row.esdname || '').replace('Educational Service District', 'ESD').trim(),
      enrollment,
      fundingEnrollment: roundedFundingEnrollment,
      fundingFte: {
        elementary: roundFte(districtFunding.elementary),
        k3: roundFte(districtFunding.k3),
        grades46: roundFte(districtFunding.grades46),
        middle: roundFte(districtFunding.middle),
        high: roundFte(districtFunding.high),
        runningStart: roundFte(districtFunding.runningStart),
        openDoors: roundFte(districtFunding.openDoors),
        transitionalK: roundFte(districtFunding.transitionalK),
        nonStandard: roundFte(districtFunding.nonStandard),
      },
      demo: {
        lowIncome: num(row.low_income),
        ell: num(row.english_language_learners),
        sped: num(row.students_with_disabilities),
        homeless: num(row.homeless),
        migrant: num(row.migrant),
        highlyCapable: num(row.highly_capable),
        // OSPI's ">95%" top-range rule blanks low_income AND non_low_income to
        // 0 and names the rule in `dat`. Reading the 0 as a count showed
        // Mount Adams 2023-24 as 0% low income instead of "over 95%", so the
        // suppressed group is listed here and the pages say so.
        suppressed:
          /95%/.test(row.dat || '') && num(row.low_income) === 0 && num(row.non_low_income) === 0
            ? ['lowIncome']
            : [],
      },
      rev: {
        local: roundedLocal,
        state: roundedState,
        federal: roundedFederal,
        other: roundedOther,
        total: roundedTotal,
      },
      exp: roundedExp,
      // Revenue minus spending, as fiscal.wa.gov's general-fund totals define
      // both. This is NOT the change in fund balance: transfers to other funds
      // (capital projects, debt service, buses) are not in the spending total,
      // and prior-year adjustments move the balance too. Use fundBalance -
      // priorFundBalance for that.
      surplus: roundedTotal - roundedExp,
      // Ending total fund balance (savings carried forward) and the reserve
      // ratio (savings ÷ annual spending), from OSPI's F-196 item 442.
      fundBalance,
      priorFundBalance,
      reserveRatio:
        fundBalance != null && roundedExp > 0
          ? Math.round((fundBalance / roundedExp) * 1000) / 10
          : null,
      perPupil: Math.round(roundedTotal / roundedFundingEnrollment),
    });
  }

  districts.sort((a, b) => a.name.localeCompare(b.name));

  const totals = districts.reduce(
    (acc, d) => {
      acc.enrollment += d.enrollment;
      acc.fundingEnrollment += d.fundingEnrollment;
      acc.local += d.rev.local;
      acc.state += d.rev.state;
      acc.federal += d.rev.federal;
      acc.other += d.rev.other;
      acc.total += d.rev.total;
      acc.expenditures += d.exp;
      return acc;
    },
    { enrollment: 0, fundingEnrollment: 0, local: 0, state: 0, federal: 0, other: 0, total: 0, expenditures: 0 }
  );

  const perPupils = districts.map((d) => d.perPupil).sort((a, b) => a - b);
  const statewide = {
    districts: districts.length,
    enrollment: totals.enrollment,
    fundingEnrollment: Math.round(totals.fundingEnrollment * 100) / 100,
    revenues: totals,
    expenditures: totals.expenditures,
    surplus: totals.total - totals.expenditures,
    avgPerPupil: Math.round(totals.total / totals.fundingEnrollment),
    medianPerPupil: perPupils[Math.floor(perPupils.length / 2)],
    minPerPupil: perPupils[0],
    maxPerPupil: perPupils[perPupils.length - 1],
  };

  console.log(
    `${label}: ${districts.length} districts, ${statewide.enrollment.toLocaleString()} headcount, ${Math.round(statewide.fundingEnrollment).toLocaleString()} funding FTE, $${(totals.total / 1e9).toFixed(1)}B, $${statewide.avgPerPupil.toLocaleString()}/funding FTE (${missingFinance} without F-196; ${missingFundingEnrollment} without P-223 FTE)`
  );

  /*
    A silently botched parse (a renamed column the header check above
    doesn't cover, a shifted year code) used to produce a normal-looking
    build that quietly rendered $0-per-student statewide. These numbers have
    stayed in a narrow band for six years (309-319 districts, $16.9B-$21.0B)
    - a year that falls outside it is a parsing bug, not real news, and
    should stop the build rather than publish silently.
  */
  const totalRows = districts.length + missingFinance + missingFundingEnrollment;
  if (districts.length < 250 || districts.length > 350) {
    throw new Error(
      `${label}: ${districts.length} districts is implausible (expected roughly 300-320) - check the enrollment and finance source files`
    );
  }
  if (statewide.revenues.total < 5e9) {
    throw new Error(
      `${label}: statewide revenue of $${statewide.revenues.total.toLocaleString()} is implausible - check that the revenue CSV parsed correctly`
    );
  }
  if (totalRows > 0 && missingFinance / totalRows > 0.15) {
    throw new Error(
      `${label}: ${missingFinance} of ${totalRows} districts have no F-196 match - likely a column rename or ID mismatch in the revenue file`
    );
  }

  return { schoolYear: label, statewide, districts };
}

/** Same rule as slugify() in src/lib/district-slug.ts. */
function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/*
  district-refs.json: a URL slug for every entity that has had a district
  page, with the name from its newest year. A slug, once given, is kept: OSPI
  renamed Lopez School District to Lopez Island School District in 2025-26
  and its URL stays. Benge (no 2025-26 enrollment) and Summit Olympus (closed)
  keep their slugs here though they have no page while districts.json leaves
  them out (src/lib/district-slug.ts). Only an entity new to the file gets a
  slug made from its name.
*/
async function writeDistrictRefs(byYear) {
  const file = path.join(DATA_DIR, 'district-refs.json');
  const kept = new Map();
  try {
    for (const ref of JSON.parse(await readFile(file, 'utf8'))) kept.set(ref.code, ref.slug);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const names = new Map();
  for (const year of YEARS) {
    for (const d of byYear[year.label].districts) names.set(d.code, d.name);
  }
  // Entities that closed before the slugs were first kept (2026-12) get no
  // page: only those with a slug already and those in the newest year.
  const newest = byYear[YEARS[YEARS.length - 1].label].districts.map((d) => d.code);
  const codes = [...new Set([...kept.keys(), ...newest])].sort();
  const taken = new Set(kept.values());
  const refs = [];
  for (const code of codes) {
    const name = names.get(code);
    if (!name) continue;
    let slug = kept.get(code);
    if (!slug) {
      const base = slugify(name) || `district-${code}`;
      slug = taken.has(base) ? `${base}-${code}` : base;
      taken.add(slug);
    }
    refs.push({ code, name, slug });
  }
  await writeFile(file, JSON.stringify(refs, null, 1) + '\n');
}

async function main() {
  await loadCommitted();
  await loadFundBalance();
  const byYear = {};
  for (const year of YEARS) {
    byYear[year.label] = await buildYear(year);
  }

  const latest = YEARS[YEARS.length - 1].label;
  const sources = {
    enrollment:
      'OSPI Report Card Enrollment by school year (data.wa.gov), district totals, all grades',
    fundingEnrollment:
      'OSPI Final Enrollment Summary, annual-average FTE: K-12 including ALE, plus Running Start, Open Doors, Transitional Kindergarten and non-standard-year K-12 (P-223/P-223RS)',
    finance:
      'OSPI F-196 General Fund revenue actuals by school year (ospi.k12.wa.us/safs-data-files)',
    generated: new Date().toISOString().slice(0, 10),
  };

  await mkdir(DATA_DIR, { recursive: true });
  const districtsJson = JSON.stringify({ ...byYear[ANALYSIS_YEAR], sources });
  await writeFile(path.join(DATA_DIR, 'districts.json'), districtsJson);

  /*
    Same content, also written under public/ so it's fetchable straight off
    the deployed site (/data/districts.json) - the Sources page links to it as
    the derived table behind every figure on the site, not just the OSPI
    inputs it's built from.
  */
  await mkdir(PUBLIC_DIR, { recursive: true });
  await writeFile(path.join(PUBLIC_DIR, 'districts.json'), districtsJson);
  await writeFile(
    path.join(DATA_DIR, 'history.json'),
    JSON.stringify({ years: YEARS.map((y) => y.label), latest, sources, byYear })
  );

  /*
    Just the year labels, for the several places that need to know which years
    exist without needing a single figure from them - the header's year picker
    and the assistant's request validator. Both used to read YEARS off
    history.json, which put the full megabyte into the shared bundle of every
    route, including /404 and /sources.
  */
  await writeFile(
    path.join(DATA_DIR, 'years.json'),
    JSON.stringify({
      years: YEARS.map((y) => y.label),
      latest,
      analysisYear: ANALYSIS_YEAR,
    })
  );

  await writeDistrictRefs(byYear);

  /*
    The Take Action brief needs one number per district - funded enrollment in
    the earliest year - to say whether enrollment is falling. Importing
    history.json for that would put a megabyte of six-year detail into a page
    that shows none of it, so the baseline is emitted separately at about 6KB.
  */
  const baseLabel = YEARS[0].label;
  const baseline = {};
  for (const district of byYear[baseLabel].districts) {
    baseline[district.code] = district.fundingEnrollment;
  }
  await writeFile(
    path.join(DATA_DIR, 'enrollment-baseline.json'),
    JSON.stringify({
      baseYear: baseLabel,
      latestYear: ANALYSIS_YEAR,
      districts: baseline,
    })
  );

  console.log(
    `Wrote districts.json (${ANALYSIS_YEAR}), history.json (${YEARS.length} years, latest ${latest}), years.json and enrollment-baseline.json (${baseLabel})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
