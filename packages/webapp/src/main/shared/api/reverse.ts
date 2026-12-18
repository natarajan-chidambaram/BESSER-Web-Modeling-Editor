/**
 * Reverse engineering: a database schema to a model (BESSER `routers/reverse_router.py`).
 * A failure rejects with an `ApiError`.
 */
import { apiClient } from './api-client';
import type { components } from './generated/besser-openapi';

type DbImportRequest = components['schemas']['DbImportRequest'];
type DbImportResponse = components['schemas']['DbImportResponse'];
type DbResyncRequest = components['schemas']['DbResyncRequest'];
type DbResyncResponse = components['schemas']['DbResyncResponse'];
type ApplicationViewRequest = components['schemas']['ApplicationViewRequest'];
type ApplicationViewResponse = components['schemas']['ApplicationViewResponse'];
type DbDataMigrationRequest = components['schemas']['DbDataMigrationRequest'];
type DbDataExportRequest = components['schemas']['DbDataExportRequest'];
type DbDataMigrationResponse = components['schemas']['DbDataMigrationResponse'];

/** Reading a schema is quick; a live database may still be slow to answer. */
const DB_IMPORT_TIMEOUT_MS = 120_000;

/**
 * `POST /reverse/db-to-domain-model`: the schema of a `.sql` dump or a live database as a class diagram.
 * Each thing the model cannot hold is a `warnings` entry (`code`, `message`, `object`, `line`, `elementId`, `limit`);
 * `trace` is the trace fragment of the recovery (database item -> recovered element).
 */
export const dbToDomainModel = (body: DbImportRequest) =>
  apiClient.post<DbImportResponse>('/reverse/db-to-domain-model', body, { timeout: DB_IMPORT_TIMEOUT_MS });

/**
 * `POST /reverse/resync`: the source read again and merged, by element id, into the class diagram being edited.
 * `base` is the diagram the last import left, `ours` the one in the editor; `recovery` is the source as just read
 * (the next `base`), `changes` what the source changed, `conflicts` what both sides changed (the user's is kept).
 */
export const dbResync = (body: DbResyncRequest) =>
  apiClient.post<DbResyncResponse>('/reverse/resync', body, { timeout: DB_IMPORT_TIMEOUT_MS });

/**
 * `POST /reverse/application-view`: View B (the application) after generation, rebuilt from the class diagram and the
 * ids of the generators that ran. `comparison` lists the outputs View A planned that did not run, and the reverse.
 */
export const applicationView = (body: ApplicationViewRequest) =>
  apiClient.post<ApplicationViewResponse>('/reverse/application-view', body, { timeout: DB_IMPORT_TIMEOUT_MS });

/** `GET /reverse/capabilities`: whether this server may open a database by URL (off on the public editor). */
export const dbCapabilities = () => apiClient.get<{ liveDatabase: boolean }>('/reverse/capabilities');

/** Copying rows can take long on a big database. */
const DATA_MIGRATION_TIMEOUT_MS = 30 * 60_000;

/**
 * `POST /reverse/migrate-data`: the rows of a live source database copied once into a target database whose
 * schema was generated from the model. One transaction (a failure writes nothing); what cannot be carried over
 * exactly is a `warnings` entry; a target table that already holds rows is skipped.
 */
export const dbMigrateData = (body: DbDataMigrationRequest) =>
  apiClient.post<DbDataMigrationResponse>('/reverse/migrate-data', body, { timeout: DATA_MIGRATION_TIMEOUT_MS });

/** Reading and writing a whole database can take a while. */
const DATA_EXPORT_TIMEOUT_MS = 600_000;

/**
 * `POST /reverse/export-data`: the imported data as a ZIP (`data/seed.db` or `data/seed.sql`, and a README) written for
 * the schema generated from the class diagram. `X-Data-Warnings` counts the values that did not carry over.
 */
export const dbExportData = (body: DbDataExportRequest) =>
  apiClient.downloadBlob('/reverse/export-data', body, { timeout: DATA_EXPORT_TIMEOUT_MS });
