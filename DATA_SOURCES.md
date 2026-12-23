# Data sources & methodology

Every number on this site comes from public data published by Washington's
Office of Superintendent of Public Instruction (OSPI) or from state law. This
document lists the exact sources so anything can be cross-verified. The full
pipeline is [`scripts/fetch-data.mjs`](scripts/fetch-data.mjs); run
`npm run fetch-data` to rebuild the bundled JSON from the originals.

### Which school year each part of the site is on

The whole site is on **2025-26** (since 2026-12-16). `src/data/years.json`
carries two years, both written by `fetch-data.mjs`, and today they are the
same:

- **`latest` = 2025-26** - revenue, spending, enrollment, funding FTE,
  student groups and fund balances (`history.json`). The header, the home
  page's top figures, the District Explorer, the statewide profile, the map
  and the top of each district page use it. `fetch-data.mjs` publishes no year
  newer than `ANALYSIS_YEAR`, so a page never puts one year's revenue beside
  another year's cost comparisons.
- **`analysisYear` = 2025-26** (`ANALYSIS_YEAR` in `fetch-data.mjs` and
  `src/lib/years.ts`) - everything joined by district code to a 2025-26 file:
  `districts.json`, `allocation.json`, `spending.json`, `big3.json`,
  `cost-gaps.json`, `levy.json` (its `actualLea`) and `lap-inputs.json`. That
  is the Big 3, the state allocation and prototypical-model sections, the
  district briefs and one-page PDF, the Policy Simulator and the topic pages.

Two parts are not final 2025-26 figures yet (as of 2026-12-16):

| Part | What the site uses until the final source is out |
|---|---|
| Apportionment (the state allocation and utilities funding) | OSPI's **August 2026 monthly extract** (`Extract AUG 2526.xlsx` in `2526_Extract_Files.zip`). OSPI posts the year's final extract about January (2024-25's came in January 2026); for 2024-25 these two read the final extract. The Big 3 and substitute funding use the August month either way, as AESD's dashboard does. |
| Special education safety net | **2024-25**, `snetapps-2425.pdf`. OSPI lists a 2025-26 summary (`.../2026-11/snetapps-2627.pdf`); it has not been downloaded or read in. Pages label it with `safetyNetYear` from `cost-gaps.json`. |

AESD's dashboard lists "2025-2026" rows, but they are not actuals (MSOC is 0
for every district on 2026-12-16), so the 2025-26 Big 3 is not checked
against it. The District Explorer's year menu keeps the 2024-25 Big 3
(`big3-2024-25.json`), which is.

Ending fund balances stopped being a blocker on 2026-12-16: the site reads
them from OSPI's F-196 item-number files, and the 2025-26 file was posted on
2026-12-08 (318 entities). fiscal.wa.gov's `WSFCurrent.xlsm` still ends with
2024-25.

**District URLs.** `src/data/district-refs.json` keeps every slug once given,
so a rename does not break a link: Lopez Island School District (28144, the
2025-26 name) stays at `/districts/lopez-school-district/`. Benge (01122) and
Summit Olympus (27905), which have no 2025-26 row, keep their slugs in that
file but get no page; Lummi (37903) and Suquamish (18902), new in 2025-26,
got theirs from their names.

## 1. Enrollment & student demographics

**Source:** OSPI "Report Card Enrollment" datasets on the Washington open data
portal (data.wa.gov), one dataset per school year. We use the
**district-level, "All Grades"** rows (`organizationlevel=District`,
`gradelevel=All Grades`), which contain October headcount plus student-group
counts (low income, English language learners, students with disabilities,
homeless, migrant, highly capable).

| School year | Dataset ID | Landing page | API endpoint used |
|---|---|---|---|
| 2019-20 | `gtd3-scga` | https://data.wa.gov/d/gtd3-scga | https://data.wa.gov/resource/gtd3-scga.json?organizationlevel=District&gradelevel=All%20Grades |
| 2020-21 | `nvpc-yr7b` | https://data.wa.gov/d/nvpc-yr7b | https://data.wa.gov/resource/nvpc-yr7b.json?organizationlevel=District&gradelevel=All%20Grades |
| 2021-22 | `ymi4-syjv` | https://data.wa.gov/d/ymi4-syjv | https://data.wa.gov/resource/ymi4-syjv.json?organizationlevel=District&gradelevel=All%20Grades |
| 2022-23 | `dij7-mbxg` | https://data.wa.gov/d/dij7-mbxg | https://data.wa.gov/resource/dij7-mbxg.json?organizationlevel=District&gradelevel=All%20Grades |
| 2023-24 | `q4ba-s3jc` | https://data.wa.gov/d/q4ba-s3jc | https://data.wa.gov/resource/q4ba-s3jc.json?organizationlevel=District&gradelevel=All%20Grades |
| 2024-25 | `2rwv-gs2e` | https://data.wa.gov/d/2rwv-gs2e | https://data.wa.gov/resource/2rwv-gs2e.json?organizationlevel=District&gradelevel=All%20Grades |
| 2025-26 | `wvqy-yp3m` | https://data.wa.gov/d/wvqy-yp3m | https://data.wa.gov/resource/wvqy-yp3m.json?organizationlevel=District&gradelevel=All%20Grades |

