import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type PaperPoint = { x: number; y: number };

type StrokeCoords = {
  x1: string | null;
  y1: string | null;
  x2: string | null;
  y2: string | null;
};

async function paperScale(
  page: Page,
): Promise<{ origin: { x: number; y: number }; scaleX: number; scaleY: number }> {
  const box = await page.getByTestId('paper-canvas').boundingBox();
  const axisX = await page.locator('g[data-layer="reference"] line').getAttribute('x1');
  const groundY = await page.locator('g[data-layer="ground-line"] line').getAttribute('y1');
  const g = projectionMarker(page, 'point-g', 'horizontal');
  const gCx = await g.getAttribute('cx');
  const gCy = await g.getAttribute('cy');
  if (!box || axisX === null || groundY === null || gCx === null || gCy === null) {
    throw new Error('Canvas origin is not rendered');
  }
  return {
    origin: { x: box.x + Number(axisX), y: box.y + Number(groundY) },
    scaleX: (Number(gCx) - Number(axisX)) / 3,
    scaleY: (Number(gCy) - Number(groundY)) / 2,
  };
}

async function paperToScreen(page: Page, paper: PaperPoint): Promise<{ x: number; y: number }> {
  const { origin, scaleX, scaleY } = await paperScale(page);
  return {
    x: origin.x + paper.x * scaleX,
    y: origin.y + paper.y * scaleY,
  };
}

function projectionMarker(
  page: Page,
  pointId: string,
  projection: 'horizontal' | 'vertical',
): Locator {
  return page.locator(
    `g[data-layer="projections"] [data-point-id="${pointId}"][data-projection="${projection}"]`,
  );
}

function lineStrokes(page: Page): Locator {
  return page.locator('[data-testid="line-stroke"]');
}

function segmentStrokes(page: Page): Locator {
  return page.locator('[data-testid="segment-stroke"]');
}

function lineStroke(page: Page, index = 0): Locator {
  return lineStrokes(page).nth(index);
}

function segmentStroke(page: Page, index = 0): Locator {
  return segmentStrokes(page).nth(index);
}

