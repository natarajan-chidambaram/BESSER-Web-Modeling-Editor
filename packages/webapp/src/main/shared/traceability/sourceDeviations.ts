import type { SourceImportDeviation } from '../types/project';
import { isCodeArtifact } from '../types/traceability';
import type { TraceArtifact } from '../types/traceability';
import type { TraceIndex } from './traceQueries';

/** Whether a model was recovered from this artifact: a file or schema a `ModelExtraction` read, not a generated one. */
export function isRecoverySource(index: TraceIndex, artifact: TraceArtifact): boolean {
  if (!isCodeArtifact(artifact) || artifact.parentId) return false;
  return index.trace.operations.some((operation) => operation.type === 'ModelExtraction' && operation.reads.includes(artifact.id));
}

/** Where the deviations of an import sit on its source, for the lineage view. */
export interface SourceDeviationMarks {
  /** The deviations on each fragment: the narrowest one holding their line, when it is linked to a model element. */
  byFragment: Map<string, SourceImportDeviation[]>;
  /** How many deviations an artifact holds itself or in the fragments below it (what a collapsed row hides). */
  below: Map<string, number>;
  /** The deviations no linked fragment holds (an index, a check, a view, a statement not read), by source file id. */
  unmapped: Map<string, SourceImportDeviation[]>;
}

const NO_MARKS: SourceDeviationMarks = { byFragment: new Map(), below: new Map(), unmapped: new Map() };

/**
 * Put each deviation of a source import on the line of the source it was found on.
 * A deviation on the line of a fragment that is linked to a model element marks that fragment; any other one has no model element to link
 * to (that is what a deviation is) and is listed apart under its file. Only the first recovery source is marked: the
 * report is the project's first import.
 */
export function sourceDeviationMarks(index: TraceIndex, deviations: readonly SourceImportDeviation[] | undefined): SourceDeviationMarks {
  if (!deviations || deviations.length === 0) return NO_MARKS;
  const root = [...index.artifacts.values()].find((artifact) => isRecoverySource(index, artifact));
  if (!root) return NO_MARKS;
  const fragments: TraceArtifact[] = [];
  const isLinked = (id: string) => (index.linksBySource.get(id)?.length ?? 0) + (index.linksByTarget.get(id)?.length ?? 0) > 0;
  const walk = (id: string) => {
    for (const child of index.children.get(id) ?? []) {
      if (isCodeArtifact(child) && child.startLine !== undefined) fragments.push(child);
      walk(child.id);
    }
  };
  walk(root.id);

  const marks: SourceDeviationMarks = { byFragment: new Map(), below: new Map(), unmapped: new Map() };
  const count = (id: string | undefined) => {
    // The step cap guards against a parent cycle in a hand-edited trace.
    for (let current = id, steps = 0; current && steps <= index.artifacts.size; steps += 1) {
      marks.below.set(current, (marks.below.get(current) ?? 0) + 1);
      current = index.artifacts.get(current)?.parentId;
    }
  };
  for (const deviation of deviations) {
    const line = deviation.line;
    const holders = line === null ? [] : fragments.filter((f) => isCodeArtifact(f) && f.startLine! <= line && line <= (f.endLine ?? f.startLine!));
    const narrowest = holders.reduce<TraceArtifact | undefined>((best, f) => {
      const span = (a: TraceArtifact) => (isCodeArtifact(a) ? (a.endLine ?? a.startLine!) - a.startLine! : 0);
      return !best || span(f) < span(best) ? f : best;
    }, undefined);
    // The narrowest fragment is the line's own item: an index inside a table's lines is not the table's link.
    if (narrowest && isLinked(narrowest.id)) {
      marks.byFragment.set(narrowest.id, [...(marks.byFragment.get(narrowest.id) ?? []), deviation]);
      count(narrowest.id);
    } else {
      marks.unmapped.set(root.id, [...(marks.unmapped.get(root.id) ?? []), deviation]);
      count(root.id);
    }
  }
  return marks;
}