Fields used: `all_students`, `low_income`, `english_language_learners`,
`students_with_disabilities`, `homeless`, `migrant`, `highly_capable`,
`districtcode`, `districtname`, `county`, `esdname`.

OSPI's own Report Card viewer (same underlying data, browsable):
https://washingtonstatereportcard.ospi.k12.wa.us

### Funding enrollment used for per-student calculations

The student total displayed on the site stays the Report Card's October
headcount. The denominator for every per-student funding figure is different:
OSPI's final **annual-average funding FTE** from the P-223/P-223RS enrollment
system. This handles part-time participation - including Running Start - at its
reported FTE instead of counting every student as one.

**Source:** OSPI's “Final Enrollment Summary,” school years 2001-02 through
2025-26, published on the SAFS Data Files page. OSPI replaces the file at the
same address each year (the copy with 2025-26 was fetched 2026-12-11; its
2019-20 through 2024-25 rows are identical to the previous copy):

https://ospi.k12.wa.us/sites/default/files/2024-11/historical-enrollment-summary-2001-02.xlsx

`fetch-data.mjs` finds each year's sheet by its name and each column group by
its header, not by position, and stops if one is missing. The 2025-26 sheet
heads the grade columns `K-12 FTE` without "- Includes ALE"; the figures still
include ALE. Tacoma 2025-26 = 25,752.52 K-12 + 479.53 Running Start + 399.26
Open Doors + 627.92 Transitional Kindergarten + 35.00 nonstandard =
**27,294.23 ≈ 27,294**.

