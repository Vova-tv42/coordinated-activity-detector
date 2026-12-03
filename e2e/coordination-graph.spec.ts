import { expect, test } from './fixtures';

test('картка графа координації показує граф із легендою та порожній стан', async ({ page }) => {
  await page.goto('/sources/1');
  await expect(page.getByText('Завантаження...')).toBeHidden();

  const graphCard = page.locator(
    "xpath=//div[@data-slot='card'][.//div[@data-slot='card-title' and normalize-space()='Граф координації']]",
  );
  await expect(graphCard).toBeVisible();
  await expect(graphCard.locator('[data-slot="card-description"]')).toContainText(
    'скору пари від 0.50',
  );

  const graphCanvas = graphCard.locator('canvas');
  await expect(graphCanvas).toBeVisible();
  const canvasBox = await graphCanvas.boundingBox();
  expect(canvasBox?.width ?? 0).toBeGreaterThan(0);
  expect(canvasBox?.height ?? 0).toBeGreaterThan(0);

  const legendItems = graphCard.locator('ul li');
  await expect(legendItems).toHaveCount(1);
  await expect(legendItems.first()).toContainText('Alice, Bob');
  await expect(legendItems.first()).toContainText('Скор: 0.80');

  await page.getByRole('link', { name: 'До списку джерел' }).click();
  await page.waitForURL('/');
  await page.getByRole('link', { name: 'Демо-чат' }).click();
  await page.waitForURL('/sources/2');

  await expect(graphCard.getByText("Зв'язків для побудови графа немає.")).toBeVisible();
});
