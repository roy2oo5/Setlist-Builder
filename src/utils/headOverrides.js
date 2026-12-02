/**
 * Points existing <head> tags at other values while a screen is open, and
 * returns a function that puts the originals back. Stage View uses it to swap
 * the console's install tags (manifest, Apple icon and title) for its own, so
 * "Add to Home Screen" from Stage View installs Stage View. Tags the page does
 * not have are skipped.
 * @param {Pick<Document, 'querySelector'>} doc
 * @param {Array<{ selector: string, attribute: string, value: string }>} overrides
 * @returns {() => void} restores every tag it changed
 */
export function overrideHeadTags(doc, overrides) {
  const changed = overrides.flatMap(({ selector, attribute, value }) => {
    const element = doc.querySelector(selector);
    if (!element) return [];
    const previous = element.getAttribute(attribute);
    element.setAttribute(attribute, value);
    return [{ element, attribute, previous }];
  });
  return () => {
    for (const { element, attribute, previous } of changed) {
      if (previous === null) element.removeAttribute(attribute);
      else element.setAttribute(attribute, previous);
    }
  };
}
