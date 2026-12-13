'use client';

import { Fragment, type ReactNode } from 'react';
import { useActiveLanguage } from '@/lib/language-store';
import { translateText } from '@/lib/translate';

/**
 * One sentence translated as a sentence.
 *
 * The language switcher rewrites text nodes one at a time, so a sentence
 * written as JSX - `In {year}, {name} reported <strong>{amount}</strong>
 * in general-fund revenue` - reaches it as separate pieces ("In", ",",
 * "reported", "in general-fund revenue"), each translated without the others
 * and always in English word order. Short ones like "In" never made it into
 * the dictionary at all and stayed English on every translated page.
 *
 * Here the whole sentence is one dictionary key with named placeholders:
 *
 *   <Trans
 *     t="In {year}, {name} reported {revenue} in general-fund revenue"
 *     values={{ year, name, revenue: <strong>{amount}</strong> }}
 *   />
 *
 * and a translation can put {name} and {revenue} wherever its grammar wants
 * them. String values are translated too, when the dictionary knows them.
 * The language switcher leaves everything inside alone (data-no-translate):
 * this component already renders the right language.
 */
export default function Trans({
  t,
  values = {},
}: {
  t: string;
  values?: Record<string, ReactNode>;
}) {
  const { language, dictionary } = useActiveLanguage();
  const [, lead, body, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t) ?? ['', '', t, ''];
  const english = body.replace(/\s+/g, ' ');
  const template = (language !== 'en' && dictionary[english]) || english;
  const parts = template.split(/\{(\w+)\}/);

  return (
    <span data-no-translate>
      {lead && ' '}
      {parts.map((part, index) => {
        // split() with a capture group alternates text, name, text, name...
        if (index % 2 === 0) return part;
        const value = values[part];
        const shown =
          typeof value === 'string' ? translateText(value, dictionary, language) ?? value : value;
        return <Fragment key={index}>{shown}</Fragment>;
      })}
      {trail && ' '}
    </span>
  );
}
