/*
  Collects every English string the language switcher can be asked to look up:
  the keys of src/data/translations.json. build-translations.mjs writes the
  dictionary from this list, and tests/translations.test.ts checks the
  dictionary against it, so the two cannot disagree about what "every string
  on the site" means.
*/
import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';

const SOURCE_DIRS = ['src/app', 'src/components'];

/*
  Individual files outside those directories that still render prose onto the
  page. src/lib is deliberately not scanned wholesale: it also holds the PDF
  writer, whose string literals are PDF syntax rather than English (`<< /Type
  /Catalog /Pages 2 0 R >>`, `) Tj ET`), and the assistant's i18n table, whose
  strings are already Spanish, Chinese and the rest - running those back
  through a translator would be nonsense. Scanning all of src/lib collected
  383 strings; this one file contributes 83 with none of that junk.

  diagnosis.ts's facts are template literals whose numbers are interpolated at
  render time. They are collected as patterns ("{0} spent {1} more than it
  took in during {2}, ..."), which the runtime matches around the numbers.

  prototypical-model.ts is here for the same reason: it holds the statutory
  staff role names the School Builder and the explainer page both render. They
  used to live as object keys inside the component - `{ 'Office staff':
  2.088/400 }` - where the string is the property *name* and not its value, so
  the collector below never saw them, and half the School Builder's row labels
  sat in English on every translated page. Naming them `label` and
  `description` puts them in TEXT_PROPERTIES and fixes that.

  privacy.ts holds the stand-ins ("Fewer than 10", "Over 95%") that replace
  small student-group counts on the district page and the explorer.
  cost-gaps.ts holds the Beyond the Big 3 row labels and the safety-net
  sentence; oversight.ts holds the OSPI oversight detail lines.
*/
const SOURCE_FILES = [
  'src/lib/district-profile.ts',
  'src/lib/diagnosis.ts',
  'src/lib/prototypical-model.ts',
  'src/lib/privacy.ts',
  'src/lib/cost-gaps.ts',
  'src/data/oversight.ts',
];

const TEXT_PROPERTIES = new Set([
  'label',
  'title',
  'description',
  'blurb',
  'text',
  'heading',
  'summary',
  'detail',
  'body',
  'caption',
  'group',
  'name',
  'format',
  'note',
  'callout',
  'explanation',
  // Props that render visible copy on this site specifically: stat captions,
  // slider labels, scatter-axis titles, and the status/why-it-matters lines on
  // the bill cards.
  'cap',
  'ariaLabel',
  'sliderLabel',
  'todayLabel',
  'axis',
  'noun',
  'significance',
  'status',
  // The versus figures' bar labels ("Actual cost (expenditures)" / "State
  // funding (revenue)"), which render as whole text nodes the runtime can
  // look up - without these every chart's axis labels stayed English on
  // translated pages while the prose around them translated.
  'aLabel',
  'bLabel',
  'gapLabel',
]);

/*
  JSX text arrives from the TypeScript AST exactly as written in the source,
  entities and all - "Washington&apos;s" - but the browser hands the runtime
  the decoded character, "Washington's". Keying the dictionary on the raw form
  meant those strings could never be looked up at runtime, which is why whole
  paragraphs stayed in English on a translated page.
*/
const ENTITIES = {
  // Straight apostrophe (U+0027), which is what the browser renders - not the
  // typographic ’ (U+2019). Getting this wrong would leave the key subtly
  // different from the DOM text and the lookup would still miss.
  '&apos;': "'",
  '&quot;': '"',
  '&ldquo;': '“',
  '&rdquo;': '”',
  '&lsquo;': '‘',
  '&rsquo;': '’',
  '&nbsp;': ' ',
  '&mdash;': '—',
  '&ndash;': '–',
  '&hellip;': '…',
  '&times;': '×',
  '&lt;': '<',
  '&gt;': '>',
  // Must run last so it cannot re-introduce an entity from decoded output.
  '&amp;': '&',
};

function decodeEntities(value) {
  let out = value.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
    String.fromCodePoint(parseInt(hex, 16))
  );
  out = out.replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
  for (const [entity, char] of Object.entries(ENTITIES)) {
    out = out.split(entity).join(char);
  }
  return out;
}

function normalize(value) {
  return decodeEntities(value).replace(/\s+/g, ' ').trim();
}

