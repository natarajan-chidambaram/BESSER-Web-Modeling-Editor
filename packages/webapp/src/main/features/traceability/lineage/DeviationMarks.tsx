import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import type { SourceImportDeviation } from '../../../shared/types/project';

/** The yellow, filled triangle of a deviation. The out-of-date mark is an outlined, amber one. */
export const DeviationMark: React.FC<{ count: number; title?: string }> = ({ count, title }) => {
  const { t } = useTranslation();
  const label = t('traceability.lineage.deviationMark', { count });
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5" title={title ?? label}>
      <AlertTriangle className="size-3.5 fill-yellow-300 text-yellow-600" role="img" aria-label={label} />
      {count > 1 && <span className="text-[10px] tabular-nums text-yellow-700 dark:text-yellow-500">{count}</span>}
    </span>
  );
};

/** The text of a deviation: its code, where it was found and why. */
export const deviationText = (deviation: SourceImportDeviation) =>
  `${deviation.object ? `${deviation.object}: ` : ''}${deviation.message}`;

/**
 * The source lines that have no element in the model, listed under their file with no connector: they cannot be
 * drawn, because the model cannot hold them.
 */
export const UnmappedDeviations: React.FC<{ deviations: SourceImportDeviation[] }> = ({ deviations }) => {
  const { t } = useTranslation();
  const ordered = [...deviations].sort((a, b) => (a.line ?? Number.MAX_SAFE_INTEGER) - (b.line ?? Number.MAX_SAFE_INTEGER));
  return (
    <div className="border-t border-border bg-yellow-50/60 py-1 dark:bg-yellow-950/20" data-testid="unmapped-deviations">
      <p className="px-2 pb-0.5 text-[10px] font-medium uppercase text-muted-foreground">{t('traceability.lineage.unmappedHeading')}</p>
      <ul>
        {ordered.map((deviation, i) => (
          <li key={`${deviation.code}-${deviation.object}-${i}`} className="flex items-start gap-1 px-2 py-0.5" title={deviationText(deviation)}>
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 fill-yellow-300 text-yellow-600" aria-hidden />
            <span className="min-w-0 text-xs">
              <span className="block truncate">
                {deviation.line === null ? t('traceability.lineage.noLine') : t('traceability.lineage.lines', { start: deviation.line, end: deviation.line })}
                {deviation.object && ` · ${deviation.object}`}
              </span>
              <span className="block text-[10px] text-muted-foreground">{deviation.message}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
