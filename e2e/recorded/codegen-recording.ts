// Generated with Playwright Studio (https://codenect.net)
// Macro recording of the deployed app (assignment step 2). It needs a Google session in the browser,
// so it is kept as a reference and is not part of the automated run (playwright.config.ts only runs *.spec.ts)
import { test } from '@playwright/test';

test('test', async ({ page }) => {
  await page.goto('https://coordinated-activity-detector.fly.dev/');
  await page.getByRole('link', { name: 'НЕКИТ ТИМЛИД МИША' }).click();
  await page.getByRole('link', { name: 'Параметри аналізу' }).click();
  await page.locator('div.flex:nth-of-type(1) > a.group/button').click();
  await page.getByRole('link', { name: 'НЕКИТ ТИМЛИД МИША' }).click();
  await page.getByRole('link', { name: 'Метрики' }).click();
  await page.getByRole('link', { name: 'Адміністратори' }).click();
});
