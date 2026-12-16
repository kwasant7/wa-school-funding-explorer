"""Builds src/data/big3.json: each district's 2024-25 funding and cost in the
"Big 3" programs (special education, transportation, MSOC) and the student
count the gaps are divided by - computed from OSPI's own files, on the
definitions of the AESD Big 3 dashboard, so the site shows the figures the
dashboard shows without reading anything from the dashboard.
  https://app.powerbi.com/view?r=eyJrIjoiMzNiMGJlMjUtMTcwNC00YWMwLTg0ODktYTU5Zjg3NGJmOWJmIiwidCI6ImE5ZWIyNzExLTg0M2YtNDhjMC04M2NkLWM0M2FjNjAwOTgzMSJ9

Inputs, all OSPI (scripts/raw):
  gf-exp-detail-2425.csv   F-196 general-fund expenditures, one row per
                           program / activity / object / NCES code
  gf-revenues-2425.csv     F-196 general-fund revenues by revenue code
  Extract Aug 2425.xlsx    the August 2025 monthly apportionment extract.
                           AESD built its 2024-25 funding and student figures
                           on this month, not on the final extract OSPI posted
                           in January 2026, which revised some enrollments
                           (Bellevue's grades 9-12 fell by 53 FTE). To follow
                           the final extract instead, point EXTRACT at it.

Definitions (general fund only):
  Special education  cost     F-196 programs 21 and 24.
                     funding  every revenue code ending in 21 or 24 (state
                              3121/4121, federal IDEA 6124, Medicaid 6321,
                              other agencies 4321, other districts 7121).
  Transportation     cost     F-196 program 99.
                     funding  every revenue code ending in 99 (state 4199,
                              other agencies 4399, other districts 7199).
  MSOC               cost     objects 5/7/8/9 in programs
                              01/02/03/31/34/55/65/74/97, less athletics
                              (activity 28), less NCES 321/322/511/519/565/569/
                              710/720/820/831/832/833/835/950/960, less NCES
                              580 under objects 5 and 7. A district with no
                              grade 9-12 students also has its payment to the
                              high-school district that serves them (program
                              01, activity 29) taken off - see "Not exact".
                     funding  Basic Ed sheet: Z390 (general education MSOC,
                              small schools included) + Z164 (CTE 7-8) + 146A
                              (CTE 9-12), plus two amounts for alternative
                              learning (ALE) students, whom the formula funds
                              at a flat rate with no MSOC line of their own:
                              ALE FTE x the regular MSOC rate (State Constants
                              M80), and grade 9-12 ALE FTE x 8% of the lab
                              science MSOC rate (M81).
  Students           Header sheet: K-12 regular enrollment (Z271, 043A, 045A,
                     047A, 049A, 051A) + ALE FTE (A18-A20) + transition to
                     kindergarten (TKZ271). No Running Start, no dropout
                     reengagement.

Checked against the dashboard's 2024-25 tables (319 entities) on 2026-12-12:
funding, cost and students equal the dashboard to the cent everywhere except
the one case below.

Not exact: MSOC cost in 31 districts without a high school. The dashboard takes
off an amount from OSPI's non-high payment form, which OSPI does not publish as
data; the payment a district booked to program 01, activity 29 stands in for
it here. The two agree to the cent for 15 of the 46 such districts. For the
other 31 the difference is under $50,000 in all but two (Grapeview, where this
file's cost is $144,019 higher, and Keller, $141,504 lower), and it nets to
about $9,000 statewide. Those 31 are listed in NON_HIGH_COST_DIFFERS and carry
"msocCostDiffers" in the output, so the site can put a note on them.

Entities: every one with students in the extract, which is the dashboard's
list plus one charter school the dashboard leaves out (DASHBOARD_OMITS). The
site shows its state-allocation figures for that school and says so, so it is
left out here too.

Run: python scripts/build-big3.py
The F-196 files are the ones `npm run fetch-data` and `npm run fetch-spending`
keep in scripts/raw. The extract is downloaded on first run (it sits inside
OSPI's 264 MB archive of 2024-25 monthly extracts).
"""
import csv
import json
import os
import urllib.request
import zipfile
from collections import defaultdict

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')
OUT = os.path.join(HERE, '..', 'src', 'data', 'big3.json')

