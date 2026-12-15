'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { publishLanguage } from '@/lib/language-store';
import { translateText, type Dictionary } from '@/lib/translate';

const LANGUAGES = [
  { code: 'en', label: 'English', controlLabel: 'Language' },
  { code: 'es', label: 'Español', controlLabel: 'Idioma' },
  { code: 'zh', label: '中文（普通话）', controlLabel: '语言' },
  { code: 'vi', label: 'Tiếng Việt', controlLabel: 'Ngôn ngữ' },
  { code: 'ru', label: 'Русский', controlLabel: 'Язык' },
  { code: 'tl', label: 'Tagalog', controlLabel: 'Wika' },
  { code: 'ko', label: '한국어', controlLabel: '언어' },
] as const;

type LanguageCode = (typeof LANGUAGES)[number]['code'];

const STORAGE_KEY = 'wa-funding-language';
/*
  Anything under one of these should never be swapped for a translated
  string: form controls, code/URLs, and - the important one -
  data-no-translate, which every component that renders a proper noun from a
  data file (legislator names, district names, county names) sets on its own
  wrapper. Dictionary lookups already leave untracked strings alone, but a
  short name can coincidentally match a dictionary entry (a district called
  "Union" is also the English word "union"), so names get an explicit opt-out
  rather than relying on that alone.
*/
const SKIP_SELECTOR =
  '[data-no-translate], script, style, noscript, code, pre, textarea, select, option';

let translationsPromise: Promise<Record<string, Dictionary>> | null = null;

function loadTranslations() {
  if (!translationsPromise) {
    translationsPromise = import('@/data/translations.json').then(
      (mod) => mod.default as Record<string, Dictionary>
    );
  }
  return translationsPromise;
}

function isLanguageCode(value: string | null): value is LanguageCode {
  return LANGUAGES.some((language) => language.code === value);
}

function collectTextNodes(root: Node) {
  const nodes: Text[] = [];
  const documentRef =
    root.nodeType === Node.DOCUMENT_NODE ? (root as Document) : root.ownerDocument;
  if (!documentRef) return nodes;

  /*
    Deliberately does NOT filter on the script the text is currently written
    in. An earlier version required a Latin letter, which meant that once a
    node had been swapped to Korean, Chinese or Russian it stopped being
    collected - so switching back to English (or on to another language) could
    never find it again and it stayed frozen in the previous language. What
    makes a node translatable is where it sits in the DOM, not what alphabet
    it happens to be showing right now.
  */
  /*
    The length test applies to the English source, not to what the node shows
    now. A one-character translation ("Home" -> "홈", "State" -> "州") fails a
    length test on its current text, so a node already in the records has to
    be collected regardless - otherwise switching back left it frozen in the
    previous language.
  */
  const addIfTranslatable = (node: Text) => {
    const parent = node.parentElement;
    const text = node.nodeValue ?? '';
    if (
      parent &&
      !parent.closest(SKIP_SELECTOR) &&
      (records.has(node) || text.trim().length > 1)
    ) {
      nodes.push(node);
    }
  };

  if (root.nodeType === Node.TEXT_NODE) {
    addIfTranslatable(root as Text);
    return nodes;
  }

  const walker = documentRef.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    addIfTranslatable(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}

/**
 * The original English for every text node this component has touched, plus
 * whatever it last wrote there. Translation always starts from `source`, never
 * from what is currently on screen, so languages can be switched in any order
 * without one translation being fed into the next.
 */
type NodeRecord = { source: string; rendered?: string };
const records = new WeakMap<Text, NodeRecord>();

/**
 * Swap every translatable text node under `root` for its dictionary entry.
 * This is a single synchronous pass over already-loaded data - no network
 * call, no per-node async work, so there is nothing to race and nothing to
 * wait on. A string with no dictionary entry (every proper noun pulled from
 * a data file - legislator names, district and county names, bill numbers -
 * since those never appear as literal text in the source the dictionary was
 * built from) is left exactly as written in English.
 */
function applyDictionary(root: Node, dictionary: Dictionary, language: LanguageCode) {
  for (const node of collectTextNodes(root)) {
    const current = node.nodeValue ?? '';
    let record = records.get(node);

    if (!record) {
      record = { source: current };
      records.set(node, record);
    } else if (current !== record.source && current !== record.rendered) {
      /*
        React wrote new text into a node we had already translated - a
        different district selected, a slider moved, a counter ticking. That
        new text is the English source now; the old one is gone.
      */
      record.source = current;
      record.rendered = undefined;
    }

    const match = record.source.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!match) continue;
    const [, lead, body, trail] = match;
    const translated = body ? translateText(body, dictionary, language) : undefined;
    const next = translated ? `${lead}${translated}${trail}` : record.source;
    record.rendered = translated ? next : undefined;
    if (node.nodeValue !== next) node.nodeValue = next;
  }
}

