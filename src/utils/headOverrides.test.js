import { describe, expect, it } from 'vitest';
import { overrideHeadTags } from './headOverrides';

/** A stand-in for document with just the tags these tests need. */
function fakeDocument(tags) {
  const elements = Object.fromEntries(Object.entries(tags).map(([selector, attributes]) => {
    const values = new Map(Object.entries(attributes));
    return [selector, {
      getAttribute: (name) => (values.has(name) ? values.get(name) : null),
      setAttribute: (name, value) => values.set(name, String(value)),
      removeAttribute: (name) => values.delete(name),
    }];
  }));
  return { querySelector: (selector) => elements[selector] || null, elements };
}

describe('overrideHeadTags', () => {
  it('points existing tags at new values', () => {
    const doc = fakeDocument({ 'link[rel="manifest"]': { href: '/manifest.json' } });
    overrideHeadTags(doc, [{ selector: 'link[rel="manifest"]', attribute: 'href', value: '/stage-manifest.json' }]);
    expect(doc.elements['link[rel="manifest"]'].getAttribute('href')).toBe('/stage-manifest.json');
  });

  it('puts the original values back when restored', () => {
    const doc = fakeDocument({
      'link[rel="manifest"]': { href: '/manifest.json' },
      'meta[name="apple-mobile-web-app-title"]': { content: 'Bandbook' },
    });
    const restore = overrideHeadTags(doc, [
      { selector: 'link[rel="manifest"]', attribute: 'href', value: '/stage-manifest.json' },
      { selector: 'meta[name="apple-mobile-web-app-title"]', attribute: 'content', value: 'Stage View' },
    ]);
    restore();
    expect(doc.elements['link[rel="manifest"]'].getAttribute('href')).toBe('/manifest.json');
    expect(doc.elements['meta[name="apple-mobile-web-app-title"]'].getAttribute('content')).toBe('Bandbook');
  });

  it('removes an attribute the tag did not have before', () => {
    const doc = fakeDocument({ 'link[rel="manifest"]': {} });
    const restore = overrideHeadTags(doc, [{ selector: 'link[rel="manifest"]', attribute: 'href', value: '/stage-manifest.json' }]);
    restore();
    expect(doc.elements['link[rel="manifest"]'].getAttribute('href')).toBeNull();
  });

  it('skips tags the page does not have', () => {
    const doc = fakeDocument({});
    const restore = overrideHeadTags(doc, [{ selector: 'link[rel="manifest"]', attribute: 'href', value: '/x.json' }]);
    expect(() => restore()).not.toThrow();
  });
});
