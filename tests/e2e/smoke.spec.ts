import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const EXPECTED_LAYERS = [
  'paper',
  'grid',
  'reference',
  'ground-line',
  'snap-guides',
  'strokes',
  'projections',
  'traces',
  'labels',
  'selection',
  'marquee',
  'stack-badges',
];

async function getZoomPercent(page: Page): Promise<number> {
  const text = await page.getByTestId('zoom-readout').innerText();
  return Number.parseInt(text, 10);
}

async function getMarkerPosition(page: Page): Promise<{ x: number; y: number }> {
  const marker = page.locator(
    'g[data-layer="projections"] circle[data-point-id="point-a"][data-projection="horizontal"]',
  );
  return {
    x: Number(await marker.getAttribute('cx')),
    y: Number(await marker.getAttribute('cy')),
  };
}

async function canvasCenter(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId('paper-canvas').boundingBox();
  if (!box) {
    throw new Error('Paper canvas has no bounding box');
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
});

test('loads the example document without errors and renders the ordered layers', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.reload();
  await expect(page.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');

  const layers = await page
    .locator('g[data-layer]')
    .evaluateAll((groups) => groups.map((group) => group.getAttribute('data-layer')));
  expect(layers).toEqual(EXPECTED_LAYERS);

  await expect(page.locator('circle[data-projection="horizontal"]')).toHaveCount(7);
  await expect(page.locator('polygon[data-projection="vertical"]')).toHaveCount(7);
  await expect(page.locator('text[data-label]')).toHaveCount(14);
  await expect(page.getByText('PV', { exact: true })).toBeVisible();
  await expect(page.getByText('PH', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('zooms with wheel and shortcuts, and fits with button and 0', async ({ page }) => {
  const initialZoom = await getZoomPercent(page);
  const center = await canvasCenter(page);

  await page.mouse.move(center.x, center.y);
  await page.mouse.wheel(0, -200);
  expect(await getZoomPercent(page)).toBeGreaterThan(initialZoom);
  await page.keyboard.press('0');
  expect(await getZoomPercent(page)).toBe(initialZoom);

  await page.keyboard.press('+');
  expect(await getZoomPercent(page)).toBeGreaterThan(initialZoom);
  await page.keyboard.press('-');
  expect(await getZoomPercent(page)).toBe(initialZoom);

  await page.keyboard.press('=');
  expect(await getZoomPercent(page)).toBeGreaterThan(initialZoom);
  await page.keyboard.press('_');
  expect(await getZoomPercent(page)).toBe(initialZoom);

  await page.mouse.wheel(0, -200);
  await page.getByRole('button', { name: 'Ajustar vista' }).click();
  expect(await getZoomPercent(page)).toBe(initialZoom);
});

test('pans with middle button and Space + primary drag but not with plain primary drag', async ({
  page,
}) => {
  const center = await canvasCenter(page);
  const initial = await getMarkerPosition(page);

  await page.getByTestId('select-tool').click();
  await page.mouse.move(center.x, center.y);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(center.x + 60, center.y + 40);
  await page.mouse.up({ button: 'left' });
  expect(await getMarkerPosition(page)).toEqual(initial);

  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(center.x + 110, center.y + 40);
  await page.mouse.up({ button: 'middle' });
  const afterMiddle = await getMarkerPosition(page);
  expect(afterMiddle.x).toBeCloseTo(initial.x + 50, 0);
  expect(afterMiddle.y).toBeCloseTo(initial.y, 0);

  await page.keyboard.down('Space');
  await page.mouse.move(center.x + 110, center.y + 40);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(center.x + 140, center.y + 70);
  await page.mouse.up({ button: 'left' });
  await page.keyboard.up('Space');
  const afterSpace = await getMarkerPosition(page);
  expect(afterSpace.x).toBeCloseTo(afterMiddle.x + 30, 0);
  expect(afterSpace.y).toBeCloseTo(afterMiddle.y + 30, 0);
});

test('shows exclusive drawers at 800x600 and keeps the canvas usable at 360x640', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Inspector' }).click();
  await expect(page.getByRole('dialog', { name: 'Inspector' })).toBeVisible();
  await expect(page.getByText('Sin selección')).toBeVisible();

  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Vista 3D' }).click();
  await expect(page.getByRole('dialog', { name: 'Vista 3D' })).toBeVisible();
  await expect(page.getByText('Sin selección')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 640 });
  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll).toBe(false);

  const canvas = page.getByTestId('paper-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-ready', 'true');
  expect(
    await page
      .locator('nav[aria-label="Herramientas"]')
      .evaluate((nav) => getComputedStyle(nav).flexDirection),
  ).toBe('row');
});
