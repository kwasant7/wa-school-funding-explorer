"""
Builds src/data/bills-2027.json: what five school funding bills filed before
the 2027 session would mean for each district, for the "2027 Bills" tab
(src/components/Bills2027.tsx), which also holds the plain summaries. The page
adds the parts below into one amount per bill (src/lib/bills-2027.ts).

All bill text was read on lawfilesext.leg.wa.gov (2027-28 biennium, original
bills) on 2026-12-22 and 2026-12-23. No fiscal note was posted for any of them
on 2026-12-23.
Every figure below applies a bill's rule to figures OSPI has already published.
It is the yearly effect of the bill alone, not a forecast.

  sb5131  Enrichment levies and Local Effort Assistance (Wellman). Section 1:
          a district's levy limit becomes 30% of its levy base (last school
          year's basic education allocation plus state transportation, special
          education, highly capable, learning assistance, bilingual and food
          service money) less its maximum LEA. Section 2: LEA goes to
          districts whose "18 percent levy rate" (18% of the levy base over
          property value raised to 100% by the county ratio) is above the
          statewide average. Maximum LEA = 18% of the base x (rate - average)
          / rate; the state matches each levy dollar at (rate - average) :
          average.
          The bill starts with 2028 levies. OSPI's newest levy workbook is for
          2027, so both rules are applied to 2027 and compared there.
            now   levy.json, OSPI's 2027 model of today's law
            bill  allocation.json (2025-26 allocations) for the levy base,
                  levy.json for assessed value and the levy voters approved,
                  COUNTY_RATIO for the 100% adjustment
          Section 1(1)(b) moves levy room from a high district to the non-high
          districts whose students it teaches, by the amount those districts
          pay it. That is the 2025-26 payment: F-196 program 01, activity 29
          in the 39 non-high districts (extract Header S004), revenue 7301 in
          the districts paid. Without it Dieringer would seem to lose $1.9M.
          Not modelled: the same kind of shift between districts in a
          cooperative (1(1)(c)-(d)), and state auditor reductions. A district
          in two counties uses the ratio of its home county.

  sb5116  Insurance and utilities (Nobles, by request of OSPI). The per-student
          MSOC allocation becomes $1,376.50 plus $588.30 for insurance and
          utilities ($544.72 raised 8%) in 2027-28, against $1,700.97 under
          current law (RATES_2027_28).
            msoc    the difference x the FTE the regular rate is paid on:
                    regular and transition-to-kindergarten students (extract
                    M8T + TKM8T over the 2025-26 rate) and ALE students
            sped    the difference x the special education weights the state
                    already pays (allocations Z280 + Z277 and their TK parts,
                    over the per-student rate Z246), because the bill's rates
                    are part of the per-student amount special education is
                    paid from
            stillOver  2025-26 utility and insurance spending that the higher
                    allocation would still not cover. The bill lets districts
                    apply for it, but only up to what the Legislature sets
                    aside, so it is shown apart from the total.
          Check: OSPI's 2027-29 budget request prices this rule itself. For
          2026-27 it asks for $52.7M (general) and $11.3M (special education)
          at 77.5% of a school year; the method here gives $52.7M on OSPI's
          958,000 students and $11.0M. Its $45.8M for special education in
          fiscal year 2028 compares with $44.2M here. Its general amount for
          that year ($298.6M) is larger than the rate alone gives and seems to
          include money for costs above the allocation.

  sb5146  Insurance and utilities at actual cost (Dozier). $1,222.79 plus
          $489.78 per student in 2027-28; students counted as a three-year
          average, for MSOC and for CTE MSOC; and the state must reimburse
          utility and liability insurance spending above the $489.78.
            rate       the difference in the rate, general and special education
            averaging  paying MSOC on the 2023-24 to 2025-26 average instead of
                       2025-26 students. It helps districts that are shrinking
                       and costs districts that are growing.
            reimbursement  2025-26 spending above the allocation. F-196
                       activity 68 holds every kind of insurance, and the bill
                       covers liability insurance only, so this is a ceiling.
                       Taken off the spending: $489.78 per student on the
                       average ("covered"), and what career and technical
                       education and small schools already bring for these
                       costs ("other", from cost-gaps.json).

  sb5107  Transportation safety net (Cortes). No amount is in the bill. excess
          is 2025-26 transportation cost less transportation revenue
          (big3.json): an award can never be more than that, and depends on
          what the Legislature sets aside.

  hb1114  Federal forest money (Perez). deducted is the amount the state took
          out of the district's 2025-26 basic education allocation because of
          its federal forest money (extract Basic Ed A28), which the bill would
          stop. Checked: regular apportionment less A28 equals account 3100 in
          the districts sampled (Stevenson-Carson, Republic, Newport, Dayton).
          The 2025-26 figure is high: districts' federal forest revenue was
          $13.5M in 2025-26 and $2.1M in 2024-25 (F-196 account 5500), because
          Congress renewed the program in December 2025 and back payments came.
          received and receivedBefore are that revenue for the district in each
          year. Today's law lets a district with 57% poverty keep the first
          $70,000 of a payment, so deducted can be less than received: ten such
          districts kept exactly $140,000 in 2025-26. Four districts in
          Skamania County keep 70% for a reason not found in the statute. The
          money goes to every district in a county that gets it, by student
          count, not only to districts near a forest (RCW 28A.520.020).

The bills overlap - SB 5116 and SB 5146 rewrite the same subsection - so
nothing here adds one bill to another.

Run: python scripts/build-bills-2027.py
Needs four files in scripts/raw that other scripts fetch: Extract AUG 2526.xlsx,
gf-revenues-2526.csv and gf-revenues-2425.csv (python scripts/build-big3.py), and
gf-exp-detail-2526.csv (npm run fetch-spending).
"""
import csv
import json
import os
from collections import defaultdict

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'src', 'data')
RAW = os.path.join(ROOT, 'scripts', 'raw')
EXTRACT = os.path.join(RAW, 'Extract AUG 2526.xlsx')
REVENUES = os.path.join(RAW, 'gf-revenues-2526.csv')
REVENUES_BEFORE = os.path.join(RAW, 'gf-revenues-2425.csv')
SPENDING = os.path.join(RAW, 'gf-exp-detail-2526.csv')
OUT = os.path.join(DATA, 'bills-2027.json')

