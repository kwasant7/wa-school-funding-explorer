/**
 * Looks up the translation of one piece of English the page shows. Shared by
 * the language switcher, which runs it over every text node, and by <Trans>,
 * which runs it over the values it fills into a sentence.
 *
 * Three ways a string can be found, tried in order:
 *  1. The dictionary has it word for word.
 *  2. It is a date ("November 20, 2026", "August 2026"), which the browser
 *     already knows how to write in every language.
 *  3. It came from a template literal - "Funding trends since 2019-20" from
 *     `Funding trends since ${year}` - and the dictionary holds the template
 *     as a pattern, "Funding trends since {0}". The values are cut out of the
 *     English, translated themselves where the dictionary knows them, and put
 *     back wherever the translation places {0}, {1}...
 */
export type Dictionary = Record<string, string>;

type Pattern = {
  key: string;
  /** The longest piece of fixed text, checked with includes() before the regex. */
  anchor: string;
  regex: RegExp;
};

const NUMBERED_PLACEHOLDER = /\{(\d+)\}/g;
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const FULL_DATE = new RegExp(`^(${MONTHS.join('|')}) (\\d{1,2}), (\\d{4})$`);
const MONTH_YEAR = new RegExp(`^(${MONTHS.join('|')}) (\\d{4})$`);
// "63rd percentile": the suffix is English grammar, not part of the number.
const ORDINAL = /^(\d+)(st|nd|rd|th)$/;
// Intl's names for the site's language codes.
const LOCALES: Record<string, string> = { zh: 'zh-CN', tl: 'fil' };

const compiled = new WeakMap<Dictionary, Pattern[]>();

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function patternsFor(dictionary: Dictionary): Pattern[] {
  let patterns = compiled.get(dictionary);
  if (patterns) return patterns;
  patterns = [];
  for (const key of Object.keys(dictionary)) {
    if (!key.includes('{') || !/\{\d+\}/.test(key)) continue;
    const pieces = key.split(/\{\d+\}/);
    patterns.push({
      key,
      anchor: pieces.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), ''),
      regex: new RegExp(`^${pieces.map(escapeRegExp).join('([\\s\\S]*?)')}$`),
    });
  }
  // The most fixed text first, so "{0}% of spending, about {1} days" is tried
  // before "{0}% of spending" could claim the same string.
  patterns.sort((a, b) => b.key.replace(NUMBERED_PLACEHOLDER, '').length - a.key.replace(NUMBERED_PLACEHOLDER, '').length);
  compiled.set(dictionary, patterns);
  return patterns;
}

function formatDate(text: string, language: string): string | undefined {
  const locale = LOCALES[language] ?? language;
  const full = FULL_DATE.exec(text);
  if (full) {
    const date = Date.UTC(Number(full[3]), MONTHS.indexOf(full[1]), Number(full[2]));
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
    }).format(date);
  }
  const monthYear = MONTH_YEAR.exec(text);
  if (monthYear) {
    const date = Date.UTC(Number(monthYear[2]), MONTHS.indexOf(monthYear[1]), 1);
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: 'long', timeZone: 'UTC',
    }).format(date);
  }
  return undefined;
}

/** A value cut out of a pattern, translated if the dictionary knows it. */
function translateValue(value: string, dictionary: Dictionary, language: string, depth: number) {
  const [, lead, body, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(value) ?? ['', '', value, ''];
  if (!body) return value;
  const ordinal = ORDINAL.exec(body);
  if (ordinal) return `${lead}${ordinal[1]}${trail}`;
  const translated = depth < 3 ? lookup(body, dictionary, language, depth + 1) : undefined;
  return `${lead}${translated ?? body}${trail}`;
}

function lookup(text: string, dictionary: Dictionary, language: string, depth: number): string | undefined {
  const exact = dictionary[text];
  if (exact) return exact;
  const date = formatDate(text, language);
  if (date) return date;
  const normalized = text.replace(/\s+/g, ' ');
  for (const pattern of patternsFor(dictionary)) {
    if (!normalized.includes(pattern.anchor)) continue;
    const match = pattern.regex.exec(normalized);
    if (!match) continue;
    const values = match.slice(1).map((value) => translateValue(value, dictionary, language, depth));
    return dictionary[pattern.key].replace(NUMBERED_PLACEHOLDER, (_, index) => values[Number(index)] ?? '');
  }
  return undefined;
}

/**
 * The translation of `text` (already trimmed), or undefined when the
 * dictionary has nothing for it and it should stay as written.
 */
export function translateText(text: string, dictionary: Dictionary, language: string): string | undefined {
  if (language === 'en' || !text) return undefined;
  return lookup(text, dictionary, language, 0);
}
