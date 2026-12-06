import { describe, expect, it } from 'vitest';
import { indexTrace } from '../traceQueries';
import { isRecoverySource, sourceDeviationMarks } from '../sourceDeviations';
import type { SourceImportDeviation } from '../../types/project';
import type { TraceFile } from '../../types/traceability';

const T = '2026-01-01T00:00:00.000Z';
const code = (id: string, name: string, extra: object) => ({
  id, type: 'CodeArtifact', name, path: 'shop.sql', contentHash: 'a'.repeat(64), content: name, timestamp: T, ...extra,
});
const trace = {
  schemaVersion: 6,
  projectId: 'p',
  actors: [{ id: 'a1', type: 'Person', name: 'user', timestamp: T }],
  tools: [{ id: 't1', type: 'ModelGenerator', name: 'db_to_buml', version: '1', timestamp: T }],
  artifacts: [
    code('file', 'shop.sql', {}),
    code('table', 'customer', { parentId: 'file', startLine: 4, endLine: 10 }),
    code('column', 'email', { parentId: 'table', startLine: 6, endLine: 6 }),
    code('index', 'idx', { parentId: 'table', startLine: 9, endLine: 9 }),
    { id: 'm1', type: 'ModelArtifact', name: 'customer', elementId: 'db:table:customer', elementType: 'Class', timestamp: T },
    { id: 'm2', type: 'ModelArtifact', name: 'email', elementId: 'db:column:customer:email', elementType: 'Property', timestamp: T },
  ],
  operations: [{
    id: 'op', type: 'ModelExtraction', status: 'SUCCEEDED', startedAt: T, endedAt: T, performedBy: ['a1'],
    toolCalls: [{ id: 'c', toolId: 't1', sequenceNumber: 0, status: 'SUCCEEDED', startedAt: T, logs: [] }],
    reads: ['file', 'table', 'column', 'index'], writes: ['m1', 'm2'],
  }],
  traceLinks: ['table:m1', 'column:m2'].map((pair, i) => {
    const [sourceId, targetId] = pair.split(':');
    return { id: `l${i}`, sourceId, targetId, operationId: 'op', timestamp: T, evidence: [{ id: `e${i}`, type: 'RuleEvidence', rule: 'r', timestamp: T }] };
  }),
} as unknown as TraceFile;

const deviation = (object: string, line: number | null): SourceImportDeviation => ({ code: 'x', message: 'm', object, line, limit: 'model' });

describe('sourceDeviationMarks', () => {
  const index = indexTrace(trace);

  it('knows which artifact a model was recovered from', () => {
    expect(isRecoverySource(index, index.artifacts.get('file')!)).toBe(true);
    expect(isRecoverySource(index, index.artifacts.get('table')!)).toBe(false);
  });

  it('marks the narrowest linked fragment holding the line, and counts it in the rows above', () => {
    const marks = sourceDeviationMarks(index, [deviation('customer.email', 6), deviation('customer', 5)]);
    expect(marks.byFragment.get('column')).toHaveLength(1);
    expect(marks.byFragment.get('table')).toHaveLength(1);
    expect(marks.below.get('table')).toBe(2);
    expect(marks.below.get('file')).toBe(2);
    expect(marks.unmapped.size).toBe(0);
  });

  it('lists a line with no linked fragment, or no line, apart under its file', () => {
    // Line 9 is an index: read, but linked to no element. Line 30 is outside every fragment.
    const marks = sourceDeviationMarks(index, [deviation('customer.idx', 9), deviation('v', 30), deviation('live', null)]);
    expect(marks.unmapped.get('file')).toHaveLength(3);
    expect(marks.byFragment.size).toBe(0);
    expect(marks.below.get('file')).toBe(3);
  });

  it('marks nothing without deviations', () => {
    expect(sourceDeviationMarks(index, []).below.size).toBe(0);
  });
});
