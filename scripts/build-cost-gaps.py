"""
Builds src/data/cost-gaps.json: three cost-vs-funding measures per district
that the Lake Washington / Tacoma / Yakima complaint (King Co. 26-2-38226-3
SEA, Dec. 2, 2026) cites from AESD, computed here for every district from
OSPI's own files on the definitions of AESD's dashboard. Utilities and
substitutes are 2025-26; the safety net is 2024-25, the newest summary OSPI
has posted (SAFETY_NET_YEAR). Shown on
/msoc-funding (utilities), /special-education-funding (safety net),
/substitute-teacher-funding, each district page ("Beyond the Big 3") and in the
assistant's district context, all through src/lib/cost-gaps.ts.

  utilitiesInsurance
    spent   F-196 general-fund expenditures in districtwide support (program
            97), activity 65 (utilities) + activity 68 (insurance), every
            object except salaries and benefits (2, 3, 4).
                                                     gf-exp-detail-2526.csv
    funded  The utilities part of formula MSOC for general education and CTE:
            Z140 (regular), Z158 (CTE 7-8), Z167 and Z176 (CTE 9-12), plus the
            regular utilities rate for each ALE and transition-to-kindergarten
            FTE, plus the whole MSOC of small schools (M91), which the formula
            pays as one amount with no utilities part of its own.
            The 2025-26 extract still lists every MSOC part at its 2024-25
            rate and pays each program's total at the 2025-26 rate (regular
            M8T = M8 x 1614.28/1533.02 in every district, CTE x 1810.11/1757.39).
            So each utilities part here is raised by its program's ratio, and
            the regular utilities rate is the 2024-25 part's share of the
            regular rate (Z140/M8) times the 2025-26 rate (M80T): $461.67.
            Raising the parts by the same ratio as the total is this script's
            assumption; the statute sets only the total.
                                                     Extract AUG 2526.xlsx

  substitutes
    spent   Temporary salaries (NCES object 120) of certificated and
            classified staff (objects 2 and 3) in basic education, ALE and CTE
            (programs 01, 02, 31, 34), activities 22-27 and 35. NCES 120 is
            "temporary salaries", so this can include temporary staff who are
            not substitutes.                         gf-exp-detail-2526.csv
    funded  Formula substitute allocation: Basic Ed Z353 + Z475 (small
            schools) + Z122 / Z136 (CTE 7-8 / 9-12), 4 days x $151.86 per
            funded teacher, plus the same allowance for ALE students, counted
            as one teacher per 28.74 FTE (the grade 9-12 class size, State
            Constants 536X).                           Extract AUG 2526.xlsx

  safetyNet
    Special education safety net applications, from OSPI's "2024-25 Safety Net
    Application Summary" (snetapps-2425.pdf, downloaded into scripts/raw on
    first run). OSPI had posted no 2025-26 summary on 2026-12-16 (2023-24's
    came out in February 2025, 2024-25's in November 2025), so this measure
    stays a year behind the other two and says so. Only applicants are listed; a district absent from the PDF
    applied for nothing and gets zeros. hni = High Need Individual, ci =
    Community Impact.

  formula
    The rates the funded figures rest on: the regular per-student MSOC
    utilities rate, substitute days (116X) and the substitute daily rate
    (132X), so the pages quote the workbook.

For 2024-25 AESD built its substitutes table on the August 2025 monthly extract
and its utilities table on the final extract, and this script followed each.
OSPI's final 2025-26 extract is not out yet, so both come from August 2026.

What follows is the 2024-25 check (commit 1a976b0 and before), not redone for
2025-26: AESD has published no 2025-26 figures for these measures.
Checked against AESD's dashboard tables (2024-25, read 2026-12-12), in whole
dollars, for the site's entities each table lists: utilities spent 313 of 313
equal, utilities funded 312 of 313 (one differs by $1 of rounding), substitutes
spent and funded 314 of 314.
Statewide net gap over the site's 315 entities: utilities and insurance
$138.7M (the complaint cites $141M), substitutes $189.5M (complaint: $189M).
Checked against the complaint ($M, complaint -> this script):
  substitutes funded   LWSD 0.9 -> 0.91, Tacoma 0.81 -> 0.81, Yakima 0.442 -> 0.44
  substitutes spent    LWSD 6.2 -> 6.19, Tacoma 4.6+ -> 4.70, Yakima 3.9+ -> 3.94
  utilities spent      LWSD 15.7 -> 15.70, Tacoma 16 -> 16.07, Yakima 9.1 -> 9.07
  utilities funded     LWSD 13.0 -> 13.09, Tacoma 11.6 -> 11.93, Yakima 6.5 -> 6.45
  safety net HNI count LWSD 317, Tacoma 180, Yakima 78 - exact
Tacoma's utilities funding is above the complaint's because the dashboard has
since added transition-to-kindergarten students (648 FTE there).
Safety net: 162 of the site's entities applied; the PDF's 7,440 HNI requests
= 7,252 here + 188 from three non-district applicants (06801 ESD 112, 34974 /
34975 state schools for the blind and deaf), which the site has no row for.

Run: python scripts/build-cost-gaps.py
The F-196 file and the workbooks are the ones the other build scripts keep in
scripts/raw; run those first on a fresh checkout (the error names which).
"""
import csv
import json
import os
import re
import urllib.request
from collections import defaultdict

