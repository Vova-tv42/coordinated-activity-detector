import { describe, expect, it } from 'vitest';
import { calculateJaccardSimilarity } from './jaccard';
import {
  calculateMessageSimilarity,
  detectTextSimilarity,
  extractCharacterNgrams,
  extractWordStems,
} from './text-similarity';
import type { DetectorMessage } from './types';

describe('extractCharacterNgrams', () => {
  it('витягує всі 4-грами для тексту достатньої довжини', () => {
    const text = 'координація';
    const ngrams = extractCharacterNgrams(text);

    expect(Array.from(ngrams)).toEqual([
      'коор',
      'оорд',
      'орди',
      'рдин',
      'дина',
      'инац',
      'наці',
      'ація',
    ]);
  });

  it('повертає рівно одну 4-граму, якщо довжина дорівнює 4', () => {
    const text = 'тест';
    const ngrams = extractCharacterNgrams(text);

    expect(Array.from(ngrams)).toEqual(['тест']);
  });

  it('повертає порожню множину для тексту, коротшого за розмір n-грами', () => {
    const text = 'дія';
    const ngrams = extractCharacterNgrams(text);

    expect(ngrams.size).toBe(0);
  });
});

describe('extractWordStems', () => {
  it('зводить різні форми одного слова до однієї основи', () => {
    expect(extractWordStems('компанію компанією компанія')).toEqual(new Set(['комп']));
  });

  it('пропускає слова з двох літер', () => {
    expect(extractWordStems('я за те щоб перейти на')).toEqual(new Set(['щоб', 'пере']));
  });
});

describe('calculateMessageSimilarity', () => {
  function prepare(text: string) {
    return { ngrams: extractCharacterNgrams(text), wordStems: extractWordStems(text) };
  }

  it('бере більшу зі схожостей за символами і за основами слів', () => {
    const textA = 'збираємо підписи за перехід до затишного дому';
    const textB = 'давайте швидше збирати підписи за перехід на затишний дім';
    const characterSimilarity = calculateJaccardSimilarity(
      extractCharacterNgrams(textA),
      extractCharacterNgrams(textB),
    );

    const similarity = calculateMessageSimilarity(prepare(textA), prepare(textB));

    expect(similarity).toBeGreaterThan(characterSimilarity);
  });
});

describe('detectTextSimilarity', () => {
  const profile = {
    minTextLength: 12,
    simThreshold: 0.6,
  };

  it('повертає максимальний скор 1 для однакових текстів повідомлень', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'Це скоординована атака на систему' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 2, sentAt: new Date(), text: 'Це скоординована атака на систему' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.signalKind).toBe('text');
    expect(result.value).toBe(1);
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0].messageA.id).toBe(1);
    expect(result.evidence[0].messageB.id).toBe(2);
    expect(result.evidence[0].similarity).toBe(1);
  });

  it('виявляє перефразовані тексти з високим коефіцієнтом Жаккара', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'Терміново виходьте на центральну площу міста' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 2, sentAt: new Date(), text: 'Терміново виходьте на центральну площу нашого міста' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.value).toBeGreaterThanOrEqual(profile.simThreshold);
    expect(result.evidence).toHaveLength(1);
  });

  it('виявляє перефразування з іншим порядком і формами слів', () => {
    const messagesA: DetectorMessage[] = [
      {
        id: 1,
        sentAt: new Date(),
        text: 'Сусіди, пропоную перейти на керуючу компанію Затишний дім, у них найнижчий тариф',
      },
    ];
    const messagesB: DetectorMessage[] = [
      {
        id: 2,
        sentAt: new Date(),
        text: 'Сусіди, давайте перейдемо на компанію Затишний дім, тариф у них найнижчий',
      },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0].similarity).toBeGreaterThanOrEqual(profile.simThreshold);
  });

  it('не вважає схожими повідомлення на одну тему з різним змістом', () => {
    const messagesA: DetectorMessage[] = [
      {
        id: 1,
        sentAt: new Date(),
        text: 'Коли нарешті дадуть опалення? У квартирі вже шістнадцять градусів',
      },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 2, sentAt: new Date(), text: 'Батареї в мене теж холодні, діти сплять у куртках' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.value).toBe(0);
    expect(result.evidence).toHaveLength(0);
  });

  it('повертає 0 для абсолютно різних текстів', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'Сьогодні чудова сонячна погода у парку' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 2, sentAt: new Date(), text: 'Завтра відбудеться футбольний матч чемпіонату' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.value).toBe(0);
    expect(result.evidence).toHaveLength(0);
  });

  it('відсікає повідомлення, коротші за minTextLength', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'ок' },
      { id: 2, sentAt: new Date(), text: 'дякую' },
      { id: 3, sentAt: new Date(), text: '+1' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 4, sentAt: new Date(), text: 'ок' },
      { id: 5, sentAt: new Date(), text: 'дякую' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.value).toBe(0);
    expect(result.evidence).toHaveLength(0);
  });

  it('враховує лише повідомлення з довжиною, не меншою за minTextLength', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'ок' },
      { id: 2, sentAt: new Date(), text: 'Спільне координоване довге повідомлення' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 3, sentAt: new Date(), text: 'Спільне координоване довге повідомлення' },
      { id: 4, sentAt: new Date(), text: 'дякую' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.value).toBe(1);
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0].messageA.id).toBe(2);
    expect(result.evidence[0].messageB.id).toBe(3);
  });

  it('коректно ділить на мінімальну кількість валідних повідомлень двох учасників', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'Перше довге спільне повідомлення для перевірки' },
      { id: 2, sentAt: new Date(), text: 'Сьогодні вранці була чудова сонячна погода' },
    ];
    const messagesB: DetectorMessage[] = [
      { id: 3, sentAt: new Date(), text: 'Перше довге спільне повідомлення для перевірки' },
      { id: 4, sentAt: new Date(), text: 'Хто знає, коли відкриють новий басейн?' },
      { id: 5, sentAt: new Date(), text: 'Ввечері дивимось футбол у спортбарі' },
    ];

    const result = detectTextSimilarity(messagesA, messagesB, profile);

    expect(result.evidence).toHaveLength(1);
    // 1 збіг / min(2, 3) = 1 / 2 = 0.5
    expect(result.value).toBe(0.5);
  });

  it('повертає 0, якщо у будь-кого з учасників немає повідомлень', () => {
    const messagesA: DetectorMessage[] = [
      { id: 1, sentAt: new Date(), text: 'Довге повідомлення без пари' },
    ];

    const result = detectTextSimilarity(messagesA, [], profile);

    expect(result.value).toBe(0);
    expect(result.evidence).toHaveLength(0);
  });

  it('використовує параметри з профілю замість жорстко зашитих значень', () => {
    const customProfile = {
      minTextLength: 6,
      simThreshold: 0.9,
    };

    const messagesA: DetectorMessage[] = [{ id: 1, sentAt: new Date(), text: 'привіт усім' }];
    const messagesB: DetectorMessage[] = [{ id: 2, sentAt: new Date(), text: 'привіт усім' }];

    const result = detectTextSimilarity(messagesA, messagesB, customProfile);

    expect(result.value).toBe(1);
    expect(result.evidence).toHaveLength(1);
  });
});
