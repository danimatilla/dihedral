import type { PaperPoint } from '../../domain/point';
import type { SceneBounds } from './paperScene';

export const BASE_PIXELS_PER_UNIT = 40;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 32;
export const FIT_PADDING_PX = 48;
export const ZOOM_STEP_FACTOR = 1.2;
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;
export const MIN_MINOR_GRID_SPACING_PX = 8;

export type CanvasPoint = { x: number; y: number };
export type CanvasSize = { width: number; height: number };

export type ViewportTransform = {
  zoom: number; // 1 = 100 %, limitado a [0.1, 32]
  panX: number; // desplazamiento en px CSS del origen de papel respecto a la esquina superior izquierda del lienzo
  panY: number;
};

export type GridLine = {
  position: number; // px CSS en el lienzo
  major: boolean;
};

export type VisibleGrid = {
  vertical: GridLine[];
  horizontal: GridLine[];
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function scale(zoom: number): number {
  return clampZoom(zoom) * BASE_PIXELS_PER_UNIT;
}

export function worldToScreen(point: PaperPoint, viewport: ViewportTransform): CanvasPoint {
  const s = scale(viewport.zoom);
  return {
    x: viewport.panX + point.x * s,
    y: viewport.panY + point.y * s,
  };
}

export function screenToWorld(point: CanvasPoint, viewport: ViewportTransform): PaperPoint {
  const s = scale(viewport.zoom);
  return {
    x: (point.x - viewport.panX) / s,
    y: (point.y - viewport.panY) / s,
  };
}

export function clampZoom(zoom: number): number {
  if (!isFiniteNumber(zoom)) {
    return 1;
  }
  if (zoom < MIN_ZOOM) {
    return MIN_ZOOM;
  }
  if (zoom > MAX_ZOOM) {
    return MAX_ZOOM;
  }
  return zoom;
}

export function zoomAt(
  viewport: ViewportTransform,
  anchor: CanvasPoint,
  factor: number,
): ViewportTransform {
  if (!isFiniteNumber(factor) || factor <= 0) {
    return viewport;
  }

  const nextZoom = clampZoom(viewport.zoom * factor);
  if (nextZoom === viewport.zoom) {
    return viewport;
  }

  const worldAtAnchor = screenToWorld(anchor, viewport);
  return {
    zoom: nextZoom,
    panX: anchor.x - worldAtAnchor.x * nextZoom * BASE_PIXELS_PER_UNIT,
    panY: anchor.y - worldAtAnchor.y * nextZoom * BASE_PIXELS_PER_UNIT,
  };
}

export function panBy(viewport: ViewportTransform, dx: number, dy: number): ViewportTransform {
  if (!isFiniteNumber(dx) || !isFiniteNumber(dy)) {
    return viewport;
  }
  return {
    zoom: viewport.zoom,
    panX: viewport.panX + dx,
    panY: viewport.panY + dy,
  };
}

export function fitBounds(
  bounds: SceneBounds,
  size: CanvasSize,
  paddingPx = FIT_PADDING_PX,
): ViewportTransform {
  if (!isFiniteNumber(size.width) || !isFiniteNumber(size.height) || size.width <= 0 || size.height <= 0) {
    return { zoom: 1, panX: 0, panY: 0 };
  }

  const rawWidth = bounds.maxX - bounds.minX;
  const rawHeight = bounds.maxY - bounds.minY;
  const worldWidth = rawWidth === 0 ? 1 : Math.abs(rawWidth);
  const worldHeight = rawHeight === 0 ? 1 : Math.abs(rawHeight);

  const availableWidth = Math.max(1, size.width - paddingPx * 2);
  const availableHeight = Math.max(1, size.height - paddingPx * 2);

  const zoom = clampZoom(
    Math.min(availableWidth / (worldWidth * BASE_PIXELS_PER_UNIT), availableHeight / (worldHeight * BASE_PIXELS_PER_UNIT)),
  );
  const s = zoom * BASE_PIXELS_PER_UNIT;

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    zoom,
    panX: size.width / 2 - centerX * s,
    panY: size.height / 2 - centerY * s,
  };
}

function visibleRange(min: number, max: number, step: number): number[] {
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const values: number[] = [];
  for (let value = start; value <= end + step / 2; value += step) {
    // Avoid floating drift for integer steps.
    const normalized = Math.round(value / step) * step;
    if (normalized >= min - 1e-6 && normalized <= max + 1e-6) {
      values.push(normalized);
    }
  }
  return values;
}

function buildLines(
  worldMin: number,
  worldMax: number,
  mapToScreen: (world: number) => number,
  includeMinor: boolean,
): GridLine[] {
  const lines: GridLine[] = [];
  const majorStep = 5;
  const minorStep = 1;

  if (includeMinor) {
    for (const world of visibleRange(worldMin, worldMax, minorStep)) {
      if (world % majorStep === 0) {
        continue;
      }
      lines.push({ position: mapToScreen(world), major: false });
    }
  }

  for (const world of visibleRange(worldMin, worldMax, majorStep)) {
    lines.push({ position: mapToScreen(world), major: true });
  }

  // Deduplicate by position+major (can happen on tiny ranges).
  const seen = new Set<string>();
  return lines.filter((line) => {
    const key = `${line.major}:${line.position}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function getVisibleGridLines(viewport: ViewportTransform, size: CanvasSize): VisibleGrid {
  if (!isFiniteNumber(size.width) || !isFiniteNumber(size.height) || size.width <= 0 || size.height <= 0) {
    return { vertical: [], horizontal: [] };
  }

  const topLeft = screenToWorld({ x: 0, y: 0 }, viewport);
  const bottomRight = screenToWorld({ x: size.width, y: size.height }, viewport);

  const worldMinX = Math.min(topLeft.x, bottomRight.x);
  const worldMaxX = Math.max(topLeft.x, bottomRight.x);
  const worldMinY = Math.min(topLeft.y, bottomRight.y);
  const worldMaxY = Math.max(topLeft.y, bottomRight.y);

  const s = scale(viewport.zoom);
  const includeMinor = s >= MIN_MINOR_GRID_SPACING_PX;

  return {
    vertical: buildLines(worldMinX, worldMaxX, (worldX) => worldToScreen({ x: worldX, y: 0 }, viewport).x, includeMinor),
    horizontal: buildLines(
      worldMinY,
      worldMaxY,
      (worldY) => worldToScreen({ x: 0, y: worldY }, viewport).y,
      includeMinor,
    ),
  };
}
