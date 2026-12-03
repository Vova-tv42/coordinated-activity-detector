import { expect, test } from './fixtures';

const SOURCE_ID = 1;
const SOURCE_TITLE = 'Тестова група';
const GROUP_MEMBERS_TEXT = 'Alice, Bob';
const EVIDENCE_TEXT = 'Голосуйте за Петренка!';

test('аналітик відкриває сторінку доказів групи з картки джерела', async ({ page }) => {
  await page.goto(`/sources/${SOURCE_ID}`);
  await expect(page.getByText('Завантаження...')).toBeHidden();

  const sourceCard = page.locator('[data-slot="card"]').filter({ hasText: SOURCE_TITLE }).first();
  const groupRow = sourceCard.getByRole('row').filter({ hasText: GROUP_MEMBERS_TEXT });
  await expect(groupRow).toContainText('0.80');

  await groupRow.getByRole('link', { name: 'Переглянути' }).click();
  await page.waitForURL(new RegExp(`/sources/${SOURCE_ID}/findings/\\d+$`));

  const evidenceTitle = page.locator(
    "xpath=//div[@data-slot='card-title' and normalize-space()='Докази по групі']",
  );
  await expect(evidenceTitle).toBeVisible();

  const scoreBadge = page.locator('[data-slot="card-action"] [data-slot="badge"]').first();
  await expect(scoreBadge).toHaveText('Скор: 0.80');

  for (const memberName of ['Alice', 'Bob']) {
    const memberBadge = page.locator(
      `xpath=//div[@data-slot='card'][.//div[@data-slot='card-title' and normalize-space()='Докази по групі']]//*[@data-slot='badge' and normalize-space()='${memberName}']`,
    );
    await expect(memberBadge).toBeVisible();
  }

  const evidencePairs = page.locator('[data-slot="card"][data-size="sm"]');
  await expect(evidencePairs).toHaveCount(1);
  await expect(evidencePairs.first()).toContainText(EVIDENCE_TEXT);
});
