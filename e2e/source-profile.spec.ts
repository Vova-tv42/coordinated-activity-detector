import { expect, test } from './fixtures';

// The Telegram group from src/db/test-data.sql. Only active Telegram sources poll live data,
// and it uses the default "Стандартний" profile with edge threshold 0.5
const SOURCE_ID = 1;
const SOURCE_TITLE = 'Тестова група';

test('аналітик відкриває джерело і змінює параметри аналізу', async ({ page }) => {
  await page.goto('/');

  // Locator by role and accessible name, waits until the Suspense table replaces the fallback
  await expect(page.getByText('Завантаження...')).toBeHidden();
  await page.getByRole('link', { name: SOURCE_TITLE }).click();

  // Wait: the URL changes and the page starts polling live data for this source
  await page.waitForURL(`**/sources/${SOURCE_ID}`);
  const liveDataResponse = await page.waitForResponse((response) =>
    response.url().endsWith(`/api/sources/${SOURCE_ID}/live`),
  );
  expect(liveDataResponse.status()).toBe(200);

  // CSS locator: shadcn card titles are divs marked with data-slot, not headings.
  // Next keeps the previous page in the DOM, hidden, so only visible titles count
  await expect(
    page.locator('[data-slot="card-title"]').filter({ visible: true }).first(),
  ).toHaveText(SOURCE_TITLE);

  await page.getByRole('link', { name: 'Параметри аналізу' }).click();
  await page.waitForURL(`**/sources/${SOURCE_ID}/profile`);
  await expect(
    page.locator('[data-slot="card-description"]').filter({ visible: true }),
  ).toContainText(`${SOURCE_TITLE} - профіль «Стандартний»`);

  // XPath locator: the input that follows its label inside the same field wrapper
  const edgeThresholdInput = page.locator(
    "xpath=//label[normalize-space()='Поріг ребра графа']/following-sibling::input",
  );
  await expect(edgeThresholdInput).toHaveValue('0.5');
  await expect(edgeThresholdInput).toHaveAttribute('max', '1');

  await page.getByLabel('Поріг ребра графа').fill('0.65');
  await page.getByRole('button', { name: 'Зберегти' }).click();

  // The server action redirects back to the source page after saving
  await page.waitForURL(`**/sources/${SOURCE_ID}`);
  await expect(page).toHaveURL(new RegExp(`/sources/${SOURCE_ID}$`));

  await page.goto(`/sources/${SOURCE_ID}/profile`);
  await expect(page.getByLabel('Поріг ребра графа')).toHaveValue('0.65');
  await expect(page.getByLabel('Поріг збереження пари')).toHaveValue('0.2');

  // Put the default back, so repeated runs against the same server start from the seeded value
  await page.getByLabel('Поріг ребра графа').fill('0.5');
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await page.waitForURL(`**/sources/${SOURCE_ID}`);
});
