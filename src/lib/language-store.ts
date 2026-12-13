import { useSyncExternalStore } from 'react';
import type { Dictionary } from '@/lib/translate';

/**
 * The language the visitor picked, for components that render a translation
 * themselves (<Trans>) instead of having the language switcher rewrite their
 * text nodes. The switcher publishes; everything else only reads.
 */
type ActiveLanguage = { language: string; dictionary: Dictionary };

const ENGLISH: ActiveLanguage = { language: 'en', dictionary: {} };
let active = ENGLISH;
const listeners = new Set<() => void>();

export function publishLanguage(language: string, dictionary: Dictionary) {
  if (active.language === language && active.dictionary === dictionary) return;
  active = language === 'en' ? ENGLISH : { language, dictionary };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** English on the server and during hydration, so the HTML always matches. */
export function useActiveLanguage(): ActiveLanguage {
  return useSyncExternalStore(subscribe, () => active, () => ENGLISH);
}
