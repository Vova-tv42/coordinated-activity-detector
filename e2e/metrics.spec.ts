import { readdirSync } from 'node:fs';
import { expect, test } from './fixtures';

const GOLDEN_DATASET_FOLDER = 'src/golden-dataset';

// The report lists logs sorted by name, while readdirSync order depends on the file system
const goldenLogFileNames = readdirSync(GOLDEN_DATASET_FOLDER)
  .filter((fileName) => fileName.endsWith('.json'))
  .sort();

function parseCount(cellText: string) {
  return Number(cellText.trim());
}

test('сторінка метрик показує результат для кожного еталонного логу', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Метрики' }).click();

  // Wait: the report is computed on the server behind a Suspense fallback
  await page.waitForURL('**/metrics');
  await expect(page.getByText('Обчислення метрик...')).toBeHidden({ timeout: 60_000 });

  await expect(page.getByText('Якість детекції (Golden Dataset)')).toBeVisible();
  await expect(page.getByText(`для ${goldenLogFileNames.length} еталонних логів`)).toBeVisible();
  await expect(page.getByText(/Поріг F1 >= 0\.80 пройдено|Нижче порогу F1 0\.80/)).toBeVisible();

  // Next keeps the previous page's table in the DOM, hidden, so the locators start from this report's table
  const reportTable = page.getByRole('table').filter({ hasText: 'Precision' });

  // XPath locator: one body row per golden log file, sorted by file name
  const logRows = reportTable.locator('xpath=./tbody/tr');
  await expect(logRows).toHaveCount(goldenLogFileNames.length);
  await expect(logRows.locator('xpath=./td[1]')).toHaveText(goldenLogFileNames);

  // CSS locator: the totals row is the table footer
  const totalCells = reportTable.locator('tfoot tr td');
  await expect(totalCells.first()).toHaveText('Усього');

  // Value checks: totals equal the sum of the rows, and F1 is a share
  const rowTruePositives = await logRows.locator('xpath=./td[2]').allInnerTexts();
  const sumOfRowTruePositives = rowTruePositives
    .map(parseCount)
    .reduce((sum, count) => sum + count);
  expect(parseCount(await totalCells.nth(1).innerText())).toBe(sumOfRowTruePositives);

  const totalF1 = Number(await totalCells.nth(6).innerText());
  expect(totalF1).toBeGreaterThanOrEqual(0);
  expect(totalF1).toBeLessThanOrEqual(1);
});
