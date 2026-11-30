import { test } from '@playwright/test';

test.use({
  storageState: 'e2e/.data/codegen-session.json',
});

test('test', async ({ page }) => {
  await page.goto('http://localhost:3100/');
  await page.getByRole('link', { name: 'Демо-чат' }).click();
  await page.getByRole('link', { name: 'Параметри аналізу' }).click();
  await page.getByRole('button', { name: 'Зберегти' }).click();
  await page.getByRole('link', { name: 'Завантажити лог' }).click();
  await page.getByRole('link', { name: 'Метрики' }).click();
  await page.getByRole('link', { name: 'Адміністратори' }).click();
});
