/**
 * Whether a page is being rendered by a crawler rather than read by a person.
 *
 * Only ever used to hold something still - a crawler photographs the page
 * once, at no particular moment, so whatever is mid-animation is what it
 * records. The content it gets is the same content everyone gets.
 */
export function isCrawler(userAgent: string): boolean {
  return /bot\b|crawl|spider|inspectiontool|lighthouse|headless/i.test(userAgent);
}
