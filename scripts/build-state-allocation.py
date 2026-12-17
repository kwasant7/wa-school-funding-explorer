"""Builds src/data/allocation.json: how each district's STATE allocation for
2025-26 splits into the things the money actually buys.

Why this exists: the prototypical-school model is a *state* formula, so the
"how money reaches your district" walkthrough has to land on the state
allocation, not the district's total revenue. And the state allocation is not
just staff - salaries are barely half of it. The rest is benefits, materials
and operating costs, special education, transportation and the categorical
programs.

Source: OSPI's August 2026 monthly apportionment extract for 2025-26, the
year's last month and the data behind the 1191 Apportionment Summary
districts receive for it. OSPI posts a "Final Extract" for a year about the
next January (2024-25's came out in January 2026, revising some
enrollments); until 2025-26's is out, August stands in. Columns are found by
the OSPI item code that opens each header cell, so the same code reads either.
  https://ospi.k12.wa.us/safs-data-files -> 2025-26 apportionment extract files

These sheets are used:
  App Revenue - allotments for a short, explicit list of state revenue codes
                we can positively identify as general-fund per-pupil money
                (special ed, transportation, bilingual, LAP, highly capable,
                food, LEA). This is deliberately NOT "everything under 3xxx or
                4xxx": revenue code 4100 covers both ordinary general-fund
                grants AND, for some districts, multi-year School Construction
                Assistance Program capital grants ("Capital Grant Programs"),
                which belong to the Capital Projects Fund, not the general
                fund. An earlier version of this script summed 4100 and every
                other unmatched 3xxx/4xxx code into a catch-all bucket, which
                counted that capital money as general-fund revenue and
                overstated some small districts' "state allocation" by 2-4x.
                Anything not on the explicit list is folded into the
                subtraction residual below instead of being guessed at.
  Basic Ed    - splits the single "3100 Regular Apportionment" line into
                salaries (Z375), benefits (Z384) and general-education MSOC
                (Z390, on the Calculated sheet in 2025-26). Whatever is left in 3100 after those three is reported
                as "other basic education": CTE and skills centers, Running
                Start, Alternative Learning Experience, dropout reengagement
                and substitutes, net of deductible-revenue and recovery
                adjustments that also land in 3100.

Besides the categories above, every district also gets "msocBig3": the MSOC
funding total under the broader definition OSPI Superintendent Reykdal used in
his 2026 budget request and AESD uses in its "Big 3" dashboard. It adds to the
general-education MSOC (Z390, which already contains the small-school /
remote-and-necessary MSOC) the CTE MSOC for programs 31 and 34 (Z164T CTE 7-8
plus 146A CTE 9-12) and an imputed amount for ALE students - ALE FTE (Header
sheet, K-6 / 7-8 / 9-12) times the regular MSOC per-student rate (M80T, the
same on every Basic Ed row) - because ALE students are funded through a flat
per-FTE rate and generate no formula MSOC of their own. Skills-center MSOC
stays out, as in AESD's definition. For 2024-25 (Z164 and State Constants M80
then) this matched AESD's dashboard to the cent in 136 of 319 districts and
statewide within 0.04%; big3.json carries the Big 3 figures themselves.

The total is anchored to the district's actual F-196 state general-fund
revenue (districts.json's rev.state, itself F-196 codes 3000+4000) rather than
summed from the Apportionment extract: "other state programs" is defined as
whatever is left after subtracting every named category above, so the total
always ties out exactly to the state revenue shown elsewhere on the site,
however the money was actually routed or whatever this extract does not itemize.

Run: python3 scripts/build-state-allocation.py
"""
import json
import os
import zipfile

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')
DATA = os.path.join(HERE, '..', 'src', 'data')
ARCHIVE = os.path.join(RAW, '2526_Extract_Files.zip')
WORKBOOK = os.path.join(RAW, 'Extract AUG 2526.xlsx')
SOURCE_URL = 'https://ospi.k12.wa.us/sites/default/files/safs/2526_Extract_Files.zip'
SCHOOL_YEAR = '2025-26'
DISTRICTS_JSON = os.path.join(DATA, 'districts.json')

