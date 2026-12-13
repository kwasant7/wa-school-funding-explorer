import fs from 'node:fs/promises';
import path from 'node:path';

import { collectSourceStrings } from './translation-sources.mjs';

const ROOT = process.cwd();
const OUTPUT = path.join(ROOT, 'src/data/translations.json');
const LANGUAGES = {
  es: 'es',
  zh: 'zh-CN',
  vi: 'vi',
  ru: 'ru',
  tl: 'tl',
  ko: 'ko',
};

async function translate(text, target) {
  const url = new URL(
    'https://translate.googleapis.com/translate_a/single'
  );
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', 'en');
  url.searchParams.set('tl', target);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(url);
    if (response.ok) {
      const payload = await response.json();
      return payload[0].map((part) => part[0]).join('');
    }
    await new Promise((resolve) =>
      setTimeout(resolve, 400 * 2 ** attempt)
    );
  }

  throw new Error(`Could not translate: ${text}`);
}

const sourceStrings = await collectSourceStrings(ROOT);
const existing = await fs
  .readFile(OUTPUT, 'utf8')
  .then((value) => JSON.parse(value))
  .catch(() => ({}));
const output = {};

for (const [language, target] of Object.entries(LANGUAGES)) {
  /*
    Seed only from strings the source still contains. Copy that has been
    reworded - or that moved into a runtime expression, the way the levy cap
    figures did when they started reading from levy.json - leaves behind a key
    the browser can never produce and so can never match. Carrying those
    forever would grow a file every visitor downloads.
  */
  const previous = existing[language] ?? {};
  output[language] = Object.fromEntries(
    sourceStrings
      .filter((text) => previous[text])
      .map((text) => [text, previous[text]])
  );
  const missing = sourceStrings.filter((text) => !output[language][text]);
  let cursor = 0;

  const workers = Array.from({ length: 10 }, async () => {
    while (cursor < missing.length) {
      const text = missing[cursor];
      cursor += 1;
      output[language][text] = await translate(text, target);
    }
  });

  await Promise.all(workers);
  console.log(`${language}: ${Object.keys(output[language]).length} strings`);
}

await fs.writeFile(
  OUTPUT,
  `${JSON.stringify(output, null, 2)}\n`,
  'utf8'
);

console.log(`Wrote ${OUTPUT}`);
