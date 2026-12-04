"""
Builds src/data/cost-gaps.json: three 2024-25 cost-vs-funding measures per
district that the Lake Washington / Tacoma / Yakima complaint (King Co.
26-2-38226-3 SEA, Dec. 2, 2026) cites from AESD, recomputed here for every
district from OSPI's own files. Shown on /msoc-funding (utilities),
/special-education-funding (safety net), /substitute-teacher-funding, each
district page ("Beyond the Big 3") and in the assistant's district context, all
through src/lib/cost-gaps.ts.

  utilitiesInsurance
    spent   F-196 general-fund expenditures, activity 65 (utilities) +
            activity 68 (insurance), all programs.          gf-exp-2425.csv
    funded  The "Utilities" slice of formula MSOC: every "Total MSOC
            Utilities-*" column of the apportionment workbook's Basic Ed sheet,
            plus ALE FTE x the regular utilities rate (State Constants M2,
            $438.43), mirroring how msocBig3 imputes ALE MSOC in
            build-state-allocation.py.             Extract Final 2024-25.xlsx

  substitutes
    spent   Certificated (object 2) temporary salaries (NCES object 120) in
            teaching (activity 27). NCES 120 is "temporary salaries", so this
            can include temporary staff who are not substitutes.
                                                     gf-exp-detail-2425.csv
    funded  Formula substitute allocation: Z353 + Z475 (small-school RN) +
            Z122 / Z136 (CTE 7-8 / 9-12) + Z108 (skills center) on Basic Ed,
            plus TKZ353 (TK) on Calculated. 4 days x $151.86 per funded teacher.

  safetyNet
    Special education safety net applications, from OSPI's "2024-25 Safety Net
    Application Summary" (snetapps-2425.pdf, downloaded into scripts/raw on
    first run). Only applicants are listed; a district absent from the PDF
    applied for nothing and gets zeros. hni = High Need Individual, ci =
    Community Impact.

  formula
    The workbook's State Constants the funded figures rest on: the regular
    per-student MSOC utilities rate (M2), substitute days (116X) and the
    substitute daily rate (132X), so the pages quote the workbook.

Checked against the complaint (2024-25, $M, complaint -> this script):
  substitutes funded   LWSD 0.9 -> 0.93, Tacoma 0.81 -> 0.82, Yakima 0.442 -> 0.45
  substitutes spent    LWSD 6.2 -> 6.12, Tacoma 4.6+ -> 4.67, Yakima 3.9+ -> 5.05 (!)
  utilities spent      LWSD 15.7 -> 15.70, Tacoma 16 -> 16.41, Yakima 9.1 -> 9.54
  utilities funded     LWSD 13.0 -> 13.33, Tacoma 11.6 -> 11.66, Yakima 6.5 -> 6.71
  safety net HNI count LWSD 317, Tacoma 180, Yakima 78 - exact
Statewide net gap, all 315 entities ($M, AESD per complaint -> this script):
  utilities/insurance 141 -> 155.9; substitutes 189 -> 194.7.
Safety net: 162 of the site's entities applied; the PDF's 7,440 HNI requests
= 7,252 here + 188 from three non-district applicants (06801 ESD 112, 34974 /
34975 state schools for the blind and deaf), which the site has no row for.
AESD has not published its definitions, so the spent figures and the
utilities split are this site's reading of the F-196, not AESD's numbers.

Run: python scripts/build-cost-gaps.py
The F-196 files and the workbook are the ones the other build scripts keep in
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
EXP = os.path.join(RAW, 'gf-exp-2425.csv')
EXP_DETAIL = os.path.join(RAW, 'gf-exp-detail-2425.csv')
WORKBOOK = os.path.join(RAW, 'Extract Final 2024-25.xlsx')
SAFETY_NET = os.path.join(RAW, 'snetapps-2425.pdf')
SAFETY_NET_URL = 'https://ospi.k12.wa.us/sites/default/files/2025-11/snetapps-2425.pdf'
DISTRICTS = os.path.join(ROOT, 'src', 'data', 'districts.json')
OUT = os.path.join(ROOT, 'src', 'data', 'cost-gaps.json')

# Inputs another script downloads; this one only checks they are there.
FETCHED_BY = {
    EXP: 'npm run fetch-data',
    EXP_DETAIL: 'npm run fetch-spending',
    WORKBOOK: 'python scripts/build-state-allocation.py',
}


def ensure_inputs():
    missing = [f'  {path}  (run: {cmd})' for path, cmd in FETCHED_BY.items() if not os.path.exists(path)]
    if missing:
        raise SystemExit('Missing input files:\n' + '\n'.join(missing))
    if not os.path.exists(SAFETY_NET):
        print(f'Downloading {os.path.basename(SAFETY_NET)}...')
        os.makedirs(RAW, exist_ok=True)
        urllib.request.urlretrieve(SAFETY_NET_URL, SAFETY_NET)

UTILITY_COLS = re.compile(r'^Z\d+\w*\nTotal MSOC Utilities-')
SUB_COLS_BASIC_ED = {'Z353', 'Z475', 'Z122', 'Z136', 'Z108'}
ALE_COLS = (27, 28, 29)  # Header sheet A18-A20, as in build-state-allocation.py


def code_of(value):
    return str(value or '').strip().zfill(5)


def spent_from_f196():
    utilities = defaultdict(float)
    substitutes = defaultdict(float)
    with open(EXP, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if row['Activity Code'].strip() in ('65', '68'):
                utilities[code_of(row['County District Code'])] += float(row['Amount'] or 0)
    with open(EXP_DETAIL, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if (
                row['Object Code'].strip() == '2'
                and row['NCES Code'].strip() == '120'
                and row['Activity Code'].strip() == '27'
            ):
                substitutes[code_of(row['County District Code'])] += float(row['Amount'] or 0)
    return utilities, substitutes


def sheet_sums(book, sheet, wanted):
    """Per-district sum of the columns whose header passes wanted(header)."""
    rows = book[sheet].iter_rows(values_only=True)
    header = next(rows)
    cols = [i for i, h in enumerate(header) if isinstance(h, str) and wanted(h)]
    if not cols:
        raise SystemExit(f'{sheet}: no matching columns')
    out = {}
    for row in rows:
        if row and row[0]:
            out[code_of(row[0])] = sum(row[i] or 0 for i in cols)
    return out, [header[i].split('\n')[0] for i in cols]


def funded_from_workbook():
    book = openpyxl.load_workbook(WORKBOOK, read_only=True, data_only=True)
    utilities, util_cols = sheet_sums(book, 'Basic Ed', lambda h: bool(UTILITY_COLS.match(h)))
    subs, sub_cols = sheet_sums(book, 'Basic Ed', lambda h: h.split('\n')[0] in SUB_COLS_BASIC_ED)
    tk_subs, _ = sheet_sums(book, 'Calculated', lambda h: h.split('\n')[0] == 'TKZ353')
    if len(sub_cols) != len(SUB_COLS_BASIC_ED):
        raise SystemExit(f'Basic Ed substitute columns: found {sub_cols}')

    constants = book['State Constants'].iter_rows(values_only=True)
    header = next(constants)
    values = next(constants)

    def constant(item):
        return next(values[i] for i, h in enumerate(header) if isinstance(h, str) and h.startswith(item + '\n'))

    rate = constant('M2')  # MSOC Utilities-Reg, per student
    formula = {
        'utilitiesPerStudent': rate,
        'substituteDays': constant('116X'),
        'substituteRatePerDay': constant('132X'),
    }

    ale = {}
    rows = book['Header'].iter_rows(values_only=True)
    next(rows)
    for row in rows:
        if row and row[0]:
            ale[code_of(row[0])] = sum(row[i] or 0 for i in ALE_COLS)
    book.close()

    funded_util = {c: v + ale.get(c, 0) * rate for c, v in utilities.items()}
    funded_subs = {c: subs.get(c, 0) + tk_subs.get(c, 0) for c in set(subs) | set(tk_subs)}
    print(f'utilities columns: {util_cols}; formula constants {formula}')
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
    funded_util, funded_subs, formula = funded_from_workbook()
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
        'schoolYear': '2024-25',
        'source': (
            'OSPI F-196 general-fund expenditures (summary and detail), OSPI 2024-25 '
            'apportionment workbook (Extract Final), OSPI 2024-25 Safety Net Application '
            'Summary; definitions in scripts/build-cost-gaps.py'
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
            f"subs {s['spent']/1e6:.2f}/{s['funded']/1e6:.2f}  "
            f"safety net {d['safetyNet']['hniRequested']}"
        )


if __name__ == '__main__':
    main()