For each district and year, funding enrollment equals the workbook's
`K-12 FTE - Includes ALE` grade columns plus the separately reported Running
Start-at-college, Open Doors (non-vocational and vocational), Transitional
Kindergarten, and `NonStandard - Total K-12` FTE columns. The TK column is
present only from 2023-24 on (the year the line became separately reported);
nonstandard K-12 is regular-year enrollment in nonstandard settings, chiefly
students a district sends to a regional skills center. This matches the **OSPI
Apportionment AAFTE** reported by
[fiscal.wa.gov](https://fiscal.wa.gov/K12/K12FinanceDistrict) ("Enrollment from
OSPI Apportionment, excluding **Summer** Skills Centers, Institutions, and
pre-K Special Ed") to the student. Tacoma 2024-25 = 26,272.81 K-12 + 452.54
Running Start + 378.54 Open Doors + 648.13 Transitional Kindergarten + 28.54
nonstandard = **27,780.56 ≈ 27,781**, the exact fiscal.wa.gov figure; its
`$/FTE` of $20,578 against our general-fund total matches too. Aberdeen 2024-25
= 3,085.79 + 18.94 nonstandard = **3,104.73 ≈ 3,105**, and fiscal.wa.gov's
`$20,129` per FTE reproduces to the dollar. A district that hosts no skills
center and has no TK matches on K-12 + Running Start + Open Doors alone:
Bellevue 2024-25 = 18,911.68 + 571.04 + 25.80 = **19,508.52 ≈ 19,509 FTE**.
OSPI's enrollment handbook explains that September–June annual-average FTE
reported through the P-223 system is used to calculate state basic-education
funding:

The K–3, grades 4–6, grades 7–8, and grades 9–12 FTE subtotals are also
retained so the prototypical-school explainer can scale the state formula to
the district selected by the user. Running Start, Open Doors, Transitional
Kindergarten, and nonstandard FTE are shown separately and are not treated as
on-campus prototypical schools.

https://ospi.k12.wa.us/policy-funding/school-apportionment/guidance-and-tools/enrollment-reporting

## 2. District finances (revenues, expenditures & fund balance)

**Source:** F-196 - the year-end financial report every school district,
charter school, and tribal-compact school files with OSPI. Raw CSVs are
published on the **SAFS Data Files** page:
https://ospi.k12.wa.us/safs-data-files

### Revenues

We use the "Actuals - General Fund Revenues" files:

| School year(s) | Direct CSV download |
|---|---|
| 2019-20, 2020-21, 2021-22 (one combined file) | https://ospi.k12.wa.us/sites/default/files/2023-08/actualsgeneralfundrevenues.csv |
| 2022-23 | https://ospi.k12.wa.us/sites/default/files/2023-12/actualsgeneralfundrevenues-safs3dw_actualsgeneralfundrevenues.csv |
| 2023-24 | https://ospi.k12.wa.us/sites/default/files/2024-12/actualsgeneralfundrevenues2023-24.csv |
| 2024-25 | https://ospi.k12.wa.us/sites/default/files/2025-12/24-25-actuals-general-fund-revenues.csv |
| 2025-26 | https://ospi.k12.wa.us/sites/default/files/2026-12/actualsgeneralfundrevenues2526.csv |

Each row is one district × one revenue account code × amount. What the codes
mean is defined in OSPI's F-196 item map and dictionary:
https://ospi.k12.wa.us/sites/default/files/2025-03/f-196_item_map_and_dictionary.pdf

**How we categorize:** we read only the thousand-level rollup codes and group
them as follows (fund 1 = general fund):

| F-196 rollup code | Meaning | Our category |
|---|---|---|
| 1000 | Local taxes (levies) | Local |
| 2000 | Local support, non-tax (fees, donations, interest) | Other |
| 3000 | State, general purpose (apportionment) | State |
| 4000 | State, special purpose (categoricals) | State |
| 5000 | Federal, general purpose | Federal |
| 6000 | Federal, special purpose (Title, IDEA…) | Federal |
| 7000 | Revenues from other school districts | Other |
| 8000 | Revenues from other agencies | Other |
| 9000 | Other financing sources (transfers and other inflows) | Other |

Total funding = codes 1000–9000. Code 9000 is included in “Other” so the
dashboard reconciles to OSPI's complete general-fund revenue and other
financing-source presentation.

Each category and the total are rounded to the whole dollar separately, from
the unrounded F-196 sums. Every figure therefore equals OSPI's own figure
rounded, and the four categories can add up to $1 or $2 either side of the
total.

The four categories copy fiscal.wa.gov's K12FinanceDistrict report
(https://fiscal.wa.gov/K12/K12FinanceDistrict) so each figure matches a row
there: Local = 1000 only ("Local Taxes", footnote 7), Other = 2000 + 7000 +
8000 + 9000 ("Other Revenues", footnote 10). Code 2000 sat in Local until
2026-11; it moved because fiscal.wa.gov counts it as Other. Checked to the
dollar for Aberdeen and Crescent 2024-25.

Cross-check totals against OSPI's own Financial Reporting Summary
(district-by-district revenue tables):
https://ospi.k12.wa.us/policy-funding/school-apportionment/school-publications/financial-reporting-summary

### Expenditures & the change in fund balance

Total general-fund **expenditures** = the sum of every amount in the "Actuals -
General Fund Expenditures" files (fund 1), one file per year on the same SAFS
page (e.g. 2024-25:
`.../2025-12/24-25-actuals-general-fund-expenditures.csv`; 2025-26:
`.../2026-12/actualsgeneralfundexpenditures2526.csv`; the 2019-20 through
2021-22 combined file is mirrored in `scripts/raw` because OSPI rotates its
exact URL).

Two more 2025-26 files feed the cost comparisons: the child expenditure file
`.../2026-12/actualschildgeneralfundexpenditures2526.csv`
(`gf-exp-detail-2526.csv`) and the monthly apportionment extracts
`.../safs/2526_Extract_Files.zip`.

**Rebuilding without every raw file.** When the 2019-20 through 2021-22
expenditure file or `fund-balance.json` is not in `scripts/raw`,
`fetch-data.mjs` keeps those years' spending and every fund balance from the
committed `src/data/history.json` and says so in its output, instead of
writing zeros. Adding 2025-26 this way left every 2019-20 through 2024-25
figure in `history.json` unchanged.

**Surplus / (deficit)** shown on each district profile = revenues − expenditures
for the year, as those two files total them. It is not the change in fund
balance: transfers to other funds (capital projects, debt service, buses) sit
outside the expenditure total, and prior-year adjustments move the balance too.

**Ending fund balance and reserve ratio.** The site takes each district's
ending total fund balance from OSPI's F-196 "Actuals - Item Numbers" CSVs on
the SAFS page (one row per district, fund and item code): fund 1, item 442,
"Total Fund Balance" on the balance sheet, which equals item 439, "Net
Position - Ending".
[`scripts/build-fund-balance.py`](scripts/build-fund-balance.py) reads them
into `scripts/raw/fund-balance.json`, downloading any file not yet in
`scripts/raw/f196-items`, and `fetch-data.mjs` merges each year's balance and
the prior year's into the district record. The reserve ratio is that balance ÷
the year's expenditures; the change in savings shown on a profile is this
year's balance minus last year's.

Until 2026-12-16 the balances came from fiscal.wa.gov's Washington School
Finance workbook (https://fiscal.wa.gov/K12/WSFCurrent.xlsm, `FundBalance`
sheet), which adds a year about two months after OSPI posts it. Compared that
day: all 1,874 district-year balances in `history.json` (2019-20 through
2024-25) equal item 442 to the dollar. OSPI's files also carry balances the
workbook did not match to a district - Innovation Schools for 2019-20 and
2020-21, and the prior-year balance of six district-years. A year with no
balance carries `null`, and its page shows the latest balance labelled with
that year (`balanceYear` in `src/lib/data.ts`).

**Join:** finances, Report Card headcount, and funding FTE are matched on the
5-digit county-district code (`County District Code` ↔ `districtcode` ↔
`CCDDD`, zero-padded).
Each year, roughly 10–14 enrollment rows (mostly tribal-compact schools) have
no F-196 match and are dropped for that year. An entity also drops out of a
year when the Report Card publishes no headcount for it: Benge School
District (01122) filed a 2025-26 F-196 and has 8.2 funding FTE in the Final
Enrollment Summary, but the 2025-26 Report Card lists it with 0 students in
every column, so 2025-26 counts 292 school districts and leaves Benge on
2024-25.

### Levies & Local Effort Assistance (policy simulator)

The simulator's levy and LEA sliders use Washington's real formula and real
district inputs, not statewide averages.

**Source:** OSPI's "Enrichment Levy Pre-Ballot Approval" worksheet, published on
the School Apportionment budget-preparations page:

- Page: https://ospi.k12.wa.us/policy-funding/school-apportionment/budget-preparations
- Workbook (CY2027): https://ospi.k12.wa.us/sites/default/files/2026-03/2027levyprojectiontool.xlsx
- Assessed valuations (standalone): https://ospi.k12.wa.us/sites/default/files/2025-06/assess25rpt.xlsx

Note the filename convention changed: through CY2026 the workbook was
`NNNNmultiyearlacombined.xlsx`; from CY2027 it is `2027levyprojectiontool.xlsx`,
and it is filed under a `2026-03/` path even though OSPI's page labels it
"Updated June 15, 2026". Don't construct the URL from the label.

`scripts/build-levy-lea.py` reads three sheets - `Data` (assessed valuation by
calendar year), `Voter Approved` (levy amounts), and `District AAFTE` (LEA
enrollment net of high/non-high transfers) - plus the statutory assumptions from
`LevyCalc`, and writes `src/data/levy.json`.

**Why the site models CY2027 rather than the current collection year.** The
CY2027 "Voter Approved" column is the first one that reflects the **February 10
and April 28, 2026 levy elections** - OSPI stamps it "updated as of Oct 7,
2026". The CY2026 voter-approved amounts are unchanged from the previous
workbook, so staying on CY2026 would mean the site never reflected what
districts just voted on. CY2027 is also the last year OSPI models from real
inputs rather than pure projection: assessed valuation is the **actual** CY2025
AV (the previous workbook carried only a projection of it, which ran about 4.4%
high statewide), and enrollment is August 2025-26 AAFTE (the `District AAFTE`
sheet, updated October 7, 2026). Out-years 2028-2031 are
caseload-forecast projections and are deliberately not published here.

The calculation reproduces LevyCalc rows Q, R, T, V, and X. Enrollment (row K)
is total AAFTE minus high/non-high transfers out plus transfers in; the LEA
denominator adds the ALE adjustment (row I.1), while the levy cap does not:

| Step | Formula |
|---|---|
| Capacity per pupil (Q) | AV × $1.50 ÷ 1,000 ÷ (enrollment + ALE adj) |
| Max LEA per pupil (R) | threshold − capacity per pupil |
| Levy rate (T) | levy ÷ AV × 1,000 |
| Maximum LEA (V) | max LEA per pupil × (enrollment + ALE adj) |
| Payable LEA (X) | maximum LEA × min(levy rate ÷ $1.50, 1) |

OSPI rounds to 2 decimals at each of Q, R, and V, and feeds the rounded value
into the next row; the script does the same, or district totals drift by a few
dollars against OSPI's own output.

CY2027 assumptions (OSPI workbook version of October 19, 2026): LEA guarantee
**$2,449.54** per student, LEA rate **$1.50**, maximum levy **$4,134.96** per
student (**$4,704.17** for districts of 40,000+ FTE, i.e. Seattle alone - OSPI's
own CY2027 figure for that group, which gets CPI but not the 3.3% small-district
enhancement) or **$2.50** per $1,000 AV, whichever is less. Verified against the
workbook's own output for Aberdeen (capacity $1,358.84, max LEA per pupil
$1,090.70, levy rate $2.27, payable $3,154,217 - an exact match).

The LEA guarantee includes a one-year inflation enhancement that the 2026
session cut from $250 to $150, which is why the guarantee steps back down to
$2,195.75 in CY2028 (LevyCalc D20) rather than continuing to rise.

**Districts with no CY2027 authority.** Five districts that collect a levy in
2026 have $0 approved for 2027. Two failed at the ballot on February 10, 2026 -
**Darrington** (43.2% yes) and **Oroville** (49.1% yes). The other three -
**Skykomish**, **Southside**, and **Lopez** - simply had no enrichment measure
on the February or April ballot and may still run one; they are not failures.
Battle Ground and Pasco also failed in February, but Pasco re-ran and passed on
April 28 (49.7% → 59.0%), so it does carry 2027 authority.

Election results by district, including yes-percentages and pass/fail, are
published separately by OSPI and were used to confirm the above:
https://ospi.k12.wa.us/policy-funding/school-apportionment/election-results-school-financing

**LEA actually received** is F-196 revenue code **3300** ("Local Effort
Assistance") for 2025-26. It covers a different period than the CY2027 estimate,
so the two are not directly comparable (statewide: $241.3M actual vs $323.3M
modeled for CY2027 - the CY2027 guarantee is higher and the actual is a year
older).

### The Big 3 (District Explorer card, brief and one-page PDF)

**Source:** OSPI's files only. The figures follow the definitions of the
Association of Educational Service Districts' (AESD) Big 3 dashboard, a public
Power BI report built from the same OSPI data
(https://app.powerbi.com/view?r=eyJrIjoiMzNiMGJlMjUtMTcwNC00YWMwLTg0ODktYTU5Zjg3NGJmOWJmIiwidCI6ImE5ZWIyNzExLTg0M2YtNDhjMC04M2NkLWM0M2FjNjAwOTgzMSJ9),
so that the card, the brief and the PDF show what the dashboard shows - but
nothing is read from the dashboard. [`scripts/build-big3.py`](scripts/build-big3.py)
computes each district's funding and cost in the three programs, plus the
student count the gaps are divided by, for two years: 2025-26
(`src/data/big3.json`, what every page shows) and 2024-25
(`src/data/big3-2024-25.json`, which the District Explorer's year menu still
offers because it matches the dashboard). The arithmetic (cost minus funding; a
total that counts only the programs that fall short) lives in
`src/lib/big3.ts`.

Inputs (all in `scripts/raw`): each year's F-196 general-fund expenditure
detail and revenue CSVs, and that year's **August** monthly apportionment
extract - `Extract Aug 2425.xlsx` (August 2025, from OSPI's
[`2425_Extract_Files.zip`](https://ospi.k12.wa.us/sites/default/files/safs/2425_Extract_Files.zip))
and `Extract AUG 2526.xlsx` (August 2026, from
[`2526_Extract_Files.zip`](https://ospi.k12.wa.us/sites/default/files/safs/2526_Extract_Files.zip)).
The August month is deliberate: AESD built its 2024-25 MSOC funding and student
counts on it, and OSPI's final extract (January 2026) revised some enrollments
afterward - Bellevue's grades 9-12 fell by 53 FTE. Using the final extract
instead would move MSOC funding and the student count away from the dashboard
for the districts OSPI revised.

The 2025-26 extract moves some columns: Z390 is on the `Calculated` sheet,
CTE MSOC is Z164T, and the MSOC rates are per-row Basic Ed columns (M80T
$1,614.28, M81T $214.84). Its `State Constants` sheet and the component
columns (Z139-Z145 and so on) still carry the 2024-25 rates, so the script
takes the rates from M80T and M81T and checks that each is one statewide
value. AESD has published no 2025-26 actuals to check against (its
"2025-2026" MSOC is 0 for every district on 2026-12-16), so `big3.json`
carries `checkedAgainstDashboard: false`; the Sources page says it is not
checked. Like 2024-25's, it stays on the August month when OSPI posts the
final extract.

The definitions:

- **Special education** - cost is F-196 programs 21 and 24; funding is every
  general-fund revenue code ending in 21 or 24 (state special education 3121 and
  4121, federal IDEA 6124, Medicaid reimbursements 6321, other state agencies
  4321, payments from other districts 7121).
- **Transportation** - cost is program 99; funding is every revenue code ending
  in 99 (state operations 4199, other state agencies 4399, payments from other
  districts 7199).
- **Who paid** - `state` and `federal` in `big3.json` split the funding for
  those two by the first digit of the revenue code, like the categories above:
  3/4 state (4321 and 4399 are other *state* agencies), 5/6 federal; the rest,
  nearly all 7121 and 7199, is "Other" on the How It Works card. MSOC funding is
  the state allocation alone. Districts also spend levy and other local money on
  MSOC, but no F-196 revenue code marks it, so no figure for it can be given.
- **MSOC** (Materials, Supplies, and Operating Costs) - cost is the same
  expenditure scope as `build-program-spending.mjs`'s "MSOC (Big 3)", with
  contracted ALE teaching left in. Funding is the extract's general-education
  MSOC (Z390) plus CTE MSOC (Z164, or Z164T in 2025-26, and 146A), plus two
  amounts for alternative-learning (ALE) students: ALE FTE x the regular MSOC
  rate ($1,533.02 in 2024-25, $1,614.28 in 2025-26), and grade 9-12 ALE FTE x
  8% of the lab-science MSOC rate ($204.03, $214.84). That the ALE amounts use
  the year's own rate in 2025-26 is an assumption the dashboard cannot yet
  confirm.
- **Students** - K-12 regular enrollment plus ALE and transition-to-kindergarten
  students, without Running Start and dropout reengagement.

**How closely 2024-25 matches the dashboard** (its 2024-25 tables, 319 entities x
7 figures, compared on 2026-12-12): 2,202 of 2,233 values are equal to the
cent, including every funding figure, every student count and every special
education and transportation cost. The 31 that differ are the MSOC cost of
districts with no high school (30 of them are on this site). The dashboard
takes off what such a district pays the high-school district serving its
students, from a form OSPI does not publish as data; the script uses the
payment booked to F-196 program 01, activity 29. The difference is under
$50,000 in all but two (Grapeview +$144,019, Keller -$141,504) and nets to
about $9,000 statewide.

"Funding" is therefore not "what the state pays": it includes federal and
inter-district money, and a federal dollar counts on both sides. The district
profile page prints these same figures. Its allocation-versus-spending pairs,
which use the state allocation only, are the fallback for the one entity the
dashboard has no line for (Whatcom Intergenerational High School), which
`build-big3.py` leaves out to match.

### Utilities & insurance, substitutes, and the special-education safety net

`src/data/cost-gaps.json` holds, for every entity and for 2025-26, three
cost-versus-funding measures (`cost-gaps-2024-25.json` holds 2024-25, the year
checked against AESD's dashboard, which the District Explorer's card shows when
its year menu is on 2024-25; both carry the 2024-25 safety net) that the December 2026 complaint by Lake
Washington, Tacoma and Yakima (King County Superior Court no. 26-2-38226-3 SEA,
https://www.pacificalawgroup.com/wp-content/uploads/2026/12/districts-v-state-complaint.pdf)
cites from AESD, computed from OSPI's own files on the definitions of AESD's
dashboard by
[`scripts/build-cost-gaps.py`](scripts/build-cost-gaps.py). `src/lib/cost-gaps.ts`
reads it for the utilities section of `/msoc-funding/`, the safety-net section
of `/special-education-funding/`, the `/substitute-teacher-funding/` page, the
"Beyond the Big 3" block on every district page and the matching card in the
District Explorer, the Policy Simulator's substitute-teacher lever (days per
funded position, with each district's pay expressed as a day-equivalent) and
the utilities line in its MSOC card, and the assistant's district context. The file also carries the workbook constants the funded figures rest
on (`formula`: the per-student utilities rate, substitute days and daily rate)
and the safety-net PDF's URL, so the pages quote the data rather than a
literal.

- **Utilities & insurance** - spent is F-196 activities 65 (utilities) and 68
  (insurance) in districtwide support (program 97), every object except
  salaries and benefits (2, 3, 4), from the child expenditure file
  `.../2026-12/actualschildgeneralfundexpenditures2526.csv`. Funded is the
  utilities slice of formula MSOC for general education and CTE - items Z140,
  Z158, Z167 and Z176 of the August 2026 extract, the one
  `build-state-allocation.py` reads - plus ALE and transitional kindergarten
  students × the regular utilities rate, plus all of the small-school MSOC
  (M91), which the formula pays as one amount with no utilities part of its
  own. The 2025-26 extract lists those items at 2024-25 rates and pays MSOC at
  2025-26 rates (M80T / M80 = 1.05301 for every district, CTE 1.03), so the
  script raises Z140 by the general-education ratio and Z158, Z167 and Z176 by
  the CTE ratio, and the per-student utilities rate becomes $461.67 (the
  utilities share of the old rate, 438.43 / 1,533.02, times $1,614.28).
- **Substitutes** - spent is temporary salaries (NCES object 120) of
  certificated and classified staff (objects 2 and 3) in programs 01, 02, 31
  and 34, activities 22-27 and 35, from the same child expenditure file. NCES
  120 is "temporary salaries", so it can include temporary staff who are not
  substitutes; certificated staff in teaching are 82% of the statewide total.
  Funded is the formula's substitute allocation, 4 days × $151.86 per funded
  teacher (items Z353, Z475, Z122 and Z136 of the August 2026 monthly
  extract), plus the same allowance for ALE students at one teacher per 28.74
  FTE.
- **Safety net** - requests and awards (students and dollars, High Need
  Individual and Community Impact) from OSPI's 2024-25 Safety Net Application
  Summary, https://ospi.k12.wa.us/sites/default/files/2025-11/snetapps-2425.pdf
  (the script downloads it into `scripts/raw`). Only applicants are listed, so
  everyone else is zero. Three applicants are not districts (ESD 112 and the
  state schools for the blind and for the deaf) and are left out.

Statewide over the site's 315 entities in 2025-26, the net gaps are $157.6M
(utilities & insurance) and $189.8M (substitutes).

The 2024-25 version of this file, built the same way (the August 2025 month
for substitutes, the final extract for utilities, as AESD's table was), was
compared with the dashboard's 2024-25 tables on 2026-12-12, in whole dollars
and for the site's entities each table lists: utilities spent equal for 313 of
313, utilities funded for 312 of 313 (one differs by $1 of rounding),
substitutes spent and funded for 314 of 314. Its statewide net gaps were
$138.7M and $189.5M; the complaint cites AESD's $141M and $189M. Against the
complaint's figures for Lake Washington, Tacoma and Yakima, the safety-net
counts (317, 180 and 78 students), substitute funding and substitute spending
matched; utilities and insurance were within $0.1M except Tacoma's funding
($11.9M here, $11.6M in the complaint), where the dashboard has since added 648
transitional kindergarten students. The safety net is still that 2024-25
summary.

### The statewide profile (`/districts?d=all`)

The District Explorer's "Washington (all districts)" profile adds no source.
[`src/lib/statewide.ts`](src/lib/statewide.ts) sums or counts what the district
profiles already show, over every entity that files with OSPI in the selected
year (school districts, charter schools and tribal compact schools):

- **Revenue, spending, enrollment** - `history.json`'s own statewide totals.
- **Fund balances and reserve ratio** - year-end balances added together, over
  the entities that report one, divided by those same entities' spending. The
  count "below the State Auditor's 60-day benchmark" uses each entity's own
  ratio, not the combined one.
- **Big 3** - the same statewide gaps the topic pages print (`programGap`):
  AESD's figures for each entity, and this site's own for the one charter AESD
  omits. The headline is the net of the three gaps ($816.5M in 2025-26,
  $794.6M in 2024-25), the definition AESD's state summary and the December
  2026 complaint use; the profile also gives the shortfalls-only total
  ($947.0M in 2025-26), which is what the district profiles' own Big 3 totals
  add up to. For 2024-25, AESD's statewide totals ($531M, $199M, $62M) differ
  from this site's by about $1M or less each, because AESD lists five very
  small entities this site does not.
- **Beyond the Big 3** - `costGapTotals` and `safetyNetTotals`, as above.

`tests/statewide.test.ts` checks that the sums close for every year and pins
the 2024-25 Big 3 gaps (`big3-2024-25.json`) to the complaint's figures.

### Revenue per student by year (one-page PDF)

`src/data/per-pupil-trend.json` holds each district's per-student revenue for
every year on the site and the statewide median for each year, copied out of
`history.json` by [`scripts/build-per-pupil-trend.py`](scripts/build-per-pupil-trend.py)
so the PDF generator does not have to load the megabyte-sized history file.
The PDF is a 2025-26 document and draws the seven years through 2025-26.

## 3. District boundaries (the map)

**Source:** OSPI's official "Washington School Districts" boundary layer on the
Washington State Geospatial Open Data Portal:

- Dataset page: https://geo.wa.gov/datasets/72ad21c67ecf4f21bc794d4d21485d86_0
- Public ArcGIS FeatureServer (what our script queries):
  https://services9.arcgis.com/fWunDXKkvCx1CM4b/arcgis/rest/services/Washington_School_Districts/FeatureServer/0

The script [`scripts/fetch-boundaries.mjs`](scripts/fetch-boundaries.mjs)
requests the layer as GeoJSON with ~200 m simplification
(`maxAllowableOffset=0.002`), clips each district to land, projects it to Web
Mercator, and writes `public/wa-districts-map.json` as SVG paths keyed by the
layer's `LEACode_1` field - the same 5-digit OSPI district code used by the
enrollment and F-196 data, so the map joins to funding data exactly. Per OSPI,
boundaries are their best interpretation of legal descriptions; confirm edge
cases with the district.

District legal boundaries extend into adjacent water (an island district's
polygon is mostly Puget Sound), so the script intersects every district with
a land polygon before drawing: the Census Bureau's 1:500k cartographic state
boundary (TIGERweb `Generalized_ACS2023/State_County`, "States 500K") minus
major lakes from WDFW's NHD hydrography service
(https://geodataservices.wdfw.wa.gov/arcgis/rest/services/FP_Projects/NHDwithLLID/MapServer/0).
Rendered outlines therefore follow the shoreline; multi-island districts
become multipolygons with each island traced separately. Sub-pixel slivers
left over from coastline mismatch between the datasets are dropped. The lake
layer is trimmed to the same state polygon before it is drawn, because it
covers a wider area than Washington - without that, Idaho's and British
Columbia's lakes render in the empty space around the state. Neither the
shoreline nor the lake layer is joined to any funding data.

## 4. The prototypical school model (explainer & School Builder)

- **RCW 28A.150.260** - the statute containing prototypical school sizes
  (400 / 432 / 600), funded class sizes (K-3 17.00, grade 4 27.00, 5-6 27.00,
  7-8 28.53, 9-12 28.74, CTE 23.00, skill centers 19.00, laboratory science
  19.98), and per-school staffing allocations (e.g. 0.585 nurse per
  prototypical elementary):
  https://app.leg.wa.gov/rcw/default.aspx?cite=28A.150.260
  Every one of these figures is read from `src/lib/prototypical-model.ts`,
  which is the single place the site states them.
- **OSPI, Organization and Financing of Washington's Public Schools** - the
  source for the planning-time factor the statute requires but does not
  quantify: teacher units are `(Enrollment / Class Size) * (1 + Planning Time
  Factor)`, with the factor at 15.5% for K-6 and 20% for grades 7-12:
  https://ospi.k12.wa.us/sites/default/files/2024-01/organizationandfinancingofwapublicschools.pdf
- **Washington Constitution, Article IX, Section 1** ("paramount duty"):
  https://leg.wa.gov/CodeReviser/Pages/WAConstitution.aspx
- **McCleary v. State of Washington** - the Supreme Court's case page with
  all orders, including the 2012 decision, 2014 contempt order, 2015 $100k/day
  sanction, and 2018 termination:
  https://www.courts.wa.gov/appellate_trial_courts/supremecourt/?fa=supremecourt.mccleary_education
- **EHB 2242 (2017)** - the McCleary funding fix:
  https://app.leg.wa.gov/billsummary?BillNumber=2242&Year=2017
- **2SHB 1664 (2022)** - increased counselor/nurse/social-worker/psychologist
  allocations; final sections effective September 1, 2024:
  https://app.leg.wa.gov/billsummary?BillNumber=1664&Year=2022
- **2SSB 5882 (2024)** - increased paraeducator and office-support allocations:
  https://app.leg.wa.gov/billsummary?BillNumber=5882&Year=2024

## 5. Recent legislation (Take Action tab)

- **SB 5263 (2025)** - special education funding:
  https://app.leg.wa.gov/billsummary?BillNumber=5263&Year=2025
- **SB 5192 (2025)** - MSOC, set at $1,614/student + ~$215 per high schooler:
  https://app.leg.wa.gov/billsummary?BillNumber=5192&Year=2025
- **HB 2049 (2025)** - local levy authority:
  https://app.leg.wa.gov/billsummary?BillNumber=2049&Year=2025

## 6. Enrollment forecast, births and inflation (end of the How It Works tab)

Copied by hand on 2026-12-23 into `src/data/enrollment-prices.json`; state
funding per student and the Big 3 in those charts are computed from
`history.json` and `big3.json` in `src/lib/enrollment-prices.ts`.

- **Enrollment**: Caseload Forecast Council, Common Schools Enrollment,
  November 2026 forecast, annual average FTE. 2026-27 onward is forecast:
  https://cfc.wa.gov/sites/default/files/Handouts/Common_Schools_Enrollment.pdf
- **Kindergarten**: OSPI Report Card Enrollment, state rows, Kindergarten plus
  Half-Day Kindergarten, October headcount (2025-26:
  https://data.wa.gov/d/wvqy-yp3m; each earlier year has its own dataset). The
  same counts by district are in `src/data/kindergarten-districts.json`
  (`scripts/fetch-kindergarten.mjs`). They add up to about 0.1% more than the
  statewide row.
- **District lines** (How It Works tab): enrollment is funding FTE and funding
  is state general-fund revenue per funding FTE, both from `history.json`; the
  Big 3 are from `big3.json`. No line is drawn for a district with fewer than
  10 students in 2019-20, or none. Births are not split by district.
- **Births**: Department of Health, 2024 Vital Statistics Highlights, by
  calendar year. A class is matched to 2/3 of the births five calendar years
  before it starts and 1/3 of those six years before. This is an estimate:
  https://doh.wa.gov/sites/default/files/2026-04/422-099-2024-2010-VitalStatHighlights.pdf
- **Inflation**: Seattle-area CPI-U, state fiscal-year averages from the
  Economic and Revenue Forecast Council. FY2020-21 are from its November 2022
  forecast, FY2022-25 from November 2025 and FY2026 from September 2026:
  https://erfc.wa.gov/sites/default/files/2026-10/sep26pub.pdf
- **Latest 12-month inflation**: Bureau of Labor Statistics, Seattle area:
  https://www.bls.gov/regions/west/news-release/consumerpriceindex_seattle.htm

To update: the Council forecasts enrollment in November, February and June;
add a school year to every list at once, and change the forecast's name in the
chart's legend.

## 7. Bills filed for the 2027 session (2027 Bills tab)

The Legislature's prefiled list held 295 measures when read on December 22,
2026 (HB 1000-1136, HJM 4000-4001, HJR 4200-4204, SB 5000-5148, SJM 8000,
SJR 8200): https://app.leg.wa.gov/billinfo/prefiled.aspx. The texts were read at
`https://lawfilesext.leg.wa.gov/biennium/2027-28/Htm/Bills/`. No fiscal note was
posted, so every amount is this project's own estimate.

`scripts/build-bills-2027.py` applies five bills to figures already on the site
and writes `src/data/bills-2027.json`. Its docstring gives each formula, what is
left out, and the checks. Statewide, in a year:

| Bill | Amount | Rests on |
| --- | --- | --- |
| SB 5131 levies and LEA | +$318.1M state aid, +$48.5M levies | 2027 levy file, 2025-26 allocations, Department of Revenue county ratios |
| SB 5116 insurance and utilities rate | +$300.6M | $1,964.80 instead of $1,700.97 per student in 2027-28 |
| SB 5146 insurance and utilities at cost | up to $168.7M | 2025-26 spending above $489.78 per student, three-year student average |
| SB 5107 transportation safety net | up to $98.7M | 2025-26 transportation cost less revenue; the bill sets no amount |
| HB 1114 federal forest money | +$8.2M | 2025-26 deduction, a high year |

- **Department of Revenue ratios** (2025 ratios for 2026 taxes):
  https://dor.wa.gov/sites/default/files/2026-01/2025-ratios-2026-taxes.pdf
- **OSPI 2027-29 budget request** (2.7% inflation for 2027-28, and its own price
  for the SB 5116 rule):
  https://ospi.k12.wa.us/sites/default/files/2026-09/2027-29-biennial-operating-budget-request-_legal-basic-ed.pdf

The tab opens on the statewide amounts and, for a district the visitor picks,
adds its amount and the steps that lead to it.
`src/components/bills-2027-other.ts` lists the money bills with no amount. To update: re-read the prefiled list and each bill's status, then change
the dates and "no hearing or vote yet" on the page.

## 8. Known caveats

- **Two enrollment measures are intentional.** “Students” is October
  headcount; per-student funding divides general-fund revenues by final
  annual-average funding FTE: K-12 including ALE, plus Running Start, Open
  Doors, Transitional Kindergarten and nonstandard K-12 (section 1).
- **General fund only.** Capital projects, debt service, transportation
  vehicle, and ASB funds are excluded everywhere.
- **Nominal dollars.** Trend charts are not inflation-adjusted (and say so).
- **The Policy Simulator is illustrative**: seven levers - levy cap, Local
  Effort Assistance, English learner support, special education multiplier,
  MSOC, transportation, and a hypothetical high-poverty bonus - run against
  statewide totals. It is labeled as an educational estimate, not a fiscal
  note. None of its levers move the prototypical model's class sizes or
  staffing units.
- **Staffing values** in the explainer are the allocations currently in effect,
  including 2SHB 1664 (2022) and 2SSB 5882 (2024) - not the original 2009
  values.
- **Class size is not students per teacher.** The funded class size is students
  in a room; students per funded teacher is lower, because the formula also
  pays for the teachers covering everyone else's planning period.
- **Not every parameter is in the RCW.** The statute sets prototype sizes,
  class sizes and staffing units. Salary allocations, regionalization factors,
  planning-time percentages, small-school minimums and the CTE amounts are set
  in the biennial appropriations act.
