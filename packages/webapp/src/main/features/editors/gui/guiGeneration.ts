/**
 * What "Generate GUI from classes" adds or changes in a GUI, element by element.
 *
 * A generated page carries the id of its class on its main element. Each column the generator wrote carries a
 * signature of the class element it came from (an attribute's name and type, an association end), and each method
 * button the id of its method. A later run compares them with the class diagram, so only a new class gets a page,
 * and on an existing page only a new element is added or an element whose class side changed is updated. The class
 * diagram wins on an element it changed. Everything else on the page, and every page without the marker (the user's
 * own), is left as it is.
 */

/** Attribute on a generated page's main element: the id of the class the page was built from. */
export const GENERATED_CLASS_ATTR = 'data-generated-class';
/** Attribute on the navigation links container of a generated page, to add a link for a class created later. */
export const GENERATED_NAV_ATTR = 'data-generated-nav';
/** Attribute on the container of a generated page's method buttons. */
export const GENERATED_METHODS_ATTR = 'data-generated-methods';

/** What a class contributes to its page: the part of the class diagram a page is built from. */
export interface GeneratedClassParts {
  attributes: { id?: string; name: string; type?: string }[];
  methods: { id: string; name: string }[];
  /** An association end; `displayField` is the attribute of the target class a lookup column shows. */
  ends: { value: string; label: string; displayField?: string }[];
}

/** A table column, as the table component stores it. `_generated` is set only on a column the generator wrote. */
export interface TableColumn {
  field: string;
  label: string;
  columnType: 'field' | 'lookup';
  lookupEntity?: string;
  lookupField?: string;
  _expanded?: boolean;
  _generated?: string;
  /** The id of the attribute a generated column shows: a renamed attribute updates its column, not adds one. */
  _source?: string;
  [key: string]: unknown;
}

/** A page already in the GUI, as far as generation is concerned: the class it was generated from, if it was. */
export interface ExistingPage {
  pageId: string;
  classId?: string;
}

/** Class ids by what generation does with them: a page is created, or the generated page is brought up to date. */
export interface GenerationPlan {
  create: string[];
  update: string[];
}

/** What a run did to the columns of one table. */
export interface ColumnChanges {
  columns: TableColumn[];
  added: string[];
  updated: string[];
  /** Generated columns whose class element no longer exists: kept, and reported. */
  stale: string[];
}

/** The id of the page generated for a class: stable, so a run finds the page it made before. */
export const generatedPageId = (classId: string): string => `page-${classId}`;

/** A short stable hash (FNV-1a): equal text, equal hash. */
export function shortHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const humanize = (name: string): string => name.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

/** The columns a class gives its table: one per attribute, then one lookup per association end. */
export function columnsOfClass(parts: GeneratedClassParts): TableColumn[] {
  const fields: TableColumn[] = parts.attributes.map((a) => ({
    field: a.name,
    label: humanize(a.name),
    columnType: 'field',
    _expanded: false,
    _generated: shortHash(JSON.stringify(['field', a.name, a.type ?? ''])),
    ...(a.id ? { _source: a.id } : {}),
  }));
  const lookups: TableColumn[] = parts.ends.map((e) => {
    const field = e.label || e.value;
    return {
      field,
      label: humanize(field),
      columnType: 'lookup',
      lookupEntity: e.value,
      lookupField: e.displayField ?? '',
      _expanded: false,
      _generated: shortHash(JSON.stringify(['lookup', field, e.value, e.displayField ?? ''])),
    };
  });
  return [...fields, ...lookups];
}

const columnKey = (c: Pick<TableColumn, 'field' | 'columnType'>): string => `${c.columnType}:${c.field}`;

/**
 * Bring a table's columns up to date with its class. A column the class has and the table lacks is added; a column
 * the generator wrote whose class element changed is replaced in place; a column the user added or the generator
 * wrote for an element that did not change is left as it is (so is a column of an older run, which has no marker).
 */
export function reconcileColumns(existing: TableColumn[], desired: TableColumn[]): ColumnChanges {
  const wanted = new Map(desired.map((c) => [columnKey(c), c]));
  const present = new Set(existing.map(columnKey));
  const changes: ColumnChanges = { columns: [], added: [], updated: [], stale: [] };
  // A generated column whose attribute was renamed: the same attribute id, a new name.
  const renamedTo = new Map<TableColumn, TableColumn>();
  for (const column of existing) {
    if (wanted.has(columnKey(column)) || column._generated === undefined || !column._source) continue;
    const fresh = desired.find((d) => d._source === column._source && !present.has(columnKey(d)));
    if (fresh) {
      renamedTo.set(column, fresh);
      present.add(columnKey(fresh));
    }
  }

  for (const column of existing) {
    const renamed = renamedTo.get(column);
    if (renamed) {
      changes.updated.push(renamed.field);
      changes.columns.push(renamed);
      continue;
    }
    const fresh = wanted.get(columnKey(column));
    if (!fresh) {
      if (column._generated !== undefined) changes.stale.push(column.field);
      changes.columns.push(column);
    } else if (column._generated !== undefined && column._generated !== fresh._generated) {
      changes.updated.push(column.field);
      changes.columns.push(fresh);
    } else {
      changes.columns.push(column);
    }
  }
  for (const column of desired) {
    if (present.has(columnKey(column))) continue;
    changes.added.push(column.field);
    changes.columns.push(column);
  }
  return changes;
}

/** The methods of a class that have no button on its page yet. */
export function methodsWithoutButton<T extends { id: string }>(methods: T[], buttonMethodIds: string[]): T[] {
  const have = new Set(buttonMethodIds);
  return methods.filter((m) => !have.has(m.id));
}

/** A class without a generated page gets one; the generated page of every other class is brought up to date. */
export function planGeneration(existing: ExistingPage[], classIds: string[]): GenerationPlan {
  const withPage = new Set(existing.map((p) => p.classId).filter((id): id is string => Boolean(id)));
  return {
    create: classIds.filter((id) => !withPage.has(id)),
    update: classIds.filter((id) => withPage.has(id)),
  };
}