async function markerCenter(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error('Marker has no bounding box');
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function clickMarker(
  page: Page,
  pointId: string,
  projection: 'horizontal' | 'vertical',
  modifiers: Array<'Shift' | 'Control' | 'Meta'> = [],
) {
  const center = await markerCenter(projectionMarker(page, pointId, projection));
  for (const modifier of modifiers) {
    await page.keyboard.down(modifier);
  }
  await page.mouse.click(center.x, center.y);
  for (const modifier of [...modifiers].reverse()) {
    await page.keyboard.up(modifier);
  }
}

async function clickPaper(page: Page, paper: PaperPoint) {
  const screen = await paperToScreen(page, paper);
  await page.mouse.click(screen.x, screen.y);
}

async function hoverPaper(page: Page, paper: PaperPoint) {
  const screen = await paperToScreen(page, paper);
  await page.mouse.move(screen.x, screen.y);
}

async function dragPaper(page: Page, from: PaperPoint, to: PaperPoint) {
  const start = await paperToScreen(page, from);
  const end = await paperToScreen(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
}

async function readStrokeCoords(locator: Locator): Promise<StrokeCoords> {
  return {
    x1: await locator.getAttribute('x1'),
    y1: await locator.getAttribute('y1'),
    x2: await locator.getAttribute('x2'),
    y2: await locator.getAttribute('y2'),
  };
}

async function readInspector(page: Page): Promise<{ x: number; y: number; z: number }> {
  return {
    x: Number(await page.getByTestId('inspector-x').inputValue()),
    y: Number(await page.getByTestId('inspector-y').inputValue()),
    z: Number(await page.getByTestId('inspector-z').inputValue()),
  };
}

async function setInspectorAxis(page: Page, axis: 'x' | 'y' | 'z', value: string) {
  const input = page.getByTestId(`inspector-${axis}`);
  await input.fill(value);
  await input.press('Enter');
}

async function strokeMidpoint(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error('Stroke has no bounding box');
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const runtimeErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
});

test.afterEach(({ page }) => {
  expect(runtimeErrors.get(page)).toEqual([]);
});

test('enables line and segment tools while plane stays disabled', async ({ page }) => {
  await expect(page.getByTestId('line-tool')).toBeEnabled();
  await expect(page.getByTestId('segment-tool')).toBeEnabled();
  const planeButton = page.getByRole('button', { name: 'Plano', exact: true });
  await expect(planeButton).toBeDisabled();
  await expect(planeButton).toHaveAttribute('title', 'Plano (próximamente)');
});

test('creates a line with anchor/preview/escape behavior', async ({ page }) => {
  await page.getByTestId('line-tool').click();
  await expect(page.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');

  // First click sets anchor on point-a (2, 3, 2)
  await clickMarker(page, 'point-a', 'horizontal');
  await expect(lineStrokes(page)).toHaveCount(0);

  // Hover over point-d H (4, 2) shows preview with two strokes
  await hoverPaper(page, { x: 4, y: 2 });
  await expect(page.locator('[data-testid="creation-preview-stroke"]')).toHaveCount(2);

  // Second click on point-d H creates line r
  await clickMarker(page, 'point-d', 'horizontal');
  await expect(lineStrokes(page)).toHaveCount(2);
  await expect(page.locator('[data-testid="line-label"]')).toHaveCount(2);
  await expect(page.locator('[data-testid="line-label"]').nth(0)).toHaveText('r');
  await expect(page.locator('[data-testid="line-label"]').nth(1)).toHaveText('r′');
  await expect(page.locator('[data-testid="creation-preview-stroke"]')).toHaveCount(0);
  await expect(page.getByTestId('line-inspector')).toBeVisible();
  await expect(page.getByTestId('line-inspector').locator('input')).toHaveCount(0);
  await expect(page.getByTestId('line-inspector-label')).toHaveText('r');
  await expect(page.getByTestId('line-base-points')).toHaveText('a, d');

  // Click on empty paper with pending anchor neither creates nor clears anchor
  await clickMarker(page, 'point-a', 'horizontal');
  await clickPaper(page, { x: 4.5, y: 3.8 });
  await expect(lineStrokes(page)).toHaveCount(2);
  await expect(page.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');

  // Anchor survived: clicking point-d creates line s with anchor point-a
  await clickMarker(page, 'point-d', 'horizontal');
  await expect(lineStrokes(page)).toHaveCount(4);
  const labels = await page
    .locator('[data-testid="line-label"]')
    .evaluateAll((els) => els.map((el) => el.textContent));
  expect(labels).toEqual(['r', 'r′', 's', 's′']);

  // First Escape cancels anchor while tool stays line
  await clickMarker(page, 'point-a', 'horizontal');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');

  // Click on another point sets anchor again without creating yet
  await clickMarker(page, 'point-b', 'horizontal');
  await expect(lineStrokes(page)).toHaveCount(4);
  await expect(page.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');

  // Escape clears pending anchor; second Escape switches to select
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'true');
});

test('creates a segment between point-a and point-d with two strokes and read-only inspector', async ({
  page,
}) => {
  await page.getByTestId('segment-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');

  await expect(segmentStrokes(page)).toHaveCount(2);
  await expect(lineStrokes(page)).toHaveCount(0);
  await expect(page.locator('[data-testid="line-label"]')).toHaveCount(0);
  await expect(page.getByTestId('segment-inspector')).toBeVisible();
  await expect(page.getByTestId('segment-inspector').locator('input')).toHaveCount(0);
  await expect(page.getByTestId('segment-base-points')).toHaveText('a, d');
  const length = Number(await page.getByTestId('segment-length').textContent());
  expect(length).toBeCloseTo(Math.sqrt(21), 3);
  await expect(page.getByTestId('segment-zero-length')).toHaveCount(0);
});

test('creates a profile line with correct stroke order and label', async ({ page }) => {
  // Move point-b to (2, -2, 3): same x as point-a (2, 3, 2), distinct y and z
  await clickMarker(page, 'point-b', 'horizontal');
  await setInspectorAxis(page, 'x', '2');
  expect(await readInspector(page)).toEqual({ x: 2, y: -2, z: 3 });

  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  // point-b H now sits at (2, -2), stacked with point-a V; click point-b V at (2, -3)
  await clickMarker(page, 'point-b', 'vertical');

  const strokes = lineStrokes(page);
  await expect(strokes).toHaveCount(2);
  await expect(strokes.nth(0)).toHaveAttribute('data-kind', 'vertical');
  await expect(strokes.nth(0)).toHaveAttribute('data-profile', 'true');
  await expect(strokes.nth(0)).not.toHaveAttribute('stroke-dasharray', /.+/);
  await expect(strokes.nth(1)).toHaveAttribute('data-kind', 'horizontal');
  await expect(strokes.nth(1)).toHaveAttribute('data-profile', 'true');
  await expect(strokes.nth(1)).toHaveAttribute('stroke-dasharray', '6 4');

  await expect(page.getByTestId('line-kind')).toHaveText('De perfil');
  const labels = await page
    .locator('[data-testid="line-label"]')
    .evaluateAll((els) => els.map((el) => el.textContent).sort());
  expect(labels).toEqual(['r', 'r′'].sort());
});

test('shows horizontal-trace absence for line parallel to PH and vertical trace marker/label', async ({
  page,
}) => {
  // Line through point-f (-1, 0, 2) and point-a (2, 3, 2) is parallel to PH
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-f', 'horizontal');
  await clickMarker(page, 'point-a', 'horizontal');

  await expect(page.getByTestId('line-trace-horizontal')).toHaveText('Sin traza: paralela a PH');
  await expect(page.locator('[data-testid="trace-marker"][data-trace="horizontal"]')).toHaveCount(
    0,
  );

  // Vertical trace is point-f itself (-1, 0, 2), paper V at (-1, -2)
  const vrMarker = page.locator('[data-testid="trace-marker"][data-trace="vertical"]');
  const vrLabel = page.locator('[data-testid="trace-label"][data-trace="vertical"]');
  await expect(vrMarker).toHaveCount(1);
  await expect(vrLabel).toHaveCount(1);
  await expect(vrLabel).toHaveText('Vr');
  await expect(vrLabel).toHaveAttribute('data-trace-label', 'Vr');

  const expectedScreen = await paperToScreen(page, { x: -1, y: -2 });
  const markerCenterScreen = await markerCenter(vrMarker);
  expect(markerCenterScreen.x).toBeCloseTo(expectedScreen.x, 1);
  expect(markerCenterScreen.y).toBeCloseTo(expectedScreen.y, 1);
});

test('shows contained-in-PH trace text and no horizontal trace marker', async ({ page }) => {
  // Line between point-e (0, 0, 0) and point-g (3, 2, 0) is contained in PH
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-e', 'horizontal');
  await clickMarker(page, 'point-g', 'horizontal');

  await expect(page.getByTestId('line-trace-horizontal')).toHaveText('Contenida en PH');
  await expect(page.locator('[data-testid="trace-marker"][data-trace="horizontal"]')).toHaveCount(
    0,
  );
});

test('numbers two lines as r and s', async ({ page }) => {
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');
  await clickMarker(page, 'point-b', 'horizontal');
  await clickMarker(page, 'point-c', 'horizontal');

  await expect(page.locator('[data-testid="line-label"]')).toHaveCount(4);
  const labels = await page
    .locator('[data-testid="line-label"]')
    .evaluateAll((els) => els.map((el) => el.textContent));
  expect(labels).toEqual(['r', 'r′', 's', 's′']);
});

test('selects strokes, prioritizes points, supports mixed shift selection and marquee selects only points', async ({
  page,
}) => {
  // Create line a-d and segment b-c
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');
  await page.getByTestId('segment-tool').click();
  await clickMarker(page, 'point-b', 'horizontal');
  await clickMarker(page, 'point-c', 'horizontal');

  await page.getByTestId('select-tool').click();

  // Click interior of line stroke away from markers
  const lineMid = await strokeMidpoint(lineStroke(page, 0));
  await page.mouse.click(lineMid.x, lineMid.y);
  await expect(page.getByTestId('line-inspector')).toBeVisible();
  await expect(page.getByTestId('line-inspector').locator('input')).toHaveCount(0);
  await expect(page.getByTestId('line-kind')).toHaveText('Oblicua');
  await expect(page.getByTestId('line-base-points')).toHaveText('a, d');
  await expect(page.locator('[data-testid="stroke-selection-halo"]')).toHaveCount(2);

  // Point marker on the line takes priority over stroke
  await clickMarker(page, 'point-a', 'horizontal');
  await expect(page.getByTestId('inspector-x')).toHaveValue('2');
  await expect(page.getByTestId('line-inspector')).toHaveCount(0);
  await expect(page.locator('[data-testid="selection-halo"]')).toHaveCount(2);

  // Shift+click segment mixes point and segment
  const segMid = await strokeMidpoint(segmentStroke(page, 0));
  await page.keyboard.down('Shift');
  await page.mouse.click(segMid.x, segMid.y);
  await page.keyboard.up('Shift');
  await expect(page.getByText('2 elementos seleccionados')).toBeVisible();

  // Marquee from empty paper selects only points even though line a-d crosses the box
  await dragPaper(page, { x: 1.5, y: 1.5 }, { x: 4.3, y: 3.2 });
  await expect(page.getByText('3 puntos seleccionados')).toBeVisible();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);
  await expect(page.getByTestId('line-inspector')).toHaveCount(0);
  await expect(page.locator('[data-testid="stroke-selection-halo"]')).toHaveCount(0);
});

test('drags point and updates line live, persists and single undo restores positions', async ({
  page,
}) => {
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');
  await page.getByTestId('select-tool').click();

  const before0 = await readStrokeCoords(lineStroke(page, 0));
  const before1 = await readStrokeCoords(lineStroke(page, 1));

  const from = await markerCenter(projectionMarker(page, 'point-a', 'horizontal'));
  const { scaleX, scaleY } = await paperScale(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 1.08 * scaleX, from.y - 1.08 * scaleY, { steps: 20 });

  // Live update while dragging (before pointerup)
  const during0 = await readStrokeCoords(lineStroke(page, 0));
  const during1 = await readStrokeCoords(lineStroke(page, 1));
  expect(during0).not.toEqual(before0);
  expect(during1).not.toEqual(before1);

  await page.mouse.up();

  // Persisted on release
  expect(await readStrokeCoords(lineStroke(page, 0))).toEqual(during0);
  expect(await readStrokeCoords(lineStroke(page, 1))).toEqual(during1);

  // Single undo restores positions on both strokes
  await page.keyboard.press('Control+z');
  await expect(lineStroke(page, 0)).toHaveAttribute('x1', before0.x1 as string);
  await expect(lineStroke(page, 0)).toHaveAttribute('y1', before0.y1 as string);
  await expect(lineStroke(page, 0)).toHaveAttribute('x2', before0.x2 as string);
  await expect(lineStroke(page, 0)).toHaveAttribute('y2', before0.y2 as string);
  await expect(lineStroke(page, 1)).toHaveAttribute('x1', before1.x1 as string);
  await expect(lineStroke(page, 1)).toHaveAttribute('y1', before1.y1 as string);
  await expect(lineStroke(page, 1)).toHaveAttribute('x2', before1.x2 as string);
  await expect(lineStroke(page, 1)).toHaveAttribute('y2', before1.y2 as string);
});

test('rejects degenerate line edit via inspector and undo reverts only last valid change', async ({
  page,
}) => {
  // Line between point-a (2, 3, 2) and point-b (-2, -2, 3)
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-b', 'horizontal');

  await page.getByTestId('select-tool').click();
  await clickMarker(page, 'point-b', 'horizontal');
  await setInspectorAxis(page, 'y', '3');
  await setInspectorAxis(page, 'z', '2');
  expect(await readInspector(page)).toEqual({ x: -2, y: 3, z: 2 });

  await setInspectorAxis(page, 'x', '2');
  await expect(page.getByTestId('editor-error')).toHaveText(
    'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.',
  );
  expect(await readInspector(page)).toEqual({ x: -2, y: 3, z: 2 });

  await page.keyboard.press('Control+z');
  expect(await readInspector(page)).toEqual({ x: -2, y: 3, z: 3 });
});

test('segment allows coincident endpoints without error and collapses both strokes', async ({
  page,
}) => {
  // Document with a single segment between point-a and point-b (no lines)
  await page.getByTestId('segment-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-b', 'horizontal');
  await expect(segmentStrokes(page)).toHaveCount(2);

  await page.getByTestId('select-tool').click();
  await clickMarker(page, 'point-b', 'horizontal');
  await setInspectorAxis(page, 'y', '3');
  await setInspectorAxis(page, 'z', '2');
  await setInspectorAxis(page, 'x', '2');

  expect(await readInspector(page)).toEqual({ x: 2, y: 3, z: 2 });
  await expect(page.getByTestId('editor-error')).toHaveCount(0);
  await expect(segmentStrokes(page)).toHaveCount(2);
  await expect(lineStrokes(page)).toHaveCount(0);

  // Both segment projections collapse to their base point marker
  for (const index of [0, 1]) {
    const coords = await readStrokeCoords(segmentStroke(page, index));
    expect(coords.x1).toBe(coords.x2);
    expect(coords.y1).toBe(coords.y2);
  }
});

test('deleting a base point with external dependents asks confirmation and single undo restores all', async ({
  page,
}) => {
  // point-a is base of one line (a-d) and one segment (a-b): 2 external dependents
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');
  await page.getByTestId('segment-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-b', 'horizontal');

  await page.getByTestId('select-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await page.keyboard.press('Delete');

  const dialog = page.getByTestId('delete-confirm-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText('Confirmar borrado')).toBeVisible();
  await expect(dialog.getByText(/^Se borrarán también/)).toHaveText(
    'Se borrarán también 2 entidades dependientes. Esta acción se puede deshacer.',
  );

  // Keyboard shortcuts do not bypass or double-trigger while modal is open
  await page.keyboard.press('Delete');
  await expect(dialog).toBeVisible();
  await expect(projectionMarker(page, 'point-a', 'horizontal')).toHaveCount(1);

  // Cancel closes without deleting anything and keeps selection
  await page.getByTestId('delete-confirm-cancel').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-a"]')).toHaveCount(
    2,
  );
  await expect(lineStrokes(page)).toHaveCount(2);
  await expect(segmentStrokes(page)).toHaveCount(2);

  // Reopen and accept: removes point and its dependents in one step
  await page.getByTestId('delete-selection').click();
  await expect(dialog).toBeVisible();
  await page.getByTestId('delete-confirm-accept').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-a"]')).toHaveCount(
    0,
  );
  await expect(
    page.locator('g[data-layer="projections"] circle[data-projection="horizontal"]'),
  ).toHaveCount(6);
  await expect(lineStrokes(page)).toHaveCount(0);
  await expect(segmentStrokes(page)).toHaveCount(0);

  // Single undo restores all point markers, line strokes and segment strokes
  await page.keyboard.press('Control+z');
  await expect(
    page.locator('g[data-layer="projections"] circle[data-projection="horizontal"]'),
  ).toHaveCount(7);
  await expect(projectionMarker(page, 'point-a', 'horizontal')).toHaveCount(1);
  await expect(lineStrokes(page)).toHaveCount(2);
  await expect(segmentStrokes(page)).toHaveCount(2);
});

test('undo-button and redo-button undo and redo creation and deletion', async ({ page }) => {
  const undoButton = page.getByTestId('undo-button');
  const redoButton = page.getByTestId('redo-button');
  await expect(undoButton).toBeDisabled();
  await expect(redoButton).toBeDisabled();

  // Creation undo/redo
  await page.getByTestId('line-tool').click();
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-d', 'horizontal');
  await expect(lineStrokes(page)).toHaveCount(2);

  await undoButton.click();
  await expect(lineStrokes(page)).toHaveCount(0);
  await redoButton.click();
  await expect(lineStrokes(page)).toHaveCount(2);

  // Deletion undo/redo (point-c has no dependents, deletes immediately)
  await page.getByTestId('select-tool').click();
  await clickMarker(page, 'point-c', 'horizontal');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('delete-confirm-dialog')).toHaveCount(0);
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-c"]')).toHaveCount(
    0,
  );

  await undoButton.click();
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-c"]')).toHaveCount(
    2,
  );
  await expect(lineStrokes(page)).toHaveCount(2);

  await redoButton.click();
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-c"]')).toHaveCount(
    0,
  );
});