function looksLikeProse(value) {
  if (!/[A-Za-z]/.test(value) || value.length < 2) return false;
  if (
    value.startsWith('http') ||
    value.startsWith('/') ||
    value.startsWith('./') ||
    value.startsWith('@/') ||
    value.includes('className') ||
    value.includes('hover:') ||
    value.includes('md:') ||
    value.includes('lg:')
  ) {
    return false;
  }
  return value.includes(' ') || /^[A-Z][A-Za-z&/ -]{2,}$/.test(value);
}

async function sourceFiles(root, directory) {
  const entries = await fs.readdir(path.join(root, directory), {
    withFileTypes: true,
  });
  const files = [];
  for (const entry of entries) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(root, relative)));
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      files.push(relative);
    }
  }
  return files;
}

function addText(collection, value) {
  const text = normalize(value);
  if (looksLikeProse(text)) collection.add(text);
}

/** The JSX attribute or object property a node is the value of, if any. */
function owningName(node, source) {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isJsxAttribute(current) || ts.isPropertyAssignment(current)) {
      return current.name.getText(source).replace(/['"]/g, '');
    }
    if (ts.isJsxElement(current) || ts.isBlock(current)) return null;
  }
  return null;
}

/*
  A template literal reaches the page as one string with its values filled in
  - "Funding trends since 2019-20" - so its key is the whole sentence with a
  numbered placeholder for each value: "Funding trends since {0}". The
  runtime matches a text node against that pattern and puts the values back
  into the translation, in whatever order the translation needs them.
*/
function addTemplate(collection, node, source) {
  if (['className', '__html', 'href', 'src'].includes(owningName(node, source))) return;
  let key = node.head.text;
  node.templateSpans.forEach((span, index) => {
    key += `{${index}}${span.literal.text}`;
  });
  const pattern = normalize(key);
  const literal = pattern.replace(/\{\d+\}/g, ' ').replace(/\s+/g, ' ').trim();
  // Two placeholders with nothing between them cannot be told apart.
  if (/\{\d+\}\{\d+\}/.test(pattern) || !looksLikeProse(literal)) return;
  // CSS and script built from templates - calc(), translate(), gtag(){...}.
  if (!/[A-Za-z]{2,}/.test(literal) || /[{}]|\w\(/.test(literal)) return;
  // Money such as "$1.2 billion" stays as written, like format.ts's amounts:
  // a pattern cannot turn 1.2 billion into 12 억 or 12 亿.
  if (/^\{\d+\}\$\{\d+\} (billion|million)$/.test(pattern)) return;
  collection.add(pattern);
}

function collectStrings(sourceText, filename, collection) {
  const source = ts.createSourceFile(
    filename,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );

  function visit(node) {
    if (ts.isJsxText(node)) {
      addText(collection, node.getText(source));
    }

    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent;

      if (
        ts.isImportDeclaration(parent) ||
        ts.isExportDeclaration(parent) ||
        (ts.isJsxAttribute(parent) &&
          parent.name.getText(source) === 'className')
      ) {
        ts.forEachChild(node, visit);
        return;
      }

      if (ts.isJsxAttribute(parent)) {
        /*
          Props carrying visible copy count too, not just the accessibility
          attributes. <StatTile label="Students" note="Funding FTE, not
          October headcount" /> renders both of those on screen, and only
          checking aria-label/placeholder/title/alt meant every stat tile,
          card heading and caption passed as a prop was missing from the
          dictionary and stayed in English on a translated page. `t` is the
          whole-sentence template a <Trans> renders.
        */
        const attribute = parent.name.getText(source);
        if (
          ['aria-label', 'placeholder', 'title', 'alt', 't'].includes(attribute) ||
          TEXT_PROPERTIES.has(attribute)
        ) {
          addText(collection, node.text);
        }
      } else if (ts.isPropertyAssignment(parent)) {
        const property = parent.name.getText(source).replace(/['"]/g, '');
        if (TEXT_PROPERTIES.has(property)) addText(collection, node.text);
      } else if (looksLikeProse(node.text)) {
        addText(collection, node.text);
      }
    }

    if (ts.isTemplateExpression(node)) addTemplate(collection, node, source);

    ts.forEachChild(node, visit);
  }

  visit(source);
}

/** Every string the dictionary should have an entry for, sorted. */
export async function collectSourceStrings(root = process.cwd()) {
  const files = [
    ...(
      await Promise.all(SOURCE_DIRS.map((directory) => sourceFiles(root, directory)))
    ).flat(),
    ...SOURCE_FILES,
  ];
  const strings = new Set();
  for (const filename of files) {
    collectStrings(await fs.readFile(path.join(root, filename), 'utf8'), filename, strings);
  }
  return [...strings].sort((a, b) => a.localeCompare(b));
}
