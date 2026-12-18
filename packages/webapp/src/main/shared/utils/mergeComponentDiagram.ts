/**
 * Merge the component diagram of an imported database (`componentDiagram` of the import and re-sync responses)
 * into the project's component diagram.
 *
 * Elements the import draws have ids starting with `db:`; the user's own do not. By id: an element already
 * there is kept as the user left it (position, edits), except a name still in the generated form
 * `<group> (N tables)` or `<layer> (N entities)`, which follows the new count; a new one is added; a `db:` element the source no longer
 * gives goes, with the edges that touched it. Elements without a `db:` id are never touched.
 */
type Json = Record<string, unknown>;

const IMPORTED_ID = /^db:/;
/** The name the import gives a group or a layer: `orders (7 tables)`, `REST routes (6 entities)`. */
const GENERATED_NAME = /^.+ \(\d+ (tables?|entity|entities)\)$/;

interface DiagramPart {
  id: string;
  source?: string;
  target?: string;
  data?: { name?: string } & Json;
}

const partsOf = (model: Json, key: 'nodes' | 'edges'): DiagramPart[] =>
  Array.isArray(model[key]) ? (model[key] as DiagramPart[]) : [];

export function mergeComponentDiagram(existing: Json | undefined, incoming: Json): Json {
  const current = existing ?? {};
  const incomingNodes = new Map(partsOf(incoming, 'nodes').map((node) => [node.id, node]));
  const incomingEdges = new Map(partsOf(incoming, 'edges').map((edge) => [edge.id, edge]));

  const gone = new Set(
    partsOf(current, 'nodes').filter((node) => IMPORTED_ID.test(node.id) && !incomingNodes.has(node.id)).map((node) => node.id),
  );
  const keptNodes = partsOf(current, 'nodes')
    .filter((node) => !gone.has(node.id))
    .map((node) => {
      const fresh = incomingNodes.get(node.id);
      const name = node.data?.name;
      if (!fresh || typeof name !== 'string' || !GENERATED_NAME.test(name)) return node;
      return { ...node, data: { ...node.data, name: fresh.data?.name } };
    });
  const knownNodes = new Set(keptNodes.map((node) => node.id));
  const keptEdges = partsOf(current, 'edges').filter(
    (edge) => !(IMPORTED_ID.test(edge.id) && !incomingEdges.has(edge.id)) && !gone.has(edge.source ?? '') && !gone.has(edge.target ?? ''),
  );
  const knownEdges = new Set(keptEdges.map((edge) => edge.id));

  return {
    ...incoming,
    ...current,
    version: incoming.version,
    type: incoming.type,
    nodes: [...keptNodes, ...[...incomingNodes.values()].filter((node) => !knownNodes.has(node.id))],
    edges: [...keptEdges, ...[...incomingEdges.values()].filter((edge) => !knownEdges.has(edge.id))],
  };
}

/**
 * Refresh the pipeline diagram (View A) of an imported database from a new read.
 *
 * View A is a report: its statuses and tags follow the source, so the new read replaces the whole diagram. Only
 * the layout the user gave is kept, by id (position, size), so a re-sync does not undo a move.
 */
export function refreshPipelineDiagram(existing: Json | undefined, incoming: Json): Json {
  const placed = new Map(partsOf(existing ?? {}, 'nodes').map((node) => [node.id, node as DiagramPart & Json]));
  const nodes = partsOf(incoming, 'nodes').map((node) => {
    const before = placed.get(node.id);
    if (!before) return node;
    const { position, width, height, measured } = before as Json;
    return { ...node, ...(position ? { position } : {}), ...(width ? { width } : {}), ...(height ? { height } : {}), ...(measured ? { measured } : {}) };
  });
  return { ...incoming, nodes };
}
