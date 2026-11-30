import { schemeTableau10 } from 'd3-scale-chromatic';
import type { SourceLiveData } from '@/db/snapshots';

// The last Tableau colour is grey, it would look like a participant outside any group
const GROUP_COLORS = schemeTableau10.slice(0, -1);

export type CoordinationGraphNode = {
  id: string;
  name: string;
  // null for a participant outside the current groups
  color: string | null;
};

export type CoordinationGraphLink = {
  source: string;
  target: string;
  value: number;
};

export type CoordinationGraphLegendItem = {
  findingId: number;
  color: string;
  memberNames: string[];
  score: number;
};

export type CoordinationGraphData = {
  nodes: CoordinationGraphNode[];
  links: CoordinationGraphLink[];
  legend: CoordinationGraphLegendItem[];
};

function findFreeColorIndex(preferredIndex: number, usedIndexes: Set<number>) {
  for (let shift = 0; shift < GROUP_COLORS.length; shift += 1) {
    const colorIndex = (preferredIndex + shift) % GROUP_COLORS.length;
    if (!usedIndexes.has(colorIndex)) {
      return colorIndex;
    }
  }
  return preferredIndex;
}

// A finding keeps its id while the group keeps its members, so the group keeps its colour between analyses
export function assignGroupColors(groups: SourceLiveData['groups']) {
  const colorByFindingId = new Map<number, string>();
  const usedColorIndexes = new Set<number>();
  const groupsByFindingId = [...groups].sort(
    (groupA, groupB) => groupA.findingId - groupB.findingId,
  );

  for (const group of groupsByFindingId) {
    const colorIndex = findFreeColorIndex(group.findingId % GROUP_COLORS.length, usedColorIndexes);
    usedColorIndexes.add(colorIndex);
    colorByFindingId.set(group.findingId, GROUP_COLORS[colorIndex]);
  }
  return colorByFindingId;
}

export function buildCoordinationGraph(
  groups: SourceLiveData['groups'],
  pairs: SourceLiveData['pairs'],
  edgeThreshold: number,
): CoordinationGraphData {
  const colorByFindingId = assignGroupColors(groups);
  const colorByParticipantId = new Map<number, string>();
  const legend: CoordinationGraphLegendItem[] = [];
  for (const group of groups) {
    const color = colorByFindingId.get(group.findingId) ?? GROUP_COLORS[0];
    for (const memberId of group.memberIds) {
      colorByParticipantId.set(memberId, color);
    }
    legend.push({
      findingId: group.findingId,
      color,
      memberNames: group.memberNames,
      score: group.score,
    });
  }

  // Nodes are keyed by participant id, because different people in a chat can share a name
  const nodesByParticipantId = new Map<number, CoordinationGraphNode>();
  const links: CoordinationGraphLink[] = [];

  function addNode(participantId: number, name: string) {
    nodesByParticipantId.set(participantId, {
      id: String(participantId),
      name,
      color: colorByParticipantId.get(participantId) ?? null,
    });
  }

  for (const pair of pairs) {
    const isGraphEdge = pair.score >= edgeThreshold;
    if (!isGraphEdge) {
      continue;
    }

    addNode(pair.participantAId, pair.participantAName);
    addNode(pair.participantBId, pair.participantBName);
    links.push({
      source: String(pair.participantAId),
      target: String(pair.participantBId),
      value: pair.score,
    });
  }

  return { nodes: [...nodesByParticipantId.values()], links, legend };
}
