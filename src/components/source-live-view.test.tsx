import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CoordinationTimelinePoint } from '@/components/coordination-timeline';
import { SourceLiveView } from '@/components/source-live-view';
import type { SourceLiveData } from '@/db/snapshots';

const sourceWithGroup: SourceLiveData = {
  source: { id: 4, title: 'Тестова група', kind: 'upload', isActive: true },
  thresholds: { keepThreshold: 0.2, edgeThreshold: 0.5 },
  snapshot: { id: 1, computedAt: '2026-11-25T12:15:00.000Z' },
  groups: [
    { id: 1, findingId: 7, score: 0.8, memberIds: [1, 2], memberNames: ['Олександр', 'Олександр'] },
  ],
  pairs: [
    {
      key: '1:2',
      participantAId: 1,
      participantBId: 2,
      participantAName: 'Олександр',
      participantBName: 'Олександр',
      signals: { text: 1, coactivity: 1, cosharing: 0 },
      score: 0.8,
    },
  ],
  recentMessages: [],
  findings: [
    {
      id: 7,
      detectedAt: '2026-11-25T12:10:00.000Z',
      score: 0.8,
      isCurrent: true,
      memberNames: ['Олександр', 'Олександр'],
    },
    {
      id: 5,
      detectedAt: '2026-11-25T11:40:00.000Z',
      score: 0.7,
      isCurrent: false,
      memberNames: ['Марія', 'Олександр'],
    },
  ],
};

const uploadTimeline: CoordinationTimelinePoint[] = [
  { windowEnd: '2026-11-25T12:05:00.000Z', maxScore: 0, flaggedParticipants: 0 },
  { windowEnd: '2026-11-25T12:10:00.000Z', maxScore: 0.8, flaggedParticipants: 2 },
];

describe('SourceLiveView', () => {
  it('рендериться на сервері разом з карткою графа, без доступу до window', () => {
    // Direct opening or reloading the page renders it on the server, where window does not exist
    const isServerEnvironment = typeof (globalThis as { window?: unknown }).window === 'undefined';

    const html = renderToString(<SourceLiveView initialData={sourceWithGroup} timeline={[]} />);

    expect(isServerEnvironment).toBe(true);
    expect(html).toContain('Граф координації');
    expect(html).toContain('Завантаження графа...');
  });

  it('показує під графом легенду з кольором, складом і скором групи', () => {
    const html = renderToString(<SourceLiveView initialData={sourceWithGroup} timeline={[]} />);
    // React separates neighbouring text parts with empty comments in server HTML
    const legendHtml = html
      .slice(html.indexOf('Граф координації'), html.indexOf('Журнал знахідок'))
      .replaceAll('<!-- -->', '');

    expect(legendHtml).toContain('Колір вершини відповідає групі з легенди');
    expect(legendHtml).toMatch(/background-color:#[0-9a-f]{6}/);
    expect(legendHtml).toContain('Олександр, Олександр');
    expect(legendHtml).toContain('Скор: 0.80');
  });

  it('показує таймлайн координації, коли для джерела є результати вікон', () => {
    const html = renderToString(
      <SourceLiveView initialData={sourceWithGroup} timeline={uploadTimeline} />,
    );

    expect(html).toContain('Таймлайн координації');
  });

  it('не показує таймлайн, коли джерело ще не аналізувалось ковзним вікном', () => {
    const html = renderToString(<SourceLiveView initialData={sourceWithGroup} timeline={[]} />);

    expect(html).not.toContain('Таймлайн координації');
  });

  it('показує журнал знахідок з поточними і минулими групами', () => {
    const html = renderToString(<SourceLiveView initialData={sourceWithGroup} timeline={[]} />);

    expect(html).toContain('Журнал знахідок');
    expect(html).toContain('Марія, Олександр');
    expect(html).toContain('Є зараз');
    expect(html).toContain('Була раніше');
  });

  it('веде на докази з кожного рядка журналу, у тому числі з минулої групи', () => {
    const html = renderToString(<SourceLiveView initialData={sourceWithGroup} timeline={[]} />);

    expect(html).toContain('href="/sources/4/findings/7"');
    expect(html).toContain('href="/sources/4/findings/5"');
  });

  it('пише, що знахідок немає, для джерела без них', () => {
    const html = renderToString(
      <SourceLiveView initialData={{ ...sourceWithGroup, findings: [] }} timeline={[]} />,
    );

    expect(html).toContain('Знахідок ще немає.');
  });
});
