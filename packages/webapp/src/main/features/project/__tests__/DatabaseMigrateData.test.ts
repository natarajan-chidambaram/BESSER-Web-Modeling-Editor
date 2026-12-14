import { describe, expect, it } from 'vitest';
import { DEFAULT_DATABASE_SOURCE, hasMigratableData, migratesData } from '../DatabaseSourceFields';

const dump = { ...DEFAULT_DATABASE_SOURCE, source: 'CREATE TABLE a (id INT);', migrateData: true };

describe('migrating the data of a database import', () => {
  it('needs data: a schema-only dump cannot migrate', () => {
    expect(hasMigratableData(dump)).toBe(false);
    expect(migratesData(dump)).toBe(false);
  });

  it('is possible when the dump holds INSERTs or a data file came with it', () => {
    expect(migratesData({ ...dump, source: `${dump.source} INSERT INTO a VALUES (1);` })).toBe(true);
    expect(migratesData({ ...dump, data: 'INSERT INTO a VALUES (1);' })).toBe(true);
  });

  it('is possible for a live database, and only when switched on', () => {
    const live = { ...DEFAULT_DATABASE_SOURCE, kind: 'live' as const, source: 'mysql+pymysql://u@h/d' };
    expect(migratesData(live)).toBe(false);
    expect(migratesData({ ...live, migrateData: true })).toBe(true);
  });
});
