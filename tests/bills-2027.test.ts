/**
 * Tests for the "2027 Bills" tab: the figures it shows, the dates and amounts
 * written out in its text, and the route it lives on. The amounts are rebuilt here from the bills' own rules, so a change in
 * the build script that breaks a rule fails even if the file still loads.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import billsJson from '@/data/bills-2027.json';
import allocationJson from '@/data/allocation.json';
import levyJson from '@/data/levy.json';
import districtsJson from '@/data/districts.json';
import {
  AVERAGE_LEVY_RATE,
  BILL_IDS,
  addUp,
  addUpTo,
  busParts,
  costParts,
  districtChange,
  forestParts,
  levyOutcome,
  levyParts,
  rateParts,
  statewideChange,
} from '@/lib/bills-2027';
import { fmtMoney } from '@/lib/format';
import { STATIC_ROUTES } from '@/lib/routes';

type Row = {
  sb5131?: { approved: number; limitNow: number; limitBill: number; levyNow: number; levyBill: number; leaNow: number; leaBill: number };
  sb5116?: { students: number; msoc: number; sped: number; stillOver: number };
  sb5146?: { rate: number; averaging: number; reimbursement: number };
  sb5107?: { cost: number; revenue: number; excess: number };
  hb1114?: { deducted: number };
};
const rows = Object.entries(billsJson.districts as Record<string, Row>);
const levy = levyJson.districts as unknown as Record<string, { payableLevy: number; payableLea: number; maxLevy: number }>;

describe('2027 bills data', () => {
  it('has a row for every district on the site', () => {
    assert.deepEqual(
      rows.map(([code]) => code).sort(),
      districtsJson.districts.map((d) => d.code).sort()
    );
  });

  it('adds up to the statewide amounts', () => {
    for (const id of BILL_IDS) {
      const sum = rows.reduce(
        (total, [code]) => {
          const change = districtChange(code, id);
          return { state: total.state + (change?.state ?? 0), local: total.local + (change?.local ?? 0) };
        },
        { state: 0, local: 0 }
      );
      assert.deepEqual(sum, statewideChange(id), id);
    }
  });
});

describe('SB 5131', () => {
  const withLevy = rows.filter(([, r]) => r.sb5131);

  it('starts from the same 2027 figures as the Policy Simulator', () => {
    for (const [code, r] of withLevy) {
      assert.ok(Math.abs(r.sb5131!.limitNow - levy[code].maxLevy) <= 1, code);
      assert.ok(Math.abs(r.sb5131!.levyNow - levy[code].payableLevy) <= 1, code);
      assert.ok(Math.abs(r.sb5131!.leaNow - levy[code].payableLea) <= 1, code);
    }
  });

  it('never lets a district collect more than voters approved or the limit allows', () => {
    for (const [code, r] of withLevy) {
      const b = r.sb5131!;
      assert.ok(b.levyBill <= b.approved + 1 && b.levyBill <= b.limitBill + 1, code);
    }
  });

  it('caps levy plus maximum aid at 30% of state funding', () => {
    const allocation = allocationJson.districts as unknown as Record<string, Record<string, number>>;
    const parts = ['basicEducation', 'specialEd', 'transportation', 'bilingual', 'learningAssistance', 'highlyCapable', 'food'];
    for (const code of ['17001', '27010', '39007', '17414']) {
      const base = parts.reduce((sum, key) => sum + (allocation[code][key] ?? 0), 0);
      const b = billsJson.districts[code as '17001'].sb5131;
      // Yakima teaches Union Gap's high schoolers, which moves $247,191 of room.
      const shift = code === '39007' ? 247191 : 0;
      assert.ok(b.limitBill + b.leaBill + shift <= 0.3 * base + 2, code);
      if (b.leaBill === 0) assert.ok(Math.abs(b.limitBill - 0.3 * base) <= 2, code);
    }
  });

  it('explains every district with figures that add up to its amount', () => {
    const inputs = levyJson.districts as unknown as Record<string, { av: number; enrollment: number }>;
    const seen = new Set<string>();
    for (const [code] of withLevy) {
      const p = levyParts(code)!;
      assert.ok(Math.abs(0.3 * p.base - p.maxAid + p.shift - p.limitBill) <= 2, code);
      const now = p.perStudent ? inputs[code].enrollment * p.perStudent : (inputs[code].av / 1000) * 2.5;
      assert.ok(Math.abs(now - p.limitNow) <= 1, code);
      assert.equal(p.rate > AVERAGE_LEVY_RATE, p.maxAid > 0, code);

      const change = districtChange(code, 'sb5131')!.local;
      const outcome = levyOutcome(p);
      seen.add(outcome);
      if (outcome === 'none' || outcome === 'under') assert.equal(change, 0, code);
      if (outcome === 'less') assert.ok(change < 0, code);
      if (outcome === 'all') assert.ok(change > 0 && p.levyBill === p.approved, code);
      if (outcome === 'part') assert.ok(change > 0 && p.levyBill === p.limitBill && p.levyBill < p.approved, code);
      // The page says today's limit is what stops these districts.
      if (outcome === 'all' || outcome === 'part') assert.equal(p.levyNow, p.limitNow, code);
    }
    assert.deepEqual(Array.from(seen).sort(), ['all', 'less', 'none', 'part', 'under']);
  });

  it('gives Bellevue $4.8 million more because its per-student limit goes away', () => {
    const p = levyParts('17405')!;
    assert.equal(levyOutcome(p), 'part');
    assert.equal(p.perStudent, 4134.96);
    assert.equal(districtChange('17405', 'sb5131')!.local, 4799024);
  });

  it('has no row for charter and tribal compact schools', () => {
    for (const d of districtsJson.districts) {
      if (d.esd.trim() === '' || d.esd.includes('Charter')) {
        assert.equal(districtChange(d.code, 'sb5131'), null, d.name);
      }
    }
  });
});

describe('the other four bills', () => {
  it('pays SB 5116 at the rate difference for each student', () => {
    const { currentLaw2027_28: now, sb5116 } = billsJson.rates;
    const raise = sb5116.general + sb5116.utilitiesInsurance - now;
    assert.equal(raise.toFixed(2), '263.83');
    for (const [code, r] of rows) {
      const b = r.sb5116!;
      assert.ok(Math.abs(b.msoc - b.students * raise) <= 0.05 * raise + 1, code);
      assert.ok(b.sped >= 0 && b.stillOver >= 0, code);
    }
  });

  it('explains SB 5116 with parts that add up to the amount shown', () => {
    for (const [code] of rows) {
      const p = rateParts(code)!;
      assert.equal(p.msoc + p.sped, districtChange(code, 'sb5116')!.state, code);
    }
    // Bellevue: $263.83 x 18,067.6 students, plus special education.
    assert.deepEqual(
      { students: rateParts('17405')!.students, total: districtChange('17405', 'sb5116')!.state },
      { students: 18067.6, total: 5478687 }
    );
  });

  it('prints lines that add up, each within a step of its exact amount', () => {
    const value = (text: string) =>
      Number(text.replace('\u2212', '-').replace(/[$,KM]/g, '')) *
      (text.endsWith('M') ? 1e6 : text.endsWith('K') ? 1e3 : 1);
    assert.deepEqual(addUp(4766780, 711907), ['$4.77M', '$0.71M', '$5.48M']);
    assert.deepEqual(addUp(10424751, -8710423, -564286), ['$10.42M', '\u2212$8.71M', '\u2212$0.56M', '$1.15M']);
    assert.deepEqual(addUp(240885, -518391, 1150042).slice(2), ['$1.15M', '$873K']);
    // Rounding is made up in the other lines: the last one keeps its own.
    assert.equal(addUp(1004000, 1004000, 1004000)[2], '$1.00M');
    const check = (code: string, ...amounts: number[]) => {
      const total = amounts.reduce((sum, n) => sum + n, 0);
      const largest = Math.max(...amounts.map(Math.abs), Math.abs(total));
      const step = largest >= 1e6 ? 1e4 : largest >= 1e4 ? 1e3 : 1;
      const printed = addUp(...amounts).map(value);
      printed.forEach((n, i) => assert.ok(Math.abs(n - (amounts[i] ?? total)) <= step, code));
      // An amount too small for the unit prints in dollars and may be left over.
      const rest = printed.slice(0, -1).reduce((sum, n) => sum + n, 0) - printed[amounts.length];
      const small = printed.reduce((sum, n) => sum + (Math.abs(n) < step ? Math.abs(n) : 0), 0);
      // A total under $1M prints like the headline, finer than lines in millions.
      const finer = step === 1e4 && Math.abs(total) < 1e6 ? 5000 : 0;
      assert.ok(Math.abs(rest) <= small + finer + 0.01, `${code} ${addUp(...amounts)}`);
    };
    for (const [code] of rows) {
      const rate = rateParts(code)!;
      const cost = costParts(code)!;
      const bus = busParts(code);
      check(code, rate.msoc, rate.sped);
      check(code, cost.spent, -cost.covered, -cost.other);
      check(code, cost.rate, cost.averaging, cost.reimbursement);
      if (bus) check(code, bus.cost, -bus.revenue);
    }
  });

  it('explains SB 5146 with steps that lead to the amount shown', () => {
    const { currentLaw2027_28: now, sb5146 } = billsJson.rates;
    const amount = sb5146.general + sb5146.utilitiesInsurance;
    for (const [code] of rows) {
      const p = costParts(code)!;
      const { students, sped } = rateParts(code)!;
      const total = districtChange(code, 'sb5146')!.state;
      assert.equal(p.rate + p.averaging + p.reimbursement, total, code);
      assert.ok(Math.abs(Math.max(0, p.spent - p.covered - p.other) - p.reimbursement) <= 3, code);
      assert.ok(Math.abs(p.averageStudents * sb5146.utilitiesInsurance - p.covered) <= 30, code);
      // The page says which way the average pushes, from the two counts.
      const push = (p.averageStudents - students) * amount;
      assert.ok(Math.abs(push - (p.averaging - p.averagingHigh)) <= 0.11 * amount, code);
      // Special education rises by the same share as under SB 5116.
      const share = (amount - now) / (263.83);
      assert.ok(Math.abs((students * 263.83 + sped) * share - p.rate) <= 5, code);
    }
  });

  it('takes no more forest money out than a district received, but for $416 of timing', () => {
    for (const [code] of rows) {
      const p = forestParts(code)!;
      if (p.deducted > p.received * 1.02) assert.equal(p.deducted, 416, code);
    }
    assert.deepEqual(forestParts('17405'), { deducted: 15963, received: 15963, receivedBefore: 25741 });
  });

  it('never shows a negative reimbursement, award or deduction', () => {
    for (const [code, r] of rows) {
      assert.ok((r.sb5146?.reimbursement ?? 0) >= 0, code);
      assert.ok((r.sb5107?.excess ?? 0) >= 0, code);
      assert.ok((r.hb1114?.deducted ?? 0) >= 0, code);
      if (r.sb5107) {
        assert.ok(Math.abs(r.sb5107.excess - Math.max(0, r.sb5107.cost - r.sb5107.revenue)) <= 1, code);
      }
    }
  });
});

describe('the limit under SB 5131, line by line', () => {
  it('prints lines that add up to the limit named in the sentence below them', () => {
    // Auburn: 30% of state funding, the aid it could get, pay for high school students.
    assert.deepEqual(addUpTo(1e5, 79275123, -18628741, -562656), [
      '$79.3M',
      '\u2212$18.6M',
      '\u2212$0.6M',
      '$60.1M',
    ]);
    const value = (text: string) =>
      Number(text.replace('\u2212', '-').replace(/[$,KM]/g, '')) *
      (text.endsWith('M') ? 1e6 : text.endsWith('K') ? 1e3 : 1);
    for (const [code, r] of rows) {
      if (!r.sb5131) continue;
      const p = levyParts(code)!;
      const small = Math.max(p.limitNow, p.limitBill) < 1e7;
      const shift = Math.abs(p.shift) >= p.limitBill / 1000 ? p.shift : 0;
      const amounts = [p.limitBill + p.maxAid - shift, -p.maxAid, shift].filter((n) => n !== 0);
      const lines = small ? addUp(...amounts) : addUpTo(1e5, ...amounts);
      const total = lines[amounts.length];
      const limit =
        small && p.limitBill >= 1e6
          ? `$${(p.limitBill / 1e6).toFixed(2)}M`
          : fmtMoney(p.limitBill);
      assert.equal(total, limit, code);
      if (new Set(lines.map((line) => line.slice(-1))).size === 1) {
        const sum = lines.slice(0, -1).reduce((all, line) => all + value(line), 0);
        assert.ok(Math.abs(sum - value(total)) < 1, `${code} ${lines}`);
      }
    }
  });
});

describe('the words on the page', () => {
  const page = readFileSync('src/components/Bills2027.tsx', 'utf8').replace(/\s+/g, ' ');
  const docs = readFileSync('DATA_SOURCES.md', 'utf8');

  it('writes out the same figures as the data', () => {
    const total = (key: 'received' | 'receivedBefore') =>
      `$${(rows.reduce((sum, [code]) => sum + forestParts(code)![key], 0) / 1e6).toFixed(1)} million`;
    assert.ok(page.includes(total('received')));
    assert.ok(page.includes(total('receivedBefore')));
    assert.ok(page.includes(`$${billsJson.rates.sb5146.utilitiesInsurance} per student`));
  });

  it('gives each bill the statewide amount the documentation names', () => {
    for (const id of BILL_IDS) {
      const { state, local } = statewideChange(id);
      assert.ok(docs.includes(fmtMoney(state)), id);
      if (local) assert.ok(docs.includes(fmtMoney(local)), id);
    }
  });

  it('dates the bill list like the data', () => {
    const [year, month, day] = billsJson.checked.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
      dateStyle: 'long',
      timeZone: 'UTC',
    });
    assert.ok(page.includes(`As of ${date}, lawmakers have filed`), date);
    assert.ok(readFileSync('src/app/sources/page.tsx', 'utf8').includes(`read ${date}.`), date);
  });
});

describe('the 2027 Bills route', () => {
  it('is in the sitemap', () => {
    assert.ok(STATIC_ROUTES.some((route) => route.path === '/2027-bills/'));
  });
});
