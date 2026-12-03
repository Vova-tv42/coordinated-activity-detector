import { expect, test } from './fixtures';

const GOLDEN_LOG_PATH = 'src/golden-dataset/copy-paste-farm.json';
const GOLDEN_LOG_SOURCE_NAME = 'Житомир - новини та обговорення';

const INVALID_CHAT_LOG = {
  sourceName: '',
  messages: [{ author: 'alice', at: '10.09.2026 12:00', text: 'Привіт' }],
};

test('лог з golden-набору створює нове джерело з графіком таймлайну', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Завантажити лог' }).click();
  await page.waitForURL('**/upload');

  await page.getByLabel('Файл з логом').setInputFiles(GOLDEN_LOG_PATH);

  // Wait: the form sends the file with fetch and opens the new source only after the answer
  const uploadResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/api/upload'),
  );
  // XPath locator: the submit button found by its text
  await page.locator("xpath=//button[normalize-space()='Завантажити']").click();
  const uploadResponse = await uploadResponsePromise;
  expect(uploadResponse.status()).toBe(201);

  await page.waitForURL(/\/sources\/\d+$/);
  // CSS locator: Next keeps the previous page in the DOM, hidden, so only visible titles count
  await expect(
    page.locator('[data-slot="card-title"]').filter({ visible: true }).first(),
  ).toHaveText(GOLDEN_LOG_SOURCE_NAME);
  await expect(page.getByText('Таймлайн координації')).toBeVisible();
  await expect(page.locator('[data-slot="chart"] svg').first()).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Джерела' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('link', { name: GOLDEN_LOG_SOURCE_NAME })).toBeVisible();
});

test('файл з помилками показує повідомлення українською і не створює джерело', async ({ page }) => {
  await page.goto('/upload');

  await page.getByLabel('Файл з логом').setInputFiles({
    name: 'invalid-log.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(INVALID_CHAT_LOG)),
  });
  await page.getByRole('button', { name: 'Завантажити' }).click();

  // Wait: the alert appears after the server answers with the list of errors
  await expect(page.getByText('Файл не прийнято')).toBeVisible();
  // XPath locator: one list item per validation error
  const errorItems = page.locator("xpath=//div[@data-slot='alert-description']//li");
  await expect(errorItems).toHaveText([
    'Поле "sourceName" не може бути порожнім.',
    /^Повідомлення №1: поле "at" має бути датою у форматі ISO 8601/,
  ]);

  await expect(page.getByLabel('Файл з логом')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/upload$/);
});

test('без сесії сторінка завантаження перенаправляє на вхід', async ({ page, context }) => {
  await context.clearCookies();

  await page.goto('/upload');

  await page.waitForURL('**/login');
  await expect(page).toHaveURL(/\/login$/);
  // XPath locator: the login card title
  await expect(page.locator("xpath=//div[@data-slot='card-title']")).toHaveText(
    'Coordination Detector',
  );
  await expect(page.getByRole('button', { name: 'Увійти через Google' })).toBeVisible();

  // The upload API is closed too, not only the page
  const uploadResponse = await page.request.post('/api/upload', { maxRedirects: 0 });
  expect(uploadResponse.status()).toBe(307);
  expect(uploadResponse.headers().location).toMatch(/\/login$/);
});
