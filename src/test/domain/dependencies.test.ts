import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  findDependencyCycle,
  getPropagationOrder,
  getTransitiveDependents,
  type DependencyEdge,
} from '../../domain/dependencies';

function edge(entityId: string, dependsOn: string): DependencyEdge {
  return { entityId, dependsOn };
}

describe('buildDependencyGraph', () => {
  it('keeps edges in insertion order and builds both adjacency maps', () => {
    const edges = [edge('a', 'root'), edge('b', 'root'), edge('c', 'b')];
    const graph = buildDependencyGraph(edges);

    expect(graph.edges).toEqual(edges);
    expect(graph.edges).not.toBe(edges);
    expect(graph.dependenciesByEntity.get('a')).toEqual(['root']);
    expect(graph.dependenciesByEntity.get('c')).toEqual(['b']);
    expect(graph.dependentsByEntity.get('root')).toEqual(['a', 'b']);
    expect(graph.dependentsByEntity.get('b')).toEqual(['c']);
    expect(graph.dependentsByEntity.get('a')).toEqual([]);
    expect(graph.dependenciesByEntity.get('root')).toEqual([]);
  });
});

describe('findDependencyCycle', () => {
  it('returns null for a DAG with multiple roots', () => {
    const graph = buildDependencyGraph([
      edge('a', 'r1'),
      edge('b', 'r1'),
      edge('c', 'a'),
      edge('c', 'b'),
      edge('d', 'r2'),
    ]);

    expect(findDependencyCycle(graph)).toBeNull();
  });

  it('returns [id] for a self-dependency', () => {
    const graph = buildDependencyGraph([edge('x', 'r'), edge('x', 'x')]);

    expect(findDependencyCycle(graph)).toEqual(['x']);
  });

  it('normalizes a direct cycle to start at the lexicographically smallest id', () => {
    const graph = buildDependencyGraph([edge('b', 'c'), edge('c', 'b')]);

    expect(findDependencyCycle(graph)).toEqual(['b', 'c']);
  });

  it('returns the cycle path in dependency order for indirect cycles', () => {
    const graph = buildDependencyGraph([
      edge('root', 'a'),
      edge('a', 'm'),
      edge('m', 'z'),
      edge('z', 'a'),
    ]);

    expect(findDependencyCycle(graph)).toEqual(['a', 'm', 'z']);
  });

  it('detects cycles deterministically when several cycles exist', () => {
    const graph = buildDependencyGraph([
      edge('b', 'd'),
      edge('d', 'b'),
      edge('a', 'c'),
      edge('c', 'a'),
    ]);

    expect(findDependencyCycle(graph)).toEqual(['a', 'c']);
  });
});

describe('getTransitiveDependents', () => {
  it('returns all transitive dependents in topological order', () => {
    const graph = buildDependencyGraph([
      edge('c', 'b'),
      edge('b', 'a'),
      edge('a', 'root'),
      edge('d', 'root'),
    ]);

    expect(getTransitiveDependents(graph, 'root')).toEqual(['a', 'b', 'c', 'd']);
    expect(getTransitiveDependents(graph, 'c')).toEqual([]);
  });

  it('breaks ties between ready nodes lexicographically', () => {
    const graph = buildDependencyGraph([
      edge('z', 'root'),
      edge('a', 'root'),
      edge('m', 'a'),
      edge('b', 'z'),
    ]);

    expect(getTransitiveDependents(graph, 'root')).toEqual(['a', 'm', 'z', 'b']);
  });
});

describe('getPropagationOrder', () => {
  it('excludes changed ids and orders their dependents topologically', () => {
    const graph = buildDependencyGraph([
      edge('b', 'a'),
      edge('c', 'a'),
      edge('d', 'b'),
      edge('d', 'c'),
      edge('e', 'd'),
    ]);

    expect(getPropagationOrder(graph, ['a'])).toEqual(['b', 'c', 'd', 'e']);
    expect(getPropagationOrder(graph, ['a', 'b'])).toEqual(['c', 'd', 'e']);
  });

  it('returns an empty order when no entity depends on the changed ids', () => {
    const graph = buildDependencyGraph([edge('a', 'root')]);

    expect(getPropagationOrder(graph, ['a'])).toEqual([]);
    expect(getPropagationOrder(graph, [])).toEqual([]);
  });
});