CHECKED = '2026-12-23'  # the day the Legislature's list of prefiled bills was read

# Department of Revenue combined indicated ratios, 2025 ratios for 2026 taxes.
RATIO_URL = 'https://dor.wa.gov/sites/default/files/2026-01/2025-ratios-2026-taxes.pdf'
COUNTY_RATIO = {
    'Adams': 90.0, 'Asotin': 77.6, 'Benton': 95.0, 'Chelan': 84.5, 'Clallam': 89.3,
    'Clark': 94.6, 'Columbia': 92.9, 'Cowlitz': 91.0, 'Douglas': 81.3, 'Ferry': 84.4,
    'Franklin': 89.6, 'Garfield': 84.8, 'Grant': 83.2, 'Grays Harbor': 94.6, 'Island': 92.6,
    'Jefferson': 91.0, 'King': 93.8, 'Kitsap': 88.1, 'Kittitas': 90.1, 'Klickitat': 84.8,
    'Lewis': 91.7, 'Lincoln': 79.6, 'Mason': 90.7, 'Okanogan': 86.4, 'Pacific': 95.5,
    'Pend Oreille': 88.5, 'Pierce': 91.6, 'San Juan': 92.8, 'Skagit': 92.5, 'Skamania': 90.0,
    'Snohomish': 93.7, 'Spokane': 95.1, 'Stevens': 93.3, 'Thurston': 97.9, 'Wahkiakum': 91.0,
    'Walla Walla': 83.6, 'Whatcom': 93.6, 'Whitman': 81.4, 'Yakima': 94.5,
}
STATEWIDE_RATIO = 92.9

# SB 5131
MAX_LEVY_SHARE = 0.30
LEA_SHARE = 0.18
LEVY_BASE = ('basicEducation', 'specialEd', 'transportation', 'bilingual',
             'learningAssistance', 'highlyCapable', 'food')

