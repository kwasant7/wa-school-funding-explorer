/**
 * Tests for the levy limit maths behind the simulator's levy card.
 *
 * Tacoma is the reference case. Its figures are OSPI's own, from the 2027
 * levy projection workbook (levy.json): voters approved $127,096,457, and
 * the per-student limit lets it collect $112,835,450.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import levyData from '@/data/levy.json';
import districtsData from '@/data/districts.json';
import {
  LARGE_PER_PUPIL_CAP,
  RATE_CAP,
  STANDARD_PER_PUPIL_CAP,
  currentLaw,
  levyLimits,
  levyScenario,
} from '@/lib/levy-limits';

type Levy = (typeof levyData.districts)[keyof typeof levyData.districts];
const LEVY = levyData.districts as Record<string, Levy>;
const TACOMA = LEVY['27010'];
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not ${expected}`);

describe('current law', () => {
  it('uses the statutory caps OSPI publishes for 2027', () => {
    assert.equal(STANDARD_PER_PUPIL_CAP, 4134.96);
    assert.equal(LARGE_PER_PUPIL_CAP, 4704.17);
    assert.equal(RATE_CAP, 2.5);
    assert.equal(currentLaw('17001').perPupilCap, 4704.17); // Seattle, 40,000+ students
    assert.equal(currentLaw('27010').perPupilCap, 4134.96);
  });

  // OSPI's sheet rounds whole dollars its own way, so allow $1.
  it('matches OSPI’s own limit and collectible levy for every district', () => {
    for (const [code, d] of Object.entries(LEVY)) {
      const today = levyLimits(d, currentLaw(code));
      assert.ok(Math.abs(today.legalLimit - d.maxLevy) <= 1, `${code} limit`);
      assert.ok(Math.abs(today.collectible - d.payableLevy) <= 1, `${code} collectible`);
    }
  });

  it('puts Tacoma where the redesign says it is', () => {
    const today = levyLimits(TACOMA, currentLaw('27010'));
    near(today.approved, 127_096_457);
    near(today.rateLimit, 120_353_782.54); // 48,141,513,016 / 1,000 x $2.50
    near(today.perPupilLimit, 112_835_450.07); // 27,288.16 x $4,134.96
    near(today.uncollectible, 14_261_006.93);
    assert.deepEqual(today.binding, ['perPupil']);
  });
});

describe('scenarios', () => {
  const law = currentLaw('27010');

  it('both sliders at current law change nothing', () => {
    const s = levyScenario(TACOMA, law, law);
    assert.equal(s.additional, 0);
    assert.equal(s.needsVote, 0);
    near(s.next.uncollectible, 14_261_006.93);
  });

  it('only the per-student cap up: Tacoma stops at the rate limit', () => {
    const s = levyScenario(TACOMA, law, { perPupilCap: 6_000, rateCap: 2.5 });
    near(s.additional, 7_518_332.47);
    near(s.next.uncollectible, 6_742_674.46);
    assert.deepEqual(s.next.binding, ['rate']);
  });

  it('only the rate cap up: nothing changes while the per-student cap binds', () => {
    const s = levyScenario(TACOMA, law, { perPupilCap: law.perPupilCap, rateCap: 4 });
    assert.equal(s.additional, 0);
    assert.deepEqual(s.next.binding, ['perPupil']);
  });

  it('both caps up: Tacoma collects everything voters approved', () => {
    const s = levyScenario(TACOMA, law, { perPupilCap: 6_000, rateCap: 4 });
    near(s.next.collectible, 127_096_457);
    assert.equal(s.next.uncollectible, 0);
    assert.equal(s.shareCollectible, 1);
    assert.deepEqual(s.next.binding, ['approved']);
    // Room above the approved levy is not money until voters approve more.
    near(s.needsVote, 27_288.16 * 6_000 - 127_096_457);
  });

  it('the smallest caps that collect Tacoma’s full levy', () => {
    const s = levyScenario(TACOMA, law, { perPupilCap: 4_660, rateCap: 2.65 });
    assert.equal(s.next.uncollectible, 0);
  });

  it('names every limit that ties', () => {
    const d = { av: 40_000_000, enrollment: 20, levy: 100_000 };
    const t = levyLimits(d, { perPupilCap: 5_000, rateCap: 2.5 });
    assert.deepEqual(t.binding, ['approved', 'perPupil', 'rate']);
  });

  it('a district with no approved levy collects nothing, whatever the law', () => {
    const [code, d] = Object.entries(LEVY).find(([, v]) => v.levy === 0)!;
    const s = levyScenario(d, currentLaw(code), { perPupilCap: 6_000, rateCap: 4 });
    assert.equal(s.next.collectible, 0);
    assert.equal(s.additional, 0);
    assert.equal(s.shareCollectible, null);
    assert.ok(s.needsVote > 0);
  });

  it('a proposal below Seattle’s own cap does not lower it', () => {
    const law17001 = currentLaw('17001');
    const s = levyScenario(LEVY['17001'], law17001, { perPupilCap: 4_500, rateCap: 2.5 });
    assert.equal(s.additional, 0);
    assert.equal(s.needsVote, 0);
  });
});

describe('property wealth', () => {
  it('a rich district is held by the per-student cap, a poor one by the rate', () => {
    // Bellevue: $5.75M of property per student. Yakima: $648K.
    const bellevue = levyLimits(LEVY['17405'], currentLaw('17405'));
    const yakima = levyLimits(LEVY['39007'], currentLaw('39007'));
    assert.ok(bellevue.rateLimit > 3 * bellevue.perPupilLimit);
    assert.ok(yakima.rateLimit < yakima.perPupilLimit);
    assert.deepEqual(yakima.binding, ['approved']); // it collects all it asked for
  });

  /*
    The card holds LEA constant. That is safe because neither limit can push
    an LEA district's collected rate below LEA's $1.50 effort line: when a
    limit binds for an LEA district, it still collects at least $1.50.
  */
  it('no limit holds an LEA district below the $1.50 LEA rate', () => {
    for (const [code, d] of Object.entries(LEVY)) {
      if (!d.eligible) continue;
      const today = levyLimits(d, currentLaw(code));
      if (today.collectible < today.approved) {
        assert.ok((today.collectible / d.av) * 1000 >= 1.5, `${code}`);
      }
    }
  });
});

describe('missing data', () => {
  it('only charter and tribal compact schools lack levy data', () => {
    for (const d of districtsData.districts) {
      if (LEVY[d.code]) continue;
      // Their codes have a 9 in the third place: 17905, 27901, ...
      assert.match(d.code, /^\d\d9\d\d$/, `${d.code} ${d.name}`);
    }
  });
});
