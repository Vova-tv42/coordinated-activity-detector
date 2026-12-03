import { test } from '@playwright/test';

test.use({
  storageState: 'e2e/.data/codegen-session.json',
});

test('test', async ({ page }) => {
  await page.goto('http://localhost:3100/');
  await page.getByRole('link', { name: 'Тестова група' }).click();
  await page.getByText('Граф координації').click();
  await page.getByRole('link', { name: 'Переглянути' }).first().click();
  await page.getByText('Голосуйте за Петренка!').first().click();
  await page.getByRole('link', { name: 'До джерела' }).click();
  await page.getByRole('link', { name: 'До списку джерел' }).click();
  await page.getByRole('link', { name: 'Демо-чат' }).click();
});