# Regular MSOC per student. 2025-26 is the rate in the extract. 2026-27 is in
# the Legislature's 2026 K-12 booklet. 2027-28 raises it by the 2.7% inflation
# OSPI's 2027-29 budget request uses. The grade 9-12 extra ($214.84 in
# 2025-26) is the same in both bills and in current law.
RATE_2025_26 = 1614.28
RATE_2026_27 = 1656.25
INFLATION_2027_28 = 0.027
CURRENT_LAW = round(RATE_2026_27 * (1 + INFLATION_2027_28), 2)
SB5116 = {'general': 1376.50, 'utilitiesInsurance': round(544.72 * 1.08, 2)}
SB5146 = {'general': 1222.79, 'utilitiesInsurance': 489.78}
AVERAGE_YEARS = ('2023-24', '2024-25', '2025-26')

ALE = ('A18', 'A19', 'A20')
SPED_ALLOCATIONS = ('Z280', 'Z277', 'TKZ280')


def load(name):
    with open(os.path.join(DATA, name), encoding='utf-8') as handle:
        return json.load(handle)


def code_of(value):
    return str(value or '').strip().zfill(5)


def sheet(book, name, items):
    """{district code: {item code: value}}, columns found by item code."""
    rows = book[name].iter_rows(values_only=True)
    header = next(rows)
    index = {}
    for i, cell in enumerate(header):
        if isinstance(cell, str):
            index.setdefault(cell.split('\n')[0].strip(), i)
    missing = [item for item in items if item not in index]
    if missing:
        raise SystemExit(f'sheet {name}: no column for {missing}')
    return {
        code_of(row[0]): {
            item: row[index[item]] if isinstance(row[index[item]], (int, float)) else 0
            for item in items
        }
        for row in rows
        if row and row[0]
    }


def f196(path, matches):
    """{district code: total} of the F-196 rows a test picks."""
    out = defaultdict(float)
    with open(path, encoding='utf-8-sig', newline='') as handle:
        for row in csv.DictReader(handle):
            if matches(row):
                out[code_of(row['County District Code'])] += float(row['Amount'] or 0)
    return out


def high_school_shift(non_high):
    """Levy room section 1(1)(b) moves: plus for a non-high district, minus for
    the district it pays to teach its high school students."""
    paid = f196(SPENDING, lambda row: row['Program Code'].strip().zfill(2) == '01'
                and row['Activity Code'].strip() == '29' and row['Object Code'].strip() == '7')
    received = f196(REVENUES, lambda row: row['Revenue Code'].strip() == '7301')
    shift = defaultdict(float)
    for code in non_high:
        shift[code] += paid.get(code, 0)
    for code, amount in received.items():
        shift[code] -= amount
    return shift


def per_student_limit(code, district, law):
    """Today's cap per student where that is the lower limit, or 0 where $2.50
    per $1,000 of property value is."""
    cap = law['maxLevyPerPupilLarge' if code in law['largeDistrictCodes'] else 'maxLevyPerPupil']
    by_student = district['enrollment'] * cap
    by_value = district['av'] * law['maxLevyRate'] / 1000
    if abs(min(by_student, by_value) - district['maxLevy']) > 1:
        raise SystemExit(f'{code}: limit {district["maxLevy"]} is neither {by_student} nor {by_value}')
    return cap if by_student < by_value else 0


def sb5131(districts, allocation, levy, shift, law):
    base, value = {}, {}
    for d in districts:
        code = d['code']
        if code in levy and code in allocation:
            base[code] = sum(allocation[code].get(k) or 0 for k in LEVY_BASE)
            value[code] = levy[code]['av'] / (COUNTY_RATIO[d['county']] / 100)
    average = LEA_SHARE * sum(base.values()) / sum(value.values())
    out = {}
    for code, levy_base in base.items():
        now = levy[code]
        own = LEA_SHARE * levy_base
        rate = own / value[code]
        eligible = rate > average
        max_lea = own * (rate - average) / rate if eligible else 0
        match = (rate - average) / average if eligible else 0
        limit = MAX_LEVY_SHARE * levy_base - max_lea + shift.get(code, 0)
        collected = min(now['levy'], limit)
        out[code] = {
            'approved': round(now['levy']),
            'limitNow': round(now['maxLevy']),
            'limitBill': round(limit),
            'levyNow': round(now['payableLevy']),
            'levyBill': round(collected),
            'leaNow': round(now['payableLea']),
            'leaBill': round(min(max_lea, collected * match)),
            # Why the amounts are what they are, for the district explanation.
            # limitBill = 30% of base - maxAid + shift.
            'base': round(levy_base),
            'maxAid': round(max_lea),
            'shift': round(shift.get(code, 0)),
            'rate': round(rate * 1000, 4),
            'perStudent': per_student_limit(code, now, law),
        }
    return out, average * 1000


