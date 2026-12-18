import { describe, expect, it } from 'vitest';
import { mergeComponentDiagram, refreshPipelineDiagram } from '../mergeComponentDiagram';

const node = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, type: 'component', data: { name }, ...extra });
const diagram = (nodes: unknown[], edges: unknown[] = []) => ({ version: '4.0.0', type: 'ComponentDiagram', nodes, edges });

describe('mergeComponentDiagram', () => {
  it('takes the whole import into an empty diagram', () => {
    const incoming = diagram([node('db:component:a', 'a (2 tables)')], [{ id: 'db:e', source: 'db:component:a', target: 'db:component:a' }]);
    expect(mergeComponentDiagram(diagram([], []), incoming)).toMatchObject({ nodes: incoming.nodes, edges: incoming.edges });
  });

  it('keeps a moved or renamed imported element and the user’s own elements', () => {
    const existing = diagram([
      node('db:component:a', 'Billing', { position: { x: 5, y: 6 } }),
      node('mine', 'Payments'),
    ]);
    const merged = mergeComponentDiagram(existing, diagram([node('db:component:a', 'a (3 tables)', { position: { x: 0, y: 0 } })]));
    const byId = Object.fromEntries((merged.nodes as { id: string }[]).map((n) => [n.id, n])) as Record<string, any>;
    expect(byId['db:component:a'].data.name).toBe('Billing');
    expect(byId['db:component:a'].position).toEqual({ x: 5, y: 6 });
    expect(byId.mine.data.name).toBe('Payments');
  });

  it('updates the count of a name still in its generated form', () => {
    const merged = mergeComponentDiagram(diagram([node('db:component:a', 'a (2 tables)')]), diagram([node('db:component:a', 'a (3 tables)')]));
    expect((merged.nodes as any[])[0].data.name).toBe('a (3 tables)');
  });

  it('updates the entity count of a layer, and keeps a layer the user renamed', () => {
    const existing = diagram([node('db:component:api', 'REST routes (2 entities)'), node('db:component:data', 'Repositories')]);
    const merged = mergeComponentDiagram(existing, diagram([node('db:component:api', 'REST routes (3 entities)'), node('db:component:data', 'Data layer (3 entities)')]));
    const names = (merged.nodes as any[]).map((n) => n.data.name);
    expect(names).toEqual(['REST routes (3 entities)', 'Repositories']);
  });

  it('adds a new group, and drops a group the source no longer has with its edges', () => {
    const existing = diagram(
      [node('db:component:a', 'a (1 table)'), node('db:component:old', 'old (1 table)'), node('mine', 'Mine')],
      [{ id: 'db:dep:a-old', source: 'db:component:a', target: 'db:component:old' }, { id: 'user-edge', source: 'mine', target: 'db:component:a' }],
    );
    const merged = mergeComponentDiagram(existing, diagram([node('db:component:a', 'a (1 table)'), node('db:component:new', 'new (1 table)')]));
    expect((merged.nodes as any[]).map((n) => n.id).sort()).toEqual(['db:component:a', 'db:component:new', 'mine']);
    expect((merged.edges as any[]).map((e) => e.id)).toEqual(['user-edge']);
  });
});

describe('refreshPipelineDiagram', () => {
  const box = (status: string, extra: Record<string, unknown> = {}) => ({ id: 'component:pipeline:importer', type: 'component', data: { name: 'Importer', stereotype: status }, ...extra });

  it('takes the statuses of the new read and keeps the layout the user gave', () => {
    const merged = refreshPipelineDiagram(
      diagram([box('compatible', { position: { x: 40, y: 50 }, width: 300 })]),
      diagram([box('requires update', { position: { x: 0, y: 0 }, width: 220 })]),
    );
    expect((merged.nodes as any[])[0]).toMatchObject({ position: { x: 40, y: 50 }, width: 300, data: { stereotype: 'requires update' } });
  });

  it('drops a box the new read no longer has and adds a new one as it comes', () => {
    const merged = refreshPipelineDiagram(diagram([box('compatible'), { id: 'old', data: { name: 'Old' } }]), diagram([box('compatible'), { id: 'new', data: { name: 'New' } }]));
    expect((merged.nodes as any[]).map((n) => n.id)).toEqual(['component:pipeline:importer', 'new']);
  });
});
