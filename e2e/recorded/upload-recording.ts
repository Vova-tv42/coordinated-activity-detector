import { expect, test } from '@playwright/test';

test.use({
  storageState: 'e2e/.data/codegen-session.json',
});

test('test', async ({ page }) => {
  await page.goto('http://localhost:3100/');
  await page.getByRole('link', { name: 'Завантажити лог' }).click();
  await page.getByRole('button', { name: 'Файл з логом' }).click();
  await page.getByRole('button', { name: 'Файл з логом' }).setInputFiles('copy-paste-farm.json');
  await page.getByRole('combobox', { name: 'Профіль аналізу' }).click();
  await page.getByLabel('Стандартний').getByText('Стандартний').click();
  await page.getByRole('button', { name: 'Завантажити' }).click();
  await expect(page.getByText('Таймлайн координації')).toBeVisible();
  await page.getByRole('link', { name: 'Джерела' }).click();
  await expect(page.getByRole('table')).toContainText('Житомир - новини та обговорення');
});
