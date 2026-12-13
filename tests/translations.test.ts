/**
 * Tests for the translation dictionary and the lookup that reads it.
 *
 * The dictionary drifted behind the source once already: 255 strings the
 * pages render had no entry, so whole sections of a translated page sat in
 * English, and 84 entries were for copy that no longer existed. These checks
 * fail as soon as the two disagree again.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import translations from '@/data/translations.json';
import glossary from '../scripts/translation-glossary.json';
import { translateText, type Dictionary } from '@/lib/translate';
import { collectSourceStrings } from '../scripts/translation-sources.mjs';

const dictionaries = translations as Record<string, Dictionary>;
const LANGUAGES = ['es', 'zh', 'vi', 'ru', 'tl', 'ko'] as const;
type Language = (typeof LANGUAGES)[number];

function sample(list: string[]) {
  return `${list.length}: ${list.slice(0, 8).join(' | ')}${list.length > 8 ? ' | ...' : ''}`;
}

describe('translation dictionary', async () => {
  const source: string[] = await collectSourceStrings();
  const sourceSet = new Set(source);

  it('covers every language the switcher offers', () => {
    assert.deepEqual(Object.keys(dictionaries).sort(), [...LANGUAGES].sort());
  });

  for (const language of LANGUAGES) {
    it(`${language}: has an entry for every string the source renders`, () => {
      const missing = source.filter((text) => !dictionaries[language][text]?.trim());
      assert.equal(missing.length, 0, `missing ${sample(missing)}`);
    });

    it(`${language}: has no entry for copy the source no longer has`, () => {
      const stale = Object.keys(dictionaries[language]).filter((key) => !sourceSet.has(key));
      assert.equal(stale.length, 0, `stale ${sample(stale)}`);
    });

    it(`${language}: keeps every placeholder of a sentence, once each`, () => {
      const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(' ');
      const broken = Object.entries(dictionaries[language])
        .filter(([key, value]) => placeholders(key) !== placeholders(value))
        .map(([key]) => key);
      assert.equal(broken.length, 0, `placeholders differ in ${sample(broken)}`);
    });
  }
});

/*
  One word for one idea. The machine translation the dictionary started from
  rendered "allocation" three different ways in Russian and "program" as both
  项目 and 计划 in Chinese, sometimes within one paragraph, so a reader could
  not tell whether two sentences were about the same money. The glossary
  names, per language, the wordings that are wrong or off-standard for a term;
  any entry whose English uses the term must avoid them.
*/
type GlossaryRule = { use: string; avoid: string[] };
type GlossaryTerm = { en: string; match: string } & Partial<Record<Language, GlossaryRule>>;

describe('translation glossary', () => {
  for (const term of (glossary as { terms: GlossaryTerm[] }).terms) {
    const inEnglish = new RegExp(term.match, 'i');
    for (const language of LANGUAGES) {
      const rule = term[language];
      if (!rule || rule.avoid.length === 0) continue;
      it(`${language}: "${term.en}" is "${rule.use}"`, () => {
        const avoid = rule.avoid.map((pattern) => new RegExp(pattern, 'i'));
        const offenders = Object.entries(dictionaries[language])
          .filter(([key, value]) => inEnglish.test(key) && avoid.some((a) => a.test(value)))
          .map(([key, value]) => `${key} => ${value}`);
        assert.equal(offenders.length, 0, `uses an avoided wording in ${sample(offenders)}`);
      });
    }
  }
});

describe('translateText', () => {
  const dictionary: Dictionary = {
    'Funding trends since {0}': '{0}년 이후 재정 추이',
    '{0} percentile statewide': '주 전체 백분위 {0}',
    '{0}% of spending': '지출의 {0}%',
    '{0}% of spending, about {1} days': '지출의 {0}%, 약 {1}일',
    '{0} high-cost students': '고비용 학생 {0}명',
    'In {0} {1} asked for help with {2}.': '{0}학년도 {1}은 {2}에 대해 도움을 요청했습니다.',
    'Fewer than 10': '10명 미만',
    'Checked': '확인',
  };

  it('finds an exact entry', () => {
    assert.equal(translateText('Checked', dictionary, 'ko'), '확인');
  });

  it('leaves English alone, and anything the dictionary does not know', () => {
    assert.equal(translateText('Checked', dictionary, 'en'), undefined);
    assert.equal(translateText('Bellevue School District', dictionary, 'ko'), undefined);
  });

  it('fills a template pattern, in the translation’s own order', () => {
    assert.equal(translateText('Funding trends since 2019-20', dictionary, 'ko'), '2019-20년 이후 재정 추이');
  });

  it('prefers the pattern with the most fixed text', () => {
    assert.equal(translateText('12% of spending, about 44 days', dictionary, 'ko'), '지출의 12%, 약 44일');
    assert.equal(translateText('-0.2% of spending', dictionary, 'ko'), '지출의 -0.2%');
  });

  it('translates a value that is itself a pattern or an entry', () => {
    assert.equal(
      translateText('In 2024-25 Kent School District asked for help with 230 high-cost students.', dictionary, 'ko'),
      '2024-25학년도 Kent School District은 고비용 학생 230명에 대해 도움을 요청했습니다.'
    );
  });

  it('drops the English ordinal suffix from a number', () => {
    assert.equal(translateText('63rd percentile statewide', dictionary, 'ko'), '주 전체 백분위 63');
  });

  it('writes dates the way the language does', () => {
    assert.equal(translateText('November 20, 2026', dictionary, 'ko'), '2026년 11월 20일');
    assert.equal(translateText('August 2026', dictionary, 'zh'), '2026年8月');
    assert.equal(translateText('April 28, 2026', dictionary, 'es'), '28 de abril de 2026');
  });
});