EXP_DETAIL = os.path.join(RAW, 'gf-exp-detail-2425.csv')
REVENUES = os.path.join(RAW, 'gf-revenues-2425.csv')
EXTRACT_NAME = 'Extract Aug 2425.xlsx'
EXTRACT = os.path.join(RAW, EXTRACT_NAME)
EXTRACT_ARCHIVE_URL = 'https://ospi.k12.wa.us/sites/default/files/safs/2425_Extract_Files.zip'
F196_YEAR = '2024-2025'
SCHOOL_YEAR = '2024-25'

FETCHED_BY = {EXP_DETAIL: 'npm run fetch-spending', REVENUES: 'npm run fetch-data'}

SPED_PROGRAMS = {'21', '24'}
TRANSPORTATION_PROGRAM = '99'
MSOC_PROGRAMS = {'01', '02', '03', '31', '34', '55', '65', '74', '97'}
MSOC_OBJECTS = {'5', '7', '8', '9'}
MSOC_EXCLUDED_ACTIVITY = '28'
MSOC_EXCLUDED_NCES = {
    '321', '322', '511', '519', '565', '569', '710', '720',
    '820', '831', '832', '833', '835', '950', '960',
}
MSOC_EXCLUDED_NCES_OBJ57 = '580'

K12_COLUMNS = ('Z271', '043A', '045A', '047A', '049A', '051A')
HIGH_SCHOOL_COLUMN = '051A'
ALE_COLUMNS = ('A18', 'A19', 'A20')  # grades K-6, 7-8, 9-12
TK_COLUMN = 'TKZ271'
MSOC_FUNDING_COLUMNS = ('Z390', 'Z164', '146A')
ALE_LAB_SCIENCE_SHARE = 0.08

# Whatcom Intergenerational High School: has students and an F-196, but no line
# on the dashboard.
DASHBOARD_OMITS = {'37902'}

# Districts with no high school whose MSOC cost here is not the dashboard's
# ("Not exact" above), from the comparison dated in that note. Keyed by school
# year: a year that has not been compared flags nobody.
NON_HIGH_COST_DIFFERS = {
    '2024-25': {
        '06103', '09013', '09102', '10003', '10065', '11054', '14065', '14104',
        '19007', '20215', '20403', '21036', '23042', '23054', '23402', '23404',
        '27019', '29317', '30002', '30029', '31063', '32123', '32312', '33030',
        '33183', '33202', '33205', '36101', '38264', '38304', '39002',
    },
}


def code_of(value):
    return str(value or '').strip().zfill(5)