export default function LanguageSwitcher() {
  const pathname = usePathname();
  const [language, setLanguage] = useState<LanguageCode>('en');
  const languageRef = useRef<LanguageCode>('en');
  const dictionariesRef = useRef<Record<string, Dictionary> | null>(null);
  const observerTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const currentLanguage = LANGUAGES.find((item) => item.code === language) ?? LANGUAGES[0];

  const applyToDocument = (targetLanguage: LanguageCode) => {
    const dictionary =
      targetLanguage === 'en' ? {} : dictionariesRef.current?.[targetLanguage] ?? {};
    applyDictionary(document.body, dictionary, targetLanguage);
    document.documentElement.lang = targetLanguage;
    // <Trans> sentences render their own translation from this.
    publishLanguage(targetLanguage, dictionary);
  };

  const applyLanguage = async (targetLanguage: LanguageCode) => {
    languageRef.current = targetLanguage;
    setLanguage(targetLanguage);
    window.localStorage.setItem(STORAGE_KEY, targetLanguage);

    if (targetLanguage !== 'en' && !dictionariesRef.current) {
      dictionariesRef.current = await loadTranslations();
      // The visitor may have switched languages again while this loaded.
      if (languageRef.current !== targetLanguage) return;
    }
    applyToDocument(targetLanguage);
  };

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLanguageCode(saved) && saved !== 'en') void applyLanguage(saved);
    // Runs once to restore a visitor's saved language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Re-apply after Next.js swaps the page on navigation.
    if (languageRef.current !== 'en') applyToDocument(languageRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    // Nodes waiting for the next pass. Kept across callbacks so a second burst
    // inside the debounce window adds to the first instead of replacing it.
    const pending: Node[] = [];
    const observer = new MutationObserver((mutations) => {
      if (languageRef.current === 'en') return;
      for (const m of mutations) {
        // A moved slider makes React rewrite an existing text node in place
        // ("$1,800 per English learner" -> "$2,700 ..."): that is a
        // characterData change, not an added node, and it stayed in English.
        if (m.type === 'characterData') pending.push(m.target);
        else pending.push(...Array.from(m.addedNodes));
      }
      if (pending.length === 0) return;
      // A short debounce coalesces a burst of DOM changes (e.g. selecting a
      // district mounts a dozen new cards at once) into a single pass instead
      // of one per node.
      clearTimeout(observerTimerRef.current);
      observerTimerRef.current = setTimeout(() => {
        const dictionary = dictionariesRef.current?.[languageRef.current] ?? {};
        for (const root of pending.splice(0)) applyDictionary(root, dictionary, languageRef.current);
      }, 30);
    });
    // Our own writes come back here as characterData too; applyDictionary
    // sees the text it just rendered and leaves it alone, so this settles.
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      clearTimeout(observerTimerRef.current);
    };
    // The observer reads the active language from a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex items-center gap-2" data-no-translate>
      <label htmlFor="site-language" className="text-xs font-medium text-ink-secondary">
        {currentLanguage.controlLabel}
      </label>
      <select
        id="site-language"
        value={language}
        onChange={(event) => void applyLanguage(event.target.value as LanguageCode)}
        className="rounded border border-line bg-surface px-2 py-1.5 text-sm text-ink"
      >
        {LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.label}
          </option>
        ))}
      </select>
    </div>
  );
}