COL_CODE = 0
# (sheet, OSPI item code) for each figure read per district.
SALARIES = ('Basic Ed', 'Z375')        # TOTAL Salaries
BENEFITS = ('Basic Ed', 'Z384')        # TOTAL Benefits
MSOC = ('Calculated', 'Z390')          # Total GenEd MSOC (small-school/R&N included)
# Extra pieces for the AESD/Reykdal "Big 3" MSOC funding definition.
MSOC_CTE = (('Basic Ed', 'Z164T'), ('Basic Ed', '146A'))  # Total MSOC CTE 7-8, 9-12
ALE_FTE = ('A18', 'A19', 'A20')        # Header sheet: ALE FTE, grades K-6, 7-8, 9-12
MSOC_REG_RATE = ('Basic Ed', 'M80T')   # MSOC -Reg Inst per Student, one statewide rate

# Small-school staffing (Header sheet), found by OSPI item code rather than
# column position. These are the staff units the state adds ON TOP of the
# prototypical formula so a school too small for the prototype recipe still
# gets a minimum staff - a 51-FTE high school earns about 2.6 teacher-type
# units from the formula, and the small-high-school provision tops it up to 9.
#   Z002 / Z003 / Z004  small-school and remote-and-necessary CIS / CAS / CLS
#                       FTE, i.e. certificated instructional, certificated
#                       administrative and classified staff units
#   S001-S004           which provisions the district qualifies under
# Z002 is the total, not the component columns beside it (Z306, Z314, Z311,
# ...): it is what OSPI's own "School Generated CIS FTE" (Z005) adds to the
# formula units, and the components leave out remote-and-necessary school
# plants and second small high schools (Cape Flattery: 3.8 vs 12.1). It also
# carries the non-high districts' extra half- or quarter-unit.
SMALL_SCHOOL_UNITS = (('cis', 'Z002'), ('cas', 'Z003'), ('cls', 'Z004'))
SMALL_SCHOOL_KINDS = (
    ('S003', 'smallHigh'),
    ('S002', 'remoteNecessary'),
    ('S001', 'smallDistrict'),
    ('S004', 'nonHigh'),
)

# App Revenue: an explicit allowlist of revenue codes, matched on their
# 4-digit prefix (OSPI suffixes sub-allocations, e.g. 4158 -> 415801, 415803,
# ...). Every code here is confirmed general-fund per-pupil money by its own
# label in the extract or the F-196 item dictionary. Nothing outside this list
# is summed - see the module docstring for why "everything else" is unsafe.
BUCKETS = [
    ('specialEd', ('3121', '4121', '4122', '4126')),
    ('transportation', ('4199',)),
    ('bilingual', ('4165',)),
    ('learningAssistance', ('4155',)),
    ('highlyCapable', ('4174',)),
    ('food', ('4198',)),
    ('levyEqualization', ('3300',)),
]
BASIC_ED_CODE = '3100'

# Where App Revenue and the district's own F-196 disagree tenfold for the same
# codes, the F-196 amount stands in - the figure the site's totals and AESD's
# Big 3 already use. Special education: about 30 small districts in
# special-education cooperatives show a zero allotment here while their F-196
# books the money (Goldendale: $0 here, $6,228,426 on its F-196), plus Ocean
# Beach's $396 against $3.09M. Transportation: six districts show $0 here and
# money on their F-196 (Ridgefield: $3.07M), and Centralia the reverse, $3.12M
# here against $52,779 booked to code 4199.
F196_REVENUES = os.path.join(RAW, 'gf-revenues-2526.csv')
F196_FALLBACK_BUCKETS = ('specialEd', 'transportation')


