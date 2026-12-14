import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setMigrationSource } from '../dataMigrationSession';
import { addDataSeed, seedDialectOf } from '../dataSeed';

const exportData = vi.fn();
vi.mock('../../../shared/api/reverse', () => ({ dbExportData: (body: unknown) => exportData(body) }));
vi.mock('react-toastify', () => ({ toast: { warn: vi.fn() } }));

const t = ((key: string) => key) as never;
const project = (migrateMode?: 'zip' | 'url') => ({
  name: 'Shop',
  sourceImport: { migrateData: true, migrateMode },
  diagrams: { ClassDiagram: [{ model: { nodes: [] } }] },
  currentDiagramIndices: { ClassDiagram: 0 },
}) as never;

const zipOf = async (files: Record<string, string>) => {
  const zip = new JSZip();
  Object.entries(files).forEach(([name, content]) => zip.file(name, content));
  return zip.generateAsync({ type: 'blob' });
};

describe('adding the imported data to a generated ZIP', () => {
  beforeEach(() => {
    exportData.mockReset();
    setMigrationSource({ kind: 'ddl', dialect: 'mysql', source: "INSERT INTO a VALUES (1);" });
  });

  it('puts the seed under data/ and keeps the generated files', async () => {
    exportData.mockResolvedValue({ blob: await zipOf({ 'data/seed.sql': 'INSERT ...' }), headers: new Headers() });
    const out = await JSZip.loadAsync(await addDataSeed(project(), await zipOf({ 'app.py': 'x' }), 'app.zip', 'mysql', t));
    expect(Object.values(out.files).filter((f) => !f.dir).map((f) => f.name).sort()).toEqual(['app.py', 'data/seed.sql']);
    expect(exportData).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ddl', targetDialect: 'mysql' }));
  });

  it('leaves the ZIP alone when the data goes into another database, or the source is gone', async () => {
    const zip = await zipOf({ 'app.py': 'x' });
    expect(await addDataSeed(project('url'), zip, 'app.zip', 'sqlite', t)).toBe(zip);
    setMigrationSource(null);
    expect(await addDataSeed(project(), zip, 'app.zip', 'sqlite', t)).toBe(zip);
    expect(exportData).not.toHaveBeenCalled();
  });

  it('delivers the ZIP as it is when the data cannot be read', async () => {
    exportData.mockRejectedValue(new Error('down'));
    const zip = await zipOf({ 'app.py': 'x' });
    expect(await addDataSeed(project(), zip, 'app.zip', 'sqlite', t)).toBe(zip);
  });

  it('runs on the database the generator was configured for', () => {
    expect(seedDialectOf({ dbms: 'postgresql' })).toBe('postgresql');
    expect(seedDialectOf(undefined)).toBe('sqlite');
  });
});
