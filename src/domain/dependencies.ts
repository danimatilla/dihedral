import type { EntityId } from './document';

export type DependencyEdge = {
  entityId: EntityId;
  dependsOn: EntityId;
};

export const DEPENDENCY_DELETE_POLICIES = {
  REJECT: 'reject',
  CASCADE: 'cascade',
} as const;

export type DependencyDeletePolicy =
  (typeof DEPENDENCY_DELETE_POLICIES)[keyof typeof DEPENDENCY_DELETE_POLICIES];

export type DependencyGraph = {
  edges: DependencyEdge[];
  dependenciesByEntity: Map<EntityId, EntityId[]>;
  dependentsByEntity: Map<EntityId, EntityId[]>;
};

function compareIds(a: EntityId, b: EntityId): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function addToMap(map: Map<EntityId, EntityId[]>, key: EntityId, value: EntityId): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(value);
  } else {
    map.set(key, [value]);
  }
}

export function buildDependencyGraph(edges: readonly DependencyEdge[]): DependencyGraph {
  const clonedEdges = edges.map((edge) => ({ entityId: edge.entityId, dependsOn: edge.dependsOn }));
  const dependenciesByEntity = new Map<EntityId, EntityId[]>();
  const dependentsByEntity = new Map<EntityId, EntityId[]>();

  for (const edge of clonedEdges) {
    if (!dependenciesByEntity.has(edge.entityId)) {
      dependenciesByEntity.set(edge.entityId, []);
    }
    if (!dependenciesByEntity.has(edge.dependsOn)) {
      dependenciesByEntity.set(edge.dependsOn, []);
    }
    if (!dependentsByEntity.has(edge.entityId)) {
      dependentsByEntity.set(edge.entityId, []);
    }
    if (!dependentsByEntity.has(edge.dependsOn)) {
      dependentsByEntity.set(edge.dependsOn, []);
    }
    addToMap(dependenciesByEntity, edge.entityId, edge.dependsOn);
    addToMap(dependentsByEntity, edge.dependsOn, edge.entityId);
  }

  return { edges: clonedEdges, dependenciesByEntity, dependentsByEntity };
}

function normalizeCycle(cycle: EntityId[]): EntityId[] {
  let minIndex = 0;
  for (let i = 1; i < cycle.length; i += 1) {
    if (compareIds(cycle[i] as EntityId, cycle[minIndex] as EntityId) < 0) {
      minIndex = i;
    }
  }
  return [...cycle.slice(minIndex), ...cycle.slice(0, minIndex)];
}

export function findDependencyCycle(graph: DependencyGraph): EntityId[] | null {
  const nodes = new Set<EntityId>();
  for (const edge of graph.edges) {
    nodes.add(edge.entityId);
    nodes.add(edge.dependsOn);
  }

  const sortedNodes = [...nodes].sort(compareIds);
  const state = new Map<EntityId, 'visiting' | 'done'>();
  const stack: EntityId[] = [];

  function visit(node: EntityId): EntityId[] | null {
    state.set(node, 'visiting');
    stack.push(node);

    const dependencies = [...(graph.dependenciesByEntity.get(node) ?? [])].sort(compareIds);
    for (const dependency of dependencies) {
      const dependencyState = state.get(dependency);
      if (dependencyState === 'visiting') {
        const start = stack.indexOf(dependency);
        return normalizeCycle(stack.slice(start));
      }
      if (dependencyState === undefined) {
        const found = visit(dependency);
        if (found) {
          return found;
        }
      }
    }

    stack.pop();
    state.set(node, 'done');
    return null;
  }

  for (const node of sortedNodes) {
    if (state.get(node) === undefined) {
      const found = visit(node);
      if (found) {
        return found;
      }
    }
  }

  return null;
}

function topologicalDependents(graph: DependencyGraph, rootIds: readonly EntityId[]): EntityId[] {
  const roots = new Set(rootIds);
  const reachable = new Set<EntityId>();
  const queue = [...roots];

  while (queue.length > 0) {
    const current = queue.shift() as EntityId;
    for (const dependent of graph.dependentsByEntity.get(current) ?? []) {
      if (roots.has(dependent) || reachable.has(dependent)) {
        continue;
      }
      reachable.add(dependent);
      queue.push(dependent);
    }
  }

  const indegree = new Map<EntityId, number>();
  for (const node of reachable) {
    const predecessors = new Set(
      (graph.dependenciesByEntity.get(node) ?? []).filter((id) => reachable.has(id)),
    );
    indegree.set(node, predecessors.size);
  }

  const ready = [...reachable].filter((node) => indegree.get(node) === 0).sort(compareIds);
  const order: EntityId[] = [];

  while (ready.length > 0) {
    ready.sort(compareIds);
    const node = ready.shift() as EntityId;
    order.push(node);

    for (const dependent of graph.dependentsByEntity.get(node) ?? []) {
      if (!reachable.has(dependent)) {
        continue;
      }
      const remaining = (indegree.get(dependent) as number) - 1;
      indegree.set(dependent, remaining);
      if (remaining === 0) {
        ready.push(dependent);
      }
    }
  }

  if (order.length < reachable.size) {
    const emitted = new Set(order);
    order.push(...[...reachable].filter((node) => !emitted.has(node)).sort(compareIds));
  }

  return order;
}

export function getTransitiveDependents(graph: DependencyGraph, entityId: EntityId): EntityId[] {
  return topologicalDependents(graph, [entityId]);
}

export function getPropagationOrder(
  graph: DependencyGraph,
  changedEntityIds: readonly EntityId[],
): EntityId[] {
  return topologicalDependents(graph, changedEntityIds);
}
