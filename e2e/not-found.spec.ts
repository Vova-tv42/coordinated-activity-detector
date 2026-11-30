import { expect, test } from './fixtures';

const MISSING_SOURCE_PATH = '/sources/999';
// Chrome reports the theme's white --background in the lab color space
const LIGHT_PANEL_BACKGROUND = 'lab(100 0 0)';

// The default Next 404 page turned the body black only for a dark system theme
test.use({ colorScheme: 'dark' });

test('сторінка 404 має оформлення панелі і не змінює вигляд інших сторінок', async ({ page }) => {
  await page.goto(MISSING_SOURCE_PATH);

  await expect(page.locator('[data-slot="card-title"]').filter({ visible: true })).toHaveText(
    'Сторінку не знайдено',
  );
  await expect(page.getByRole('navigation')).toHaveCount(1);
  await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_PANEL_BACKGROUND);

  await page.getByRole('navigation').getByRole('link', { name: 'Джерела' }).click();
  await page.waitForURL((url) => url.pathname === '/');

  await expect(page.locator('[data-slot="card-title"]').filter({ visible: true })).toHaveText(
    'Джерела',
  );
  await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_PANEL_BACKGROUND);
});

test('невідома адреса показує ту саму сторінку 404 з посиланням на джерела', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);

  await expect(page.getByText('Сторінку не знайдено')).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(1);
  await page.getByRole('main').getByRole('link', { name: 'До списку джерел' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_PANEL_BACKGROUND);
});
