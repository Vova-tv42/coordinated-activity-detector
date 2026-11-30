import { schemeTableau10 } from 'd3-scale-chromatic';
import { describe, expect, it } from 'vitest';
import type { SourceLiveData } from '@/db/snapshots';
import { assignGroupColors, buildCoordinationGraph } from '@/lib/coordination-graph';

type Participant = { id: number; name: string };

const alice = { id: 1, name: 'Alice' };
const bob = { id: 2, name: 'Bob' };
const carol = { id: 3, name: 'Carol' };
const dave = { id: 4, name: 'Dave' };

function createPair(
  participantA: Participant,
  participantB: Participant,
  score: number,
): SourceLiveData['pairs'][number] {
  return {
    key: `${participantA.id}:${participantB.id}`,
    participantAId: participantA.id,
    participantBId: participantB.id,
    participantAName: participantA.name,
    participantBName: participantB.name,
    signals: { text: score, coactivity: 0, cosharing: 0 },
    score,
  };
}

function createGroup(id: number, score: number, members: Participant[], findingId = id) {
  return {
    id,
    findingId,
    score,
    memberIds: members.map((member) => member.id),
    memberNames: members.map((member) => member.name),
  };
}

describe('buildCoordinationGraph', () => {
  it('повертає порожній граф, якщо немає пар', () => {
    const graph = buildCoordinationGraph([], [], 0.5);

    expect(graph).toEqual({ nodes: [], links: [], legend: [] });
  });

  it('відфільтровує пари зі скором нижче edgeThreshold', () => {
    const pairs = [createPair(alice, bob, 0.49), createPair(bob, carol, 0.5)];
    const groups = [createGroup(10, 0.5, [bob, carol])];

    const graph = buildCoordinationGraph(groups, pairs, 0.5);

    expect(graph.links).toEqual([{ source: '2', target: '3', value: 0.5 }]);
    const groupColor = graph.legend[0].color;
    expect(graph.nodes).toEqual([
      { id: '2', name: 'Bob', color: groupColor },
      { id: '3', name: 'Carol', color: groupColor },
    ]);
  });

  it('фарбує вершини різних груп у різні кольори', () => {
    const groups = [createGroup(1, 0.9, [alice, bob]), createGroup(2, 0.7, [carol, dave])];
    const pairs = [createPair(alice, bob, 0.9), createPair(carol, dave, 0.7)];

    const graph = buildCoordinationGraph(groups, pairs, 0.5);

    const [firstGroupColor, secondGroupColor] = graph.legend.map((item) => item.color);
    expect(firstGroupColor).not.toBe(secondGroupColor);
    expect(graph.nodes).toEqual([
      { id: '1', name: 'Alice', color: firstGroupColor },
      { id: '2', name: 'Bob', color: firstGroupColor },
      { id: '3', name: 'Carol', color: secondGroupColor },
      { id: '4', name: 'Dave', color: secondGroupColor },
    ]);
    expect(graph.links).toEqual([
      { source: '1', target: '2', value: 0.9 },
      { source: '3', target: '4', value: 0.7 },
    ]);
  });

  it('описує в легенді колір, склад і скор кожної групи', () => {
    const groups = [createGroup(1, 0.9, [alice, bob]), createGroup(2, 0.7, [carol, dave])];
    const pairs = [createPair(alice, bob, 0.9), createPair(carol, dave, 0.7)];

    const graph = buildCoordinationGraph(groups, pairs, 0.5);

    expect(graph.legend).toEqual([
      { findingId: 1, color: expect.any(String), memberNames: ['Alice', 'Bob'], score: 0.9 },
      { findingId: 2, color: expect.any(String), memberNames: ['Carol', 'Dave'], score: 0.7 },
    ]);
  });

  it('лишає вершину без кольору групи, якщо учасника не знайдено серед груп', () => {
    const pairs = [createPair(alice, bob, 0.8)];

    const graph = buildCoordinationGraph([], pairs, 0.5);

    expect(graph.nodes).toEqual([
      { id: '1', name: 'Alice', color: null },
      { id: '2', name: 'Bob', color: null },
    ]);
  });

  it('показує різних учасників з однаковим імʼям окремими вузлами', () => {
    const firstOleksandr = { id: 5, name: 'Олександр' };
    const secondOleksandr = { id: 6, name: 'Олександр' };
    const groups = [
      createGroup(1, 0.9, [firstOleksandr, alice]),
      createGroup(2, 0.8, [secondOleksandr, bob]),
    ];
    const pairs = [createPair(firstOleksandr, alice, 0.9), createPair(secondOleksandr, bob, 0.8)];

    const graph = buildCoordinationGraph(groups, pairs, 0.5);

    expect(graph.nodes).toHaveLength(4);
    const [firstGroupColor, secondGroupColor] = graph.legend.map((item) => item.color);
    expect(graph.nodes.filter((node) => node.name === 'Олександр')).toEqual([
      { id: '5', name: 'Олександр', color: firstGroupColor },
      { id: '6', name: 'Олександр', color: secondGroupColor },
    ]);
    expect(graph.links).toEqual([
      { source: '5', target: '1', value: 0.9 },
      { source: '6', target: '2', value: 0.8 },
    ]);
  });

  it('додає учасника, що є в кількох парах, лише один раз', () => {
    const pairs = [createPair(alice, bob, 0.9), createPair(alice, carol, 0.7)];

    const graph = buildCoordinationGraph([createGroup(1, 0.8, [alice, bob, carol])], pairs, 0.5);

    expect(graph.nodes.map((node) => node.id)).toEqual(['1', '2', '3']);
  });
});

describe('assignGroupColors', () => {
  it('лишає групі той самий колір після нового аналізу, хоча номер групи снапшота змінився', () => {
    const firstAnalysisGroup = createGroup(11, 0.8, [alice, bob], 7);
    const nextAnalysisGroup = createGroup(25, 0.85, [alice, bob], 7);

    expect(assignGroupColors([nextAnalysisGroup]).get(7)).toBe(
      assignGroupColors([firstAnalysisGroup]).get(7),
    );
  });

  it('дає різні кольори групам, номери знахідок яких припадають на той самий колір', () => {
    const paletteSize = schemeTableau10.length - 1;
    const groups = [
      createGroup(1, 0.8, [alice, bob], 3),
      createGroup(2, 0.8, [carol, dave], 3 + paletteSize),
    ];

    const colors = assignGroupColors(groups);

    expect(colors.get(3)).not.toBe(colors.get(3 + paletteSize));
  });

  it('не використовує сірий колір палітри, щоб група не виглядала як учасник без групи', () => {
    const groups = Array.from({ length: schemeTableau10.length }, (_, index) =>
      createGroup(index + 1, 0.8, [alice, bob], index + 1),
    );

    const colors = [...assignGroupColors(groups).values()];

    expect(colors).not.toContain(schemeTableau10.at(-1));
  });
});
