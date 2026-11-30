import { expect, test } from './fixtures';
import { E2E_ADMIN_EMAIL } from './settings';

const NEW_ADMIN_EMAIL = 'analyst@example.test';

test('адміністратор додає і видаляє іншого адміністратора', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Адміністратори' }).click();
  await page.waitForURL('**/admins');

  // XPath locator: the table row whose first cell holds the email
  const currentAdminRow = page.locator(`xpath=//tr[td[1][normalize-space()='${E2E_ADMIN_EMAIL}']]`);
  await expect(currentAdminRow).toBeVisible();
  // Nobody can remove themselves, so the current admin's row has no delete button
  await expect(page.getByRole('button', { name: `Видалити ${E2E_ADMIN_EMAIL}` })).toHaveCount(0);

  // Locator by placeholder for the email field
  const emailInput = page.getByPlaceholder('name@gmail.com');
  await emailInput.fill(NEW_ADMIN_EMAIL);
  await page.getByRole('button', { name: 'Додати' }).click();

  // Wait: the server action answers with an alert. Next's route announcer is an alert too,
  // so the form's alert is found by its data-slot
  const formAlert = page.locator('[data-slot="alert"]');
  await expect(formAlert).toHaveText(`${NEW_ADMIN_EMAIL} тепер може входити в панель.`);

  const newAdminRow = page.locator(`xpath=//tr[td[1][normalize-space()='${NEW_ADMIN_EMAIL}']]`);
  await expect(newAdminRow).toBeVisible();
  await expect(newAdminRow.locator('td').nth(1)).toHaveText(E2E_ADMIN_EMAIL);

  // Adding the same address again is rejected and the field is marked invalid
  await emailInput.fill(NEW_ADMIN_EMAIL);
  await page.getByRole('button', { name: 'Додати' }).click();
  await expect(formAlert).toHaveText('Ця адреса вже має доступ до панелі.');
  await expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.locator(`xpath=//tr[td[1][normalize-space()='${NEW_ADMIN_EMAIL}']]`),
  ).toHaveCount(1);

  await page.getByRole('button', { name: `Видалити ${NEW_ADMIN_EMAIL}` }).click();

  // Wait: the row disappears once the page revalidates after the delete action
  await expect(newAdminRow).toBeHidden();
  await expect(currentAdminRow).toBeVisible();
});
