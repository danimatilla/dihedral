import { describe, expect, it } from 'vitest';
import {
  BASE_PIXELS_PER_UNIT,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  fitBounds,
  getVisibleGridLines,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from '../../../features/editor/viewport';

describe('world/screen transforms', () => {
  it('round-trips paper <-> screen', () => {
    const viewport = { zoom: 2, panX: 100, panY: 50 };
    const point = { x: 3, y: -2 };

    const screen = worldToScreen(point, viewport);
    expect(screen).toEqual({ x: 340, y: -110 });
    expect(screenToWorld(screen, viewport)).toEqual(point);
  });
});

describe('zoomAt', () => {
  it('keeps the anchor world point fixed', () => {
    const viewport = { zoom: 1, panX: 0, panY: 0 };
    const anchor = { x: 200, y: 100 };
    const worldBefore = screenToWorld(anchor, viewport);

    const next = zoomAt(viewport, anchor, 2);

    expect(next.zoom).toBe(2);
    expect(worldToScreen(worldBefore, next).x).toBeCloseTo(anchor.x);
    expect(worldToScreen(worldBefore, next).y).toBeCloseTo(anchor.y);
  });

  it('clamps zoom to min and max', () => {
    const viewport = { zoom: 1, panX: 0, panY: 0 };
    const anchor = { x: 0, y: 0 };

    expect(zoomAt({ ...viewport, zoom: 0.2 }, anchor, 0.1).zoom).toBe(MIN_ZOOM);
    expect(zoomAt({ ...viewport, zoom: 20 }, anchor, 10).zoom).toBe(MAX_ZOOM);
  });

  it('returns the viewport unchanged for invalid factors', () => {
    const viewport = { zoom: 1.5, panX: 10, panY: -5 };

    expect(zoomAt(viewport, { x: 0, y: 0 }, 0)).toBe(viewport);
    expect(zoomAt(viewport, { x: 0, y: 0 }, -1)).toBe(viewport);
    expect(zoomAt(viewport, { x: 0, y: 0 }, Number.NaN)).toBe(viewport);
  });
});

describe('panBy', () => {
  it('adds the delta to pan', () => {
    expect(panBy({ zoom: 2, panX: 10, panY: 20 }, 5, -3)).toEqual({
      zoom: 2,
      panX: 15,
      panY: 17,
    });
  });

  it('returns the viewport unchanged for non-finite deltas', () => {
    const viewport = { zoom: 1, panX: 10, panY: 20 };
    expect(panBy(viewport, Number.NaN, 1)).toBe(viewport);
    expect(panBy(viewport, 1, Number.POSITIVE_INFINITY)).toBe(viewport);
  });
});

describe('clampZoom', () => {
  it('clamps and falls back to 1 for non-finite values', () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(2)).toBe(2);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(1);
  });
});

describe('fitBounds', () => {
  it('centers bounds with padding and clamps zoom', () => {
    const viewport = fitBounds(
      { minX: -4, maxX: 4, minY: -3, maxY: 3 },
      { width: 800, height: 600 },
      48,
    );

    expect(viewport.zoom).toBeCloseTo(2.1);
    expect(viewport.panX).toBeCloseTo(400);
    expect(viewport.panY).toBeCloseTo(300);
  });

  it('treats zero-width/height bounds as 1 unit', () => {
    const viewport = fitBounds(
      { minX: 2, maxX: 2, minY: 1, maxY: 3 },
      { width: 200, height: 200 },
      48,
    );

    const center = worldToScreen({ x: 2, y: 2 }, viewport);
    expect(center.x).toBeCloseTo(100);
    expect(center.y).toBeCloseTo(100);
    expect(viewport.zoom).toBeCloseTo(1.3);
  });

  it('returns default viewport for non-positive canvas size', () => {
    expect(fitBounds({ minX: 0, maxX: 1, minY: 0, maxY: 1 }, { width: 0, height: 100 })).toEqual({
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    expect(fitBounds({ minX: 0, maxX: 1, minY: 0, maxY: 1 }, { width: 100, height: -1 })).toEqual({
      zoom: 1,
      panX: 0,
      panY: 0,
    });
  });
});

describe('getVisibleGridLines', () => {
  it('returns minor and major lines when scale is >= 8px', () => {
    const viewport = { zoom: 1, panX: 100, panY: 100 };
    const grid = getVisibleGridLines(viewport, { width: 200, height: 200 });

    expect(BASE_PIXELS_PER_UNIT).toBe(40);
    expect(grid.vertical.some((line) => !line.major)).toBe(true);
    expect(grid.vertical.filter((line) => line.major).map((line) => line.position)).toContain(100); // x=0
    expect(grid.horizontal.filter((line) => line.major).map((line) => line.position)).toContain(
      100,
    ); // y=0

    const verticalWorldPositions = grid.vertical
      .map((line) => Math.round((line.position - 100) / 40))
      .sort((a, b) => a - b);
    expect(verticalWorldPositions).toEqual([-2, -1, 0, 1, 2]);
  });

  it('omits minor lines below 8px per unit and keeps majors every 5 units', () => {
    const viewport = { zoom: 0.1, panX: 100, panY: 100 }; // scale = 4px
    const grid = getVisibleGridLines(viewport, { width: 200, height: 200 });

    expect(grid.vertical.every((line) => line.major)).toBe(true);
    expect(grid.horizontal.every((line) => line.major)).toBe(true);

    const majorWorldXs = grid.vertical
      .map((line) => Math.round((line.position - 100) / (0.1 * BASE_PIXELS_PER_UNIT)))
      .sort((a, b) => a - b);
    expect(majorWorldXs.every((value) => value % 5 === 0)).toBe(true);
    expect(majorWorldXs).toContain(0);
    expect(majorWorldXs).not.toContain(1);
  });

  it('returns empty grid for non-positive canvas size', () => {
    expect(getVisibleGridLines({ zoom: 1, panX: 0, panY: 0 }, { width: 0, height: 100 })).toEqual({
      vertical: [],
      horizontal: [],
    });
  });
});
