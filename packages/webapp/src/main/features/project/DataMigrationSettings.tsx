import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useAppDispatch } from '../../app/store/hooks';
import { setSourceImportThunk } from '../../app/store/workspaceSlice';
import { ApiError } from '../../shared/api/api-client';
import { dbMigrateData } from '../../shared/api/reverse';
import type { SourceImportReport } from '../../shared/types/project';
import { getMigrationSource, setMigrationSource } from './dataMigrationSession';
import { decodeSqlFile } from './DatabaseSourceFields';

interface CopyResult {
  ok: boolean;
  rows: number;
  warnings: string[];
  error?: string | null;
}

/**
 * The project's data migration: whether to migrate, where the data goes (the generated ZIP, or another database),
 * and what it is read from. The database URLs and the data file live only in this tab's memory.
 */
export const DataMigrationSettings: React.FC<{ report: SourceImportReport }> = ({ report }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const fileInput = useRef<HTMLInputElement>(null);
  const [sourceUrl, setSourceUrl] = useState(() => (report.kind === 'live' ? getMigrationSource()?.source ?? '' : ''));
  const [dataLoaded, setDataLoaded] = useState(() => report.kind === 'ddl' && getMigrationSource() !== null);
  const [targetUrl, setTargetUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CopyResult | null>(null);
  const mode = report.migrateMode ?? 'zip';

  const update = (changes: Partial<SourceImportReport>) => {
    void dispatch(setSourceImportThunk({ report: { ...report, ...changes } }));
  };
  const changeSourceUrl = (url: string) => {
    setSourceUrl(url);
    setMigrationSource(url ? { kind: 'live', dialect: 'mysql', source: url } : null);
  };
  const loadData = async (file: File) => {
    const text = decodeSqlFile(await file.arrayBuffer());
    setMigrationSource({ kind: 'ddl', dialect: report.dialect as 'mysql' | 'sqlite' | 'postgresql', source: text });
    setDataLoaded(true);
  };
  const copyNow = async () => {
    setBusy(true);
    setResult(null);
    try {
      const response = await dbMigrateData({ source: sourceUrl, target: targetUrl });
      setResult({
        ok: response.ok,
        rows: response.tables.reduce((sum, table) => sum + table.rowsCopied, 0),
        warnings: response.warnings,
        error: response.error,
      });
    } catch (error) {
      setResult({ ok: false, rows: 0, warnings: [], error: error instanceof ApiError && error.detail ? error.detail : t('project.hub.unknownError') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-3" data-testid="data-migration-settings">
      <label htmlFor="settings-migrate-data" className="flex cursor-pointer items-start gap-3">
        <Checkbox
          id="settings-migrate-data"
          className="mt-0.5"
          checked={Boolean(report.migrateData)}
          onCheckedChange={(checked) => update({ migrateData: checked === true })}
          data-testid="settings-migrate-data"
        />
        <span className="text-sm">
          {t('project.settings.sourceImport.migrateData')}
          <span className="mt-0.5 block text-xs text-muted-foreground">{t('project.settings.sourceImport.migrateDataHint')}</span>
        </span>
      </label>

      {report.migrateData && report.kind === 'live' && (
        <div className="flex flex-col gap-2 pl-7">
          <div role="radiogroup" aria-label={t('project.hub.spreadsheet.dbMigrateMode')} className="grid grid-cols-2 gap-2">
            {(['zip', 'url'] as const).map((choice) => (
              <Button
                key={choice}
                type="button"
                variant={mode === choice ? 'default' : 'outline'}
                size="sm"
                role="radio"
                aria-checked={mode === choice}
                onClick={() => update({ migrateMode: choice })}
                data-testid={`settings-migrate-mode-${choice}`}
              >
                {t(`project.hub.spreadsheet.dbMigrateMode_${choice}`)}
              </Button>
            ))}
          </div>
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={sourceUrl}
            onChange={(event) => changeSourceUrl(event.target.value)}
            placeholder={t('project.migrateData.sourceUrl')}
            data-testid="settings-migrate-source"
          />
          {mode === 'url' && (
            <>
              <Input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={targetUrl}
                onChange={(event) => setTargetUrl(event.target.value)}
                placeholder={t('project.migrateData.targetUrl')}
                data-testid="settings-migrate-target"
              />
              <p className="text-xs text-muted-foreground">{t('project.migrateData.targetHint')}</p>
              <div>
                <Button size="sm" onClick={copyNow} disabled={busy || !sourceUrl || !targetUrl} data-testid="settings-migrate-run">
                  {t('project.migrateData.run')}
                </Button>
              </div>
            </>
          )}
          {mode === 'zip' && <p className="text-xs text-muted-foreground">{t('project.migrateData.zipHint')}</p>}
        </div>
      )}

      {report.migrateData && report.kind === 'ddl' && (
        <div className="flex flex-col gap-2 pl-7">
          <input
            ref={fileInput}
            type="file"
            accept=".sql,.txt,text/plain"
            className="hidden"
            data-testid="settings-migrate-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void loadData(file);
            }}
          />
          <div>
            <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
              {t(dataLoaded ? 'project.migrateData.dataReplace' : 'project.migrateData.dataChoose')}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('project.migrateData.zipHint')}</p>
        </div>
      )}

      {result && (
        <div className="pl-7 text-xs" data-testid="settings-migrate-result">
          <p className={result.ok ? 'text-foreground' : 'text-destructive'}>
            {result.ok ? t('project.migrateData.done', { rows: result.rows }) : result.error}
          </p>
          {result.warnings.length > 0 && (
            <ul className="mt-1 list-disc pl-4 text-muted-foreground">
              {result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
