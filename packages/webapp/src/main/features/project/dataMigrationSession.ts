/**
 * Where the data to migrate comes from, for as long as this tab is open.
 *
 * The project keeps only the choice to migrate (`SourceImportReport.migrateData`). The database URL or the data file
 * is held here, in memory: never saved, never sent anywhere but to the backend when the data is read. After a reload
 * the editor asks for it again.
 */
export interface MigrationSource {
  kind: 'ddl' | 'live';
  dialect: 'mysql' | 'sqlite' | 'postgresql';
  /** The database URL, or the SQL text whose INSERT statements hold the data. */
  source: string;
}

let current: MigrationSource | null = null;

export const setMigrationSource = (source: MigrationSource | null): void => {
  current = source;
};

export const getMigrationSource = (): MigrationSource | null => current;
