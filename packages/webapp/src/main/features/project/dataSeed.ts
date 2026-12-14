import JSZip from 'jszip';
import type { TFunction } from 'i18next';
import { toast } from 'react-toastify';
import { dbExportData } from '../../shared/api/reverse';
import { ApiError } from '../../shared/api/api-client';
import type { BesserProject } from '../../shared/types/project';
import { getMigrationSource } from './dataMigrationSession';

type SeedDialect = 'sqlite' | 'mysql' | 'postgresql';

/** The database a generator's output runs on: its own setting where it has one, else SQLite (the generators' default). */
export function seedDialectOf(config?: unknown): SeedDialect {
  const chosen = (config as { dbms?: string; sql_dialect?: string; dialect?: string } | undefined);
  const name = chosen?.dbms ?? chosen?.sql_dialect ?? chosen?.dialect;
  if (name === 'mysql' || name === 'postgresql') return name;
  return 'sqlite';
}

/**
 * Put the imported data into a generated ZIP, under `data/`, when the project asked to migrate it into the ZIP.
 * Without the source in memory (the tab was reloaded) or when the data cannot be read, the ZIP is delivered as it is
 * and the user is told why: a generation that succeeded is never lost to the data.
 */
export async function addDataSeed(
  project: BesserProject | null,
  blob: Blob,
  fileName: string,
  dialect: SeedDialect,
  t: TFunction,
): Promise<Blob> {
  const report = project?.sourceImport;
  if (!project || !report?.migrateData || (report.migrateMode ?? 'zip') !== 'zip' || !fileName.endsWith('.zip')) return blob;
  const source = getMigrationSource();
  const diagram = project.diagrams.ClassDiagram?.[project.currentDiagramIndices.ClassDiagram ?? 0];
  if (!source || !diagram) {
    toast.warn(t('project.migrateData.sourceMissing'));
    return blob;
  }
  try {
    const { blob: seed, headers } = await dbExportData({
      kind: source.kind,
      source: source.source,
      dialect: source.dialect,
      diagram: diagram.model as Record<string, unknown>,
      title: project.name,
      targetDialect: dialect,
    });
    const target = await JSZip.loadAsync(blob);
    const seeded = await JSZip.loadAsync(seed);
    await Promise.all(Object.values(seeded.files).filter((file) => !file.dir).map(async (file) => {
      target.file(file.name, await file.async('uint8array'));
    }));
    const lost = Number(headers.get('X-Data-Warnings') ?? 0);
    if (lost > 0) toast.warn(t('project.migrateData.seedWarnings', { count: lost }));
    return await target.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  } catch (error) {
    toast.warn(t('project.migrateData.seedFailed', { error: error instanceof ApiError && error.detail ? error.detail : t('project.hub.unknownError') }));
    return blob;
  }
}
