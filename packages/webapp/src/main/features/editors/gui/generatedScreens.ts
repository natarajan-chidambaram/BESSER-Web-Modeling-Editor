import type { Editor } from 'grapesjs';
import i18n from '@/main/shared/i18n';
import { getMethodsByClassId, generatedClassParts } from './diagram-helpers';
import {
  buildDefaultScreens, createScreens, initializeMethodButtons, methodButton, navLink, pageSlug,
} from './defaultScreens';
import type { ClassOption } from './defaultScreens';
import {
  columnsOfClass,
  GENERATED_CLASS_ATTR,
  GENERATED_METHODS_ATTR,
  GENERATED_NAV_ATTR,
  methodsWithoutButton,
  planGeneration,
  reconcileColumns,
} from './guiGeneration';
import type { ExistingPage, TableColumn } from './guiGeneration';

/**
 * "Generate GUI from classes". A GUI without generated pages gets the default screens of every class, replacing its
 * pages. Once it has generated pages, a run keeps them and touches only what the class diagram changed: a class
 * without a page gets one, and on the generated page of the others a column or a method button is added for a new
 * attribute, association end or method, and a column is replaced when its class element changed. Pages the user built,
 * and everything else on a generated page, stay as they are.
 */

/** What a run did, for the message the user gets. */
export interface GenerationSummary {
  /** The run changed generated pages that were already there, instead of replacing every page. */
  updatedExisting: boolean;
  pagesCreated: number;
  columnsAdded: string[];
  columnsUpdated: string[];
  /** Generated columns whose attribute is no longer in the class: kept, not deleted. */
  columnsStale: string[];
  buttonsAdded: number;
}

/** Pause for GrapesJS to settle before the GUI is saved, as the default screens do. */
const SETTLE_MS = 120;

/** What generation needs to know of a page in the editor: the class it was generated from, if it was. */
function describeExistingPage(page: any): ExistingPage {
  const marked = findComponents(page.getMainComponent?.(), (c) => attributeOf(c, GENERATED_CLASS_ATTR) !== undefined)[0];
  return {
    pageId: page.getId?.() ?? page.id,
    classId: attributeOf(marked, GENERATED_CLASS_ATTR),
  };
}

/** Whether the GUI has pages a run generated: the next run then updates them instead of replacing every page. */
export const hasGeneratedPages = (editor: Editor): boolean =>
  editor.Pages.getAll().some((page: any) => describeExistingPage(page).classId !== undefined);

const attributeOf = (component: any, name: string): any => component?.getAttributes?.()?.[name];

/**
 * The components under `root` (itself included) that match. It walks the component tree: GrapesJS' own `find` reads
 * the DOM, which exists only for the page on screen, so it finds nothing on the other pages.
 */
function findComponents(root: any, matches: (component: any) => boolean): any[] {
  const found: any[] = [];
  const walk = (component: any) => {
    if (matches(component)) found.push(component);
    component.components?.().forEach(walk);
  };
  if (root) walk(root);
  return found;
}

