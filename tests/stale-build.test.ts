/**
 * Tests for keeping a page on screen when a deploy has removed its JavaScript.
 * Google indexed /take-action/ as its error screen that way.
 *
 * The script under test is a string in every page's <head>. Nothing compiles
 * it, so a mistake in it would fail silently in every browser; these run it
 * against a stand-in for the page.
 *
 * Run with `npm test`.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { KEEP_SERVER_PAGE_SCRIPT } from '@/lib/stale-build';

const PAGE_FILE =
  'https://k12funding.org/_next/static/chunks/app/take-action/page-06b1d242045a0388.js';

type Listener = (event: FailedScript) => void;
type FailedScript = {
  target: { tagName: string; src: string };
  stopped: boolean;
  stopImmediatePropagation: () => void;
};

/** One page load: `navigation` is how the browser says it got here. */
function page(navigation: 'navigate' | 'reload' | null, readyState = 'interactive') {
  const listeners: Record<string, Listener> = {};
  const state = { reloads: 0, notice: '', readyState };
  const window: Record<string, unknown> = {};
  const document = {
    get readyState() {
      return state.readyState;
    },
    getElementById: (id: string) =>
      id === 'main'
        ? {
            insertAdjacentHTML: (_where: string, html: string) => {
              state.notice = html;
            },
          }
        : null,
  };
  new Function(
    'window',
    'document',
    'location',
    'performance',
    'addEventListener',
    KEEP_SERVER_PAGE_SCRIPT
  )(
    window,
    document,
    { reload: () => state.reloads++ },
    { getEntriesByType: () => (navigation ? [{ type: navigation }] : []) },
    (type: string, listener: Listener, capture: boolean) => {
      // Capturing, or the bundler's own handler on the script would run first.
      if (type === 'error') assert.equal(capture, true);
      listeners[type] = listener;
    }
  );
  const fail = (src: string, tagName = 'SCRIPT') => {
    const event: FailedScript = {
      target: { tagName, src },
      stopped: false,
      stopImmediatePropagation() {
        this.stopped = true;
      },
    };
    listeners.error(event);
    return event.stopped;
  };
  return { fail, state, listeners };
}

describe('a JavaScript file missing after a deploy', () => {
  it('is kept from the bundler, and the page reloads once for the current files', () => {
    const first = page('navigate');
    assert.equal(first.fail(PAGE_FILE), true);
    assert.equal(first.state.reloads, 1);
    assert.equal(first.state.notice, '');

    // Stale pages lose several files at once; only the first one reloads.
    assert.equal(first.fail('https://k12funding.org/_next/static/chunks/550-25833b3fe73f9263.js'), true);
    assert.equal(first.state.reloads, 1);
  });

  it('says so instead of reloading again when the reload did not help', () => {
    const second = page('reload');
    assert.equal(second.fail(PAGE_FILE), true);
    assert.equal(second.state.reloads, 0);
    assert.match(second.state.notice, /Part of this page did not load/);
    // A crawler can land here too; this sentence is not what the page is about.
    assert.match(second.state.notice, /data-nosnippet/);
  });

  it('never reloads blind in a browser too old to say how the page was loaded', () => {
    const old = page(null);
    assert.equal(old.fail(PAGE_FILE), true);
    assert.equal(old.state.reloads, 0);
    assert.match(old.state.notice, /Reload the page/);
  });

  it('waits for the page to arrive before writing on it', () => {
    const early = page('reload', 'loading');
    early.fail(PAGE_FILE);
    assert.equal(early.state.notice, '');
    early.listeners.DOMContentLoaded({} as FailedScript);
    assert.match(early.state.notice, /Part of this page did not load/);
  });

  it('leaves alone what is not the page\'s own first-load code', () => {
    const p = page('navigate');
    // Someone else's script, and an image.
    assert.equal(p.fail('https://www.googletagmanager.com/gtag/js?id=G-X'), false);
    assert.equal(p.fail('https://k12funding.org/_next/static/media/portrait.png', 'IMG'), false);
    // Fetched on demand - the PDF generator - and named with a dot by the bundler.
    assert.equal(p.fail('https://k12funding.org/_next/static/chunks/377.bd68be7f4cd7f5fc.js'), false);
    assert.equal(p.state.reloads, 0);

    // Once the page has loaded, a failed file is a failed click: the error
    // screen and its "Try again" are the right answer.
    const loaded = page('navigate', 'complete');
    assert.equal(loaded.fail(PAGE_FILE), false);
    assert.equal(loaded.state.reloads, 0);
  });
});
