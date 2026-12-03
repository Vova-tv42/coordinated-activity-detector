import { expect, test } from './fixtures';
import { E2E_TELEGRAM_WEBHOOK_SECRET } from './settings';

const SOURCE_ID = 1;
const TELEGRAM_CHAT = { id: -100123, type: 'supergroup', title: 'Тестова група' };
const COORDINATED_TEXT = 'Терміново поширюйте це важливе повідомлення серед усіх знайомих!';

function createWebhookUpdate(
  updateId: number,
  messageId: number,
  userId: number,
  firstName: string,
  sentAtSec: number,
) {
  return {
    update_id: updateId,
    message: {
      message_id: messageId,
      date: sentAtSec,
      chat: TELEGRAM_CHAT,
      from: { id: userId, is_bot: false, first_name: firstName },
      text: COORDINATED_TEXT,
    },
  };
}

test('після повідомлень через вебхук через 5 с зʼявляється група без перезавантаження', async ({
  page,
}) => {
  await page.goto(`/sources/${SOURCE_ID}`);
  await expect(page.getByText('Завантаження...')).toBeHidden();

  const sourceCard = page
    .locator('[data-slot="card"]')
    .filter({ hasText: 'Тестова група' })
    .first();
  const liveBadge = sourceCard.locator('[data-slot="card-action"] [data-slot="badge"]', {
    hasText: 'Наживо',
  });
  await expect(liveBadge).toBeVisible();
  await expect(page.getByText('Olena, Taras')).toHaveCount(0);

  await page.evaluate(() => {
    (window as Window & { __e2eNoReload?: boolean }).__e2eNoReload = true;
  });

  const sentAtSec = Math.floor(Date.now() / 1000);
  const webhookHeaders = { 'x-telegram-bot-api-secret-token': E2E_TELEGRAM_WEBHOOK_SECRET };

  const firstResponse = await page.request.post('/api/telegram/webhook', {
    headers: webhookHeaders,
    data: createWebhookUpdate(5001, 5001, 9001, 'Olena', sentAtSec),
  });
  const secondResponse = await page.request.post('/api/telegram/webhook', {
    headers: webhookHeaders,
    data: createWebhookUpdate(5002, 5002, 9002, 'Taras', sentAtSec),
  });
  expect(firstResponse.status()).toBe(200);
  expect(secondResponse.status()).toBe(200);

  const liveResponsePromise = page.waitForResponse(
    async (response) => {
      const isLiveEndpoint =
        response.url().endsWith(`/api/sources/${SOURCE_ID}/live`) && response.status() === 200;
      if (!isLiveEndpoint) {
        return false;
      }
      const body = await response.text();
      return body.includes('Olena');
    },
    { timeout: 15_000 },
  );

  await liveResponsePromise;

  const newGroupRow = page.locator(
    "xpath=//div[@data-slot='card'][.//div[@data-slot='card-title' and normalize-space()='Тестова група']]//tr[contains(., 'Olena, Taras')]",
  );
  await expect(newGroupRow).toBeVisible();
  await expect(newGroupRow).toContainText('0.80');
  await expect(newGroupRow.getByRole('link', { name: 'Переглянути' })).toBeVisible();

  const isSamePageSession = await page.evaluate(
    () => (window as Window & { __e2eNoReload?: boolean }).__e2eNoReload === true,
  );
  expect(isSamePageSession).toBe(true);
});
