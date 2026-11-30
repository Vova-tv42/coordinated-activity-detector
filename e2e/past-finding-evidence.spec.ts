import { expect, test } from './fixtures';

const SOURCE_NAME = 'Минула ферма';
const FARM_BOTS = ['bot_oleh', 'bot_iryna', 'bot_petro'];
const FARM_POSTS = [
  'Голосуйте за кандидата Петренка на виборах у неділю',
  'Петренко - єдиний чесний кандидат, підтримайте його',
  'Приходьте на мітинг за Петренка о шостій на площі',
];

// Three bots copy each other at 10:00-10:13, then two hours of ordinary chat,
// so the last 30 minute window no longer holds the farm and its finding becomes a past one
function createPastFarmLog() {
  const farmMessages = FARM_POSTS.flatMap((text, postIndex) =>
    FARM_BOTS.map((author, botIndex) => ({
      author,
      at: new Date(Date.UTC(2026, 9, 1, 10, postIndex * 5 + botIndex, botIndex * 15)).toISOString(),
      text,
    })),
  );
  const laterChat = [
    {
      author: 'maria',
      at: '2026-10-01T10:20:00Z',
      text: 'Хтось знає, коли відкриється бібліотека?',
    },
    {
      author: 'andrii',
      at: '2026-10-01T12:30:00Z',
      text: "Бібліотека вже працює з дев'ятої ранку",
    },
    { author: 'maria', at: '2026-10-01T12:40:00Z', text: 'Дякую, тоді піду туди після обіду' },
  ];
  return { sourceName: SOURCE_NAME, messages: [...farmMessages, ...laterChat] };
}

test('аналітик відкриває докази групи, якої вже немає в останньому аналізі', async ({ page }) => {
  await page.goto('/upload');
  await page.getByLabel('Файл з логом').setInputFiles({
    name: 'past-farm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(createPastFarmLog())),
  });
  await page.getByRole('button', { name: 'Завантажити' }).click();

  // Wait: after the sliding window analysis the form opens the new source page
  await page.waitForURL(/\/sources\/\d+$/);

  const journal = page.locator('[data-slot="card"]').filter({ hasText: 'Журнал знахідок' });
  const pastFarmRow = journal
    .getByRole('row')
    .filter({ hasText: 'bot_iryna, bot_oleh, bot_petro' });
  await expect(pastFarmRow).toContainText('Була раніше');

  await pastFarmRow.getByRole('link', { name: 'Переглянути' }).click();
  await page.waitForURL(/\/sources\/\d+\/findings\/\d+$/);

  await expect(
    page.locator('[data-slot="card-description"]').filter({ visible: true }).first(),
  ).toContainText(`${SOURCE_NAME} - виявлено`);
  await expect(page.getByText('в останньому аналізі групи вже немає')).toBeVisible();

  // Every bot posted each text, so each post gives an evidence pair for every two bots
  const botPairCount = (FARM_BOTS.length * (FARM_BOTS.length - 1)) / 2;
  const evidencePairCards = page.locator('[data-slot="card"][data-size="sm"]');
  await expect(evidencePairCards).toHaveCount(FARM_POSTS.length * botPairCount);
  await expect(evidencePairCards.first()).toContainText(FARM_POSTS[0]);
});
