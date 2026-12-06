import { and, asc, desc, eq, gt, isNotNull, lte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { AppDatabase } from '@/db/connection';
import { findSourceProfile } from '@/db/profiles';
import {
  evidence,
  findingMembers,
  findings,
  groupMembers,
  messages,
  pairSignals,
  participants,
  snapshotGroups,
  snapshots,
  sources,
} from '@/db/schema';
import { findSource, findSourceWithCounts, listRecentMessages } from '@/db/sources';
import {
  analyzeCoordinationFromMessages,
  calculatePairScore,
  createGroupKey,
  type ScoreWeightsProfile,
} from '@/detection/detectors';

const MS_IN_MINUTE = 60_000;
const RECENT_MESSAGES_LIMIT = 100;
const SIGNAL_KINDS = ['text', 'coactivity', 'cosharing'] as const;

type SignalKind = (typeof SIGNAL_KINDS)[number];

type SnapshotGroupView = {
  id: number;
  findingId: number;
  score: number;
  memberIds: number[];
  memberNames: string[];
};

type FindingView = {
  id: number;
  detectedAt: Date;
  score: number;
  isCurrent: boolean;
  memberNames: string[];
};

type SnapshotPairView = {
  key: string;
  participantAId: number;
  participantBId: number;
  participantAName: string;
  participantBName: string;
  signals: Record<SignalKind, number>;
};

function selectWindowMessages(database: AppDatabase, sourceId: number, windowEnd: Date) {
  const profile = findSourceProfile(database, sourceId);
  if (!profile) {
    throw new Error(`Source ${sourceId} does not exist`);
  }

  const earliestWindowStart = new Date(windowEnd.getTime() - profile.windowMinutes * MS_IN_MINUTE);
  const windowMessages = database
    .select({
      id: messages.id,
      participantId: messages.participantId,
      sentAt: messages.sentAt,
      text: messages.text,
      normalizedText: messages.normalizedText,
    })
    .from(messages)
    .where(
      and(
        eq(messages.sourceId, sourceId),
        gt(messages.sentAt, earliestWindowStart),
        lte(messages.sentAt, windowEnd),
      ),
    )
    .orderBy(desc(messages.sentAt), desc(messages.id))
    .limit(profile.windowMaxMessages)
    .all();

  const oldestMessage = windowMessages.at(-1);
  const isCutByMessageLimit = windowMessages.length === profile.windowMaxMessages;
  const windowStart =
    isCutByMessageLimit && oldestMessage ? oldestMessage.sentAt : earliestWindowStart;

  return { profile, windowMessages, windowStart };
}

export function analyzeSource(database: AppDatabase, sourceId: number, windowEnd: Date) {
  const { profile, windowMessages, windowStart } = selectWindowMessages(
    database,
    sourceId,
    windowEnd,
  );
  const analysis = analyzeCoordinationFromMessages(windowMessages, profile);

  database.transaction((transaction) => {
    const findingIdsByGroupKey = new Map(
      transaction
        .select({ id: findings.id, groupKey: findings.groupKey })
        .from(findings)
        .where(and(eq(findings.sourceId, sourceId), isNotNull(findings.snapshotGroupId)))
        .all()
        .map((finding) => [finding.groupKey, finding.id]),
    );

    transaction.delete(snapshots).where(eq(snapshots.sourceId, sourceId)).run();
    const snapshot = transaction
      .insert(snapshots)
      .values({ sourceId, computedAt: windowEnd, windowStart, windowEnd })
      .returning({ id: snapshots.id })
      .get();

    for (const pair of analysis.retainedPairs) {
      transaction
        .insert(pairSignals)
        .values(
          SIGNAL_KINDS.map((signalKind) => ({
            snapshotId: snapshot.id,
            participantAId: Number(pair.participantAId),
            participantBId: Number(pair.participantBId),
            signalKind,
            value: pair.signals[signalKind].value,
          })),
        )
        .run();
    }

    for (const group of analysis.groups) {
      const memberIds = group.participantIds.map(Number);
      const snapshotGroup = transaction
        .insert(snapshotGroups)
        .values({ snapshotId: snapshot.id, score: group.score, memberCount: memberIds.length })
        .returning({ id: snapshotGroups.id })
        .get();
      transaction
        .insert(groupMembers)
        .values(
          memberIds.map((participantId) => ({ snapshotGroupId: snapshotGroup.id, participantId })),
        )
        .run();

      const existingFindingId = findingIdsByGroupKey.get(group.groupKey);
      // A group key lists all members, so a new key means a new group or a changed composition
      const findingId =
        existingFindingId ??
        transaction
          .insert(findings)
          .values({
            sourceId,
            detectedAt: windowEnd,
            groupKey: group.groupKey,
            score: group.score,
            snapshotGroupId: snapshotGroup.id,
          })
          .returning({ id: findings.id })
          .get().id;
      if (existingFindingId === undefined) {
        transaction
          .insert(findingMembers)
          .values(memberIds.map((participantId) => ({ findingId, participantId })))
          .run();
      } else {
        transaction
          .update(findings)
          .set({ snapshotGroupId: snapshotGroup.id })
          .where(eq(findings.id, findingId))
          .run();
      }

      for (const edge of group.edges) {
        const textEvidence = edge.signals.text.evidence;
        if (textEvidence.length === 0) {
          continue;
        }
        // A repeated analysis finds the same message pairs again, the finding keeps one copy of each
        transaction
          .insert(evidence)
          .values(
            textEvidence.map((pairEvidence) => ({
              findingId,
              messageAId: pairEvidence.messageA.id,
              messageBId: pairEvidence.messageB.id,
            })),
          )
          .onConflictDoNothing()
          .run();
      }
    }
  });

  return { windowStart, analysis };
}

export function findLatestSnapshot(database: AppDatabase, sourceId: number) {
  return database
    .select({
      id: snapshots.id,
      computedAt: snapshots.computedAt,
      windowStart: snapshots.windowStart,
      windowEnd: snapshots.windowEnd,
    })
    .from(snapshots)
    .where(eq(snapshots.sourceId, sourceId))
    .orderBy(desc(snapshots.computedAt))
    .get();
}

export function listSnapshotGroups(database: AppDatabase, snapshotId: number) {
  const memberRows = database
    .select({
      groupId: snapshotGroups.id,
      findingId: findings.id,
      score: snapshotGroups.score,
      memberId: participants.id,
      memberName: participants.displayName,
    })
    .from(snapshotGroups)
    .innerJoin(findings, eq(findings.snapshotGroupId, snapshotGroups.id))
    .innerJoin(groupMembers, eq(groupMembers.snapshotGroupId, snapshotGroups.id))
    .innerJoin(participants, eq(participants.id, groupMembers.participantId))
    .where(eq(snapshotGroups.snapshotId, snapshotId))
    .orderBy(desc(snapshotGroups.score), asc(snapshotGroups.id), asc(participants.displayName))
    .all();

  const groupsById = new Map<number, SnapshotGroupView>();
  for (const row of memberRows) {
    const group = groupsById.get(row.groupId) ?? {
      id: row.groupId,
      findingId: row.findingId,
      score: row.score,
      memberIds: [],
      memberNames: [],
    };
    group.memberIds.push(row.memberId);
    group.memberNames.push(row.memberName);
    groupsById.set(row.groupId, group);
  }
  return [...groupsById.values()];
}

// Scores are not stored, so they are recalculated with the weights of the current profile
export function listSnapshotPairs(
  database: AppDatabase,
  snapshotId: number,
  weights: ScoreWeightsProfile,
) {
  const participantA = alias(participants, 'participant_a');
  const participantB = alias(participants, 'participant_b');
  const signalRows = database
    .select({
      participantAId: pairSignals.participantAId,
      participantBId: pairSignals.participantBId,
      participantAName: participantA.displayName,
      participantBName: participantB.displayName,
      signalKind: pairSignals.signalKind,
      value: pairSignals.value,
    })
    .from(pairSignals)
    .innerJoin(participantA, eq(participantA.id, pairSignals.participantAId))
    .innerJoin(participantB, eq(participantB.id, pairSignals.participantBId))
    .where(eq(pairSignals.snapshotId, snapshotId))
    .all();

  const pairsByKey = new Map<string, SnapshotPairView>();
  for (const row of signalRows) {
    const key = createGroupKey([row.participantAId, row.participantBId]);
    const pair = pairsByKey.get(key) ?? {
      key,
      participantAId: row.participantAId,
      participantBId: row.participantBId,
      participantAName: row.participantAName,
      participantBName: row.participantBName,
      signals: { text: 0, coactivity: 0, cosharing: 0 },
    };
    pair.signals[row.signalKind] = row.value;
    pairsByKey.set(key, pair);
  }

  return [...pairsByKey.values()]
    .map((pair) => ({
      ...pair,
      score: calculatePairScore(
        {
          text: { value: pair.signals.text },
          coactivity: { value: pair.signals.coactivity },
          cosharing: { value: pair.signals.cosharing },
        },
        weights,
      ),
    }))
    .sort((pairA, pairB) => pairB.score - pairA.score);
}

export function listFindings(database: AppDatabase, sourceId: number) {
  const memberRows = database
    .select({
      id: findings.id,
      detectedAt: findings.detectedAt,
      score: findings.score,
      currentGroupId: findings.snapshotGroupId,
      memberName: participants.displayName,
    })
    .from(findings)
    .innerJoin(findingMembers, eq(findingMembers.findingId, findings.id))
    .innerJoin(participants, eq(participants.id, findingMembers.participantId))
    .where(eq(findings.sourceId, sourceId))
    .orderBy(desc(findings.detectedAt), desc(findings.id), asc(participants.displayName))
    .all();

  const findingsById = new Map<number, FindingView>();
  for (const row of memberRows) {
    const finding = findingsById.get(row.id) ?? {
      id: row.id,
      detectedAt: row.detectedAt,
      score: row.score,
      isCurrent: row.currentGroupId !== null,
      memberNames: [],
    };
    finding.memberNames.push(row.memberName);
    findingsById.set(row.id, finding);
  }
  return [...findingsById.values()];
}

export type SourceLiveData = {
  source: {
    id: number;
    title: string;
    kind: 'telegram' | 'upload';
    isActive: boolean;
  };
  thresholds: {
    keepThreshold: number;
    edgeThreshold: number;
  };
  snapshot: {
    id: number;
    computedAt: string;
  } | null;
  groups: SnapshotGroupView[];
  pairs: Array<SnapshotPairView & { score: number }>;
  recentMessages: Array<{
    id: number;
    sentAt: string;
    text: string;
    authorName: string;
  }>;
  findings: Array<Omit<FindingView, 'detectedAt'> & { detectedAt: string }>;
};

export function loadSourceLiveData(database: AppDatabase, sourceId: number): SourceLiveData | null {
  const source = findSource(database, sourceId);
  const profile = findSourceProfile(database, sourceId);
  if (!source || !profile) {
    return null;
  }

  const snapshot = findLatestSnapshot(database, source.id);
  const groups = snapshot ? listSnapshotGroups(database, snapshot.id) : [];
  const pairs = snapshot ? listSnapshotPairs(database, snapshot.id, profile) : [];
  const recentMessages = listRecentMessages(database, source.id, RECENT_MESSAGES_LIMIT);

  return {
    source,
    thresholds: {
      keepThreshold: profile.keepThreshold,
      edgeThreshold: profile.edgeThreshold,
    },
    snapshot: snapshot
      ? {
          id: snapshot.id,
          computedAt: snapshot.computedAt.toISOString(),
        }
      : null,
    groups,
    pairs,
    recentMessages: recentMessages.map((message) => ({
      ...message,
      sentAt: message.sentAt.toISOString(),
    })),
    findings: listFindings(database, source.id).map((finding) => ({
      ...finding,
      detectedAt: finding.detectedAt.toISOString(),
    })),
  };
}

export type SourceDetails = {
  id: number;
  title: string;
  kind: 'telegram' | 'upload';
  isActive: boolean;
  createdAt: string;
  profile: { id: number; name: string };
  participantCount: number;
  messageCount: number;
  findings: Array<Omit<FindingView, 'detectedAt'> & { detectedAt: string }>;
};

export function loadSourceDetails(database: AppDatabase, sourceId: number): SourceDetails | null {
  const source = findSourceWithCounts(database, sourceId);
  const profile = findSourceProfile(database, sourceId);
  if (!source || !profile) {
    return null;
  }

  return {
    id: source.id,
    title: source.title,
    kind: source.kind,
    isActive: source.isActive,
    createdAt: source.createdAt.toISOString(),
    profile: { id: profile.id, name: profile.name },
    participantCount: source.participantCount,
    messageCount: source.messageCount,
    findings: listFindings(database, sourceId).map((finding) => ({
      ...finding,
      detectedAt: finding.detectedAt.toISOString(),
    })),
  };
}

export type EvidenceMessage = {
  id: number;
  authorName: string;
  sentAt: string;
  text: string;
};

type EvidencePair = {
  id: number;
  messageA: EvidenceMessage;
  messageB: EvidenceMessage;
};

// latestAnalysisAt is null when the group is no longer in the latest snapshot
export type FindingEvidenceData = {
  source: {
    id: number;
    title: string;
    kind: 'telegram' | 'upload';
  };
  finding: {
    id: number;
    detectedAt: string;
    score: number;
    latestAnalysisAt: string | null;
    memberNames: string[];
  };
  evidencePairs: EvidencePair[];
};

function listFindingEvidencePairs(database: AppDatabase, findingId: number): EvidencePair[] {
  const messageA = alias(messages, 'message_a');
  const messageB = alias(messages, 'message_b');
  const participantA = alias(participants, 'participant_a');
  const participantB = alias(participants, 'participant_b');

  const evidenceRows = database
    .select({
      id: evidence.id,
      messageAId: messageA.id,
      messageAAuthorName: participantA.displayName,
      messageASentAt: messageA.sentAt,
      messageAText: messageA.text,
      messageBId: messageB.id,
      messageBAuthorName: participantB.displayName,
      messageBSentAt: messageB.sentAt,
      messageBText: messageB.text,
    })
    .from(evidence)
    .innerJoin(messageA, eq(messageA.id, evidence.messageAId))
    .innerJoin(participantA, eq(participantA.id, messageA.participantId))
    .innerJoin(messageB, eq(messageB.id, evidence.messageBId))
    .innerJoin(participantB, eq(participantB.id, messageB.participantId))
    .where(eq(evidence.findingId, findingId))
    .orderBy(asc(messageA.sentAt), asc(messageB.sentAt), asc(evidence.id))
    .all();

  return evidenceRows.map((row) => ({
    id: row.id,
    messageA: {
      id: row.messageAId,
      authorName: row.messageAAuthorName,
      sentAt: row.messageASentAt.toISOString(),
      text: row.messageAText,
    },
    messageB: {
      id: row.messageBId,
      authorName: row.messageBAuthorName,
      sentAt: row.messageBSentAt.toISOString(),
      text: row.messageBText,
    },
  }));
}

// The finding id stays the same while the group keeps its members, so links to it survive new analyses
export function loadFindingEvidence(
  database: AppDatabase,
  sourceId: number,
  findingId: number,
): FindingEvidenceData | null {
  const findingRow = database
    .select({
      id: findings.id,
      detectedAt: findings.detectedAt,
      detectedScore: findings.score,
      currentScore: snapshotGroups.score,
      latestAnalysisAt: snapshots.computedAt,
      sourceId: sources.id,
      sourceTitle: sources.title,
      sourceKind: sources.kind,
    })
    .from(findings)
    .innerJoin(sources, eq(sources.id, findings.sourceId))
    .leftJoin(snapshotGroups, eq(snapshotGroups.id, findings.snapshotGroupId))
    .leftJoin(snapshots, eq(snapshots.id, snapshotGroups.snapshotId))
    .where(and(eq(findings.id, findingId), eq(findings.sourceId, sourceId)))
    .get();

  if (!findingRow) {
    return null;
  }

  const memberRows = database
    .select({ displayName: participants.displayName })
    .from(findingMembers)
    .innerJoin(participants, eq(participants.id, findingMembers.participantId))
    .where(eq(findingMembers.findingId, findingId))
    .orderBy(asc(participants.displayName))
    .all();

  return {
    source: {
      id: findingRow.sourceId,
      title: findingRow.sourceTitle,
      kind: findingRow.sourceKind,
    },
    finding: {
      id: findingRow.id,
      detectedAt: findingRow.detectedAt.toISOString(),
      score: findingRow.currentScore ?? findingRow.detectedScore,
      latestAnalysisAt: findingRow.latestAnalysisAt?.toISOString() ?? null,
      memberNames: memberRows.map((member) => member.displayName),
    },
    evidencePairs: listFindingEvidencePairs(database, findingId),
  };
}
