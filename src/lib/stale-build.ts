/**
 * Keeps a page readable when one of its own JavaScript files is gone.
 *
 * Every deploy renames the files that changed, and the host stops serving the
 * old names at once. A page fetched before a deploy and run after it - which is
 * how Google works, fetching the HTML first and rendering it later - asks for a
 * file that now returns 404. React then throws away the complete page the
 * server sent and puts an error screen in its place: "This page hit a snag" if
 * only the page's file is gone, a bare "The site hit a snag" with no title if
 * the layout's is, and an empty page if the error screen's own file went too.
 * Google indexed /take-action/ as the first of those in 2026.
 *
 * The page that was sent is still right, only not interactive. So this script,
 * which runs in <head> before any of the site's code, hears the file fail
 * first and stops the news there. The bundler never learns of it, React goes on
 * waiting, and the server's page stays exactly as sent. It then reloads once to
 * fetch the current files; if the file is still missing after that, it says so
 * on the page, since nothing on it will respond.
 *
 * Left alone, because their callers already handle a failure:
 * - files fetched on demand (the PDF generator, a translation, the assistant),
 *   which the bundler names `123.hash.js` rather than `123-hash.js`;
 * - anything after the page has finished loading, such as a link to another
 *   page, where the error screen and its "Try again" are the right answer.
 *
 * The bundler gives up waiting after two minutes and the error screen appears
 * then. No crawler waits that long, and a reader has been told to reload.
 *
 * Plain ES5 in a string: it must run in every browser, and nothing compiles it.
 */
export const KEEP_SERVER_PAGE_SCRIPT = `addEventListener('error', function (e) {
  var t = e.target;
  if (!t || t.tagName !== 'SCRIPT' || document.readyState === 'complete') return;
  var src = String(t.src);
  if (src.indexOf('/_next/static/chunks/') < 0 || /\\/\\d+\\.[0-9a-f]+\\.js/.test(src)) return;
  e.stopImmediatePropagation();
  if (window.__k12MissingFile) return;
  window.__k12MissingFile = src;
  var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (nav && nav.type !== 'reload') { location.reload(); return; }
  function tell() {
    var main = document.getElementById('main');
    if (main) main.insertAdjacentHTML('afterbegin', '<p role="status" data-nosnippet style="margin:1rem auto 0;max-width:72rem;padding:.75rem 1rem;border:1px solid #d9d6cf;border-radius:.75rem;background:#fff;font-size:.9375rem">Part of this page did not load, so its menus and charts will not respond. <a href="" style="font-weight:600;color:#256abf;text-decoration:underline">Reload the page</a></p>');
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', tell); else tell();
}, true);`;
