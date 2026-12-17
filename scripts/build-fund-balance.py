"""Builds scripts/raw/fund-balance.json: each district's ending total
general-fund balance by school year, keyed by 5-digit OSPI district code.
fetch-data.mjs merges it into history.json and districts.json.

Source: OSPI's F-196 "Actuals Item Numbers" files
(https://ospi.k12.wa.us/safs-data-files), one row per district, fund and item
code. The balance is fund 1 (general fund), item 442, "Total Fund Balance" on
the balance sheet - the same amount as item 439, "Net Position - Ending".

Until 2026-12-16 these balances were read from fiscal.wa.gov's
WSFCurrent.xlsm, which adds a year about two months after OSPI posts it.

Run: python scripts/build-fund-balance.py   (then: npm run fetch-data)
Files not yet in scripts/raw/f196-items are downloaded on first run.
"""
import csv
import json
import os
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, 'raw')
ITEMS_DIR = os.path.join(RAW, 'f196-items')
OUT = os.path.join(RAW, 'fund-balance.json')

OSPI = 'https://ospi.k12.wa.us/sites/default/files'
# 2019-20 through 2021-22 share one file.
ITEM_FILES = {
    'items-1922.csv': f'{OSPI}/2023-08/actualsitemnumbers.csv',
    'items-2223.csv': f'{OSPI}/2023-12/actualsitemnumbers-safs3dw_actualsitemnumbers.csv',
    'items-2324.csv': f'{OSPI}/2024-12/actualsitemnumbers2023-24.csv',
    'items-2425.csv': f'{OSPI}/2025-12/24-25-actuals-item-numbers.csv',
    'items-2526.csv': f'{OSPI}/2026-12/actualsitemnumbers2526.csv',
}
GENERAL_FUND = '1'
TOTAL_FUND_BALANCE = '442'
FIRST_YEAR = '2019-20'  # the first year on the site


def ensure(name, url):
    path = os.path.join(ITEMS_DIR, name)
    if not os.path.exists(path):
        os.makedirs(ITEMS_DIR, exist_ok=True)
        print(f'Downloading {url}...')
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=300) as response, open(path + '.part', 'wb') as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
        os.replace(path + '.part', path)
    return path


def label(school_year_code):
    """OSPI's '2024-2025' as the site's '2024-25'."""
    start, end = school_year_code.strip().split('-')
    return f'{start}-{end[2:]}'


def main():
    balances = {}
    for name, url in ITEM_FILES.items():
        with open(ensure(name, url), encoding='utf-8-sig', newline='') as handle:
            for row in csv.DictReader(handle):
                if row['Fund Code'].strip() != GENERAL_FUND or row['Item Code'].strip() != TOTAL_FUND_BALANCE:
                    continue
                year = label(row['School Year Code'])
                if year < FIRST_YEAR:
                    continue
                code = row['County District Code'].strip().zfill(5)
                balances.setdefault(year, {})[code] = round(float(row['Amount'] or 0))

    out = {year: dict(sorted(balances[year].items())) for year in sorted(balances)}
    with open(OUT, 'w', encoding='utf-8') as handle:
        json.dump(out, handle)
    print(f'entries per year: { {year: len(codes) for year, codes in out.items()} }')
    print('Bellevue 17405:', {year: codes.get('17405') for year, codes in out.items()})


if __name__ == '__main__':
    main()
