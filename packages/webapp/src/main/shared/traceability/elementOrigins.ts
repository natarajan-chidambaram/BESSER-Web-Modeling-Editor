/**
 * Who last made each element of an imported class diagram: the source (as the import left it) or the user.
 * The editor's diagram is compared with the copy the import kept; layout (positions, sizes, routes) and the
 * defaults the editor adds are not changes. The ids are the ones the import derives from the source (`db:table:order`), so they match one to one.
 */

export type ElementOrigin = 'source' | 'manual';

/** Keys that only place things on the canvas (the backend's merge ignores the same ones). */
const LAYOUT_KEYS = new Set([
  'bounds', 'position', 'measured', 'width', 'height', 'path', 'direction',
  'exportedAt', 'lastUpdate', 'updatedAt', 'lastModified',
]);

/**
 * Whether `current` still says what the import said. Only what the import recorded counts: the editor fills in
 * defaults of its own on every element it opens (`code: ""`, `visibility: "public"`, `stereotype: "enumeration"`)
 * and these are not edits. A value the import left empty (null) claims nothing either.
 */
/** The editor drops this stereotype from an enumeration when it opens it: its type already says so. */
const ENUMERATION_STEREOTYPE = 'enumeration';

const holds = (imported: unknown, current: unknown): boolean => {
  if (imported === null || imported === undefined) return true;
  if (Array.isArray(imported)) {
    return Array.isArray(current) && imported.length === current.length && imported.every((item, at) => holds(item, current[at]));
  }
  if (typeof imported === 'object') {
    const now = (current ?? {}) as Record<string, unknown>;
    return Object.entries(imported as Record<string, unknown>)
      .filter(([key, value]) => !LAYOUT_KEYS.has(key) && !(key === 'stereotype' && value === ENUMERATION_STEREOTYPE))
      .every(([key, value]) => holds(value, now[key]));
  }
  return imported === current;
};

/** The origin of a lineage row that is a model element, if the project records one. */
export const elementOriginOf = (
  row: { subject: { kind: string; artifact?: { type?: string; elementId?: string } } },
  origins?: Map<string, ElementOrigin>,
): ElementOrigin | undefined => {
  const artifact = row.subject.kind === 'artifact' ? row.subject.artifact : undefined;
  return artifact?.type === 'ModelArtifact' && artifact.elementId ? origins?.get(artifact.elementId) : undefined;
};

const SECTIONS = ['elements', 'relationships'] as const;

/** `source` for an element left as the import made it, `manual` for one the user added or edited. */
export const elementOrigins = (
  base: Record<string, unknown> | undefined,
  current: Record<string, unknown> | undefined,
): Map<string, ElementOrigin> => {
  const origins = new Map<string, ElementOrigin>();
  if (!base || !current) return origins;
  for (const section of SECTIONS) {
    const before = (base[section] ?? {}) as Record<string, unknown>;
    const now = (current[section] ?? {}) as Record<string, unknown>;
    for (const [id, element] of Object.entries(now)) {
      const same = id in before && holds(before[id], element);
      origins.set(id, same ? 'source' : 'manual');
    }
  }
  return origins;
};
