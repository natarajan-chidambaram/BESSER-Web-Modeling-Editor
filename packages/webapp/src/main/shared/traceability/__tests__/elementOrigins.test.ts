import { describe, expect, it } from 'vitest';
import { elementOrigins } from '../elementOrigins';

const base = {
  elements: { 'db:table:tag': { name: 'tag', bounds: { x: 0 } }, 'db:table:order': { name: 'order' } },
  relationships: { 'db:fk:order:c': { name: 'c', path: [1] } },
};

describe('elementOrigins', () => {
  it('marks an element the user left alone as source, even when it moved', () => {
    const current = structuredClone(base);
    current.elements['db:table:tag'].bounds = { x: 99 };
    expect(elementOrigins(base, current).get('db:table:tag')).toBe('source');
  });

  it('does not count what the editor adds on its own as an edit', () => {
    const current = structuredClone(base) as Record<string, Record<string, Record<string, unknown>>>;
    Object.assign(current.elements['db:table:tag'], { code: '', visibility: 'public', stereotype: 'enumeration' });
    expect(elementOrigins(base, current).get('db:table:tag')).toBe('source');
  });

  it('does not count the editor dropping the stereotype of an enumeration', () => {
    const imported = { elements: { 'db:enum:s': { name: 's', stereotype: 'enumeration' } }, relationships: {} };
    expect(elementOrigins(imported, { elements: { 'db:enum:s': { name: 's' } }, relationships: {} }).get('db:enum:s')).toBe('source');
  });

  it('marks an edited element and a drawn one as manual', () => {
    const current = structuredClone(base) as typeof base & { elements: Record<string, unknown> };
    current.elements['db:table:tag'].name = 'label_set';
    current.elements['abc-123'] = { name: 'Note' };
    const origins = elementOrigins(base, current);
    expect(origins.get('db:table:tag')).toBe('manual');
    expect(origins.get('abc-123')).toBe('manual');
    expect(origins.get('db:table:order')).toBe('source');
    expect(origins.get('db:fk:order:c')).toBe('source');
  });

  it('has no origins for a project that was not imported', () => {
    expect(elementOrigins(undefined, base).size).toBe(0);
  });
});