import openpyxl
import pdfplumber

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'scripts', 'raw')
SCHOOL_YEAR = '2025-26'
EXP_DETAIL = os.path.join(RAW, 'gf-exp-detail-2526.csv')
WORKBOOK = os.path.join(RAW, 'Extract AUG 2526.xlsx')
SAFETY_NET_YEAR = '2024-25'
SAFETY_NET = os.path.join(RAW, 'snetapps-2425.pdf')
SAFETY_NET_URL = 'https://ospi.k12.wa.us/sites/default/files/2025-11/snetapps-2425.pdf'
DISTRICTS = os.path.join(ROOT, 'src', 'data', 'districts.json')
OUT = os.path.join(ROOT, 'src', 'data', 'cost-gaps.json')

# Inputs another script downloads; this one only checks they are there.
FETCHED_BY = {
    EXP_DETAIL: 'npm run fetch-spending',
    WORKBOOK: 'python scripts/build-big3.py',
}


def ensure_inputs():
    missing = [f'  {path}  (run: {cmd})' for path, cmd in FETCHED_BY.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit('Missing input files:\n' + '\n'.join(missing))
    if not os.path.exists(SAFETY_NET):
        print(f'Downloading {os.path.basename(SAFETY_NET)}...')
        os.makedirs(RAW, exist_ok=True)
        urllib.request.urlretrieve(SAFETY_NET_URL, SAFETY_NET)

UTILITY_PROGRAM = '97'
UTILITY_ACTIVITIES = {'65', '68'}
STAFF_OBJECTS = {'2', '3', '4'}  # salaries and benefits
SUB_OBJECTS = {'2', '3'}
SUB_NCES = '120'
SUB_PROGRAMS = {'01', '02', '31', '34'}
SUB_ACTIVITIES = {'22', '23', '24', '25', '26', '27', '35'}

REGULAR_UTILITIES = 'Z140'
CTE_UTILITIES = ('Z158', 'Z167', 'Z176')
SMALL_SCHOOL_MSOC = 'M91'
# Each program's MSOC rate in the extract's parts (2024-25) and paid (2025-26).
PART_RATES = ('M80', 'M82')    # Calculated sheet
PAID_RATES = ('M80T', 'M82T')  # Basic Ed sheet
SUB_COLS = ('Z353', 'Z475', 'Z122', 'Z136')
ALE_COLS = ('A18', 'A19', 'A20')  # Header sheet: ALE FTE, grades K-6, 7-8, 9-12
TK_COL = 'TKZ271'


def code_of(value):
    return str(value or '').strip().zfill(5)


def spent_from_f196():
    utilities = defaultdict(float)
    substitutes = defaultdict(float)
    with open(EXP_DETAIL, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            code = code_of(row['County District Code'])
            program = row['Program Code'].strip().zfill(2)
            activity = row['Activity Code'].strip().zfill(2)
            obj = row['Object Code'].strip()
            amount = float(row['Amount'] or 0)
            if program == UTILITY_PROGRAM and activity in UTILITY_ACTIVITIES and obj not in STAFF_OBJECTS:
                utilities[code] += amount
            if (
                obj in SUB_OBJECTS
                and row['NCES Code'].strip() == SUB_NCES
                and program in SUB_PROGRAMS
                and activity in SUB_ACTIVITIES
            ):
                substitutes[code] += amount
    return utilities, substitutes


def sheet(book, name, items):
    """{district code: {item code: value}} for the named items of one sheet.
    Columns are found by the item code that opens each header cell."""
    rows = book[name].iter_rows(values_only=True)
    header = next(rows)
    index = {}
    for i, cell in enumerate(header):
        if isinstance(cell, str):
            index.setdefault(cell.split('\n')[0].strip(), i)
    missing = [item for item in items if item not in index]
    if missing:
        raise SystemExit(f'sheet {name}: no column for {missing}')
    out = {}
    for row in rows:
        if row and row[0]:
            out[code_of(row[0])] = {
                item: row[index[item]] if isinstance(row[index[item]], (int, float)) else 0
                for item in items
            }
    return out


def one_rate(rows, item):
    """The one statewide amount an item carries on every row."""
    found = {row[item] for row in rows.values() if row[item]}
    if len(found) != 1:
        raise SystemExit(f'{item} is not one statewide rate: {sorted(found)[:5]}')
    return found.pop()


def funded_from_workbooks():
    book = openpyxl.load_workbook(WORKBOOK, read_only=True, data_only=True)
    calculated = sheet(book, 'Calculated', (REGULAR_UTILITIES, SMALL_SCHOOL_MSOC, 'M8') + CTE_UTILITIES + PART_RATES)
    basic_ed = sheet(book, 'Basic Ed', SUB_COLS + PAID_RATES)
    header = sheet(book, 'Header', ALE_COLS + (TK_COL,))
    constants = next(iter(sheet(book, 'State Constants', ('116X', '132X', '536X')).values()))
    book.close()

    # Utilities and insurance: each part raised from its 2024-25 rate to the
    # program's 2025-26 rate (see the docstring).
    regular_scale = one_rate(basic_ed, 'M80T') / one_rate(calculated, 'M80')
    cte_scale = one_rate(basic_ed, 'M82T') / one_rate(calculated, 'M82')
    # One share in every district, to the rounding of cents.
    shares = {round(row[REGULAR_UTILITIES] / row['M8'], 6) for row in calculated.values() if row['M8'] > 1000}
    if len(shares) != 1:
        raise SystemExit(f'{REGULAR_UTILITIES} is not one share of M8: {sorted(shares)[:5]}')
    rate = round(shares.pop() * one_rate(basic_ed, 'M80T'), 2)
    funded_util = {
        code: row[REGULAR_UTILITIES] * regular_scale
        + sum(row[c] for c in CTE_UTILITIES) * cte_scale
        + row[SMALL_SCHOOL_MSOC]
        + sum(header.get(code, {}).values()) * rate
        for code, row in calculated.items()
    }

    # Substitutes.
    ale = {code: sum(row[c] for c in ALE_COLS) for code, row in header.items()}
    per_ale_fte = constants['116X'] * constants['132X'] / constants['536X']
    funded_subs = {
        code: sum(row[c] for c in SUB_COLS) + ale.get(code, 0) * per_ale_fte
        for code, row in basic_ed.items()
    }

    formula = {
        'utilitiesPerStudent': rate,
        'substituteDays': constants['116X'],
        'substituteRatePerDay': constants['132X'],
    }
    print(f'formula constants {formula}; MSOC part scales regular {regular_scale:.5f}, CTE {cte_scale:.5f}; '
          f'substitute allowance per ALE FTE {per_ale_fte:.4f}')
    return funded_util, funded_subs, formula


MONEY = r'(-?\$[\d,]+)'
SN_ROW = re.compile(rf'^(\d{{5}})\b.*?{MONEY} {MONEY} (\d+) (\d+) {MONEY} {MONEY}$')


def money(text):
    return int(text.replace('$', '').replace(',', ''))


def safety_net():
    out = {}
    starts = 0
    with pdfplumber.open(SAFETY_NET) as pdf:
        for page in pdf.pages:
            for line in (page.extract_text() or '').splitlines():
                line = line.strip()
                if re.match(r'^\d{5}\b', line):
                    starts += 1
                m = SN_ROW.match(line)
                if not m:
                    continue
                code, hni_req_amt, hni_awd_amt, hni_req, hni_awd, ci_req, ci_awd = m.groups()
                out[code] = {
                    'hniRequested': int(hni_req),
                    'hniAwarded': int(hni_awd),
                    'hniRequestAmount': money(hni_req_amt),
                    'hniAwardAmount': money(hni_awd_amt),
                    'ciRequestAmount': money(ci_req),
                    'ciAwardAmount': money(ci_awd),
                }
    if len(out) != starts:
        raise SystemExit(f'safety net: parsed {len(out)} of {starts} rows')
    return out


def main():
    ensure_inputs()
    with open(DISTRICTS, encoding='utf-8') as handle:
        site = json.load(handle)
    codes = sorted(d['code'] for d in site['districts'])

    spent_util, spent_subs = spent_from_f196()
    funded_util, funded_subs, formula = funded_from_workbooks()
    sn = safety_net()
    zero_sn = {k: 0 for k in next(iter(sn.values()))}

    districts = {}
    for code in codes:
        districts[code] = {
            'utilitiesInsurance': {
                'spent': round(spent_util.get(code, 0)),
                'funded': round(funded_util.get(code, 0)),
            },
            'substitutes': {
                'spent': round(spent_subs.get(code, 0)),
                'funded': round(funded_subs.get(code, 0)),
            },
            'safetyNet': sn.get(code, zero_sn),
        }

    unmatched = sorted(set(sn) - set(codes))
    payload = {
        'schoolYear': SCHOOL_YEAR,
        'safetyNetYear': SAFETY_NET_YEAR,
        'source': (
            'OSPI F-196 general-fund expenditure detail, OSPI 2025-26 apportionment '
            f'extract (August 2026), OSPI {SAFETY_NET_YEAR} Safety Net Application '
            "Summary; on the definitions of AESD's dashboard, in scripts/build-cost-gaps.py"
        ),
        # The rates the funded figures are built from, so the pages quote the
        # workbook rather than restating a literal that goes stale.
        'formula': formula,
        'safetyNetUrl': SAFETY_NET_URL,
        'districts': districts,
    }
    with open(OUT, 'w', encoding='utf-8') as handle:
        json.dump(payload, handle, separators=(',', ':'))

    applied = sum(1 for c in codes if c in sn)
    print(f'{len(codes)} entities written; {applied} with safety-net applications')
    print(f'safety-net applicants not in the site list: {unmatched}')
    for code, name in (('17414', 'LWSD'), ('27010', 'Tacoma'), ('39007', 'Yakima')):
        d = districts[code]
        u, s = d['utilitiesInsurance'], d['substitutes']
        print(
            f"{name}: utilities {u['spent']/1e6:.2f}/{u['funded']/1e6:.2f}  "
            f"subs {s['spent']/1e6:.2f}/{s['funded']/1e6:.3f}  "
            f"safety net {d['safetyNet']['hniRequested']}"
        )


if __name__ == '__main__':
    main()
