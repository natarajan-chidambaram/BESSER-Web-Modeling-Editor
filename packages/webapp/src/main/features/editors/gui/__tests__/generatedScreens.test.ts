import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import grapesjs, { type Component, type Editor } from 'grapesjs';
import i18n from '@/main/shared/i18n';
import { generateScreens, generationMessage, hasGeneratedPages } from '../generatedScreens';
import type { GenerationSummary } from '../generatedScreens';
import { getClassOptions } from '../diagram-helpers';
import { registerButtonComponent } from '../component-registrars/registerButtonComponent';
import { registerTableComponent } from '../component-registrars/registerTableComponent';
import { getTableConfig } from '../configs/tableConfig';
import { ProjectStorageRepository } from '../../../../shared/services/storage/ProjectStorageRepository';
import { createDefaultProject } from '../../../../shared/types/project';

// react-toastify is pulled in transitively via localStorageQuota; stub it.
vi.mock('react-toastify', () => ({ toast: { warning: vi.fn() } }));

const attribute = (name: string, attributeType = 'str') => ({ id: `a-${name}`, name, attributeType, visibility: 'public' });
const method = (name: string) => ({ id: `m-${name}`, name, visibility: 'public', attributeType: 'any', parameters: [] });
const classNode = (id: string, name: string, attributes: object[], methods: object[] = []) => ({
  id, type: 'class', position: { x: 0, y: 0 }, width: 160, height: 100, data: { name, attributes, methods },
});

let editor: Editor;
let project: ReturnType<typeof createDefaultProject>;

/** Save the class diagram the next run reads. */
const saveClasses = (nodes: object[]) => {
  project.diagrams.ClassDiagram[0].model = {
    version: '4.0.0', id: 'cd', title: 'Shop', type: 'ClassDiagram', nodes, edges: [], assessments: {},
  } as any;
  ProjectStorageRepository.saveProject(project);
};

beforeEach(() => {
  localStorage.clear();
  project = createDefaultProject('Online_Shop', '', 'user');
  saveClasses([
    classNode('c-order', 'PurchaseOrder', [attribute('orderDate', 'date')], [method('markAsPaid')]),
    classNode('c-item', 'OrderItem', [attribute('sku')]),
  ]);

  editor = grapesjs.init({ headless: true, storageManager: false });
  // A headless editor has no canvas to refresh.
  vi.spyOn(editor, 'refresh').mockImplementation(() => editor);
  registerButtonComponent(editor);
  registerTableComponent(editor, getTableConfig());
});

afterEach(() => {
  editor.destroy();
  vi.useRealTimers();
});

const run = async (): Promise<GenerationSummary> => {
  vi.useFakeTimers();
  const done = generateScreens(editor, getClassOptions(), 'Online Shop');
  await vi.runAllTimersAsync();
  const summary = await done;
  vi.useRealTimers();
  return summary;
};

/** `root` and everything in it. `Component.find` needs rendered views, which a headless editor has none of. */
const all = (root: Component): Component[] => [root, ...root.components().models.flatMap(all)];
const pageOf = (name: string) => editor.Pages.getAll().find((page) => page.get('name') === name)!;
const tableOf = (name: string) => all(pageOf(name).getMainComponent()).find((c) => c.get('type') === 'table')!;
const columnsOf = (name: string): any[] => tableOf(name).get('columns');
const buttonsOf = (name: string) => all(pageOf(name).getMainComponent()).filter((c) => c.get('type') === 'action-button');
const linksOf = (name: string) => all(pageOf(name).getMainComponent())
  .filter((c) => c.getClasses().includes('screen-link')).map((c) => c.getAttributes().href);

describe('the first run on a GUI', () => {
  it('replaces every page with the default screens', async () => {
    editor.Pages.add({ id: 'mine', name: 'Mine' });

    const summary = await run();

    expect(summary).toMatchObject({ updatedExisting: false, pagesCreated: 2 });
    expect(editor.Pages.getAll().map((p) => p.get('name'))).toEqual(['PurchaseOrder', 'OrderItem']);
    expect(generationMessage(summary)).toBe(i18n.t('editors.gui.guiGeneratedSuccess'));
  });

  it('marks what it wrote, so a later run can tell the generated page from the user\'s', async () => {
    expect(hasGeneratedPages(editor)).toBe(false);
    await run();
    expect(hasGeneratedPages(editor)).toBe(true);
    expect(columnsOf('PurchaseOrder').every((c) => c._generated)).toBe(true);
  });
});

