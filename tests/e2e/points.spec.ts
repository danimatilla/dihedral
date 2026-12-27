import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type PaperPoint = { x: number; y: number };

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

async function clickPaper(page: Page, paper: PaperPoint, options: { altKey?: boolean } = {}) {
  const screen = await paperToScreen(page, paper);
  if (options.altKey) {
    await page.keyboard.down('Alt');
  }
  await page.mouse.click(screen.x, screen.y);
  if (options.altKey) {
    await page.keyboard.up('Alt');
  }
}

async function dragPaper(page: Page, from: PaperPoint, to: PaperPoint) {
  const start = await paperToScreen(page, from);
  const end = await paperToScreen(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
}

async function dragMarkerBy(
  page: Page,
  pointId: string,
  projection: 'horizontal' | 'vertical',
  paperDelta: PaperPoint,
) {
  const from = await markerCenter(projectionMarker(page, pointId, projection));
  const { scaleX, scaleY } = await paperScale(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + paperDelta.x * scaleX, from.y + paperDelta.y * scaleY, {
    steps: 20,
  });
  await page.mouse.up();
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

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
});

test('creates points in PH, PV and on LT, selects and edits them, and resets on reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.getByTestId('point-tool').click();

  await clickPaper(page, { x: 1.08, y: 2.08 }); // PH (below LT)
  await expect(page.getByTestId('inspector-x')).toHaveValue('1');
  await expect(page.getByTestId('inspector-y')).toHaveValue('2');
  await expect(page.getByTestId('inspector-z')).toHaveValue('0');

  await clickPaper(page, { x: -3.08, y: -1.08 }); // PV (above LT)
  await expect(page.getByTestId('inspector-x')).toHaveValue('-3');
  await expect(page.getByTestId('inspector-y')).toHaveValue('0');
  await expect(page.getByTestId('inspector-z')).toHaveValue('1');

  await clickPaper(page, { x: 3.92, y: 0.05 }); // LT (snaps to y=0, x to 4)
  expect(await readInspector(page)).toEqual({ x: 4, y: 0, z: 0 });

  await expect(page.locator('[data-testid="selection-halo"]')).toHaveCount(2);

  await setInspectorAxis(page, 'x', '6');
  await setInspectorAxis(page, 'z', '1');
  expect(await readInspector(page)).toEqual({ x: 6, y: 0, z: 1 });

  await page.reload();
  await expect(page.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
  await expect(
    page.locator('g[data-layer="projections"] circle[data-projection="horizontal"]'),
  ).toHaveCount(7);
  await expect(page.getByTestId('inspector-x')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('snaps to grid, LT and existing projection and Alt suppresses snapping', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.getByTestId('point-tool').click();

  // grid snap
  await clickPaper(page, { x: 1.08, y: 1.92 });
  expect(await readInspector(page)).toEqual({ x: 1, y: 2, z: 0 });

  // LT snap (close to y=0 from above => PV)
  await clickPaper(page, { x: 3.08, y: -0.08 });
  expect(await readInspector(page)).toEqual({ x: 3, y: 0, z: 0 });

  // x-alignment snap to existing projection x=2 (point-a), without hitting the marker
  await clickPaper(page, { x: 2.08, y: 1.08 });
  expect(await readInspector(page)).toEqual({ x: 2, y: 1, z: 0 });

  // Alt suppresses snap
  await clickPaper(page, { x: 1.3, y: 1.3 }, { altKey: true });
  const unsnapped = await readInspector(page);
  expect(Math.abs(unsnapped.x - 1.3)).toBeLessThan(0.15);
  expect(Math.abs(unsnapped.y - 1.3)).toBeLessThan(0.15);
  expect(unsnapped.z).toBe(0);

  expect(errors).toEqual([]);
});

test('supports selection, marquee, multi-drag, delete and undo/redo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await clickMarker(page, 'point-a', 'horizontal');
  expect(await readInspector(page)).toEqual({ x: 2, y: 3, z: 2 });
  await expect(page.locator('[data-testid="selection-halo"]')).toHaveCount(2);

  await clickMarker(page, 'point-b', 'horizontal', ['Shift']);
  await expect(page.getByText('2 puntos seleccionados')).toBeVisible();

  await page.getByTestId('select-tool').click();
  await dragPaper(page, { x: 1.5, y: -2.5 }, { x: 2.5, y: 3.5 });
  await expect(page.getByTestId('inspector-x')).toHaveValue('2');
  await expect(page.locator('[data-testid="selection-halo"]')).toHaveCount(2);

  // drag horizontal projection: keeps z, moves x/y
  await dragMarkerBy(page, 'point-a', 'horizontal', { x: 1.08, y: 0.08 });
  expect(await readInspector(page)).toEqual({ x: 3, y: 3, z: 2 });

  // drag vertical projection: keeps y, moves x and z (paper y = -z)
  await dragMarkerBy(page, 'point-a', 'vertical', { x: 1.08, y: 0.92 });
  expect(await readInspector(page)).toEqual({ x: 4, y: 3, z: 1 });

  // multi-drag
  await clickMarker(page, 'point-a', 'horizontal');
  await clickMarker(page, 'point-g', 'horizontal', ['Shift']);
  await expect(page.getByText('2 puntos seleccionados')).toBeVisible();
  await dragMarkerBy(page, 'point-a', 'horizontal', { x: -1.08, y: -0.92 });
  await clickMarker(page, 'point-g', 'horizontal');
  expect(await readInspector(page)).toEqual({ x: 2, y: 1, z: 0 });
  await clickMarker(page, 'point-a', 'horizontal');
  expect(await readInspector(page)).toEqual({ x: 3, y: 2, z: 1 });

  // delete and undo/redo
  await page.keyboard.press('Delete');
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-a"]')).toHaveCount(
    0,
  );
  await page.keyboard.press('Control+z');
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-a"]')).toHaveCount(
    2,
  );
  await clickMarker(page, 'point-a', 'horizontal');
  await expect(page.getByTestId('inspector-x')).toHaveValue('3');
  await page.keyboard.press('Control+y');
  await expect(page.locator('g[data-layer="projections"] [data-point-id="point-a"]')).toHaveCount(
    0,
  );

  expect(errors).toEqual([]);
});

test('disambiguates stacked projections with a selector', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.getByTestId('point-tool').click();
  await clickPaper(page, { x: -3.08, y: 1.08 });
  expect(await readInspector(page)).toEqual({ x: -3, y: 1, z: 0 });
  await clickPaper(page, { x: 1.08, y: 1.08 });
  expect(await readInspector(page)).toEqual({ x: 1, y: 1, z: 0 });

  // drag second point's horizontal projection onto the first one (snap)
  await dragPaper(page, { x: 1, y: 1 }, { x: -2.92, y: 1.08 });

  const badges = page.locator('[data-testid="stack-badge"]');
  await expect(badges.first()).toBeVisible();
  const count = await badges.count();
  expect(count).toBeGreaterThan(0);

  // open selector by clicking badge
  await badges.first().click();
  const selector = page.getByTestId('stack-selector');
  await expect(selector).toBeVisible();
  await expect(selector.getByText('Elegir punto')).toBeVisible();
  await selector
    .getByRole('button')
    .nth(1)
    .evaluate((button: HTMLButtonElement) => button.click());
  await expect(selector).toHaveCount(0);
  await expect(page.getByTestId('inspector-x')).toHaveValue('-3');
  await expect(page.getByTestId('inspector-y')).toHaveValue('1');
  await expect(page.getByTestId('inspector-z')).toHaveValue('0');

  expect(errors).toEqual([]);
});
