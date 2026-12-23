"""Builds src/data/big3.json (2025-26) and src/data/big3-2024-25.json: each
district's funding and cost in the "Big 3" programs (special education,
transportation, MSOC) and the student count the gaps are divided by - computed
from OSPI's own files, on the definitions of the AESD Big 3 dashboard, so the
site shows the figures the dashboard shows without reading anything from the
dashboard.
  https://app.powerbi.com/view?r=eyJrIjoiMzNiMGJlMjUtMTcwNC00YWMwLTg0ODktYTU5Zjg3NGJmOWJmIiwidCI6ImE5ZWIyNzExLTg0M2YtNDhjMC04M2NkLWM0M2FjNjAwOTgzMSJ9

Inputs, all OSPI (scripts/raw), for each year in YEARS:
  gf-exp-detail-YYYY.csv   F-196 general-fund expenditures, one row per
                           program / activity / object / NCES code
  gf-revenues-YYYY.csv     F-196 general-fund revenues by revenue code
  Extract Aug YYYY.xlsx    the August monthly apportionment extract, the
                           year's last month. AESD built its 2024-25 funding
                           and student figures on August 2025, not on the
                           final extract OSPI posted in January 2026, which
                           revised some enrollments (Bellevue's grades 9-12
                           fell by 53 FTE). 2025-26 uses August 2026 the same
                           way.

Definitions (general fund only):
  Special education  cost     F-196 programs 21 and 24.
                     funding  every revenue code ending in 21 or 24 (state
                              3121/4121, federal IDEA 6124, Medicaid 6321,
                              other agencies 4321, other districts 7121).
  Transportation     cost     F-196 program 99.
                     funding  every revenue code ending in 99 (state 4199,
                              other agencies 4399, other districts 7199).
                     Both fundings also carry where the money came from, by the
                     first digit of the revenue code, as the rest of the site
                     sorts revenue: 3/4 state (other state agencies' 4321 and
                     4399 included), 5/6 federal; whatever is left is other,
                     nearly all payments from other districts.
  MSOC               cost     objects 5/7/8/9 in programs
                              01/02/03/31/34/55/65/74/97, less athletics
                              (activity 28), less NCES 321/322/511/519/565/569/
                              710/720/820/831/832/833/835/950/960, less NCES
                              580 under objects 5 and 7. A district with no
                              grade 9-12 students also has its payment to the
                              high-school district that serves them (program
                              01, activity 29) taken off - see "Not exact".
                     funding  Z390 (general education MSOC, small schools
                              included) + CTE 7-8 MSOC (Z164) + CTE 9-12 MSOC
                              (146A), plus two amounts for alternative learning
                              (ALE) students, whom the formula funds at a flat
                              rate with no MSOC line of their own: ALE FTE x
                              the regular MSOC rate (M80), and grade 9-12 ALE
                              FTE x 8% of the lab science (grade 9-12
                              additional) MSOC rate (M81). All of it is
                              state money. Districts also spend levy and other
                              money on MSOC, but no revenue code marks it.
  Students           Header sheet: K-12 regular enrollment (Z271, 043A, 045A,
                     047A, 049A, 051A) + ALE FTE (A18-A20) + transition to
                     kindergarten (TKZ271). No Running Start, no dropout
                     reengagement.

Where the two extracts keep these: 2024-25 has all of them on the Basic Ed and
State Constants sheets. The 2025-26 extract moved Z390 to the Calculated sheet,
where it is built on the 2025-26 per-student rates (Z390 = M8T + M16T + M91 in
every district), renamed Z164 to Z164T, and dropped the State Constants rates
for the per-student amounts on each Basic Ed row (M80T $1,614.28, M81T
$214.84). Using M80T and M81T for the two ALE amounts is this script's
assumption: AESD has published no 2025-26 MSOC to check it against.

Checked against the dashboard's 2024-25 tables (319 entities) on 2026-12-12:
funding, cost and students equal the dashboard to the cent everywhere except
the one case below. 2025-26 is not checked: on 2026-12-16 the dashboard's
2025-26 rows had MSOC $0 for every district, and its special education and
transportation figures were not the year's actuals.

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
keep in scripts/raw. Each extract is downloaded on first run (it sits inside
OSPI's archive of the year's monthly extracts).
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
DATA = os.path.join(HERE, '..', 'src', 'data')
SAFS = 'https://ospi.k12.wa.us/sites/default/files/safs'

# Per school year: its inputs, the output file, and where its extract keeps the
# MSOC funding pieces - (sheet, item) for Z390, CTE 7-8 and CTE 9-12, and for
# the regular and lab science per-student rates.
YEARS = {
    '2024-25': {
        'out': 'big3-2024-25.json',
        'f196Year': '2024-2025',
        'expDetail': 'gf-exp-detail-2425.csv',
        'revenues': 'gf-revenues-2425.csv',
        'extract': 'Extract Aug 2425.xlsx',
        'extractMonth': 'August 2025',
        'archive': f'{SAFS}/2425_Extract_Files.zip',
        'msocFunding': (('Basic Ed', 'Z390'), ('Basic Ed', 'Z164'), ('Basic Ed', '146A')),
        'rates': (('State Constants', 'M80'), ('State Constants', 'M81')),
        'checkedAgainstDashboard': True,
    },
    '2025-26': {
        'out': 'big3.json',
        'f196Year': '2025-2026',
        'expDetail': 'gf-exp-detail-2526.csv',
        'revenues': 'gf-revenues-2526.csv',
        'extract': 'Extract AUG 2526.xlsx',
        'extractMonth': 'August 2026',
        'archive': f'{SAFS}/2526_Extract_Files.zip',
        'msocFunding': (('Calculated', 'Z390'), ('Basic Ed', 'Z164T'), ('Basic Ed', '146A')),
        'rates': (('Basic Ed', 'M80T'), ('Basic Ed', 'M81T')),
        'checkedAgainstDashboard': False,
    },
}

SPED_PROGRAMS = {'21', '24'}
TRANSPORTATION_PROGRAM = '99'
GOVERNMENT = {'3': 'state', '4': 'state', '5': 'federal', '6': 'federal'}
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


def ensure_inputs(year):
    exp_detail = os.path.join(RAW, year['expDetail'])
    revenues = os.path.join(RAW, year['revenues'])
    fetched_by = {exp_detail: 'npm run fetch-spending', revenues: 'npm run fetch-data'}
    missing = [f'  {path}  (run: {cmd})' for path, cmd in fetched_by.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit('Missing input files:\n' + '\n'.join(missing))
    if not os.path.exists(os.path.join(RAW, year['extract'])):
        archive = os.path.join(RAW, os.path.basename(year['archive']))
        print(f"Downloading {year['archive']} for {year['extract']}...")
        urllib.request.urlretrieve(year['archive'], archive)
        with zipfile.ZipFile(archive) as zf:
            zf.extract(year['extract'], RAW)
        os.remove(archive)


def f196(year):
    """Per-district F-196 sums: special education, transportation and MSOC cost,
    the non-high payment, and special education and transportation funding, in
    total and from the state and federal governments ('sped state', ...)."""
    f196_year = year['f196Year']
    cost = defaultdict(lambda: defaultdict(float))
    with open(os.path.join(RAW, year['expDetail']), encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if row['Fund Code'].strip() != '1' or row['School Year Code'].strip() != f196_year:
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
    with open(os.path.join(RAW, year['revenues']), encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if row['Fund Code'].strip() != '1' or row['School Year Code'].strip() != f196_year:
                continue
            ending = row['Revenue Code'].strip()[-2:]
            key = 'sped' if ending in SPED_PROGRAMS else 'transportation' if ending == TRANSPORTATION_PROGRAM else None
            if key:
                received = funding[code_of(row['County District Code'])]
                amount = float(row['Amount'] or 0)
                received[key] += amount
                government = GOVERNMENT.get(row['Revenue Code'].strip()[0])
                if government:
                    received[f'{key} {government}'] += amount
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
        raise SystemExit(f'sheet {name}: no column for {missing}')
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


def items_by_sheet(pairs):
    """{sheet: (item, ...)} for (sheet, item) pairs."""
    out = defaultdict(tuple)
    for sheet_name, item in pairs:
        out[sheet_name] += (item,)
    return out


def build(school_year, year):
    ensure_inputs(year)
    cost, funding = f196(year)

    book = openpyxl.load_workbook(os.path.join(RAW, year['extract']), read_only=True, data_only=True)
    header = sheet(book, 'Header', K12_COLUMNS + ALE_COLUMNS + (TK_COLUMN,))
    wanted = items_by_sheet(year['msocFunding'] + year['rates'])
    sheets = {name: sheet(book, name, items) for name, items in wanted.items()}
    book.close()

    def value(code, pair):
        return sheets[pair[0]].get(code, {}).get(pair[1], 0)

    # One rate for the whole state: from the one State Constants row, or the
    # same amount on every Basic Ed row.
    rates = []
    for pair in year['rates']:
        found = {round(row[pair[1]], 4) for row in sheets[pair[0]].values() if row[pair[1]]}
        if len(found) != 1:
            raise SystemExit(f'{school_year}: {pair[1]} is not one statewide rate: {sorted(found)[:5]}')
        rates.append(found.pop())
    msoc_rate, lab_science_rate = rates

    cost_differs = NON_HIGH_COST_DIFFERS.get(school_year, set())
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
            sum(value(code, pair) for pair in year['msocFunding'])
            + ale * msoc_rate
            + ale_high * lab_science_rate * ALE_LAB_SCIENCE_SHARE
        )
        districts[code] = {
            'sped': {
                'revenue': money(received['sped']),
                'state': money(received['sped state']),
                'federal': money(received['sped federal']),
                'cost': money(spent['sped']),
            },
            'students': money(students),
            'transportation': {
                'revenue': money(received['transportation']),
                'state': money(received['transportation state']),
                'federal': money(received['transportation federal']),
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
        'schoolYear': school_year,
        'source': (
            f"OSPI F-196 general-fund actuals and the {year['extractMonth']} apportionment extract, "
            "on the AESD Big 3 dashboard's definitions; see scripts/build-big3.py"
        ),
    }
    if not year['checkedAgainstDashboard']:
        payload['checkedAgainstDashboard'] = False
    payload['districts'] = districts
    out = os.path.join(DATA, year['out'])
    with open(out, 'w', encoding='utf-8') as handle:
        json.dump(payload, handle, separators=(',', ':'))
        handle.write('\n')

    print(f'{school_year}: wrote {len(districts)} districts to {os.path.relpath(out, HERE)}')
    print(f'  rates: MSOC {msoc_rate}, lab science {lab_science_rate}')
    for code, name in (('17405', 'Bellevue'), ('17414', 'Lake Washington'), ('27010', 'Tacoma')):
        d = districts[code]
        print(
            f"  {name}: students {d['students']:,.2f}; "
            + '; '.join(f"{k} {d[k]['revenue']:,.2f} / {d[k]['cost']:,.2f}" for k in ('sped', 'transportation', 'msoc'))
        )


def main():
    for school_year, year in YEARS.items():
        build(school_year, year)


if __name__ == '__main__':
    main()