describe('a run on a GUI that has generated pages', () => {
  beforeEach(async () => {
    await run();
  });

  it('changes nothing when the class diagram did not change', async () => {
    const before = JSON.stringify(editor.getProjectData().pages);

    const summary = await run();

    expect(summary).toMatchObject({ updatedExisting: true, pagesCreated: 0, buttonsAdded: 0, columnsAdded: [], columnsUpdated: [] });
    expect(JSON.stringify(editor.getProjectData().pages)).toBe(before);
    expect(generationMessage(summary)).toBe(i18n.t('editors.gui.guiUpToDate'));
  });

  it('adds a column and a method button for a new attribute and method, and keeps the user\'s edits', async () => {
    const edited = columnsOf('PurchaseOrder').map((c) => (c.field === 'orderDate' ? { ...c, label: 'Placed on' } : c));
    tableOf('PurchaseOrder').addAttributes({ columns: edited });
    tableOf('PurchaseOrder').set('columns', edited);
    saveClasses([
      classNode('c-order', 'PurchaseOrder', [attribute('orderDate', 'date'), attribute('total', 'float')],
        [method('markAsPaid'), method('cancel')]),
      classNode('c-item', 'OrderItem', [attribute('sku')]),
    ]);

    const summary = await run();

    expect(summary.columnsAdded).toEqual(['c-order.total']);
    expect(summary.buttonsAdded).toBe(1);
    expect(columnsOf('PurchaseOrder').map((c) => [c.field, c.label])).toEqual([['orderDate', 'Placed on'], ['total', 'Total']]);
    expect(buttonsOf('PurchaseOrder').map((b) => b.get('method'))).toEqual(['m-markAsPaid', 'm-cancel']);
    expect(buttonsOf('PurchaseOrder').every((b) => b.get('instance-source') === tableOf('PurchaseOrder').getId())).toBe(true);
    expect(columnsOf('OrderItem').map((c) => c.field)).toEqual(['sku']);
  });

  it('gives a new class a page, and links to it from the pages that were there', async () => {
    saveClasses([
      classNode('c-order', 'PurchaseOrder', [attribute('orderDate', 'date')], [method('markAsPaid')]),
      classNode('c-item', 'OrderItem', [attribute('sku')]),
      classNode('c-customer', 'Customer', [attribute('email')]),
    ]);

    const summary = await run();

    expect(summary.pagesCreated).toBe(1);
    expect(editor.Pages.getAll().map((p) => p.get('name'))).toEqual(['PurchaseOrder', 'OrderItem', 'Customer']);
    expect(linksOf('PurchaseOrder')).toEqual(['/purchaseorder', '/orderitem', '/customer']);
    expect(linksOf('Customer')).toEqual(['/purchaseorder', '/orderitem', '/customer']);
  });

  it('does not link twice to a class whose page the user deleted, and builds the page again', async () => {
    editor.Pages.remove(pageOf('OrderItem'));

    await run();

    expect(editor.Pages.getAll().map((p) => p.get('name'))).toEqual(['PurchaseOrder', 'OrderItem']);
    expect(linksOf('PurchaseOrder')).toEqual(['/purchaseorder', '/orderitem']);
  });

  it('leaves a page the user built as it is', async () => {
    const mine = editor.Pages.add({ id: 'mine', name: 'Mine' })!;
    mine.getMainComponent().append({ tagName: 'p', components: [{ type: 'textnode', content: 'Hello' }] });
    const before = mine.getMainComponent().toHTML();
    saveClasses([
      classNode('c-order', 'PurchaseOrder', [attribute('orderDate', 'date'), attribute('total', 'float')]),
      classNode('c-item', 'OrderItem', [attribute('sku')]),
    ]);

    await run();

    expect(mine.getMainComponent().toHTML()).toBe(before);
  });

  it('keeps a column whose attribute was deleted and says so', async () => {
    saveClasses([
      classNode('c-order', 'PurchaseOrder', [], [method('markAsPaid')]),
      classNode('c-item', 'OrderItem', [attribute('sku')]),
    ]);

    const summary = await run();

    expect(summary.columnsStale).toEqual(['c-order.orderDate']);
    expect(columnsOf('PurchaseOrder').map((c) => c.field)).toEqual(['orderDate']);
    expect(generationMessage(summary)).toContain('c-order.orderDate');
  });
});