def main():
    districts = load('districts.json')['districts']
    allocation = load('allocation.json')['districts']
    levy_file = load('levy.json')
    levy = {c: v for c, v in levy_file['districts'].items() if c != '00000'}
    big3 = load('big3.json')['districts']
    gaps_file = load('cost-gaps.json')
    gaps = gaps_file['districts']
    history = load('history.json')['byYear']
    forest, forest_before = (
        f196(path, lambda row: row['Revenue Code'].strip() == '5500')
        for path in (REVENUES, REVENUES_BEFORE))

    book = openpyxl.load_workbook(EXTRACT, read_only=True, data_only=True)
    header = sheet(book, 'Header', ALE + ('S004',))
    basic = sheet(book, 'Basic Ed', ('A28', 'M80T', 'M16T', 'TKM8T', '146A', 'Z164T'))
    calculated = sheet(book, 'Calculated', ('M8T', 'Z246') + SPED_ALLOCATIONS)
    book.close()

    rate_paid = {row['M80T'] for row in basic.values() if row['M80T']}
    if rate_paid != {RATE_2025_26}:
        raise SystemExit(f'M80T is {sorted(rate_paid)[:5]}, expected {RATE_2025_26}')
    utilities_rate = gaps_file['formula']['utilitiesPerStudent']

    levies, average_rate = sb5131(
        districts, allocation, levy,
        high_school_shift({c for c, row in header.items() if row['S004']}),
        levy_file['assumptions'])

    # Students by year, without Running Start and Open Doors: MSOC is not paid
    # on them at the regular rate.
    count = {
        year: {
            d['code']: {
                'all': sum(d['fundingFte'][k] or 0 for k in
                           ('elementary', 'middle', 'high', 'transitionalK', 'nonStandard')),
                'high': d['fundingFte']['high'] or 0,
            }
            for d in history[year]['districts']
        }
        for year in AVERAGE_YEARS
    }

    def average_over_latest(code, part):
        """The three-year average as a multiple of the latest year's count.
        A school open for less than three years averages the years it has."""
        years = [count[y][code][part] for y in AVERAGE_YEARS if count[y].get(code, {}).get(part)]
        latest = count[AVERAGE_YEARS[-1]].get(code, {}).get(part)
        return sum(years) / len(years) / latest if latest else 1

    raise_5116 = sum(SB5116.values()) - CURRENT_LAW
    raise_5146 = sum(SB5146.values()) - CURRENT_LAW

    out = {}
    for d in districts:
        code = d['code']
        entry = {}
        if code in levies:
            entry['sb5131'] = levies[code]
        if code in calculated and calculated[code]['M8T'] > 0:
            row, paid = calculated[code], basic[code]
            fte = (row['M8T'] + paid['TKM8T']) / RATE_2025_26 + sum(header[code][k] for k in ALE)
            sped = sum(row[k] for k in SPED_ALLOCATIONS) / row['Z246'] if row['Z246'] else 0
            usage = gaps.get(code, {}).get('utilitiesInsurance')
            over = (usage['spent'] - usage['funded']) if usage else 0
            msoc, special = fte * raise_5116, sped * raise_5116
            entry['sb5116'] = {
                'students': round(fte, 1),
                'msoc': round(msoc),
                'sped': round(special),
                'stillOver': round(max(0, over - (SB5116['utilitiesInsurance'] - utilities_rate) * fte)),
            }
            all_ratio, high_ratio = average_over_latest(code, 'all'), average_over_latest(code, 'high')
            averaging_high = (paid['M16T'] + paid['Z164T'] + paid['146A']) * (high_ratio - 1)
            averaging = fte * (all_ratio - 1) * sum(SB5146.values()) + averaging_high
            entry['sb5146'] = {
                'rate': round((fte + sped) * raise_5146),
                'averaging': round(averaging),
                'reimbursement': round(max(0, over - (
                    SB5146['utilitiesInsurance'] * all_ratio - utilities_rate) * fte)),
                # The steps behind those three, for the district explanation.
                # averagingHigh is the part of averaging that is grades 9-12
                # and career money; reimbursement = spent - covered - other.
                'averageStudents': round(fte * all_ratio, 1),
                'averagingHigh': round(averaging_high),
                'spent': round(usage['spent']) if usage else 0,
                'covered': round(SB5146['utilitiesInsurance'] * all_ratio * fte),
                'other': round(usage['funded'] - utilities_rate * fte) if usage else 0,
            }
        if code in big3 and big3[code].get('transportation'):
            bus = big3[code]['transportation']
            entry['sb5107'] = {
                'cost': round(bus['cost']),
                'revenue': round(bus['revenue']),
                'excess': round(max(0, bus['cost'] - bus['revenue'])),
            }
        if code in basic:
            entry['hb1114'] = {
                'deducted': round(basic[code]['A28']),
                'received': round(forest.get(code, 0)),
                'receivedBefore': round(forest_before.get(code, 0)),
            }
        out[code] = entry

    def total(bill, key):
        return sum(e[bill][key] for e in out.values() if bill in e)

    def districts_where(bill, test):
        return sum(1 for e in out.values() if bill in e and test(e[bill]))

    state = {
        'sb5131': {
            **{k: total('sb5131', k) for k in
               ('approved', 'limitNow', 'limitBill', 'levyNow', 'levyBill', 'leaNow', 'leaBill')},
            'districts': districts_where('sb5131', lambda b: True),
            'limitUp': districts_where('sb5131', lambda b: b['limitBill'] > b['limitNow']),
            'limitDown': districts_where('sb5131', lambda b: b['limitBill'] < b['limitNow']),
            'withLeaNow': districts_where('sb5131', lambda b: b['leaNow'] > 0),
            'withLeaBill': districts_where('sb5131', lambda b: b['leaBill'] > 0),
        },
        'sb5116': {k: total('sb5116', k) for k in ('msoc', 'sped', 'stillOver')},
        'sb5146': {k: total('sb5146', k) for k in ('rate', 'averaging', 'reimbursement')},
        'sb5107': {
            'excess': total('sb5107', 'excess'),
            'districts': districts_where('sb5107', lambda b: b['excess'] > 0),
        },
        'hb1114': {
            'deducted': total('hb1114', 'deducted'),
            'districts': districts_where('hb1114', lambda b: b['deducted'] > 0),
        },
    }

    result = {
        'checked': CHECKED,
        'levyYear': levy_file['calendarYear'],
        'dataYear': '2025-26',
        'averageLevyRate': round(average_rate, 4),
        'rates': {
            'currentLaw2027_28': CURRENT_LAW,
            'sb5116': SB5116,
            'sb5146': SB5146,
            'utilitiesInsurance2025_26': utilities_rate,
        },
        'ratioUrl': RATIO_URL,
        'statewide': state,
        'districts': out,
    }
    with open(OUT, 'w', encoding='utf-8') as handle:
        json.dump(result, handle, separators=(',', ':'))
        handle.write('\n')

    adjusted = sum(levy[c]['av'] / (COUNTY_RATIO[d['county']] / 100)
                   for d in districts if (c := d['code']) in levies)
    raw = sum(levy[c]['av'] for c in levies)
    print(f'value at 100%: {adjusted/1e9:.1f}B by county, {raw/STATEWIDE_RATIO/1e7:.1f}B by the statewide ratio')
    print(json.dumps({k: result[k] for k in ('averageLevyRate', 'rates', 'statewide')}, indent=1))


if __name__ == '__main__':
    main()