/** The columns of a table component, as an array whichever way they were stored. */
function readTableColumns(table: any): TableColumn[] {
  const value = table.getAttributes?.()['columns'] ?? table.get('columns');
  if (Array.isArray(value)) return JSON.parse(JSON.stringify(value));
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      return JSON.parse(value);
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Bring a generated page up to date with its class: a column is added for an attribute or association end the table
 * lacks, a column the generator wrote is replaced when its class element changed, and a button is added for a method
 * that has none. Nothing else on the page is touched, so the user's edits to other columns and components stay.
 */
async function updateGeneratedPage(page: any, classId: string): Promise<{
  added: string[]; updated: string[]; stale: string[]; buttons: number;
}> {
  const wrapper = page.getMainComponent();
  const changes = { added: [] as string[], updated: [] as string[], stale: [] as string[], buttons: 0 };

  const table = findComponents(wrapper, (c) => c.get('type') === 'table')[0];
  if (!table) {
    console.warn(`[Auto-Generate] No table on the page generated for class ${classId}; its columns were not updated`);
    return changes;
  }
  const result = reconcileColumns(readTableColumns(table), columnsOfClass(generatedClassParts(classId)));
  changes.stale = result.stale;
  if (result.added.length > 0 || result.updated.length > 0) {
    table.addAttributes({ columns: result.columns });
    table.set('columns', result.columns);
    changes.added = result.added;
    changes.updated = result.updated;
  }

  const buttons = findComponents(wrapper, (c) => c.get('type') === 'action-button');
  const buttonMethods = buttons.map((b) => b.get('method') ?? attributeOf(b, 'data-method')).filter(Boolean);
  const missing = methodsWithoutButton(getMethodsByClassId(classId), buttonMethods);
  if (missing.length === 0) return changes;

  let container = findComponents(wrapper, (c) => attributeOf(c, GENERATED_METHODS_ATTR) !== undefined)[0];
  if (!container) {
    const main = findComponents(wrapper, (c) => attributeOf(c, GENERATED_CLASS_ATTR) !== undefined)[0];
    container = main?.append({
      tagName: 'div', classes: ['screen-actions'], attributes: { [GENERATED_METHODS_ATTR]: 'true' },
    })?.[0];
  }
  if (container) {
    const tableId = attributeOf(table, 'id') ?? table.getId();
    const added = missing.flatMap((method) => container.append(methodButton(method, classId, tableId)) as any[]);
    changes.buttons = added.length;
    await initializeMethodButtons(added);
  }
  return changes;
}

/** Add a link per class to the navigation of a generated page that was kept, unless it already links to it. */
function appendNavLinks(page: any, classOptions: ClassOption[]): void {
  const nav = findComponents(page.getMainComponent?.(), (c) => attributeOf(c, GENERATED_NAV_ATTR) !== undefined)[0];
  if (!nav) return;
  const linked = new Set(findComponents(nav, (c) => c.get('tagName') === 'a').map((a) => attributeOf(a, 'href')));
  for (const classOption of classOptions) {
    if (!linked.has(`/${pageSlug(classOption.label)}`)) nav.append(navLink(classOption, false));
  }
}

/** Generate the GUI's screens from `classes` (see the module comment). Resolves to what the run did, once saved. */
export async function generateScreens(editor: Editor, classes: ClassOption[], appName: string): Promise<GenerationSummary> {
  const summary: GenerationSummary = {
    updatedExisting: false, pagesCreated: 0, columnsAdded: [], columnsUpdated: [], columnsStale: [], buttonsAdded: 0,
  };
  if (!hasGeneratedPages(editor)) {
    summary.pagesCreated = await buildDefaultScreens(editor, classes, appName);
    return summary;
  }
  summary.updatedExisting = true;

  const pages = editor.Pages;
  const existingPages: any[] = [...pages.getAll()];
  const originalPage = pages.getSelected?.();
  const plan = planGeneration(existingPages.map(describeExistingPage), classes.map((c) => c.value));

  const newIndexes = classes.flatMap((c, index) => (plan.create.includes(c.value) ? [index] : []));
  const created = newIndexes.length > 0 ? await createScreens(editor, classes, newIndexes, appName) : [];
  summary.pagesCreated = created.length;
  const newClasses = newIndexes.map((index) => classes[index]);
  // The pages that were there link to the classes that got a page now; the pages built now link to every class.
  for (const page of existingPages) appendNavLinks(page, newClasses);

  for (const classId of plan.update) {
    const page = existingPages.find((p) => describeExistingPage(p).classId === classId);
    if (!page) continue;
    pages.select(page);
    const changes = await updateGeneratedPage(page, classId);
    summary.columnsAdded.push(...changes.added.map((field) => `${classId}.${field}`));
    summary.columnsUpdated.push(...changes.updated.map((field) => `${classId}.${field}`));
    summary.columnsStale.push(...changes.stale.map((field) => `${classId}.${field}`));
    summary.buttonsAdded += changes.buttons;
  }
  if (summary.columnsStale.length > 0) {
    console.warn('[Auto-Generate] Columns kept although their attribute is no longer in the class:', summary.columnsStale);
  }

  const changed = summary.pagesCreated + summary.columnsAdded.length + summary.columnsUpdated.length + summary.buttonsAdded > 0;
  if (!changed) {
    if (originalPage) pages.select(originalPage);
    return summary;
  }
  // Back on the first page built, or on the page the user was on.
  const back = created[0] ?? originalPage;
  if (back) pages.select(back);
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  await editor.store();
  // Pages were built or changed: the undo history behind them mixes the old and new documents.
  editor.UndoManager?.clear?.();
  return summary;
}

/** The message for what a run did: the default screens, or nothing, or what it added and the columns it kept. */
export function generationMessage(summary: GenerationSummary): string {
  if (!summary.updatedExisting) return i18n.t('editors.gui.guiGeneratedSuccess');
  const columns = summary.columnsAdded.length + summary.columnsUpdated.length;
  const stale = summary.columnsStale.length > 0
    ? ` ${i18n.t('editors.gui.guiColumnsKept', { columns: summary.columnsStale.join(', ') })}`
    : '';
  if (summary.pagesCreated + columns + summary.buttonsAdded === 0) return `${i18n.t('editors.gui.guiUpToDate')}${stale}`;
  return `${i18n.t('editors.gui.guiGeneratedSummary', { pages: summary.pagesCreated, columns, buttons: summary.buttonsAdded })}${stale}`;
}
