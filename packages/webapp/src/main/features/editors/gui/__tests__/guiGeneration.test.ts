import { describe, expect, it } from 'vitest';
import {
  columnsOfClass, generatedPageId, methodsWithoutButton, planGeneration, reconcileColumns,
} from '../guiGeneration';
import type { GeneratedClassParts } from '../guiGeneration';

const parts = (attributes: [string, string][], ends: GeneratedClassParts['ends'] = []): GeneratedClassParts => ({
  attributes: attributes.map(([name, type]) => ({ name, type })),
  methods: [],
  ends,
});

describe('columnsOfClass', () => {
  it('gives one column per attribute then one lookup per end, each with a signature', () => {
    const cols = columnsOfClass(parts([['name', 'str']], [{ value: 'order', label: 'orders', displayField: 'id' }]));
    expect(cols.map((c) => [c.columnType, c.field, c.label])).toEqual([['field', 'name', 'Name'], ['lookup', 'orders', 'Orders']]);
    expect(cols.every((c) => c._generated)).toBe(true);
  });

  it('changes the signature of a column when its type changes, not the others', () => {
    const before = columnsOfClass(parts([['vip', 'bool'], ['name', 'str']]));
    const after = columnsOfClass(parts([['vip', 'str'], ['name', 'str']]));
    expect(after[0]._generated).not.toBe(before[0]._generated);
    expect(after[1]._generated).toBe(before[1]._generated);
  });
});

describe('reconcileColumns', () => {
  const withIds = (attributes: [string, string, string][]): GeneratedClassParts => ({
    attributes: attributes.map(([id, name, type]) => ({ id, name, type })), methods: [], ends: [],
  });

  it('renames a column in place when its attribute was renamed (same attribute id), keeping the others', () => {
    const before = columnsOfClass(withIds([['a1', 'email', 'str'], ['a2', 'name', 'str']]));
    const edited = before.map((c) => (c.field === 'name' ? { ...c, label: 'Full name' } : c));
    const result = reconcileColumns(edited, columnsOfClass(withIds([['a1', 'emailId', 'str'], ['a2', 'name', 'str']])));
    expect(result.updated).toEqual(['emailId']);
    expect(result.added).toEqual([]);
    expect(result.stale).toEqual([]);
    expect(result.columns.map((c) => c.field)).toEqual(['emailId', 'name']);
    expect(result.columns[1]).toEqual(edited[1]);
  });

  it('keeps a column as stale when its attribute was deleted, not renamed', () => {
    const before = columnsOfClass(withIds([['a1', 'email', 'str']]));
    const result = reconcileColumns(before, columnsOfClass(withIds([['a2', 'phone', 'str']])));
    expect(result.stale).toEqual(['email']);
    expect(result.added).toEqual(['phone']);
  });

  const generated = columnsOfClass(parts([['name', 'str'], ['vip', 'bool']]));

  it('changes nothing when the class did not change', () => {
    const result = reconcileColumns(generated, generated);
    expect(result).toMatchObject({ added: [], updated: [], stale: [] });
    expect(result.columns).toEqual(generated);
  });

  it('adds only the new attribute and leaves every existing column as it is', () => {
    const edited = generated.map((c) => (c.field === 'vip' ? { ...c, label: 'VIP customer?' } : c));
    const result = reconcileColumns(edited, columnsOfClass(parts([['name', 'str'], ['vip', 'bool'], ['phone', 'str']])));
    expect(result.added).toEqual(['phone']);
    expect(result.updated).toEqual([]);
    expect(result.columns.slice(0, 2)).toEqual(edited);
  });

  it('replaces only the column whose attribute type changed, even if the user edited it', () => {
    const edited = generated.map((c) => (c.field === 'vip' ? { ...c, label: 'VIP customer?' } : c));
    const result = reconcileColumns(edited, columnsOfClass(parts([['name', 'str'], ['vip', 'str']])));
    expect(result.updated).toEqual(['vip']);
    expect(result.columns[0]).toEqual(edited[0]);
    expect(result.columns[1].label).toBe('Vip');
  });

  it('keeps a column the user added, and one with no marker', () => {
    const mine = { field: 'total', label: 'Total', columnType: 'field' as const, expression: 'a+b' };
    const old = { field: 'name', label: 'Name', columnType: 'field' as const };
    const result = reconcileColumns([old, mine], columnsOfClass(parts([['name', 'int']])));
    expect(result.columns).toEqual([old, mine]);
    expect(result).toMatchObject({ added: [], updated: [], stale: [] });
  });

  it('keeps a generated column whose attribute was removed and reports it', () => {
    const result = reconcileColumns(generated, columnsOfClass(parts([['name', 'str']])));
    expect(result.stale).toEqual(['vip']);
    expect(result.columns).toHaveLength(2);
  });
});

describe('methodsWithoutButton', () => {
  it('returns the methods that have no button', () => {
    expect(methodsWithoutButton([{ id: 'a' }, { id: 'b' }], ['a'])).toEqual([{ id: 'b' }]);
  });
});

describe('planGeneration', () => {
  it('creates a page for a class with none and updates the generated page of the others', () => {
    const existing = [{ pageId: 'h' }, { pageId: 'page-customer', classId: 'customer' }];
    expect(planGeneration(existing, ['customer', 'order'])).toEqual({ create: ['order'], update: ['customer'] });
  });

  it('never matches a page the user built', () => {
    expect(planGeneration([{ pageId: 'mine' }], ['customer'])).toEqual({ create: ['customer'], update: [] });
  });

  it('names the page of a class from its id', () => {
    expect(generatedPageId('db:table:customer')).toBe('page-db:table:customer');
  });
});