def ensure_inputs():
    missing = [f'  {path}  (run: {cmd})' for path, cmd in FETCHED_BY.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit('Missing input files:\n' + '\n'.join(missing))
    if not os.path.exists(EXTRACT):
        archive = os.path.join(RAW, 'monthly-extracts-2425.zip')
        print(f'Downloading {EXTRACT_ARCHIVE_URL} for {EXTRACT_NAME}...')
        urllib.request.urlretrieve(EXTRACT_ARCHIVE_URL, archive)
        with zipfile.ZipFile(archive) as zf:
            zf.extract(EXTRACT_NAME, RAW)
        os.remove(archive)


def f196():
    """Per-district F-196 sums: special education, transportation and MSOC cost,
    the non-high payment, and special education and transportation funding."""
    cost = defaultdict(lambda: defaultdict(float))
    with open(EXP_DETAIL, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if row['Fund Code'].strip() != '1' or row['School Year Code'].strip() != F196_YEAR:
                continue
            totals = cost[code_of(row['County District Code'])]
            program = row['Program Code'].strip().zfill(2)
            activity = row['Activity Code'].strip().zfill(2)
            obj = row['Object Code'].strip()
            nces = row['NCES Code'].strip()
            amount = float(row['Amount'] or 0)
            if program in SPED_PROGRAMS:
                totals['sped'] += amount
            if program == TRANSPORTATION_PROGRAM:
                totals['transportation'] += amount
            if program == '01' and activity == '29':
                totals['nonHighPayment'] += amount
            if (
                program in MSOC_PROGRAMS
                and obj in MSOC_OBJECTS
                and activity != MSOC_EXCLUDED_ACTIVITY
                and nces not in MSOC_EXCLUDED_NCES
                and not (nces == MSOC_EXCLUDED_NCES_OBJ57 and obj in ('5', '7'))
            ):
                totals['msoc'] += amount

    funding = defaultdict(lambda: defaultdict(float))
    with open(REVENUES, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if row['Fund Code'].strip() != '1' or row['School Year Code'].strip() != F196_YEAR:
                continue
            ending = row['Revenue Code'].strip()[-2:]
            key = 'sped' if ending in SPED_PROGRAMS else 'transportation' if ending == TRANSPORTATION_PROGRAM else None
            if key:
                funding[code_of(row['County District Code'])][key] += float(row['Amount'] or 0)
    return cost, funding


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
        raise SystemExit(f'{EXTRACT_NAME}, sheet {name}: no column for {missing}')
    out = {}
    for row in rows:
        if row and row[0]:
            out[code_of(row[0])] = {
                item: row[index[item]] if isinstance(row[index[item]], (int, float)) else 0
                for item in items
            }
    return out


def money(value):
    return round(value, 2) + 0.0  # + 0.0 turns -0.0 into 0.0


def main():
    ensure_inputs()
    cost, funding = f196()

    book = openpyxl.load_workbook(EXTRACT, read_only=True, data_only=True)
    header = sheet(book, 'Header', K12_COLUMNS + ALE_COLUMNS + (TK_COLUMN,))
    basic_ed = sheet(book, 'Basic Ed', MSOC_FUNDING_COLUMNS)
    constants = next(iter(sheet(book, 'State Constants', ('M80', 'M81')).values()))
    book.close()
    msoc_rate, lab_science_rate = constants['M80'], constants['M81']

    cost_differs = NON_HIGH_COST_DIFFERS.get(SCHOOL_YEAR, set())
    flagged = set()
    districts = {}
    for code in sorted(header):
        h = header[code]
        ale = sum(h[c] for c in ALE_COLUMNS)
        ale_high = h[ALE_COLUMNS[2]]
        students = sum(h[c] for c in K12_COLUMNS) + ale + h[TK_COLUMN]
        if students <= 0 or code in DASHBOARD_OMITS:
            continue
        spent, received = cost[code], funding[code]
        is_non_high = h[HIGH_SCHOOL_COLUMN] + ale_high == 0
        msoc_funding = (
            sum(basic_ed.get(code, {}).get(c, 0) for c in MSOC_FUNDING_COLUMNS)
            + ale * msoc_rate
            + ale_high * lab_science_rate * ALE_LAB_SCIENCE_SHARE
        )
        districts[code] = {
            'sped': {'revenue': money(received['sped']), 'cost': money(spent['sped'])},
            'students': money(students),
            'transportation': {
                'revenue': money(received['transportation']),
                'cost': money(spent['transportation']),
            },
            'msoc': {
                'revenue': money(msoc_funding),
                'cost': money(spent['msoc'] - (spent['nonHighPayment'] if is_non_high else 0)),
            },
        }
        if is_non_high and code in cost_differs:
            districts[code]['msocCostDiffers'] = True
            flagged.add(code)
    if flagged != cost_differs:
        raise SystemExit(f'NON_HIGH_COST_DIFFERS: not a district without a high school: {sorted(cost_differs - flagged)}')

    payload = {
        'schoolYear': SCHOOL_YEAR,
        'source': (
            'OSPI F-196 general-fund actuals and the August 2025 apportionment extract, '
            "on the AESD Big 3 dashboard's definitions; see scripts/build-big3.py"
        ),
        'districts': districts,
    }
    with open(OUT, 'w', encoding='utf-8') as handle:
        json.dump(payload, handle, separators=(',', ':'))
        handle.write('\n')

    print(f'Wrote {len(districts)} districts to {os.path.relpath(OUT, HERE)}')
    print(f'rates: MSOC {msoc_rate}, lab science {lab_science_rate}')
    for code, name in (('17405', 'Bellevue'), ('17414', 'Lake Washington'), ('27010', 'Tacoma')):
        d = districts[code]
        print(
            f"{name}: students {d['students']:,.2f}; "
            + '; '.join(f"{k} {d[k]['revenue']:,.2f} / {d[k]['cost']:,.2f}" for k in ('sped', 'transportation', 'msoc'))
        )


if __name__ == '__main__':
    main()
