import { SCHEMA_VERSION, type Document } from '../../domain/document';

export const EXAMPLE_DOCUMENT: Document = {
  schemaVersion: SCHEMA_VERSION,
  points: [
    { id: 'point-a', x: 2, y: 3, z: 2 }, // 1.er cuadrante
    { id: 'point-b', x: -2, y: -2, z: 3 }, // 2.º cuadrante
    { id: 'point-c', x: -4, y: -1, z: -2 }, // 3.er cuadrante
    { id: 'point-d', x: 4, y: 2, z: -2 }, // 4.º cuadrante, 2.º bisector
    { id: 'point-e', x: 0, y: 0, z: 0 }, // línea de tierra
    { id: 'point-f', x: -1, y: 0, z: 2 }, // plano vertical
    { id: 'point-g', x: 3, y: 2, z: 0 }, // plano horizontal
  ],
  lines: [],
  segments: [],
  dependencies: [],
};