def f196_by_bucket():
    """F-196 general-fund revenue for each fallback bucket's codes, by district."""
    import csv
    codes = {code: name for name, prefixes in BUCKETS if name in F196_FALLBACK_BUCKETS for code in prefixes}
    totals = {name: {} for name in F196_FALLBACK_BUCKETS}
    with open(F196_REVENUES, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            name = codes.get(row['Revenue Code'])
            if name:
                code = row['County District Code'].strip().zfill(5)
                totals[name][code] = totals[name].get(code, 0) + float(row['Amount'] or 0)
    return totals


def ensure_workbook():
    if os.path.exists(WORKBOOK):
        return
    if not os.path.exists(ARCHIVE):
        raise SystemExit(
            f'Missing {ARCHIVE}.\nDownload it from {SOURCE_URL}'
        )
    with zipfile.ZipFile(ARCHIVE) as zf:
        zf.extract(os.path.basename(WORKBOOK), RAW)


def columns(header):
    """{OSPI item code: column index}, from the code that opens each header cell."""
    index = {}
    for i, cell in enumerate(header):
        if isinstance(cell, str):
            index.setdefault(cell.split('\n')[0].split()[0], i)
    return index


def read_items(book, sheet_name, items):
    """{district code: {item: value}} for the named items of one sheet."""
    rows = book[sheet_name].iter_rows(values_only=True)
    index = columns(next(rows))
    missing = [item for item in items if item not in index]
    if missing:
        raise SystemExit(f'{os.path.basename(WORKBOOK)}, sheet {sheet_name}: no column for {missing}')
    out = {}
    for row in rows:
        code = str(row[COL_CODE] or '').strip().zfill(5)
        if code.strip('0'):
            out[code] = {
                item: row[index[item]] if isinstance(row[index[item]], (int, float)) else 0
                for item in items
            }
    return out


def bucket_for(code):
    """Named bucket for a state revenue code, or None if it is either not on
    the allowlist or not state general-fund money."""
    head = code[:4]
    if head == BASIC_ED_CODE:
        return 'basicEducation'
    for name, prefixes in BUCKETS:
        if head in prefixes:
            return name
    return None


def main():
    ensure_workbook()

    with open(DISTRICTS_JSON) as handle:
        rev_state_by_code = {
            d['code']: d['rev']['state']
            for d in json.load(handle)['districts']
        }

    book = openpyxl.load_workbook(WORKBOOK, read_only=True, data_only=True)

    # 1. Allotments by named bucket, per district.
    totals = {}
    rows = book['App Revenue'].iter_rows(values_only=True)
    next(rows)
    for row in rows:
        code = str(row[0] or '').strip().zfill(5)
        revenue = str(row[3] or '').strip()
        amount = row[7] or 0
        if not code or not revenue or not amount:
            continue
        bucket = bucket_for(revenue)
        if bucket is None:
            continue
        totals.setdefault(code, {})
        totals[code][bucket] = totals[code].get(bucket, 0) + amount

    # 2. Split the 3100 line into salaries / benefits / MSOC / residual, and
    #    pick up the CTE MSOC pieces for the Big-3 MSOC total.
    wanted = {}
    for sheet_name, item in (SALARIES, BENEFITS, MSOC, MSOC_REG_RATE) + MSOC_CTE:
        wanted.setdefault(sheet_name, []).append(item)
    sheets = {name: read_items(book, name, items) for name, items in wanted.items()}

    def value(code, pair):
        return sheets[pair[0]].get(code, {}).get(pair[1], 0)

    pieces = {}
    for code in set().union(*(rows.keys() for rows in sheets.values())):
        pieces[code] = {
            'salaries': value(code, SALARIES),
            'benefits': value(code, BENEFITS),
            'msoc': value(code, MSOC),
            'msocCte': sum(value(code, pair) for pair in MSOC_CTE),
        }

    # 3. ALE FTE per district (Header sheet) and the regular MSOC per-student
    #    rate ($1,614.28 in 2025-26), for the imputed ALE share of the Big-3
    #    MSOC total.
    rates = {row[MSOC_REG_RATE[1]] for row in sheets[MSOC_REG_RATE[0]].values() if row[MSOC_REG_RATE[1]]}
    if len(rates) != 1:
        raise SystemExit(f'{MSOC_REG_RATE[1]} is not one statewide rate: {sorted(rates)[:5]}')
    msoc_reg_rate = rates.pop()

    ale_fte = {}
    small_school = {}
    rows = book['Header'].iter_rows(values_only=True)
    header = next(rows)
    item_col = {
        str(cell).split()[0]: i for i, cell in enumerate(header) if cell
    }
    for item in ALE_FTE + tuple(i for _, i in SMALL_SCHOOL_UNITS) + tuple(s for s, _ in SMALL_SCHOOL_KINDS):
        if item not in item_col:
            raise SystemExit(f'Header sheet has no {item} column')
    for row in rows:
        code = str(row[COL_CODE] or '').strip().zfill(5)
        if not code:
            continue
        ale_fte[code] = sum(row[item_col[item]] or 0 for item in ALE_FTE)
        units = {
            key: round(row[item_col[item]] or 0, 3)
            for key, item in SMALL_SCHOOL_UNITS
        }
        # A couple of small high schools carry hundredth-of-a-unit negatives
        # (the formula already clears the minimum); those get no top-up.
        has_units = sum(units.values()) > 0
        units['kinds'] = [
            kind
            for switch, kind in SMALL_SCHOOL_KINDS
            if has_units and row[item_col[switch]]
        ]
        small_school[code] = units
    book.close()

    f196 = f196_by_bucket()
    filled = {name: [] for name in F196_FALLBACK_BUCKETS}

    districts = {}
    skipped_no_revenue = 0
    for code, buckets in totals.items():
        # Below 10% of the F-196 figure: zero for the cooperative districts,
        # and Ocean Beach's $396 against $3.09M. No other district is close.
        for name in F196_FALLBACK_BUCKETS:
            app, books = buckets.get(name, 0), f196[name].get(code, 0)
            if books > 0 and (app < 0.1 * books or app > 10 * books):
                buckets[name] = books
                filled[name].append(code)
        rev_state = rev_state_by_code.get(code)
        if rev_state is None:
            # District not in districts.json (no F-196 filing this year, or a
            # code the two datasets don't share) - nothing to anchor the
            # total to, so it is left out rather than guessed at.
            skipped_no_revenue += 1
            continue

        basic = buckets.pop('basicEducation', 0)
        part = pieces.get(
            code, {'salaries': 0, 'benefits': 0, 'msoc': 0, 'msocCte': 0}
        )
        salaries = part['salaries']
        benefits = part['benefits']
        msoc = part['msoc']
        # AESD/Reykdal MSOC funding: GenEd MSOC (small-school/R&N included) +
        # CTE MSOC (programs 31/34) + imputed ALE FTE x regular MSOC rate.
        msoc_big3 = (
            msoc + part['msocCte'] + ale_fte.get(code, 0) * msoc_reg_rate
        )
        # Residual keeps the pieces summing to the 3100 total exactly.
        other_basic = basic - salaries - benefits - msoc

        named_total = basic + sum(buckets.get(n, 0) for n, _ in BUCKETS)
        # Whatever the F-196 reports as state revenue beyond the named
        # categories above - the only place this script relies on a
        # subtraction rather than a positive, labeled source. See docstring.
        other_state = rev_state - named_total

        entry = {
            'salaries': round(salaries),
            'benefits': round(benefits),
            'msoc': round(msoc),
            'msocBig3': round(msoc_big3),
            'otherBasicEducation': round(other_basic),
            'basicEducation': round(basic),
        }
        for name, _ in BUCKETS:
            entry[name] = round(buckets.get(name, 0))
        entry['otherState'] = round(other_state)
        entry['total'] = round(rev_state)
        # Every district carries the same shape, zeros included, so the
        # site's types inferred from this JSON stay a single record type.
        entry['smallSchool'] = small_school.get(
            code, {'cis': 0, 'cas': 0, 'cls': 0, 'kinds': []}
        )
        districts[code] = entry

    payload = {
        'schoolYear': SCHOOL_YEAR,
        'source': {
            'file': SOURCE_URL,
            'note': (
                "OSPI's August 2026 apportionment extract for 2025-26, the year's "
                "last month and the data behind the 1191 Apportionment Summary; "
                "OSPI's final extract for the year is not out yet. Salaries "
                "(Z375) and benefits (Z384) come from the Basic Ed sheet and "
                "general-education MSOC (Z390) from the Calculated sheet; "
                "special education, transportation, bilingual, learning "
                "assistance, highly capable, food and levy equalization come from "
                "an explicit allowlist of App Revenue codes - not every 3xxx/4xxx "
                "code, since some (like 4100) can also carry capital-fund grants "
                "that do not belong in a general-fund total. Where App Revenue "
                "and the district's own F-196 differ tenfold for the special "
                "education or transportation codes (districts paid through a "
                "cooperative, for instance), the F-196 amount is used instead. "
                "'Other state "
                "programs' is what is left after subtracting all of the above "
                "from the district's actual F-196 state general-fund revenue, so "
                "the total always matches that figure exactly. 'msocBig3' is "
                "MSOC funding under the broader definition OSPI Supt. Reykdal "
                "used in his 2026 budget request and AESD uses in its Big 3 "
                "dashboard: general-education MSOC (Z390, which already "
                "includes small-school/remote-and-necessary MSOC) plus CTE "
                "MSOC for programs 31/34 (Z164T + 146A) plus an imputed ALE "
                "share (ALE FTE x the regular MSOC per-student rate, M80T); "
                "skills-center MSOC excluded. 'smallSchool' "
                "is the staff the state funds on top of the prototypical "
                "formula under its small-school, remote-and-necessary and "
                "non-high provisions (Header sheet Z002/Z003/Z004: "
                "certificated instructional, certificated administrative and "
                "classified FTE units), with the provisions it qualifies "
                "under (S001-S004). Their salaries and benefits are already "
                "inside 'salaries' and 'benefits'."
            ),
        },
        'districts': districts,
    }

    out = os.path.join(DATA, 'allocation.json')
    with open(out, 'w') as handle:
        json.dump(payload, handle, separators=(',', ':'))
        handle.write('\n')

    negatives = [c for c, d in districts.items() if d['otherState'] < 0]
    big_other = [
        c for c, d in districts.items()
        if d['total'] > 0 and d['otherState'] / d['total'] > 0.25
    ]
    print(f'Wrote allocation.json for {len(districts)} districts.')
    for name in F196_FALLBACK_BUCKETS:
        print(f'  {name} taken from F-196 where App Revenue differs tenfold: {len(filled[name])}')
    with_units = [d['smallSchool'] for d in districts.values() if d['smallSchool']['kinds']]
    print(
        f'  small-school staffing: {len(with_units)} districts, '
        f"{sum(u['cis'] for u in with_units):.1f} CIS / "
        f"{sum(u['cas'] for u in with_units):.1f} CAS / "
        f"{sum(u['cls'] for u in with_units):.1f} CLS units"
    )
    inch = districts.get('10070', {}).get('smallSchool')
    if inch:
        print(f'  Inchelium check (expect 6.397 / 0.292 / 2.275, smallHigh): {inch}')
    print(f'  skipped (no matching F-196 state revenue): {skipped_no_revenue}')
    print(f'  negative "other state programs" residual: {len(negatives)}')
    if negatives:
        print(f'    {", ".join(sorted(negatives)[:12])}')
    print(f'  "other state programs" over 25% of total: {len(big_other)}')
    if big_other:
        print(f'    {", ".join(sorted(big_other)[:12])}')


if __name__ == '__main__':
    main()
